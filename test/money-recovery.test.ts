// The money paths when an answer is lost or things change between asking and approving: an
// outcome bet365 hasn't confirmed stays unresolved on every surface, one mapping from a bet's
// status to what the customer is told, checks repeated at approval, one request per intent, and
// nothing disclosed to a connection that may not see it.
import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { money } from '../src/canonical/price'
import type { AccountProvider, BettingProvider } from '../src/providers/types'
import { EVERYTHING, approveLink, approveOnPage as pressApprove, call, config, confirmGet, connect, customer, decline, getStore, install, link, odds, placed, providers, quoteAndRequest, reset, sandbox, signDevBrowserId, tokenFor } from './helpers'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.prices['E1|ml|home'] = 1.16
  for (const e of odds.events) e.status = 'pre_match'
})

const THREE = ['E1|ml|away', 'E2|ml|away', 'E3|ml|home']
const PAST = () => new Date(Date.now() - 1000).toISOString()

/**
 * The sandbox betting service behind a front the test controls. The sandbox's own methods keep
 * calling each other directly, so a lookup that is "down" here still lets a placement go through
 * behind it, as a real lost answer would.
 */
function controlled() {
  const real = new sandbox.SandboxBetting(odds)
  const methods = ['placeBet', 'findByIdempotencyKey', 'getBet', 'listBets', 'getCashOutOffer', 'cashOut', 'setAutoCashOut', 'editBet'] as const
  const front = { name: real.name, capabilities: real.capabilities } as BettingProvider & Record<string, unknown>
  for (const m of methods) (front as Record<string, unknown>)[m] = (real[m] as (...a: unknown[]) => unknown).bind(real)
  install({ betting: front })
  return { real, front }
}

/** bet365 acted and the answer never came back. */
const lostAnswer = <F extends (...a: any[]) => Promise<any>>(real: F) =>
  (async (...a: any[]) => {
    await real(...a)
    throw new Error('socket hang up')
  }) as unknown as F
const lookupDown = async (): Promise<never> => {
  throw new Error('lookup timed out')
}

async function editStored<T>(key: string, change: (v: T) => T) {
  await getStore().set(key, change((await getStore().get<T>(key))!))
}
const expireQuote = (quoteId: string) => editStored<any>(`quote:${quoteId}`, (r) => ({ ...r, quote: { ...r.quote, expiresAt: PAST() } }))

const unescape = (t: string) => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
/** The customer pressing Approve on the development page; its text as read. */
const approveOnPage = async (userId: string, url: string) => {
  const r = await pressApprove(userId, url)
  return { ...r, text: unescape(r.text) }
}

