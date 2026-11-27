// Edit Bet: take legs out of an open bet. bet365 does this as one operation
// (BettingProvider.editBet): the bet is closed at its cash-out value and that whole value is staked
// on the legs that remain, at today's prices. The server never does it in two steps itself, because
// a cash out that succeeds followed by a re-stake that fails would leave the customer with neither.
// Approved on bet365 like any bet, and held to the same limits as one.
import { Bet365Error, isBet365Error } from '../canonical/errors'
import { majorOf, money } from '../canonical/price'
import type { Bet, BetType, Money, QuotedLeg } from '../canonical/schemas'
import { config, getProviders } from '../config'
import { getStore, withLock } from '../store'
import type { Caller, Providers, ResolvedSelection } from '../providers/types'
import { APPROVAL_CLAIM_SECONDS, assertAllowance, audit, beforeSending, bookkeeping, outcomeOf, priceOneBet, withheldOf, type Withheld } from './quote'
import { availabilityFor } from '../tools/define'

/** Said whenever an edit reached bet365 and its answer was lost, until bet365 says whether it was made. */
export const EDIT_UNRESOLVED = "bet365 hasn't confirmed whether this edit was made: it was approved and sent to bet365, and the answer was lost. Check My Bets in bet365 before asking again."

export interface EditRequest {
  id: string
  userId: string
  betId: string
  reference: string
  removeSelectionIds: string[]
  keptLegs: QuotedLeg[]
  /** The full cash-out value the customer saw: the stake carried to the edited bet. */
  offerAmount: Money
  expectedReturn: Money
  expiresAt: string
  status: 'pending_approval' | 'edited' | 'declined' | 'expired' | 'failed'
  /** Set just before bet365 is asked to edit. From then on the edit may exist even if we never heard back. */
  attempted?: boolean
  result?: Bet
  error?: string
  /** `error` for a connection without the scope that shows its figures (`withheldOf`). */
  withheld?: Withheld | null
}

const ekey = (id: string) => `edit-req:${id}`
export const loadEditRequest = (id: string) => getStore().get<EditRequest>(ekey(id))
export const saveEditRequest = (r: EditRequest) => getStore().set(ekey(r.id), r, 86400)
export const newEditId = () => `E${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`

export const editSupported = (p: Providers) => typeof p.betting.editBet === 'function'
const NOT_SUPPORTED = 'Edit Bet is not available from the connected betting service. The customer can edit the bet in bet365.'

/**
 * The kept legs as they are now: an edit re-stakes at today's prices, whichever way they moved.
 * A suspended selection, a closed market, a finished event, a game that has kicked off by the
 * clock while the feed still says pre-match, or a moved line stops the edit.
 */
