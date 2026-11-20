// Edit Bet: take legs out of an open bet. bet365 does this natively (BettingProvider.editBet).
// Without it the server does what Edit Bet does: cash the bet out at its current value and stake
// that whole value on the remaining legs, at today's prices. Approved on bet365 like any bet.
import { Bet365Error } from '../canonical/errors.js'
import { parlayPrice, returnFor } from '../canonical/price.js'
import type { Bet, Money, Quote, QuotedLeg } from '../canonical/schemas.js'
import { getProviders } from '../config.js'
import { getStore, withLock } from '../store/index.js'
import type { Caller } from '../providers/types.js'
import { audit } from './quote.js'
import { availabilityFor } from '../tools/define.js'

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
  result?: Bet
  error?: string
}

const ekey = (id: string) => `edit-req:${id}`
export const loadEditRequest = (id: string) => getStore().get<EditRequest>(ekey(id))
export const saveEditRequest = (r: EditRequest) => getStore().set(ekey(r.id), r, 86400)
export const newEditId = () => `E${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`

export async function executeEdit(req: EditRequest, caller: Caller): Promise<Bet> {
  if (req.status !== 'pending_approval') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `This edit is ${req.status.replace(/_/g, ' ')}.`)
  if (Date.parse(req.expiresAt) < Date.now()) {
    await saveEditRequest({ ...req, status: 'expired' })
    throw new Bet365Error('QUOTE_EXPIRED', 'The edit expired. Ask for it again.')
  }
  if (!(await getStore().setIfAbsent(`edit-claim:${req.id}`, 'approve', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already decided.')
  const p = getProviders()
  try {
    const avail = await availabilityFor(caller, p)
    if (!avail.can.place_pre_match && !avail.can.place_in_play) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '))
    if (!avail.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
    const bet = await withLock(`place:${caller.userId}`, async () => {
      if (p.betting.editBet) return p.betting.editBet(caller, { betId: req.betId, removeSelectionIds: req.removeSelectionIds, idempotencyKey: `edit:${req.id}` })
      const offer = await p.betting.getCashOutOffer(caller, req.betId)
      if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'Cash out is suspended, so the bet can’t be edited right now.')
      if (offer.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The bet's value dropped to ${offer.amount.display} (you approved ${req.offerAmount.display}). Ask again.`)
      const current = await p.odds.resolveSelections(req.keptLegs.map((l) => l.selectionId))
      const legs = req.keptLegs.map((l) => {
        const c = current.get(l.selectionId)
        if (!c || c.selection.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
        return { ...l, price: c.selection.price }
      })
      await p.saferGambling.assertCanBet(caller, offer.amount)
      const cashed = await p.betting.cashOut(caller, { betId: req.betId, offerId: offer.offerId, idempotencyKey: `edit-cashout:${req.id}` })
      const stake = cashed.returned!
      const combined = parlayPrice(legs.map((l) => l.price))
      const quote: Quote = {
        quoteId: req.id, status: 'placed', betType: legs.length > 1 ? 'parlay' : 'single', legs, betCount: 1,
        stakePerBet: stake, totalStake: stake, combinedPrice: combined, potentialReturn: returnFor(stake, combined),
        createdAt: new Date().toISOString(), expiresAt: req.expiresAt, warnings: [`Edited from bet ${req.reference}`],
      }
      return p.betting.placeBet(caller, { quote, legs, idempotencyKey: `edit:${req.id}`, channel: 'assistant:edit_bet' })
    })
    await saveEditRequest({ ...req, status: 'edited', result: bet })
    await audit(caller, 'bet_edited', { requestId: req.id, from: req.betId, to: bet.betId, removed: req.removeSelectionIds })
    return bet
  } catch (e) {
    await saveEditRequest({ ...req, status: 'failed', error: (e as Error).message })
    throw e
  }
}
