// The development sandbox (src/providers/sandbox) where it stands in for bet365's ledger: each test
// is a case where the sandbox told the customer something false, or let through what the provider
// contract (src/providers/types.ts) says the ledger refuses as a bet or an edit commits.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { money, price } from '../src/canonical/price'
import type { Caller, PlaceBetInput } from '../src/providers/types'
import { approveLink, call, connect, customer, getStore, install, odds, providers, quoteAndRequest, reset, sandbox, tokenFor } from './helpers'

const realResolve = odds.resolveSelections.bind(odds)
const events = structuredClone(odds.events)
const prices = { ...odds.prices }
beforeEach(() => {
  reset()
  odds.resolveSelections = realResolve
  odds.events = structuredClone(events)
  odds.prices = { ...prices }
})

const caller = (userId: string): Caller => ({ userId, scopes: [] })
const gbp = (minor: number) => money(minor, 'GBP')

/** Run `land` inside placeBet, after the server's approval checks have passed and before the ledger commits. */
function landDuringPlacement(land: () => Promise<unknown>) {
  const real = providers.betting.placeBet.bind(providers.betting)
  providers.betting.placeBet = async (c: Caller, input: PlaceBetInput) => {
    await land()
    return real(c, input)
  }
}

/** Approve a £5 single and expect it refused with `code`: no bet, no money moved, and the quote not left "unresolved". */
async function refusedAtCommit(id: string, land: () => Promise<unknown>, code: string) {
  await customer(id)
  const c = await connect({ token: tokenFor(id) })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const cash = (await providers.account.getBalance(caller(id))).total.minor
  landDuringPlacement(land)
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), { code })
  assert.deepEqual(await providers.betting.listBets(caller(id), { status: 'all', limit: 10 }), [], 'a bet was placed')
  assert.equal((await providers.account.getBalance(caller(id))).total.minor, cash, 'money moved')
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.notEqual(status.structuredContent?.status, 'unresolved', status.content[0].text)
}

// ── 1. A restriction that lands mid-approval stops the bet ─────────────────────────────────────

test('a time-out that starts while an approval is going through stops the bet', async () => {
  await refusedAtCommit('r1', () => providers.saferGambling.restrict(caller('r1'), { kind: 'time_out', days: 1 }), 'TIMED_OUT')
})

test('a self-exclusion that starts while an approval is going through stops the bet', async () => {
  await refusedAtCommit('r2', () => sandbox.setSandboxSelfExclusion('r2', true), 'SELF_EXCLUDED')
})

test('a wager limit lowered while an approval is going through stops a bet that would go over it', async () => {
  await refusedAtCommit('r3', () => providers.saferGambling.restrict(caller('r3'), { kind: 'limit', type: 'wager', period: 'day', amount: gbp(100) }), 'LIMIT_REACHED')
})

test('assistant betting paused, or its allowance lowered, while an approval is going through stops the bet', async () => {
  await refusedAtCommit('r4', () => providers.account.tightenAssistantAllowance(caller('r4'), { paused: true }), 'ASSISTANT_STAKE_CAP')
  reset()
  await refusedAtCommit('r5', () => providers.account.tightenAssistantAllowance(caller('r5'), { perBet: gbp(100) }), 'ASSISTANT_STAKE_CAP')
})

test('a time-out or self-exclusion that starts before an edit commits stops the edit, and the bet stays as it was', async () => {
  for (const [id, land, code] of [
    ['r6', () => providers.saferGambling.restrict(caller('r6'), { kind: 'time_out', days: 1 }), 'TIMED_OUT'],
    ['r7', () => sandbox.setSandboxSelfExclusion('r7', true), 'SELF_EXCLUDED'],
  ] as const) {
    await customer(id)
    const c = await connect({ token: tokenFor(id) })
    const { p } = await quoteAndRequest(c, ['E1|ml|away', 'E2|ml|home'], 5)
    const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
    const offer = await providers.betting.getCashOutOffer(caller(id), bet.betId)
    await land()
    const input = { betId: bet.betId, removeSelectionIds: ['E2|ml|home'], keptLegs: bet.legs.filter((l) => l.selectionId === 'E1|ml|away'), minValue: offer.amount!, minReturn: gbp(0), maxValue: gbp(1_000_000), idempotencyKey: `edit-${id}` }
    await assert.rejects(providers.betting.editBet!(caller(id), input), { code })
    assert.equal((await providers.betting.getBet(caller(id), bet.betId))!.status, 'open')
    assert.equal(await providers.betting.findByIdempotencyKey(caller(id), input.idempotencyKey), null)
  }
})

// ── 2. Edit Bet never re-stakes a leg in another phase from the one approved ────────────────────