async function currentLegs(kept: QuotedLeg[], p: Providers): Promise<{ legs: QuotedLeg[]; resolved: ResolvedSelection[] }> {
  const current = await p.odds.resolveSelections(kept.map((l) => l.selectionId))
  const resolved: ResolvedSelection[] = []
  const legs = kept.map((l) => {
    const c = current.get(l.selectionId)
    if (!c || c.selection.status !== 'open' || c.market.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
    if (c.event.status !== 'pre_match' && c.event.status !== 'in_play') throw new Bet365Error('SELECTION_SUSPENDED', `${l.eventName} is ${c.event.status.replace(/_/g, ' ')}.`)
    // The clock as well as the feed, as at placement: a status that lags must not pass a started game as pre-match.
    const startsAt = Date.parse(c.event.startsAt ?? l.startsAt ?? '')
    if (c.event.status === 'pre_match' && Number.isFinite(startsAt) && startsAt <= Date.now())
      throw new Bet365Error('SELECTION_SUSPENDED', `${l.eventName} was due to start by now, so this bet can't be edited until bet365 shows it in play.`)
    // A line that has gone is a line that moved.
    if (l.line !== undefined && c.selection.line !== l.line)
      throw new Bet365Error('SELECTION_SUSPENDED', `The line on ${l.label} has moved, so this bet can't be edited here. The customer can edit it in bet365.`)
    resolved.push(c)
    return { ...l, price: c.selection.price, inPlay: c.event.status === 'in_play' }
  })
  return { legs, resolved }
}

/**
 * The kind of slip the kept legs make, as a new slip of them would be: one leg a single, legs from
 * different events a parlay, legs all from one event a same game parlay. Several legs from one event
 * alongside others is none of these.
 */
function keptAs(legs: QuotedLeg[]): BetType {
  const events = new Set(legs.map((l) => l.eventId)).size
  if (legs.length === 1) return 'single'
  if (events === legs.length) return 'parlay'
  if (events === 1) return 'same_game_parlay'
  throw new Bet365Error('NOT_PRICED_BY_PROVIDER', "The legs kept include two or more from one game alongside others, which only bet365's own app can price, so this bet can't be edited here. The customer can edit it in bet365.")
}

/**
 * Everything that must hold before an edit re-stakes a bet's value: the same checks as a new bet
 * of that size and kind. Run when the edit is requested (so the customer isn't sent to approve
 * something that will be refused) and again at approval. Returns the kept legs at today's prices;
 * what they return on `value`, priced the way a new slip of their kind is (a same game parlay by
 * bet365's pricer, never the product of its legs), which is the return the customer is shown and
 * bet365 is held to (`minReturn`); and the most the edit may stake (`maxValue`) for bet365 to hold
 * the value to as it edits. Legs that can't be priced that way stop the edit, with the reason.
 */
export async function checkEdit(caller: Caller, kept: QuotedLeg[], value: Money, p: Providers) {
  if (!editSupported(p)) throw new Bet365Error('BET_TYPE_NOT_SUPPORTED', NOT_SUPPORTED)
  const { legs, resolved } = await currentLegs(kept, p)
  const betType = keptAs(legs)
  const inPlay = legs.some((l) => l.inPlay)
  const availability = await availabilityFor(caller, p)
  if (!availability.can.cash_out || !availability.can[inPlay ? 'place_in_play' : 'place_pre_match'])
    throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' ') || undefined, { appLink: availability.appLink })
  await p.saferGambling.assertCanBet(caller, value)
  // The same money staked again: the per-slip ceilings and the rules apply, the day's budget doesn't.
  const { maxStake } = await assertAllowance(caller, { stake: value, inPlay, betType, newMoney: false }, p)
  // The value can rise before bet365 restakes it, so the ceiling it is given also keeps the
  // restake inside what is left of the customer's own wager limits.
  const left = (await p.saferGambling.getStatus(caller)).limits.flatMap((l) => (l.type === 'wager' && l.remaining ? [l.remaining.minor] : []))
  const maxValue = money(Math.min(maxStake.minor, ...left), value.currency)
  let expectedReturn: Money
  try {
    expectedReturn = (await priceOneBet(caller, { betType, legs: legs.map((l) => ({ selectionId: l.selectionId })), stake: majorOf(value) }, resolved, value, p)).potentialReturn
  } catch (e) {
    if (isBet365Error(e) && e.code === 'NOT_PRICED_BY_PROVIDER') throw new Bet365Error('NOT_PRICED_BY_PROVIDER', `The legs kept can't be priced here, so this bet can't be edited here: ${e.message} The customer can edit it in bet365.`)
    throw e
  }
  return { legs, inPlay, availability, maxStake, maxValue, expectedReturn }
}

const editKey = (req: EditRequest) => `edit:${req.id}`

/** An edit whose answer may have been lost: ask bet365 whether the edited bet exists. */
export async function recoverEdit(req: EditRequest, caller: Caller, p: Providers = getProviders()): Promise<Bet | null> {
  if (req.result) return req.result
  if (!req.attempted) return null
  const found = await p.betting.findByIdempotencyKey(caller, editKey(req)).catch(() => null)
  if (found) await bookkeeping('record a recovered edit', () => saveEditRequest({ ...req, status: 'edited', result: found }))
  return found
}

