// The approval and money path when a request dies, waits or races: a claim left by a killed
// approval, a busy account, a page left open, an old snapshot, a receipt that can't be read,
// amounts a connection may not see, and slips that can't be what the customer asked for.
import { test, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { APPROVAL_CLAIM_SECONDS, loadQuote } from '../src/betting/quote'
import { approveOnPage, call, connect, customer, getStore, link, odds, placed, providers, quoteAndRequest, reset, tokenFor } from './helpers'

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