test('an edit approved on a pre-match leg is refused once that event has started, finished, or passed its start time', async () => {
  const later = (eventId: string, change: object) => Object.assign(odds.events.find((e) => e.id === eventId)!, change)
  const past = new Date(Date.now() - 60_000).toISOString()
  for (const [id, change, code] of [
    ['p1', { status: 'in_play', startsAt: past }, 'QUOTE_EXPIRED'],
    ['p2', { status: 'finished', startsAt: past }, 'SELECTION_SUSPENDED'],
    ['p3', { startsAt: past }, 'QUOTE_EXPIRED'],
  ] as const) {
    odds.events = structuredClone(events)
    await customer(id)
    const c = await connect({ token: tokenFor(id) })
    const { p } = await quoteAndRequest(c, ['E1|ml|away', 'E2|ml|home'], 5)
    const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
    const offer = await providers.betting.getCashOutOffer(caller(id), bet.betId)
    const keptLegs = bet.legs.filter((l) => l.selectionId === 'E1|ml|away')
    assert.equal(keptLegs[0].inPlay, false)
    later('E1', change)
    const input = { betId: bet.betId, removeSelectionIds: ['E2|ml|home'], keptLegs, minValue: offer.amount!, minReturn: gbp(0), maxValue: gbp(1_000_000), idempotencyKey: `edit-${id}` }
    await assert.rejects(providers.betting.editBet!(caller(id), input), { code }, `E1 ${JSON.stringify(change)}`)
    assert.equal((await providers.betting.getBet(caller(id), bet.betId))!.status, 'open')
  }
})

test('an edit approved on a leg already in play goes ahead in play', async () => {
  await customer('p4')
  const c = await connect({ token: tokenFor('p4') })
  const { p } = await quoteAndRequest(c, ['E1|ml|away', 'E2|ml|home'], 5)
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
  Object.assign(odds.events.find((e) => e.id === 'E1')!, { status: 'in_play', startsAt: new Date(Date.now() - 60_000).toISOString() })
  const offer = await providers.betting.getCashOutOffer(caller('p4'), bet.betId)
  const keptLegs = bet.legs.filter((l) => l.selectionId === 'E1|ml|away').map((l) => ({ ...l, inPlay: true }))
  const edited = await providers.betting.editBet!(caller('p4'), { betId: bet.betId, removeSelectionIds: ['E2|ml|home'], keptLegs, minValue: offer.amount!, minReturn: gbp(0), maxValue: gbp(1_000_000), idempotencyKey: 'edit-p4' })
  assert.equal(edited.legs[0].inPlay, true)
})

// ── 3. The bet records the return the customer approved ────────────────────────────────────────

/** bet365's bet slip service, for the test: it prices a £10 single on the Broncos (1.16 on the feed) at 2.20, returning £22. */
const slipService = () => ((providers.betting as any).priceSlip = async () => ({ combinedPrice: price(2.2), potentialReturn: gbp(2_200) }))

test('a bet placed as quoted records the price and return the customer approved, though the slip service priced it apart from its legs', async () => {
  slipService()
  await customer('q1')
  const c = await connect({ token: tokenFor('q1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  assert.equal(q.potentialReturn.minor, 2_200)
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
  assert.equal(bet.potentialReturn.minor, 2_200)
  assert.equal(bet.price!.decimal, 2.2)
})

test('a longer price that would return less than the approved return is refused, not placed for less', async () => {
  slipService()
  await customer('q2')
  const c = await connect({ token: tokenFor('q2') })
  const quoted = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })
  const p = await call(c, 'place_bet', { quoteId: quoted.structuredContent!.quote.quoteId, priceChange: 'accept_better' })
  odds.prices['E1|ml|home'] = 1.2
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), { code: 'PRICE_CHANGED' })
  assert.deepEqual(await providers.betting.listBets(caller('q2'), { status: 'all', limit: 10 }), [])
})

// ── 4. A receipt offers cash out only where an offer can be had ─────────────────────────────────

test('a slip of several singles says no cash out on its receipt, as its offer does', async () => {
  await customer('c1')
  const c = await connect({ token: tokenFor('c1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away', 'E2|ml|home'], 5, 'single')
  assert.equal(q.betCount, 2)
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
  const offer = await providers.betting.getCashOutOffer(caller('c1'), bet.betId)
  assert.equal(offer.available, false)
  assert.equal(bet.cashOut?.available, offer.available, 'the receipt offers a cash out the provider refuses')
})

// ── 5. A loss limit the sandbox confirms is a loss limit it keeps ───────────────────────────────

test('a daily loss limit counts stakes less returns in the day, reports what is left, and stops a stake that could go over it', async () => {
  await customer('l1')
  const c = caller('l1')
  await providers.saferGambling.restrict(c, { kind: 'limit', type: 'loss', period: 'day', amount: gbp(1_500) })
  const assistant = await connect({ token: tokenFor('l1') })
  const { p } = await quoteAndRequest(assistant, ['E1|ml|away'], 10)
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
  const offer = await providers.betting.getCashOutOffer(c, bet.betId)
  await providers.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: 'l1-cash-out' })
  const lost = 1_000 - offer.amount!.minor
  assert.ok(lost > 0, 'cashed out for less than the stake')
  const limit = (await providers.saferGambling.getStatus(c)).limits.find((l) => l.type === 'loss')!
  assert.deepEqual([limit.used?.minor, limit.remaining?.minor], [lost, 1_500 - lost])
  await assert.rejects(providers.saferGambling.assertCanBet(c, gbp(1_500 - lost + 1)), { code: 'LIMIT_REACHED', message: /daily loss limit/ })
  await providers.saferGambling.assertCanBet(c, gbp(1_500 - lost))
})

