// The sandbox's Edit Bet prices the legs it keeps as the slip they make, as the server does when it
// shows the customer the return (`minReturn`): legs all from one game are a same game parlay, priced
// by the odds service's correlation pricer, never the product of the legs.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { money, parlayDecimal, parlayReturn, price, returnFor } from '../src/canonical/price'
import type { Quote } from '../src/canonical/schemas'
import type { Caller, ResolvedSelection } from '../src/providers/types'
import { approveLink, call, connect, customer, getStore, link, odds, providers, quoteAndRequest, reset, tokenFor } from './helpers'

const realResolve = odds.resolveSelections.bind(odds)
beforeEach(() => {
  reset()
  odds.resolveSelections = realResolve
  delete (odds as any).priceSameGameParlay
})

const SGP = ['E1|ml|home', 'E1|total|over', 'E1|prop:nix:td|over']
const KEPT = ['E1|ml|home', 'E1|total|over']
const caller = (userId: string): Caller => ({ userId, scopes: [] })
/** bet365's correlation pricer, for the test: 80% of the product of the legs. */
const pricer = (legs: ResolvedSelection[]) => price(parlayDecimal(legs.map((l) => l.selection.price)) * 0.8)
const withPricer = () => ((odds as any).priceSameGameParlay = async (legs: ResolvedSelection[]) => pricer(legs))

async function sgpBet(id: string) {
  withPricer()
  await customer(id)
  const c = await connect({ token: tokenFor(id) })
  const q = await call(c, 'quote_bet_slip', { betType: 'same_game_parlay', legs: SGP.map((selectionId) => ({ selectionId })), stake: 10 })
  assert.equal(q.isError, undefined, q.content[0].text)
  const quote = (await getStore().get<{ quote: Quote }>(`quote:${q.structuredContent!.quote.quoteId}`))!.quote
  const bet = await providers.betting.placeBet(caller(id), { quote, legs: quote.legs, idempotencyKey: `place-${id}`, channel: 'assistant:test' })
  const offer = await providers.betting.getCashOutOffer(caller(id), bet.betId)
  const input = { betId: bet.betId, removeSelectionIds: ['E1|prop:nix:td|over'], keptLegs: bet.legs.filter((l) => KEPT.includes(l.selectionId)), minValue: offer.amount!, minReturn: money(0, offer.amount!.currency), maxValue: money(1_000_000, offer.amount!.currency), idempotencyKey: `edit-${id}` }
  return { c, bet, offer, input }
}

/** The customer's ledger as the store has it: every bet, the statement and the balance. */
async function ledger(id: string) {
  return { bets: await providers.betting.listBets(caller(id), { status: 'all', limit: 50 }), tx: await getStore().list(`tx:${id}`, 100), account: await getStore().get(`acct:${id}`) }
}

test('kept legs from one game are edited into a same game parlay at the pricer’s price, not the product of the legs', async () => {
  const { bet, offer, input } = await sgpBet('se1')
  const kept = [price(1.16), price(1.87)]
  const sgpPrice = price(parlayDecimal(kept) * 0.8)
  const shown = returnFor(offer.amount!, sgpPrice)
  // Held to the return the customer was shown: the pricer's figure is enough, and a penny more is refused.
  await assert.rejects(providers.betting.editBet!(caller('se1'), { ...input, minReturn: money(shown.minor + 1, shown.currency) }), /would now return .* less than/)
  const edited = await providers.betting.editBet!(caller('se1'), { ...input, minReturn: shown })
  assert.equal(edited.betType, 'same_game_parlay')
  assert.equal(edited.price!.decimal, sgpPrice.decimal)
  assert.equal(edited.potentialReturn.minor, shown.minor)
  assert.notEqual(edited.potentialReturn.minor, parlayReturn(offer.amount!, kept).minor, 'not the product of the legs')
  assert.deepEqual(edited.legs.map((l) => l.selectionId), KEPT)
  // The old bet closed at its value and the new one recorded in the same commit.
  const after = await ledger('se1')
  assert.deepEqual(after.bets.map((b) => [b.betId === bet.betId ? 'old' : 'new', b.status, b.betType]).sort(), [['new', 'open', 'same_game_parlay'], ['old', 'cashed_out', 'same_game_parlay']])
  // Valued later from its own price, as a same game parlay is.
  assert.equal((await providers.betting.getCashOutOffer(caller('se1'), edited.betId)).available, true)
})