export async function executeEdit(req: EditRequest, caller: Caller): Promise<Bet> {
  const p = getProviders()
  // An earlier approval may have reached bet365 without our hearing back: look before anything else,
  // because every check below would now fail against a bet that has already been edited.
  const recovered = await recoverEdit(req, caller, p)
  if (recovered) return recovered
  // First decision wins, as for a bet (`claimQuote`): an approval holds `approve <request id>` only
  // as long as a request runs, so one killed part way lets go by itself. The decision is made from
  // the request as it is now: another approval may have finished it since this one read it.
  const claim = `edit-claim:${req.id}`
  const held = `approve ${crypto.randomUUID()}`
  const won = await getStore().setIfAbsent(claim, held, APPROVAL_CLAIM_SECONDS)
  req = (await loadEditRequest(req.id)) ?? req
  if (req.result) return req.result
  if (req.status !== 'pending_approval') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `This edit is ${req.status.replace(/_/g, ' ')}.`)
  if (Date.parse(req.expiresAt) < Date.now()) {
    // One that may have reached bet365 is never called expired: only bet365's answer settles it.
    if (req.attempted) throw new Bet365Error('UPSTREAM_UNAVAILABLE', EDIT_UNRESOLVED)
    // Only the approval holding the decision records the expiry, and keeps it decided.
    if (won) {
      await saveEditRequest({ ...req, status: 'expired' })
      await getStore().set(claim, 'expired', 86400)
    }
    throw new Bet365Error('QUOTE_EXPIRED', 'The edit expired. Ask for it again.')
  }
  // One that reached bet365 and was never answered is repeated now, as a cash out is, with the
  // same key: this request takes the claim over.
  if (!won) {
    if (!req.attempted) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already decided.')
    await getStore().set(claim, held, APPROVAL_CLAIM_SECONDS)
  }
  let bet: Bet
  try {
    bet = await withLock(`place:${caller.userId}`, async () => {
      let maxValue: Money
      try {
        const offer = await p.betting.getCashOutOffer(caller, req.betId)
        if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'Cash out is suspended, so the bet can’t be edited right now.')
        if (offer.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The bet's value dropped to ${offer.amount.display} (you approved ${req.offerAmount.display}). Ask again.`)
        const checked = await checkEdit(caller, req.keptLegs, offer.amount, p)
        if (config.accountProvider === 'internal' && !checked.availability.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
        maxValue = checked.maxValue
      } catch (e) {
        // An earlier approval reached bet365 and the lookup hasn't found the edit, which may still be
        // in flight. A check that fails now (on a bet that edit has already closed, say) is about this
        // try only: it must not settle the request as failed. It stays unresolved until bet365 says.
        if (req.attempted) throw new Bet365Error('UPSTREAM_UNAVAILABLE', `${isBet365Error(e) ? `${e.message} ` : ''}${EDIT_UNRESOLVED}`)
        throw beforeSending(e)
      }
      // Written before bet365 is asked: if this can't be recorded, nothing is edited. Only the
      // approval holding the claim goes on: one that ran past it may find the edit declined since.
      if ((await getStore().get<string>(claim)) !== held) throw new Bet365Error('DUPLICATE_REQUEST', 'This approval took too long and another request has this edit now, so nothing was changed by this one.')
      await saveEditRequest({ ...req, attempted: true })
      try {
        // bet365 values the bet and prices the kept legs again as it edits, so what the customer
        // approved goes with the call: the value, the kept legs' prices and lines, the return they
        // were shown, and no more than the assistant and the customer's own limits allow.
        return await p.betting.editBet!(caller, { betId: req.betId, removeSelectionIds: req.removeSelectionIds, keptLegs: req.keptLegs, minValue: req.offerAmount, minReturn: req.expectedReturn, maxValue, idempotencyKey: editKey(req) })
      } catch (e) {
        const found = await p.betting.findByIdempotencyKey(caller, editKey(req)).catch(() => null)
        if (!found) throw e
        return found
      }
    })
  } catch (e) {
    // Only the approval still holding the claim settles the request.
    if ((await getStore().get<string>(claim).catch(() => null)) !== held) throw e
    await bookkeeping('record a failed edit', async () => {
      // A definite refusal finishes the request. Otherwise it stays open: approving it again looks
      // for the edited bet first, then repeats the same call with the same idempotency key.
      const { final } = outcomeOf(e)
      const latest = (await loadEditRequest(req.id)) ?? req
      if (final) {
        await saveEditRequest({ ...latest, status: 'failed', error: (e as Error).message, withheld: withheldOf(e) })
        await getStore().set(claim, 'failed', 86400)
      } else await getStore().delIfEquals(claim, held)
      await audit(caller, 'bet_edit_failed', { requestId: req.id, betId: req.betId, final })
    })
    throw e
  }
  // The edit happened from here on. Nothing below may turn that into "nothing was changed".
  await bookkeeping('record an edited bet', () => saveEditRequest({ ...req, attempted: true, status: 'edited', result: bet }))
  await audit(caller, 'bet_edited', { requestId: req.id, from: req.betId, to: bet.betId, removed: req.removeSelectionIds, stake: bet.stake })
  return bet
}
