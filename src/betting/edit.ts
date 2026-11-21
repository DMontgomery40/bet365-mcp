// Edit Bet: take legs out of an open bet. bet365 does this as one operation
// (BettingProvider.editBet): the bet is closed at its cash-out value and that whole value is staked
// on the legs that remain, at today's prices. The server never does it in two steps itself, because
// a cash out that succeeds followed by a re-stake that fails would leave the customer with neither.
// Approved on bet365 like any bet, and held to the same limits as one.
import { Bet365Error, isBet365Error } from '../canonical/errors'
import { money } from '../canonical/price'
import type { Bet, Money, QuotedLeg } from '../canonical/schemas'
import { getProviders } from '../config'
import { getStore, withLock } from '../store'
import type { Caller, Providers } from '../providers/types'
import { assertAllowance, audit, bookkeeping, outcomeOf } from './quote'
import { availabilityFor } from '../tools/define'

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
async function currentLegs(kept: QuotedLeg[], p: Providers): Promise<QuotedLeg[]> {
  const current = await p.odds.resolveSelections(kept.map((l) => l.selectionId))
  return kept.map((l) => {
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
    return { ...l, price: c.selection.price, inPlay: c.event.status === 'in_play' }
  })
}

/**
 * Everything that must hold before an edit re-stakes a bet's value: the same checks as a new bet
 * of that size. Run when the edit is requested (so the customer isn't sent to approve something
 * that will be refused) and again at approval. Returns the kept legs at today's prices, and the
 * most the edit may stake (`maxValue`) for bet365 to hold the value to as it edits.
 */
export async function checkEdit(caller: Caller, kept: QuotedLeg[], value: Money, p: Providers) {
  if (!editSupported(p)) throw new Bet365Error('BET_TYPE_NOT_SUPPORTED', NOT_SUPPORTED)
  const legs = await currentLegs(kept, p)
  const inPlay = legs.some((l) => l.inPlay)
  const availability = await availabilityFor(caller, p)
  if (!availability.can.cash_out || !availability.can[inPlay ? 'place_in_play' : 'place_pre_match'])
    throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' ') || undefined, { appLink: availability.appLink })
  await p.saferGambling.assertCanBet(caller, value)
  // The same money staked again: the per-slip ceilings and the rules apply, the day's budget doesn't.
  const { maxStake } = await assertAllowance(caller, { stake: value, inPlay, betType: legs.length > 1 ? 'parlay' : 'single', newMoney: false }, p)
  // The value can rise before bet365 restakes it, so the ceiling it is given also keeps the
  // restake inside what is left of the customer's own wager limits.
  const left = (await p.saferGambling.getStatus(caller)).limits.flatMap((l) => (l.type === 'wager' && l.remaining ? [l.remaining.minor] : []))
  const maxValue = money(Math.min(maxStake.minor, ...left), value.currency)
  return { legs, inPlay, availability, maxStake, maxValue }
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
  if (req.status !== 'pending_approval') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `This edit is ${req.status.replace(/_/g, ' ')}.`)
  if (Date.parse(req.expiresAt) < Date.now()) {
    await saveEditRequest({ ...req, status: 'expired' })
    throw new Bet365Error('QUOTE_EXPIRED', 'The edit expired. Ask for it again.')
  }
  const claim = `edit-claim:${req.id}`
  if (!(await getStore().setIfAbsent(claim, 'approve', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already decided.')
  let bet: Bet
  try {
    bet = await withLock(`place:${caller.userId}`, async () => {
      const offer = await p.betting.getCashOutOffer(caller, req.betId)
      if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'Cash out is suspended, so the bet can’t be edited right now.')
      if (offer.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The bet's value dropped to ${offer.amount.display} (you approved ${req.offerAmount.display}). Ask again.`)
      const { availability, maxValue } = await checkEdit(caller, req.keptLegs, offer.amount, p)
      if (!availability.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
      // Written before bet365 is asked: if this can't be recorded, nothing is edited.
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
    await bookkeeping('record a failed edit', async () => {
      // A definite refusal finishes the request. Otherwise it stays open: approving it again looks
      // for the edited bet first, then repeats the same call with the same idempotency key.
      const { final } = outcomeOf(e)
      const latest = (await loadEditRequest(req.id)) ?? req
      if (final) await saveEditRequest({ ...latest, status: 'failed', error: (e as Error).message })
      else await getStore().del(claim)
      await audit(caller, 'bet_edit_failed', { requestId: req.id, betId: req.betId, final })
    })
    throw e
  }
  // The edit happened from here on. Nothing below may turn that into "nothing was changed".
  await bookkeeping('record an edited bet', () => saveEditRequest({ ...req, attempted: true, status: 'edited', result: bet }))
  await audit(caller, 'bet_edited', { requestId: req.id, from: req.betId, to: bet.betId, removed: req.removeSelectionIds, stake: bet.stake })
  return bet
}