// ── 6. The synthetic season counts towards the customer's own wager limits ──────────────────────

test("a new monthly wager limit counts the month's stakes the statement shows, synthetic season included, but the assistant allowance does not", async () => {
  await customer('w1', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, { history: true })
  const c = caller('w1')
  const staked = (await providers.account.getActivitySummary(c, 'month')).staked.minor
  assert.ok(staked > 0, 'the synthetic season has stakes in the last month')
  const limit = (await providers.saferGambling.restrict(c, { kind: 'limit', type: 'wager', period: 'month', amount: gbp(2_000) })).limits.find((l) => l.type === 'wager')!
  assert.equal(limit.used?.minor, staked)
  assert.equal(limit.remaining?.minor, Math.max(0, 2_000 - staked))
  assert.equal((await providers.account.getAssistantAllowance(c)).usedToday.minor, 0)
})

// ── 7. A boost is applied only as offered ───────────────────────────────────────────────────────

const inPlay = (eventId: string) => Object.assign(odds.events.find((e) => e.id === eventId)!, { status: 'in_play', startsAt: new Date(Date.now() - 60_000).toISOString() })
async function quoteWith(id: string, args: Record<string, unknown>) {
  const r = await call(await connect({ token: tokenFor(id) }), 'quote_bet_slip', args)
  return r.isError ? r.content[0].text : 'quoted'
}

test('a Bet Boost applies only to the selection listBoosts offers, and only before its event starts', async () => {
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  await customer('b1')
  const offered = await providers.promotions.listBoosts!(caller('b1'), { eventId: 'E1' })
  assert.deepEqual(offered.map((b) => b.id), ['BOOST-E1|ml|home'])
  const single = (selectionId: string) => ({ betType: 'single', legs: [{ selectionId }], stake: 10, boostId: `BOOST-${selectionId}` })
  assert.equal(await quoteWith('b1', single('E1|ml|home')), 'quoted')
  assert.match(await quoteWith('b1', single('E1|ml|away')), /^PROMOTION_NOT_ELIGIBLE/)
  inPlay('E1')
  assert.match(await quoteWith('b1', single('E1|ml|home')), /^PROMOTION_NOT_ELIGIBLE/)
})

test('Parlay Boost, for pre-match parlays, is refused on a parlay with an in-play leg', async () => {
  await customer('b2')
  const parlay = { betType: 'parlay', legs: [{ selectionId: 'E1|ml|away' }, { selectionId: 'E2|ml|home' }], stake: 10, boostId: 'PROMO-PARLAY-BOOST' }
  assert.equal(await quoteWith('b2', parlay), 'quoted')
  inPlay('E1')
  assert.match(await quoteWith('b2', parlay), /^PROMOTION_NOT_ELIGIBLE/)
})

// ── 8. Totals over a statement the sandbox has cut short say so ─────────────────────────────────

test('an activity summary over a period reaching past the 1,000 statement lines the sandbox keeps is refused, not added up short', async () => {
  await customer('h1')
  const c = caller('h1')
  const line = (n: number) => ({ id: `T${n}`, type: 'bet', amount: gbp(-100), at: new Date(Date.now() - 3_600e3 + n).toISOString(), description: 'single' })
  for (let n = 0; n < 998; n++) await getStore().push('tx:h1', line(n), 1000)
  // 998 bets and the opening deposit: under the cap, so everything is still there.
  assert.equal((await providers.account.getActivitySummary(c, 'day')).deposits.minor, 50_000)
  for (let n = 998; n < 1000; n++) await getStore().push('tx:h1', line(n), 1000)
  // The opening deposit has dropped off the statement: the day's totals would leave it out.
  await assert.rejects(providers.account.getActivitySummary(c, 'day'), { code: 'RESULT_TOO_LARGE' })
})

test('a loss limit over a statement too long to add up leaves the account readable, gives no figures, and stops betting', async () => {
  await customer('h2')
  const c = caller('h2')
  await providers.saferGambling.restrict(c, { kind: 'limit', type: 'loss', period: 'week', amount: gbp(100_000) })
  for (let n = 0; n < 1000; n++) await getStore().push('tx:h2', { id: `T${n}`, type: 'bet', amount: gbp(-1), at: new Date(Date.now() - 3_600e3 + n).toISOString(), description: 'single' }, 1000)
  assert.equal((await providers.account.getAccount(c)).status, 'active')
  const limit = (await providers.saferGambling.getStatus(c)).limits.find((l) => l.type === 'loss')!
  assert.deepEqual([limit.used, limit.remaining], [undefined, undefined])
  await assert.rejects(providers.saferGambling.assertCanBet(c, gbp(100)), { code: 'LIMIT_REACHED', message: /weekly loss limit can't be checked/ })
})