/** The development approval page as the signed-in customer sees it (GET never acts). */
async function viewPage(userId: string, url: string) {
  const { id, token } = link(url)
  const res = await confirmGet(id, token, new Request(`https://mcp.test/confirm/${id}?t=${token}`, { headers: { cookie: `dev_sub=${signDevBrowserId(userId, config.signingSecret)}` } }))
  return unescape((await res.text()).replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
}

// ── 1. An outcome bet365 hasn't confirmed stays unresolved ──────────────────────────────────────

test('a bet placed with its answer lost, and the lookup down past expiry, is unresolved everywhere until bet365 answers', async () => {
  await customer('u1')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('u1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  front.placeBet = lostAnswer(real.placeBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  const page = await approveOnPage('u1', p.structuredContent!.approveUrl)
  assert.match(page.text, /couldn't confirm what happened/)
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 1, 'the bet exists')

  // Before expiry: reported as unresolved, approvable again, and declining can't say nothing happened.
  const before = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(before.structuredContent!.status, 'unresolved', before.content[0].text)
  const d = link(before.structuredContent!.approveUrl)
  await assert.rejects(decline(d.id, d.token), /may already have gone through/)

  await expireQuote(q.quoteId)
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'unresolved')
  assert.match(status.content[0].text, /hasn't confirmed whether this bet was placed.*My Bets/)
  assert.doesNotMatch(status.content[0].text, /Not placed|expired|declined/)
  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(again.isError, undefined, again.content[0].text)
  assert.equal(again.structuredContent!.status, 'unresolved')
  assert.equal(again.structuredContent!.approveUrl, undefined, 'an expired quote is not offered for approval again')
  const cancel = await call(c, 'cancel_pending_bet', { quoteId: q.quoteId })
  assert.equal(cancel.structuredContent!.status, 'unresolved')
  assert.match((await call(c, 'list_pending_approvals')).content[0].text, /not confirmed either way/)
  const shown = await viewPage('u1', p.structuredContent!.approveUrl)
  assert.match(shown, /Not confirmed.*hasn't confirmed whether this bet was placed/)
  assert.doesNotMatch(shown, /Nothing was placed|Approve your bet/)

  // bet365 answers again: the bet is found and reported placed.
  front.findByIdempotencyKey = real.findByIdempotencyKey.bind(real)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
})

test('approving an unresolved bet again, when a check now fails, leaves it unresolved, not "failed"', async () => {
  await customer('u2')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('u2') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  front.placeBet = lostAnswer(real.placeBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  await approveOnPage('u2', p.structuredContent!.approveUrl)
  odds.prices['E1|ml|home'] = 1.1 // the price moves before the customer approves again
  const retry = await call(c, 'place_bet', { quoteId: q.quoteId })
  const page = await approveOnPage('u2', retry.structuredContent!.approveUrl)
  assert.equal(page.status, 400)
  assert.match(page.text, /Prices moved.*hasn't confirmed whether this bet was placed/)
  assert.doesNotMatch(page.text, /Nothing was placed/)
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'unresolved', status.content[0].text)
})

test('an edit made with its answer lost can be neither declined nor called failed or expired while bet365 is silent', async () => {
  await customer('u3')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('u3') })
  const bet = await placed(c, THREE, 10)
  const args = { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] }
  const edit = await call(c, 'edit_bet', args)
  front.editBet = lostAnswer(real.editBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  assert.match((await approveOnPage('u3', edit.structuredContent!.approveUrl)).text, /couldn't confirm what happened/)
  front.editBet = real.editBet.bind(real)
  const bets = async () => (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.map((b: any) => b.status).sort()
  assert.deepEqual(await bets(), ['cashed_out', 'open'], 'the edit happened')

  const listed = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.match(listed[0].summary, /not confirmed either way/)
  const d = link(listed[0].approveUrl)
  await assert.rejects(decline(d.id, d.token), /may already have gone through/)
  const asked = await call(c, 'edit_bet', args)
  assert.equal(asked.structuredContent!.status, 'unresolved', asked.content[0].text)
  assert.match(asked.content[0].text, /hasn't confirmed whether this edit was made/)

  // Approving again, then again after the request's time is up: still unresolved, never failed or expired.
  const again = await approveOnPage('u3', listed[0].approveUrl)
  assert.match(again.text, /hasn't confirmed whether this edit was made/)
  await editStored<any>(`edit-req:${link(listed[0].approveUrl).id}`, (r) => ({ ...r, expiresAt: PAST() }))
  const late = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.equal(late.length, 1, 'still listed after its time is up')
  assert.match((await approveOnPage('u3', late[0].approveUrl)).text, /hasn't confirmed whether this edit was made/)
  assert.equal((await call(c, 'edit_bet', args)).structuredContent!.status, 'unresolved')
  assert.deepEqual(await bets(), ['cashed_out', 'open'], 'never edited twice')

  front.findByIdempotencyKey = real.findByIdempotencyKey.bind(real)
  const found = await call(c, 'edit_bet', args)
  assert.equal(found.structuredContent!.status, 'edited', found.content[0].text)
})

test('a cash out or Auto Cash Out change sent with its answer lost stays unresolved past its expiry, and cannot be declined', async () => {
  await customer('u4')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('u4') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0

  // Auto Cash Out: the rule was set, the answer lost.
  const auto = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  front.setAutoCashOut = lostAnswer(real.setAutoCashOut.bind(real))
  assert.match((await approveOnPage('u4', auto.structuredContent!.approveUrl)).text, /couldn't confirm what happened/)
  front.setAutoCashOut = real.setAutoCashOut.bind(real)
  const autoAgain = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  assert.equal(autoAgain.structuredContent!.status, 'unresolved', autoAgain.content[0].text)
  assert.equal(autoAgain.structuredContent!.kind, 'auto_cash_out')
  const d = link(autoAgain.structuredContent!.approveUrl)
  await assert.rejects(decline(d.id, d.token), /may already have gone through/)
  await editStored<any>(`cashout-req:${d.id}`, (r) => ({ ...r, expiresAt: PAST() }))
  assert.equal((await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })).structuredContent!.status, 'unresolved')
  // Approving again repeats the same change, which is safe, and settles it.
  const settled = await approveOnPage('u4', (await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })).structuredContent!.approveUrl)
  assert.match(settled.text, /Auto Cash Out set/)

  // A cash out: done, answer lost, then the request's time runs out.
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const args = { betId: bet.betId, offerId: offer.offerId }
  const req = await call(c, 'cash_out', args)
  front.cashOut = lostAnswer(real.cashOut.bind(real))
  await approveOnPage('u4', req.structuredContent!.approveUrl)
  front.cashOut = real.cashOut.bind(real)
  await editStored<any>(`cashout-req:${link(req.structuredContent!.approveUrl).id}`, (r) => ({ ...r, expiresAt: PAST() }))
  const later = await call(c, 'cash_out', args)
  assert.equal(later.structuredContent!.status, 'unresolved', later.content[0].text)
  assert.match((await call(c, 'list_pending_approvals')).content[0].text, /Cash out .*not confirmed either way/)
  assert.match(await viewPage('u4', later.structuredContent!.approveUrl), /Not confirmed/)
})

// ── 2. One mapping from a bet's status at bet365 to what the customer is told ───────────────────

test('a bet bet365 has not accepted is never called placed, and one it later rejects is failed everywhere', async () => {
  await customer('s2')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('s2') })
  front.placeBet = async (caller, input) => {
    const bet = await real.placeBet(caller, input)
    const pending = { ...bet, status: 'pending' as const }
    await getStore().set(`bet:${caller.userId}:${bet.betId}`, pending)
    return pending
  }
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const page = await approveOnPage('s2', p.structuredContent!.approveUrl)
  assert.match(page.text, /Not accepted yet/)
  assert.doesNotMatch(page.text, /Bet placed/)
  const asked = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(asked.structuredContent!.status, 'pending_acceptance', asked.content[0].text)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'pending_acceptance')

  const betId = asked.structuredContent!.bet.betId
  await editStored<any>(`bet:s2:${betId}`, (b) => ({ ...b, status: 'rejected' }))
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'failed')
  const repeated = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(repeated.structuredContent!.status, 'failed', repeated.content[0].text)
  assert.match(repeated.content[0].text, /did not accept/)
  assert.match(await viewPage('s2', p.structuredContent!.approveUrl), /Not placed.*did not accept/)
})

