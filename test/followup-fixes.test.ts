// Follow-ups from the money-path review: the shared approval helper posts what the page's form
// carries, Auto Cash Out is recovered by reading the bet rather than by setting the rule again,
// amounts follow each currency's ISO 4217 minor unit, and an odds-feed outage while an approval
// re-checks its legs leaves the bet waiting.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Bet365Error } from '../src/canonical/errors'
import { assertAllowance, loadQuote } from '../src/betting/quote'
import { loadCashOutRequest } from '../src/betting/confirm'
import { loadEditRequest } from '../src/betting/edit'
import { CURRENCIES, majorOf, minorDigits, money, moneyFromMajor } from '../src/canonical/price'
import { money as mapMoney } from '../src/canonical/map'
import { JURISDICTIONS } from '../src/jurisdiction'
import type { BettingProvider, Caller, Providers } from '../src/providers/types'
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
const loadEditRequestFor = async (url: string) => (await loadEditRequest(link(url).id))!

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

// ── Money in each currency's own minor unit ──────────────────────────────────────────────────

test('every currency in the jurisdiction matrix has its ISO 4217 minor unit: whole pesos in Chile, cents and pence elsewhere', () => {
  const currencies = [...new Set(JURISDICTIONS.map((j) => j.currency))].sort()
  assert.ok(currencies.length > 5, currencies.join())
  assert.deepEqual(currencies.filter((cur) => !CURRENCIES.includes(cur)), [], 'every currency an account can hold has a minor unit')
  for (const cur of currencies) {
    const digits = cur === 'CLP' ? 0 : 2 // ISO 4217; Intl reports 0 for COP and HUF, where ISO says 2
    assert.equal(minorDigits(cur), digits, cur)
    const ten = moneyFromMajor(10.5, cur)
    assert.equal(ten.minor, digits ? 1050 : 11, cur)
    assert.equal(majorOf(money(1000, cur)), digits ? 10 : 1000, cur)
    assert.equal((mapMoney(cur)('10.50', {}) as typeof ten).minor, ten.minor, `${cur} through the mapping helper`)
  }
  assert.equal(money(1000, 'CLP').display, 'CLP 1,000')
  assert.equal(money(-123456, 'CLP').display, '-CLP 123,456')
  assert.equal(money(1000, 'COP').display, 'COP 10.00')
  assert.equal(money(123456, 'GBP').display, '£1,234.56')
  assert.equal(money(-5, 'USD').display, '-$0.05')
  assert.throws(() => money(100, 'XYZ'), /XYZ/)
  assert.throws(() => moneyFromMajor(1, 'ZZZ'), /ZZZ/)
})

test("the assistant channel's stake ceilings are in the account currency's major units, whatever its minor unit", async () => {
  const allowance = { enabled: true, paused: false, perBet: money(10_000_000, 'CLP'), perDay: money(10_000_000, 'CLP'), remainingToday: money(10_000_000, 'CLP'), usedToday: money(0, 'CLP'), inPlay: true, betTypes: ['single'] }
  const p = { account: { getAssistantAllowance: async () => allowance } } as unknown as Providers
  const slip = (minor: number) => ({ stake: money(minor, 'CLP'), inPlay: false, betType: 'single' as const })
  const caller = owner('cl')
  // ASSISTANT_MAX_STAKE (1000) and ASSISTANT_DAILY_STAKE (2500) are pesos here, not hundredths of one.
  assert.equal((await assertAllowance(caller, slip(1000), p)).maxStake.display, 'CLP 1,000')
  await assert.rejects(assertAllowance(caller, slip(1001), p), /most per slip is CLP 1,000\./)
  allowance.usedToday = money(2000, 'CLP')
  await assert.rejects(assertAllowance(caller, slip(501), p), /most per day is CLP 2,500\./)
})

