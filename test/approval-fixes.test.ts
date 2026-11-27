// The approval and money path when a request dies, waits or races: a claim left by a killed
// approval, a busy account, a page left open, an old snapshot, a receipt that can't be read,
// amounts a connection may not see, and slips that can't be what the customer asked for.
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { APPROVAL_CLAIM_SECONDS, loadQuote } from '../src/betting/quote'
import { executeCashOut, loadCashOutRequest } from '../src/betting/confirm'
import { executeEdit, loadEditRequest } from '../src/betting/edit'
import type { Caller } from '../src/providers/types'
import { approveOnPage, call, config, confirmGet, confirmPost, connect, customer, decline, getStore, install, link, odds, placed, providers, quoteAndRequest, reset, sandbox, signDevBrowserId, tokenFor } from './helpers'
import { money } from '../src/canonical/price'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  for (const e of odds.events) e.status = 'pre_match'
})
/** Approvals a test left stuck part way, let go at its end so the run can finish even when it fails. */
const stuckApprovals: (() => void)[] = []
afterEach(() => {
  mock.timers.reset()
  for (const wake of stuckApprovals.splice(0)) wake()
})

/** Wait (on real timers) until `ok` holds. */
async function until(ok: () => boolean | Promise<boolean>, what = 'the condition') {
  for (let i = 0; i < 200; i++) {
    if (await ok()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  throw new Error(`timed out waiting for ${what}`)
}

/** A clock the test moves: the store's expiries, quotes and links all read it; `withLock`'s timers don't. */
const clock = () => mock.timers.enable({ apis: ['Date'], now: Date.now() })

const cookie = (userId: string) => `dev_sub=${signDevBrowserId(userId, config.signingSecret)}`
const text = (html: string) => html.replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim()

/** The approval page as the signed-in customer sees it: its HTML, and the form fields it would post. */
async function viewPage(userId: string, url: string) {
  const { id, token } = link(url)
  const html = await (await confirmGet(id, token, new Request(url, { headers: { cookie: cookie(userId) } }))).text()
  const fields = Object.fromEntries([...html.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]]))
  return { html, text: text(html), buttons: /<button/.test(html), fields }
}

