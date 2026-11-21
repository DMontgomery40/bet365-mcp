// Follow-ups from the money-path review: the shared approval helper posts what the page's form
// carries, Auto Cash Out is recovered by reading the bet rather than by setting the rule again,
// amounts follow each currency's ISO 4217 minor unit, and an odds-feed outage while an approval
// re-checks its legs leaves the bet waiting.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { loadQuote } from '../src/betting/quote'
import { loadCashOutRequest } from '../src/betting/confirm'
import type { BettingProvider, Caller } from '../src/providers/types'
import { approveOnPage, call, connect, customer, install, link, odds, placed, quoteAndRequest, reset, sandbox, tokenFor } from './helpers'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.prices['E1|ml|home'] = 1.16
  for (const e of odds.events) e.status = 'pre_match'
})

// ── The shared approval helper ───────────────────────────────────────────────────────────────

test('approveOnPage posts the fields the rendered form carries: a bet its price-change policy, a cash out none', async () => {
  await customer('f5')
  const c = await connect({ token: tokenFor('f5') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const bet = await approveOnPage('f5', p.structuredContent!.approveUrl)
  assert.match(bet.text, /Bet placed/, bet.text)
  assert.equal(bet.posted.p, (await loadQuote(q.quoteId))!.pending!.priceChange, 'the policy the page showed goes with the approval')

  const open = await placed(c, ['E2|ml|home'], 5)
  odds.prices['E2|ml|home'] = 2.5
  const offer = (await call(c, 'get_cash_out_offer', { betId: open.betId })).structuredContent!.offer
  const req = await call(c, 'cash_out', { betId: open.betId, offerId: offer.offerId })
  const cashed = await approveOnPage('f5', req.structuredContent!.approveUrl)
  assert.match(cashed.text, /Cashed out/, cashed.text)
  assert.equal(cashed.posted.p, undefined)
  assert.ok(cashed.posted.t, 'the link token')
})

// ── Auto Cash Out recovered by reading the bet ───────────────────────────────────────────────

/**
 * The sandbox betting service behind a front the test controls, as in money-recovery.test.ts: the
 * sandbox's own methods keep calling each other directly behind it.
 */
function controlled() {
  const real = new sandbox.SandboxBetting(odds)
  const methods = ['placeBet', 'findByIdempotencyKey', 'getBet', 'listBets', 'getCashOutOffer', 'cashOut', 'setAutoCashOut', 'editBet'] as const
  const front = { name: real.name, capabilities: real.capabilities } as BettingProvider & Record<string, unknown>
  for (const m of methods) (front as Record<string, unknown>)[m] = (real[m] as (...a: unknown[]) => unknown).bind(real)
  install({ betting: front })
  return { real, front }
}
/** Counts every call bet365 is asked to change the rule; `lost` acts and then loses the answer. */
function ruleCalls(real: InstanceType<typeof sandbox.SandboxBetting>, front: BettingProvider) {
  const calls = { n: 0, lost: false }
  front.setAutoCashOut = async (c, betId, target) => {
    calls.n++
    const bet = await real.setAutoCashOut(c, betId, target)
    if (calls.lost) throw new Error('socket hang up')
    return bet
  }
  return calls
}
const owner = (userId: string): Caller => ({ userId, scopes: [], host: 't' })
const requestOf = async (url: string) => (await loadCashOutRequest(link(url).id))!

test('an Auto Cash Out change whose answer was lost is never set again over a removal approved since', async () => {
  await customer('a1')
  const { real, front } = controlled()
  const calls = ruleCalls(real, front)
  const c = await connect({ token: tokenFor('a1') })
  const bet = await placed(c, ['E1|ml|away'], 100)

  const set = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  calls.lost = true
  assert.match((await approveOnPage('a1', set.structuredContent!.approveUrl)).text, /couldn't confirm what happened/)
  calls.lost = false
  // The customer removes the rule while that answer is still lost.
  const off = await call(c, 'set_auto_cash_out', { betId: bet.betId })
  assert.match((await approveOnPage('a1', off.structuredContent!.approveUrl)).text, /Auto Cash Out removed/)

  const again = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  assert.equal(again.structuredContent!.status, 'unresolved', again.content[0].text)
  const page = await approveOnPage('a1', again.structuredContent!.approveUrl)
  assert.match(page.text, /not in effect.*no Auto Cash Out now.*Ask again/, page.text)
  assert.equal((await real.getBet(owner('a1'), bet.betId))!.autoCashOutAt, undefined, 'the removal stands')
  assert.equal(calls.n, 2, 'bet365 was asked to change the rule twice: the lost set and the removal, never again')
  const req = await requestOf(set.structuredContent!.approveUrl)
  assert.equal(req.status, 'failed')
  assert.match(req.error!, /not in effect/)
})

test('an Auto Cash Out change whose answer was lost is recorded set when the bet has the rule, and stays unresolved while the bet cannot be read', async () => {
  await customer('a2')
  const { real, front } = controlled()
  const calls = ruleCalls(real, front)
  const c = await connect({ token: tokenFor('a2') })
  const bet = await placed(c, ['E1|ml|away'], 100)

  const set = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })
  calls.lost = true
  await approveOnPage('a2', set.structuredContent!.approveUrl)
  calls.lost = false

  // The bet can't be read (none comes back, or the lookup fails): nothing is said either way.
  for (const unreadable of [async () => null, async () => Promise.reject(new Error('lookup timed out'))]) {
    const url = (await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })).structuredContent!.approveUrl
    front.getBet = unreadable
    assert.match((await approveOnPage('a2', url)).text, /couldn't confirm what happened/)
    front.getBet = real.getBet.bind(real)
    const req = await requestOf(set.structuredContent!.approveUrl)
    assert.equal(req.status, 'pending_approval')
    assert.ok(req.attempt, 'still unresolved')
  }

  const settled = await approveOnPage('a2', (await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 150 })).structuredContent!.approveUrl)
  assert.match(settled.text, /Auto Cash Out set/, settled.text)
  assert.equal(calls.n, 1, 'recovered by reading the bet: the rule was set once, by the call whose answer was lost')
  assert.equal((await requestOf(set.structuredContent!.approveUrl)).status, 'cashed_out', 'recorded as done')
  assert.equal((await real.getBet(owner('a2'), bet.betId))!.autoCashOutAt?.minor, 15_000)
})