test('through edit_bet and approval, the edited bet is the same game parlay the customer was shown', async () => {
  withPricer()
  await customer('se2')
  const c = await connect({ token: tokenFor('se2') })
  const { p } = await quoteAndRequest(c, SGP, 10, 'same_game_parlay')
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E1|prop:nix:td|over'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
  const req = (await getStore().get<any>(`edit-req:${link(edit.structuredContent!.approveUrl).id}`))!
  const done = await approveLink(edit.structuredContent!.approveUrl)
  assert.equal(done.bet.betType, 'same_game_parlay')
  assert.equal(done.bet.potentialReturn.minor, req.expectedReturn.minor, 'what the ledger recorded is what the customer approved')
})

test('kept legs from one game with no pricer, a leg not allowed in same game parlays, or a pricer that fails: refused, and nothing changes', async () => {
  const { input } = await sgpBet('se3')
  const before = await ledger('se3')
  delete (odds as any).priceSameGameParlay
  await assert.rejects(providers.betting.editBet!(caller('se3'), input), { code: 'NOT_PRICED_BY_PROVIDER' })
  ;(odds as any).priceSameGameParlay = async () => {
    throw new Error('pricer down')
  }
  await assert.rejects(providers.betting.editBet!(caller('se3'), input), /pricer down/)
  withPricer()
  odds.resolveSelections = async (ids: string[]) => {
    const m = await realResolve(ids)
    for (const v of m.values()) if (v.selection.id === 'E1|total|over') v.market = { ...v.market, sameGameParlayEligible: false }
    return m
  }
  await assert.rejects(providers.betting.editBet!(caller('se3'), input), { code: 'INVALID_COMBINATION' })
  assert.deepEqual(await ledger('se3'), before, 'nothing written')
})

test('kept legs from different games are still a parlay of independent prices; two from one game beside another are refused', async () => {
  const { bet, input } = await sgpBet('se4')
  // The same bet with a leg from another game added, as the ledger would hold one.
  const parlayQuote = await call(await connect({ token: tokenFor('se4') }), 'quote_bet_slip', { betType: 'parlay', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E2|ml|away' }], stake: 10 })
  const e2 = (await getStore().get<{ quote: Quote }>(`quote:${parlayQuote.structuredContent!.quote.quoteId}`))!.quote.legs[1]
  const key = `bet:se4:${bet.betId}`
  const record = (await getStore().get<any>(key))!
  await getStore().set(key, { ...record, legs: [...record.legs, { ...e2, result: 'open' }] })
  const offer = await providers.betting.getCashOutOffer(caller('se4'), bet.betId)
  const mixed = { ...input, minValue: offer.amount!, keptLegs: [...input.keptLegs, e2] }
  await assert.rejects(providers.betting.editBet!(caller('se4'), mixed), { code: 'NOT_PRICED_BY_PROVIDER' })

  // Keep one leg from each game: a parlay, returning the product of its legs.
  const across = { ...mixed, removeSelectionIds: ['E1|total|over', 'E1|prop:nix:td|over'], keptLegs: mixed.keptLegs.filter((l) => l.selectionId !== 'E1|total|over') }
  const edited = await providers.betting.editBet!(caller('se4'), across)
  assert.equal(edited.betType, 'parlay')
  assert.equal(edited.potentialReturn.minor, parlayReturn(offer.amount!, edited.legs.map((l) => l.price)).minor)
})