/** Pressing a button on the page as it was rendered: the fields it carried, and the decision. */
async function press(userId: string, url: string, fields: Record<string, string>, decision = 'approve') {
  const { id } = link(url)
  const res = await confirmPost(id, new Request(`https://mcp.test/confirm/${id}`, { method: 'POST', headers: { cookie: cookie(userId), 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams({ ...fields, decision }) }))
  const html = await res.text()
  return { status: res.status, html, text: text(html), buttons: /<button/.test(html) }
}

/** Who the approval page acts as. */
const onPage = (userId: string): Caller => ({ userId, scopes: ['bets:place', 'bets:cashout', 'bets:read'], host: 'confirmation-page' })

const betsOf = async (userId: string) => (await providers.betting.listBets({ userId, scopes: [], host: 't' }, { status: 'all', limit: 50 })).length

// ── 1. A claim left by a killed approval ─────────────────────────────────────────────────────

test('an approval killed after it reached bet365 can be approved again at once, and the bet is placed once', async () => {
  clock()
  await customer('k1')
  const c = await connect({ token: tokenFor('k1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const real = providers.betting.placeBet.bind(providers.betting)
  // The function is killed while bet365 has the bet: no answer ever comes back.
  providers.betting.placeBet = () => new Promise(() => {})
  void approveOnPage('k1', p.structuredContent!.approveUrl)
  await until(async () => (await loadQuote(q.quoteId))?.attempted === true, 'the attempt to be recorded')
  mock.timers.tick(16_000) // its lock on the account lapses; its claim on the quote is still held
  providers.betting.placeBet = real

  const st = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(st.structuredContent!.status, 'unresolved')
  const res = await approveOnPage('k1', st.structuredContent!.approveUrl)
  assert.match(res.text, /Bet placed/, res.text)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
  assert.equal(await betsOf('k1'), 1)
})

test('an approval killed before it reached bet365 lets go after its time: the bet can be cancelled, and the approval, if it wakes, places nothing', async () => {
  clock()
  await customer('k2')
  const c = await connect({ token: tokenFor('k2') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const check = providers.saferGambling.assertCanBet.bind(providers.saferGambling)
  let wake: (() => void) | undefined
  providers.saferGambling.assertCanBet = async (...a) => {
    await new Promise<void>((r) => (wake = r))
    return check(...a)
  }
  const stuck = approveOnPage('k2', p.structuredContent!.approveUrl)
  await until(() => wake !== undefined, 'the approval to reach its checks')
  stuckApprovals.push(wake!)

  // While it may still be running, it holds the bet.
  const early = await call(c, 'cancel_pending_bet', { quoteId: q.quoteId })
  assert.equal(early.isError, true)
  assert.match(early.content[0].text, /being placed/)

  mock.timers.tick((APPROVAL_CLAIM_SECONDS + 1) * 1000)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'pending_approval')
  const cancel = await call(c, 'cancel_pending_bet', { quoteId: q.quoteId })
  assert.equal(cancel.isError, undefined, cancel.content[0].text)
  assert.equal(cancel.structuredContent!.status, 'cancelled')

  // It was only slow, and now carries on: it no longer holds the bet, so it places nothing.
  providers.saferGambling.assertCanBet = check
  wake!()
  assert.doesNotMatch((await stuck).text, /Bet placed/)
  assert.equal(await betsOf('k2'), 0)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'cancelled')
})

test('after a killed approval lets go, the bet can be approved again and is placed once', async () => {
  clock()
  await customer('k3')
  const c = await connect({ token: tokenFor('k3') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const check = providers.saferGambling.assertCanBet.bind(providers.saferGambling)
  let wake: (() => void) | undefined
  providers.saferGambling.assertCanBet = async (...a) => {
    await new Promise<void>((r) => (wake = r))
    return check(...a)
  }
  const stuck = approveOnPage('k3', p.structuredContent!.approveUrl)
  await until(() => wake !== undefined, 'the approval to reach its checks')
  stuckApprovals.push(wake!)
  mock.timers.tick((APPROVAL_CLAIM_SECONDS + 1) * 1000)
  providers.saferGambling.assertCanBet = check

  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(again.structuredContent!.status, 'pending_approval')
  assert.match((await approveOnPage('k3', again.structuredContent!.approveUrl)).text, /Bet placed/)
  wake!()
  await stuck
  assert.equal(await betsOf('k3'), 1)
})

test('an edit killed after it reached bet365 can be approved again at once, and is made once', async () => {
  clock()
  await customer('k4')
  const c = await connect({ token: tokenFor('k4') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 5)
  const e = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(e.structuredContent!.status, 'pending_approval', e.content[0].text)
  const real = providers.betting.editBet!.bind(providers.betting)
  let edits = 0
  providers.betting.editBet = () => new Promise(() => {})
  void approveOnPage('k4', e.structuredContent!.approveUrl)
  await until(async () => (await getStore().get<{ attempted?: boolean }>(`edit-req:${link(e.structuredContent!.approveUrl).id}`))?.attempted === true, 'the edit attempt')
  mock.timers.tick(16_000)
  providers.betting.editBet = (...a) => {
    edits++
    return real(...a)
  }
  const waiting = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.equal(waiting.length, 1)
  const res = await approveOnPage('k4', waiting[0].approveUrl)
  assert.match(res.text, /Bet edited/, res.text)
  assert.equal(edits, 1)
})

// ── 2. Busy with another request for the account ─────────────────────────────────────────────

test('an approval that finds the account busy did nothing: it says so, records nothing, and the same link works after', async () => {
  await customer('b1')
  const c = await connect({ token: tokenFor('b1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  await getStore().set('lock:place:b1', 'another request', 15)
  const busy = await approveOnPage('b1', p.structuredContent!.approveUrl)
  assert.doesNotMatch(busy.text, /couldn.t confirm|did not answer/, busy.text)
  assert.match(busy.text, /[Nn]othing was done/)
  const st = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(st.structuredContent!.status, 'pending_approval')
  assert.doesNotMatch(st.structuredContent!.message, /last attempt/)
  await getStore().del('lock:place:b1')
  assert.match((await approveOnPage('b1', p.structuredContent!.approveUrl)).text, /Bet placed/)
})

test('a decline, or an edit approval, that finds the account busy did nothing, and the same link works after', async () => {
  await customer('b2')
  const c = await connect({ token: tokenFor('b2') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 5)
  const edit = (await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })).structuredContent!.approveUrl
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 5)
  const declining = p.structuredContent!.approveUrl
  const [shownEdit, shownBet] = [await viewPage('b2', edit), await viewPage('b2', declining)]
  await getStore().set('lock:place:b2', 'another request', 15)
  await getStore().set(`lock:quote:${q.quoteId}`, 'another request', 15)
  const [editBusy, declineBusy] = await Promise.all([press('b2', edit, shownEdit.fields), press('b2', declining, shownBet.fields, 'decline')])
  for (const r of [editBusy, declineBusy]) {
    assert.match(r.text, /[Nn]othing was done/, r.text)
    assert.equal(r.buttons, true, r.text)
  }
  const req = (await loadEditRequest(link(edit).id))!
  assert.equal(req.status, 'pending_approval')
  assert.equal(req.error, undefined)
  await getStore().del('lock:place:b2')
  await getStore().del(`lock:quote:${q.quoteId}`)
  assert.match((await press('b2', edit, shownEdit.fields)).text, /Bet edited/)
  assert.match((await press('b2', declining, shownBet.fields, 'decline')).text, /Declined/)
})

// ── 3. A lock that can't be released ─────────────────────────────────────────────────────────

test('a lock that fails to release after the bet is placed does not change what the customer is told', async () => {
  await customer('l1')
  const c = await connect({ token: tokenFor('l1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const store = getStore()
  const real = store.delIfEquals.bind(store)
  store.delIfEquals = async (key, value) => {
    if (key === 'lock:place:l1') throw new Error('store unavailable')
    return real(key, value)
  }
  const res = await approveOnPage('l1', p.structuredContent!.approveUrl)
  store.delIfEquals = real
  assert.match(res.text, /Bet placed/, res.text)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
})

// ── 4. A used link offers no buttons ─────────────────────────────────────────────────────────

test('once its link is used the page offers no buttons that would fail: it says to ask the assistant for a new link', async () => {
  await customer('u1')
  const c = await connect({ token: tokenFor('u1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const url = p.structuredContent!.approveUrl
  const real = providers.betting.placeBet.bind(providers.betting)
  const lookup = providers.betting.findByIdempotencyKey.bind(providers.betting)
  providers.betting.placeBet = async () => {
    throw new Error('socket hang up')
  }
  providers.betting.findByIdempotencyKey = async () => null
  await approveOnPage('u1', url)
  providers.betting.placeBet = real
  providers.betting.findByIdempotencyKey = lookup

  // Unresolved: the page says so, and approving again needs a new link.
  const seen = await viewPage('u1', url)
  assert.match(seen.text, /hasn't confirmed/)
  assert.equal(seen.buttons, false, seen.text)
  assert.match(seen.text, /new link/)
  const fresh = (await call(c, 'place_bet', { quoteId: q.quoteId })).structuredContent!.approveUrl
  assert.equal((await viewPage('u1', fresh)).buttons, true)
  assert.match((await approveOnPage('u1', fresh)).text, /Bet placed/)
})

test('a bet still waiting after an approval that did not go through shows no buttons on the used link', async () => {
  await customer('u2')
  const c = await connect({ token: tokenFor('u2') })
  const { p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const url = p.structuredContent!.approveUrl
  const resolve = providers.odds.resolveSelections.bind(providers.odds)
  providers.odds.resolveSelections = async () => {
    throw new Error('odds feed briefly unavailable')
  }
  assert.match((await approveOnPage('u2', url)).text, /unavailable|went wrong|Not done/i)
  providers.odds.resolveSelections = resolve
  const seen = await viewPage('u2', url)
  assert.equal(seen.buttons, false, seen.text)
  assert.match(seen.text, /new link/)
})

// ── 5. The terms on the page are the terms placed ────────────────────────────────────────────

test('a price-change policy changed while the page was open is shown for approval, not placed under', async () => {
  await customer('t1')
  const c = await connect({ token: tokenFor('t1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const url = p.structuredContent!.approveUrl
  const opened = await viewPage('t1', url)
  assert.match(opened.text, /If any price has moved, nothing is placed/)

  // Another place_bet while the page is open changes the policy.
  const changed = await call(c, 'place_bet', { quoteId: q.quoteId, priceChange: 'accept_better' })
  assert.equal(changed.structuredContent!.priceChange, 'accept_better')

  const pressed = await press('t1', url, opened.fields)
  assert.doesNotMatch(pressed.text, /Bet placed/)
  assert.match(pressed.text, /changed/)
  assert.match(pressed.text, /moved in your favour it is placed at the new price/)
  assert.equal(pressed.buttons, true, 'the revised terms can be approved on the same link')
  assert.equal(await betsOf('t1'), 0)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'pending_approval')

  const again = await viewPage('t1', url)
  assert.match((await press('t1', url, again.fields)).text, /Bet placed/)
})

// ── 6. Expiry from the latest record, by the approval holding the decision ───────────────────

test('a cash out one approval finished is not written over as expired by another that read it before', async () => {
  clock()
  await customer('x1')
  const c = await connect({ token: tokenFor('x1') })
  const bet = await placed(c, ['E1|ml|away'], 5)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const url = (await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })).structuredContent!.approveUrl
  const read = (await loadCashOutRequest(link(url).id))! // a second approval's read, before the first finishes
  assert.match((await approveOnPage('x1', url)).text, /Cashed out/)
  mock.timers.tick(121_000)
  await executeCashOut(read, onPage('x1')).catch(() => null)
  assert.equal((await loadCashOutRequest(link(url).id))!.status, 'cashed_out')
})

test('an edit one approval made is not written over as expired by another that read it before', async () => {
  clock()
  await customer('x2')
  const c = await connect({ token: tokenFor('x2') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 5)
  const url = (await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })).structuredContent!.approveUrl
  const read = (await loadEditRequest(link(url).id))!
  assert.match((await approveOnPage('x2', url)).text, /Bet edited/)
  mock.timers.tick(121_000)
  await executeEdit(read, onPage('x2')).catch(() => null)
  const now = (await loadEditRequest(link(url).id))!
  assert.equal(now.status, 'edited')
  assert.ok(now.result)
})

test('an unanswered cash out past its expiry is still called expired, whoever holds its decision', async () => {
  clock()
  await customer('x3')
  const c = await connect({ token: tokenFor('x3') })
  const bet = await placed(c, ['E1|ml|away'], 5)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const url = (await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })).structuredContent!.approveUrl
  mock.timers.tick(121_000)
  const res = await approveOnPage('x3', url)
  assert.match(res.text, /expired/, res.text)
  assert.equal((await loadCashOutRequest(link(url).id))!.status, 'expired')
})

/**
 * A decline that read the request before an approval reached bet365, and takes the decision after
 * that approval's answer was lost: `during` runs at the moment the decline uses up its link.
 */
async function declineAround(url: string, during: () => Promise<unknown>) {
  const store = getStore()
  const real = store.setIfAbsent.bind(store)
  let armed = true
  store.setIfAbsent = async (key, value, ttl) => {
    if (armed && key.startsWith('confirm-used:')) {
      armed = false
      await during()
    }
    return real(key, value, ttl)
  }
  try {
    const { id, token } = link(url)
    return await decline(id, token).then(() => 'declined', (e: Error) => e.message)
  } finally {
    store.setIfAbsent = real
  }
}

test('a decline that read a cash out before an approval reached bet365 does not call it declined', async () => {
  await customer('d1')
  const c = await connect({ token: tokenFor('d1') })
  const bet = await placed(c, ['E1|ml|away'], 5)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const args = { betId: bet.betId, offerId: offer.offerId }
  const approving = (await call(c, 'cash_out', args)).structuredContent!.approveUrl
  const declining = (await call(c, 'list_pending_approvals')).structuredContent!.pending[0].approveUrl
  const cash = providers.betting.cashOut.bind(providers.betting)
  providers.betting.cashOut = async (...a) => {
    await cash(...a)
    throw new Error('socket hang up') // cashed out, and the answer lost
  }
  const said = await declineAround(declining, () => approveOnPage('d1', approving))
  assert.match(said, /may already have gone through/)
  assert.equal((await call(c, 'cash_out', args)).structuredContent!.status, 'unresolved')
})

test('a decline that read an edit before an approval reached bet365 does not call it declined', async () => {
  await customer('d2')
  const c = await connect({ token: tokenFor('d2') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 5)
  const approving = (await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })).structuredContent!.approveUrl
  const declining = (await call(c, 'list_pending_approvals')).structuredContent!.pending[0].approveUrl
  const edit = providers.betting.editBet!.bind(providers.betting)
  const lookup = providers.betting.findByIdempotencyKey.bind(providers.betting)
  providers.betting.editBet = async (...a) => {
    await edit(...a)
    throw new Error('socket hang up')
  }
  const said = await declineAround(declining, async () => {
    providers.betting.findByIdempotencyKey = async () => null // and bet365 can't say whether it was made
    await approveOnPage('d2', approving)
    providers.betting.findByIdempotencyKey = lookup
  })
  assert.doesNotMatch(said, /^declined$/)
  assert.notEqual((await loadEditRequest(link(approving).id))!.status, 'declined')
})

// ── 7. A receipt that can't be read ──────────────────────────────────────────────────────────

/** bet365 can't give a bet's receipt (getBet answers nothing); its own lookups by key still work. */
function receiptsDown() {
  const real = providers.betting
  const front = new Proxy(real, { get: (t, k) => (k === 'getBet' ? async () => null : typeof (t as any)[k] === 'function' ? (t as any)[k].bind(t) : (t as any)[k]) })
  install({ ...providers, betting: front })
}

test('a bet bet365 had not accepted is never called placed when its receipt cannot be read', async () => {
  await customer('r1')
  const c = await connect({ token: tokenFor('r1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const place = providers.betting.placeBet.bind(providers.betting)
  providers.betting.placeBet = async (...a) => ({ ...(await place(...a)), status: 'pending' })
  assert.match((await approveOnPage('r1', p.structuredContent!.approveUrl)).text, /Not accepted yet/)
  receiptsDown()

  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'pending_acceptance', status.content[0].text)
  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(again.structuredContent!.status, 'pending_acceptance', again.content[0].text)
  assert.doesNotMatch(again.content[0].text, /^Placed/)
  const page = await viewPage('r1', p.structuredContent!.approveUrl)
  assert.doesNotMatch(page.text, /Bet placed|Placed/, page.text)
  assert.match(page.text, /not accepted yet/)
})

test('a bet found by its key as not yet accepted, with no receipt to read, is not called placed when approved again', async () => {
  await customer('r2')
  const c = await connect({ token: tokenFor('r2') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const place = providers.betting.placeBet.bind(providers.betting)
  const lookup = providers.betting.findByIdempotencyKey.bind(providers.betting)
  providers.betting.placeBet = async (...a) => {
    await place(...a)
    throw new Error('socket hang up') // placed, and the answer lost
  }
  providers.betting.findByIdempotencyKey = async () => null
  await approveOnPage('r2', p.structuredContent!.approveUrl)
  const fresh = (await call(c, 'place_bet', { quoteId: q.quoteId })).structuredContent!.approveUrl
  providers.betting.placeBet = place
  providers.betting.findByIdempotencyKey = async (...a) => {
    const found = await lookup(...a)
    return found && { ...found, status: 'pending' }
  }
  receiptsDown()
  const res = await approveOnPage('r2', fresh)
  assert.doesNotMatch(res.text, /Bet placed|Something went wrong/, res.text)
  assert.match(res.text, /not accepted yet/)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'pending_acceptance')
})

// ── 8–10. Cash-out requests: expiry, amounts, the audit ──────────────────────────────────────

test('asking again for a cash out whose request expired unanswered makes a new request, not a dead link', async () => {
  clock()
  await customer('c1')
  const c = await connect({ token: tokenFor('c1') })
  const bet = await placed(c, ['E1|ml|away'], 5)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const first = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  mock.timers.tick(180_000)
  const again = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  assert.equal(again.structuredContent!.status, 'pending_approval', again.content[0].text)
  assert.notEqual(link(again.structuredContent!.approveUrl).id, link(first.structuredContent!.approveUrl).id)
  assert.match((await approveOnPage('c1', again.structuredContent!.approveUrl)).text, /Cashed out/)
})

test('an amount smaller than one penny is refused before the customer is asked, for a cash out and an Auto Cash Out target', async () => {
  await customer('c2')
  const c = await connect({ token: tokenFor('c2') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const partial = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount: 0.004 })
  assert.equal(partial.isError, true, partial.content[0].text)
  assert.match(partial.content[0].text, /£0\.01/)
  const auto = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 0.004 })
  assert.equal(auto.isError, true, auto.content[0].text)
  assert.deepEqual((await call(c, 'list_pending_approvals')).structuredContent!.pending, [])
})

test("the audit records what each cash out paid, not the bet's running total", async () => {
  await customer('c3')
  const c = await connect({ token: tokenFor('c3') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  for (const amount of [1, 1]) {
    const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
    const req = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount })
    assert.match((await approveOnPage('c3', req.structuredContent!.approveUrl)).text, /£1\.00 to your balance/)
  }
  const cashOuts = (await getStore().list<{ action: string; amount?: { minor: number } }>('audit:c3', 50)).filter((e) => e.action === 'cash_out')
  assert.deepEqual(cashOuts.map((e) => e.amount?.minor), [100, 100])
})

// ── 11. Figures a connection may not see ─────────────────────────────────────────────────────

/** A connection that can bet and read bets, but not the balance, the allowance or the limits. */
const BETS_ONLY = 'bets:read bets:place'

test('why an approval was refused reaches a connection without the scope as the reason, without the limit figure', async () => {
  await customer('s1')
  await providers.saferGambling.restrict({ userId: 's1', scopes: [], host: 't' }, { kind: 'limit', type: 'wager', period: 'day', amount: money(700, 'GBP') })
  const c = await connect({ token: tokenFor('s1', 'generic', BETS_ONLY) })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 10)
  assert.match((await approveOnPage('s1', p.structuredContent!.approveUrl)).text, /£7\.00/, 'the customer sees the figure on their own page')
  for (const r of [await call(c, 'get_bet_status', { quoteId: q.quoteId }), await call(c, 'place_bet', { quoteId: q.quoteId })]) {
    assert.doesNotMatch(r.content[0].text, /£/, r.content[0].text)
    assert.match(r.content[0].text, /limit the customer set/)
  }
  const full = await connect({ token: tokenFor('s1') })
  assert.match((await call(full, 'get_bet_status', { quoteId: q.quoteId })).content[0].text, /£7\.00/, 'a connection with the scope still sees it')
})

test('an assistant allowance that changed before approval is named without its figure to a connection without account:read', async () => {
  await customer('s2')
  const c = await connect({ token: tokenFor('s2', 'generic', BETS_ONLY) })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 10)
  await sandbox.setSandboxAllowance('s2', { enabled: true, perBetMinor: 500, perDayMinor: 50_000 })
  assert.match((await approveOnPage('s2', p.structuredContent!.approveUrl)).text, /£5\.00/)
  const st = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(st.structuredContent!.status, 'failed')
  assert.doesNotMatch(st.content[0].text, /£/, st.content[0].text)
  assert.match(st.content[0].text, /assistant allowance for one slip/)
})

test('an edit refused for a limit names the limit, not its figure, to a connection without safer_gambling:read', async () => {
  await customer('s3')
  const c = await connect({ token: tokenFor('s3', 'generic', BETS_ONLY) })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 5)
  await providers.saferGambling.restrict({ userId: 's3', scopes: [], host: 't' }, { kind: 'limit', type: 'wager', period: 'day', amount: money(600, 'GBP') })
  const e = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(e.isError, true, e.content[0].text)
  assert.doesNotMatch(e.content[0].text, /£/, e.content[0].text)
  assert.match(e.content[0].text, /limit the customer set/)
})

// ── 12–15. Slips that can't be what was asked for ───────────────────────────────────────────

test('a round robin asking for a size its legs cannot make is refused, not quoted as the sizes that fit', async () => {
  await customer('q1')
  const c = await connect({ token: tokenFor('q1') })
  const r = await call(c, 'quote_bet_slip', { betType: 'round_robin', legs: ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'].map((selectionId) => ({ selectionId })), stake: 1, roundRobinSizes: [2, 3] })
  assert.equal(r.isError, true, r.content[0].text)
  assert.match(r.content[0].text, /INVALID_COMBINATION/)
})

test('a round robin over the per-slip ceiling is refused before its combinations are priced', async () => {
  await customer('q2')
  const c = await connect({ token: tokenFor('q2') })
  const added = Array.from({ length: 17 }, (_, i) => `R${i}`)
  for (const [i, id] of added.entries()) {
    odds.events.push({ ...odds.events[1], id, name: `Round robin game ${i}` })
    odds.prices[`${id}|ml|away`] = 1.5 + i / 100
  }
  try {
    const legs = ['E1|ml|away', 'E2|ml|away', 'E3|ml|home', ...added.map((id) => `${id}|ml|away`)].map((selectionId) => ({ selectionId }))
    const started = performance.now()
    const r = await call(c, 'quote_bet_slip', { betType: 'round_robin', legs, stake: 1, roundRobinSizes: [2, 3, 4, 5, 6, 7, 8, 9, 10] })
    const took = performance.now() - started
    assert.equal(r.isError, true, r.content[0].text)
    assert.match(r.content[0].text, /ASSISTANT_STAKE_CAP/)
    assert.ok(took < 1000, `answered in ${Math.round(took)}ms; 616,645 combinations were priced first`)
  } finally {
    odds.events = odds.events.filter((e) => !added.includes(e.id))
    for (const id of added) delete odds.prices[`${id}|ml|away`]
  }
})

test("bet365's maximum stake is held to the bonus bet's amount, not the stake argument beside it", async () => {
  await customer('q3')
  const c = await connect({ token: tokenFor('q3') })
  const bonusBetId = (await getStore().get<any>('acct:q3'))!.bonusBets[0].id // £10
  providers.betting.maxStake = async () => money(500, 'GBP')
  const over = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 1, bonusBetId })
  assert.equal(over.isError, true, over.content[0].text)
  assert.match(over.content[0].text, /STAKE_TOO_HIGH/)
  providers.betting.maxStake = async () => money(2_000, 'GBP')
  const within = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 50, bonusBetId })
  assert.equal(within.isError, undefined, within.content[0].text)
  assert.equal(within.structuredContent!.quote.totalStake.minor, 1_000)
})

test('a bonus bet or boost is not applied where promotions are off through an assistant, at quote or at approval', async () => {
  await customer('q4')
  const c = await connect({ token: tokenFor('q4') })
  const bonusBetId = (await getStore().get<any>('acct:q4'))!.bonusBets[0].id
  const bonusSlip = { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 10, bonusBetId }
  const ready = await call(c, 'quote_bet_slip', bonusSlip)
  const url = (await call(c, 'place_bet', { quoteId: ready.structuredContent!.quote.quoteId })).structuredContent!.approveUrl
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ GB: { promotions: 'no' } })
  try {
    for (const slip of [bonusSlip, { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10, boostId: 'BOOST-E1|ml|home' }]) {
      const r = await call(c, 'quote_bet_slip', slip)
      assert.equal(r.isError, true, r.content[0].text)
      assert.match(r.content[0].text, /JURISDICTION_BLOCKED/)
    }
    const plain = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 10 })
    assert.equal(plain.isError, undefined, 'a slip with no incentive is still quoted')
    assert.doesNotMatch((await approveOnPage('q4', url)).text, /Bet placed/)
    assert.equal(await betsOf('q4'), 0)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})