test('a Chilean peso account end to end: the slip ceiling is in pesos, and an edit prices its value in pesos', async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ CL: { view_account: 'yes', place_pre_match: 'yes', place_in_play: 'yes', cash_out: 'yes', promotions: 'yes' } })
  try {
    const { front } = controlled()
    const stakes: number[] = []
    front.priceSlip = async (_c, req) => {
      stakes.push(req.stake)
      return {}
    }
    await customer('cl1', 'CL', { enabled: true, perBetMinor: 1_000_000, perDayMinor: 1_000_000 })
    const c = await connect({ token: tokenFor('cl1') })
    const over = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 1500 })
    assert.equal(over.isError, true)
    assert.match(over.content[0].text, /most per slip is CLP 1,000\./)

    const bet = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 500)
    assert.equal(bet.stake.display, 'CLP 500')
    const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
    assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
    const value = (await loadEditRequestFor(edit.structuredContent!.approveUrl)).offerAmount
    assert.equal(value.currency, 'CLP')
    assert.equal(stakes.at(-1), value.minor, `the edit was priced at ${stakes.at(-1)} pesos; its value is ${value.display}`)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

// ── An odds-feed outage while an approval re-checks ──────────────────────────────────────────

/** The odds feed down while `fn` runs: every selection lookup fails as the dev feed's does. */
async function feedDown<T>(fn: () => Promise<T>): Promise<T> {
  ;(odds as { resolveSelections: unknown }).resolveSelections = async () => {
    throw new Bet365Error('UPSTREAM_UNAVAILABLE', 'The odds feed did not answer (timeout).')
  }
  try {
    return await fn()
  } finally {
    delete (odds as { resolveSelections?: unknown }).resolveSelections
  }
}

test("an odds-feed outage while an approval re-checks a bet's legs leaves it waiting: nothing placed, told to try again, approvable once the feed is back", async () => {
  await customer('o1')
  const c = await connect({ token: tokenFor('o1') })
  const { q, p } = await quoteAndRequest(c, ['E1|prop:nix:td|over'], 5)
  const url = p.structuredContent!.approveUrl
  const page = await feedDown(() => approveOnPage('o1', url))
  assert.match(page.text, /odds feed did not answer.*Nothing was placed or changed\. Ask your assistant to try again/, page.text)
  assert.doesNotMatch(page.text, /couldn't confirm what happened|Already answered/)
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 0)
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'pending_approval', status.content[0].text)
  assert.match(status.content[0].text, /Waiting for the customer.*last attempt didn't go through: The odds feed did not answer/)
  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.match((await approveOnPage('o1', again.structuredContent!.approveUrl)).text, /Bet placed/)
})

test('an odds-feed outage while an approval checks an edit or a cash out leaves it waiting, told nothing was changed and to try again', async () => {
  await customer('o2')
  const c = await connect({ token: tokenFor('o2') })
  const parlay = await placed(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 10)
  const edit = await call(c, 'edit_bet', { betId: parlay.betId, removeSelectionIds: ['E3|ml|home'] })
  const single = await placed(c, ['E2|ml|home'], 5)
  odds.prices['E2|ml|home'] = 2.5
  const offer = (await call(c, 'get_cash_out_offer', { betId: single.betId })).structuredContent!.offer
  const cashOut = await call(c, 'cash_out', { betId: single.betId, offerId: offer.offerId })
  for (const [what, url] of [['edit', edit.structuredContent!.approveUrl], ['cash out', cashOut.structuredContent!.approveUrl]] as const) {
    const page = await feedDown(() => approveOnPage('o2', url))
    assert.match(page.text, /odds feed did not answer.*Nothing was placed or changed\. Ask your assistant to try again/, `${what}: ${page.text}`)
  }
  assert.equal((await loadEditRequestFor(edit.structuredContent!.approveUrl)).status, 'pending_approval')
  assert.equal((await requestOf(cashOut.structuredContent!.approveUrl)).status, 'pending_approval')
  const statuses = (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.map((b: { status: string }) => b.status)
  assert.deepEqual(statuses, ['open', 'open'], 'nothing was edited or cashed out')

  const editAgain = await call(c, 'edit_bet', { betId: parlay.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.match((await approveOnPage('o2', editAgain.structuredContent!.approveUrl)).text, /Bet edited/)
  const cashAgain = await call(c, 'cash_out', { betId: single.betId, offerId: offer.offerId })
  assert.match((await approveOnPage('o2', cashAgain.structuredContent!.approveUrl)).text, /Cashed out/)
})