// ── 3. Cash-out eligibility at approval ─────────────────────────────────────────────────────────

test('cash out and Auto Cash Out are checked against where the customer may cash out when approved, not only when asked', async () => {
  await customer('j1')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('j1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const cash = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  const auto = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  // A cash out sent before the change, with its answer lost: it must still be reconcilable after.
  const bet2 = await placed(c, ['E2|ml|away'], 10)
  const offer2 = (await call(c, 'get_cash_out_offer', { betId: bet2.betId })).structuredContent!.offer
  const sent = await call(c, 'cash_out', { betId: bet2.betId, offerId: offer2.offerId })
  front.cashOut = lostAnswer(real.cashOut.bind(real))
  await approveOnPage('j1', sent.structuredContent!.approveUrl)
  front.cashOut = real.cashOut.bind(real)
  const balance = async () => (await call(c, 'get_balance')).structuredContent!.balance.total.minor
  const before = await balance()

  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ GB: { cash_out: 'no' } })
  try {
    assert.match((await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount: 5 })).content[0].text, /JURISDICTION_BLOCKED/)
    const refused = await approveOnPage('j1', cash.structuredContent!.approveUrl)
    assert.equal(refused.status, 400)
    assert.match(refused.text, /cashing out.*Nothing was placed or changed/)
    assert.match((await approveOnPage('j1', auto.structuredContent!.approveUrl)).text, /cashing out.*Nothing was placed or changed/)
    const now = (await call(c, 'get_bet_status', { betId: bet.betId })).structuredContent!.bet
    assert.equal(now.status, 'open')
    assert.equal(now.autoCashOutAt, undefined)
    assert.equal(await balance(), before)
    // The earlier one is reconciled: the same call again returns what bet365 already did.
    const reconciled = await approveOnPage('j1', (await call(c, 'cash_out', { betId: bet2.betId, offerId: offer2.offerId })).structuredContent!.approveUrl)
    assert.match(reconciled.text, /Cashed out/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

// ── 4. The amount on the offer the customer was shown ───────────────────────────────────────────

test('cash_out stops and says both figures when the value is now below the offer the customer was shown; a higher one goes ahead', async () => {
  await customer('o1')
  const c = await connect({ token: tokenFor('o1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  odds.prices['E1|ml|away'] = 4.0 // the value falls
  const lower = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const r = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  assert.equal(r.isError, true)
  assert.ok(r.content[0].text.includes(`now ${lower.amount.display}, down from the ${offer.amount.display}`), r.content[0].text)
  assert.deepEqual((await call(c, 'list_pending_approvals')).structuredContent!.pending, [], 'nothing pinned at the lower value')
  odds.prices['E1|ml|away'] = 2.5 // and rises above what was shown
  const higher = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  assert.equal(higher.structuredContent!.status, 'pending_approval', higher.content[0].text)
})

// ── 5. One request per intent, and quote changes that can't undo each other ─────────────────────

test('two identical partial cash-out calls at once make one request', async () => {
  await customer('r1')
  const c = await connect({ token: tokenFor('r1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const args = { betId: bet.betId, offerId: offer.offerId, amount: 5 }
  const [a, b] = await Promise.all([call(c, 'cash_out', args), call(c, 'cash_out', args)])
  assert.equal(link(a.structuredContent!.approveUrl).id, link(b.structuredContent!.approveUrl).id)
  assert.equal((await call(c, 'list_pending_approvals')).structuredContent!.pending.length, 1)
})

test('a cancel that lands while place_bet is still working stays cancelled, and place_bet reports it', async () => {
  await customer('r2')
  const account = new sandbox.SandboxAccounts()
  let hold: Promise<void> | null = null
  let reached!: () => void
  const atGate = new Promise<void>((r) => (reached = r))
  install({
    account: Object.assign(Object.create(account), {
      async getAssistantAllowance(caller: Parameters<AccountProvider['getAssistantAllowance']>[0]) {
        if (hold) {
          reached()
          await hold
        }
        return account.getAssistantAllowance(caller)
      },
    }),
  })
  const c = await connect({ token: tokenFor('r2') })
  const q = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })).structuredContent!.quote
  let release!: () => void
  hold = new Promise<void>((r) => (release = r))
  const placing = call(c, 'place_bet', { quoteId: q.quoteId })
  await atGate
  assert.equal((await call(c, 'cancel_pending_bet', { quoteId: q.quoteId })).structuredContent!.status, 'cancelled')
  release()
  const p = await placing
  assert.equal(p.structuredContent!.status, 'cancelled', p.content[0].text)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'cancelled')
})

// ── 6. A missing line is a moved line ───────────────────────────────────────────────────────────

test('a leg quoted at a line is refused when its selection no longer says that line', async () => {
  await customer('l1')
  const c = await connect({ token: tokenFor('l1') })
  const { p } = await quoteAndRequest(c, ['E1|total|over'], 10)
  const real = odds.resolveSelections.bind(odds)
  odds.resolveSelections = async (ids: string[]) => {
    const m = await real(ids)
    for (const v of m.values()) {
      v.selection = { ...v.selection, line: undefined, label: 'Over 45.5' }
      v.market = { ...v.market, line: 45.5 }
    }
    return m
  }
  try {
    await assert.rejects(approveLink(p.structuredContent!.approveUrl), /line moved.*Over 45\.5/)
  } finally {
    odds.resolveSelections = real
  }
  assert.equal((await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.length, 0)
})

// ── 7. bet365's slip price has to describe the slip ─────────────────────────────────────────────

test("a slip price from bet365 that doesn't add up is refused; its notes are added to the server's own", async () => {
  await customer('p1')
  const { front } = controlled()
  await editStored<any>('acct:p1', (a) => ({ ...a, cashMinor: 500 }))
  const c = await connect({ token: tokenFor('p1') })
  const quote = () => call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })
  front.priceSlip = async () => ({ betCount: 2 })
  assert.match((await quote()).content[0].text, /NOT_PRICED_BY_PROVIDER.*2 bets on a slip of 1/)
  front.priceSlip = async () => ({ potentialReturn: money(900, 'GBP') })
  assert.match((await quote()).content[0].text, /NOT_PRICED_BY_PROVIDER.*return of £9\.00 on £10\.00/)
  front.priceSlip = async () => ({ warnings: ['Priced by bet365.'], totalStake: money(100, 'GBP') }) as never
  const q = (await quote()).structuredContent!.quote
  assert.equal(q.totalStake.minor, 1000, 'the stake is never the slip service’s to change')
  assert.ok(q.warnings.includes('Priced by bet365.'), q.warnings.join(' | '))
  assert.ok(q.warnings.some((w: string) => /balance is £5\.00/.test(w)), q.warnings.join(' | '))
})

// ── 8. Figures only for a connection that may see them ──────────────────────────────────────────

test("a quote's warnings give the balance, allowance and limit figures only to a connection with the scope that shows them", async () => {
  await customer('sc1', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 700 })
  await editStored<any>('acct:sc1', (a) => ({ ...a, cashMinor: 500 }))
  const full = await connect({ token: tokenFor('sc1') })
  await call(full, 'set_safer_gambling_limit', { action: 'set_limit', limitType: 'wager', period: 'day', amount: 8 })
  const warnings = async (token: string) => (await call(await connect({ token }), 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })).structuredContent!.quote.warnings.join(' | ')

  const all = await warnings(tokenFor('sc1'))
  for (const figure of ['£5.00', '£7.00', '£8.00']) assert.ok(all.includes(figure), `${figure} in: ${all}`)
  const betsOnly = await warnings(tokenFor('sc1', 'generic', 'bets:read'))
  assert.doesNotMatch(betsOnly, /£/, betsOnly)
  assert.match(betsOnly, /assistant allowance.*refused at approval/)
  assert.match(betsOnly, /limit the customer set.*refused at approval/)
  assert.match(betsOnly, /balance isn't enough.*refused at approval/)
})

// ── 9. An unexpected failure after a change ─────────────────────────────────────────────────────

test("an unexpected failure of a tool that changes things never says nothing was changed; a read-only one still can", async () => {
  await customer('x1')
  const account = new sandbox.SandboxAccounts()
  install({
    account: Object.assign(Object.create(account), {
      async setOddsFormat(caller: any, format: any) {
        await account.setOddsFormat(caller, format) // saved...
        throw new Error('read-back failed') // ...and then the read failed
      },
      async getBalance(): Promise<never> {
        throw new Error('balance service fault')
      },
    }),
  })
  const c = await connect({ token: tokenFor('x1', 'generic', EVERYTHING) })
  const errors = mock.method(console, 'error', () => {})
  try {
    const r = await call(c, 'set_odds_format', { format: 'american' })
    assert.equal(r.isError, true)
    assert.match(r.content[0].text, /may or may not have gone through/)
    assert.doesNotMatch(r.content[0].text, /Nothing was changed/)
    assert.equal((await account.getAccount({ userId: 'x1', scopes: [] })).oddsFormat, 'american', 'it had gone through')
    assert.match((await call(c, 'get_balance')).content[0].text, /Nothing was changed/)
  } finally {
    errors.mock.restore()
  }
})

// ── 10. Small ones ──────────────────────────────────────────────────────────────────────────────

test('a bet is found by its receipt reference however far back it is', async () => {
  await customer('h1', 'GB', undefined, { history: true })
  const c = await connect({ token: tokenFor('h1') })
  const all: any[] = []
  let cursor: string | undefined
  do {
    const page = (await call(c, 'list_bets', { status: 'all', limit: 50, ...(cursor ? { cursor } : {}) })).structuredContent!
    all.push(...page.bets)
    cursor = page.nextCursor
  } while (cursor)
  assert.ok(all.length > 56, `${all.length} bets`)
  const old = all[55]
  const r = await call(c, 'get_bet_status', { betId: old.reference })
  assert.equal(r.structuredContent!.bet?.betId, old.betId, r.content[0].text)
})

test('after a second partial cash out the approval page says what this one paid, not the running total', async () => {
  await customer('pc1')
  const c = await connect({ token: tokenFor('pc1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const take = async (amount?: number) => {
    const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
    const req = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, ...(amount ? { amount } : {}) })
    return { offer, page: await approveOnPage('pc1', req.structuredContent!.approveUrl) }
  }
  assert.match((await take(6)).page.text, /£6\.00 to your balance/)
  const second = (await take(5)).page.text
  assert.match(second, /£5\.00 to your balance/)
  assert.doesNotMatch(second, /£11\.00/)
  const full = await take()
  assert.ok(full.page.text.includes(`${full.offer.amount.display} to your balance`), full.page.text)
})
