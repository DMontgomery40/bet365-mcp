// The development sandbox (src/providers/sandbox) where it stands in for bet365's ledger: each test
// is a case where the sandbox told the customer something false, or let through what the provider
// contract (src/providers/types.ts) says the ledger refuses as a bet or an edit commits.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { money } from '../src/canonical/price'
import type { Caller, PlaceBetInput } from '../src/providers/types'
import { approveLink, call, connect, customer, odds, providers, quoteAndRequest, reset, sandbox, tokenFor } from './helpers'

const realResolve = odds.resolveSelections.bind(odds)
const events = structuredClone(odds.events)
beforeEach(() => {
  reset()
  odds.resolveSelections = realResolve
  odds.events = structuredClone(events)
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
