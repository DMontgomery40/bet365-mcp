// Quoting and placing. A quote pins the exact legs, prices, stake and customer on the server;
// placing only ever takes a quote id, so nothing the model says later can change what is bet.
// Placement happens in one place, `executeQuote`, after the customer has confirmed.
import { Bet365Error, ERROR_CODES, isBet365Error, type ErrorCode } from '../canonical/errors'
import { decimalOf, money, moneyFromMajor, parlayDecimal, parlayPrice, parlayReturn, returnFor, samePrice, shorterThan, showPrice } from '../canonical/price'
import type { Bet, BetType, Money, OddsFormat, Price, Quote, QuoteRequest, QuotedLeg } from '../canonical/schemas'
import { config } from '../config'
import { getStore, withLock } from '../store'
import type { Caller, Providers, ResolvedSelection } from '../providers/types'
import { availabilityFor } from '../tools/define'
import { DEFAULT_ODDS_FORMAT, oddsFormatOf } from '../oddsFormat'

export interface QuoteRecord {
  quote: Quote
  request: QuoteRequest
  userId: string | null
  jurisdiction: string | null
  /** Set when place_bet asks for confirmation. */
  pending?: { idempotencyKey: string; priceChange: 'reject' | 'accept_better'; channel: string; requestedAt: string }
  betId?: string
  /** bet365's last word on that bet (when it was placed, or found by its key): what is said while its receipt can't be read. */
  receipt?: Pick<Bet, 'status' | 'reference'>
  /** Set just before bet365 is asked to place it. From then on the bet may exist even if we never heard back. */
  attempted?: boolean
  approvalId?: string
  declinedAt?: string
  cancelledAt?: string
  /**
   * The last approval that did not go through, so the assistant can say why. `final` means the
   * quote is finished and has to be quoted again; otherwise the same quote can still be approved.
   */
  failure?: { at: string; code: ErrorCode; message: string; final: boolean; withheld?: Withheld | null }
}

/**
 * A refusal at approval can carry figures a connection sees only with a scope: the balance and the
 * assistant allowance with account:read, the customer's limits with safer_gambling:read. `withheld`
 * is its wording for a connection without that scope, the reason without the figure, as the quote
 * path words its warnings (`buildQuote`). The customer's own approval page always gets the figures.
 */
export type Withheld = { scope: string; message: string }
export function withheldOf(e: unknown): Withheld | null {
  if (!isBet365Error(e)) return null
  const w = e.details?.withheld as Withheld | undefined
  if (w) return w
  if (e.code === 'LIMIT_REACHED') return { scope: 'safer_gambling:read', message: ERROR_CODES.LIMIT_REACHED }
  if (e.code === 'INSUFFICIENT_FUNDS') return { scope: 'account:read', message: ERROR_CODES.INSUFFICIENT_FUNDS }
  return null
}
/** A stored refusal as a connection with these scopes may read it. One stored without `withheld` (before it was kept) is worded by its code. */
export function refusalFor(scopes: readonly string[], r: { code?: ErrorCode; message: string; withheld?: Withheld | null }): string {
  const w = r.withheld !== undefined ? r.withheld : r.code === 'ASSISTANT_STAKE_CAP' ? { scope: 'account:read', message: ERROR_CODES.ASSISTANT_STAKE_CAP } : withheldOf(r.code && new Bet365Error(r.code))
  return w && !scopes.includes(w.scope) ? w.message : r.message
}
/** An error thrown to a connection, worded for its scopes (`withheldOf`). */
export function forConnection(e: unknown, scopes: readonly string[]): unknown {
  const w = withheldOf(e)
  return w && !scopes.includes(w.scope) && isBet365Error(e) ? new Bet365Error(e.code, w.message) : e
}

const qkey = (id: string) => `quote:${id}`
const QUOTE_RECORD_TTL = 24 * 3600 // receipts stay findable by quote id for a day

export const loadQuote = (quoteId: string) => getStore().get<QuoteRecord>(qkey(quoteId))
export const saveQuote = (r: QuoteRecord) => getStore().set(qkey(r.quote.quoteId), r, QUOTE_RECORD_TTL)

/**
 * Change a quote record from its latest saved state, under its own lock, so two requests can't
 * write over each other (a cancel and a place_bet, say). `change` sees the record as it is now and
 * returns the new one, or null to leave it as it is. Never call this from inside `change`: the
 * lock is not reentrant.
 */
export async function updateQuote(quoteId: string, change: (rec: QuoteRecord) => QuoteRecord | null | Promise<QuoteRecord | null>): Promise<{ rec: QuoteRecord | null; changed: boolean }> {
  return withLock(qkey(quoteId), async () => {
    const rec = await loadQuote(quoteId)
    const next = rec && (await change(rec))
    if (!next) return { rec, changed: false }
    await saveQuote(next)
    return { rec: next, changed: true }
  })
}

/**
 * Said whenever an approval reached bet365 and its answer was lost, and bet365 has not said since
 * whether the bet exists. Nothing here may then say it wasn't placed: not expiry, not a cancel or a
 * decline, not a check that fails later.
 */
export const UNRESOLVED_BET = "bet365 hasn't confirmed whether this bet was placed: it was approved and sent to bet365, and the answer was lost. Check My Bets in bet365 before betting again."

/**
 * What the customer is told about a bet from its status at bet365 now, in one place for tool
 * results and the approval page. The cards can't import this: `betOutcome` in widgets/main.ts
 * mirrors it, so change the two together.
 */
export function betOutcome(bet: Pick<Bet, 'status' | 'reference'>): { status: 'placed' | 'pending_acceptance' | 'failed'; title: string; text: string } {
  if (bet.status === 'rejected') return { status: 'failed', title: 'Not placed', text: `bet365 did not accept bet ${bet.reference}. Nothing was staked.` }
  if (bet.status === 'pending') return { status: 'pending_acceptance', title: 'Not accepted yet', text: `Bet ${bet.reference} is with bet365 and not accepted yet. It isn't placed until bet365 accepts it.` }
  return { status: 'placed', title: 'Bet placed', text: `Placed: reference ${bet.reference}.` }
}

/**
 * What the customer is told about a quote's bet while bet365 can't give its receipt: its last
 * status from bet365 (`QuoteRecord.receipt`), or, without one, that it isn't confirmed. Never
 * "placed" without a receipt that said so.
 */
export function lastKnownOutcome(rec: QuoteRecord): { status: 'placed' | 'pending_acceptance' | 'failed' | 'unresolved'; title: string; text: string } {
  if (!rec.receipt) return { status: 'unresolved', title: 'Not confirmed', text: `bet365 took this bet [${rec.betId}], but its receipt can't be read right now, so whether bet365 accepted it isn't confirmed. Check My Bets in bet365.` }
  const o = betOutcome(rec.receipt)
  return { ...o, text: `${o.text} (bet365's receipt for it can't be read right now; this is what it last said.)` }
}

/** The bet a quote became, as bet365 has it now. Its receipt unreadable, DUPLICATE_REQUEST with what bet365 last said. */
async function placedBet(caller: Caller, rec: QuoteRecord, p: Providers): Promise<Bet> {
  const bet = await p.betting.getBet(caller, rec.betId!)
  if (!bet) throw new Bet365Error('DUPLICATE_REQUEST', lastKnownOutcome(rec).text)
  return bet
}

/** System bets: the parlay sizes each one is made of (and whether it includes singles). */
export const SYSTEMS: Record<string, { legs: number; sizes: number[] }> = {
  trixie: { legs: 3, sizes: [2, 3] },
  patent: { legs: 3, sizes: [1, 2, 3] },
  yankee: { legs: 4, sizes: [2, 3, 4] },
  'lucky 15': { legs: 4, sizes: [1, 2, 3, 4] },
  'super yankee': { legs: 5, sizes: [2, 3, 4, 5] },
  canadian: { legs: 5, sizes: [2, 3, 4, 5] },
  'lucky 31': { legs: 5, sizes: [1, 2, 3, 4, 5] },
  heinz: { legs: 6, sizes: [2, 3, 4, 5, 6] },
  'lucky 63': { legs: 6, sizes: [1, 2, 3, 4, 5, 6] },
}

/** How many ways to choose k of n: the bets a round robin of that size makes, counted without making them. */
const choose = (n: number, k: number) => {
  let c = 1
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i
  return Math.round(c)
}

function combinations<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]]
  if (items.length < k) return []
  const [first, ...rest] = items
  return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)]
}

const toLeg = (r: ResolvedSelection): QuotedLeg => ({
  selectionId: r.selection.id,
  eventId: r.event.id,
  marketId: r.market.id,
  eventName: r.event.name,
  label: r.selection.label,
  price: r.selection.price,
  inPlay: r.event.status === 'in_play',
  startsAt: r.event.startsAt,
  sport: r.event.sport,
  league: r.event.league.name,
  marketType: r.market.type,
  line: r.selection.line,
})

/**
 * What one bet priced as a whole returns at its price: the stake (a bonus bet's amount, for a bonus
 * bet) at that price, less a bonus bet's stake where it isn't returned. The one calculation for a
 * single, a same game parlay or a teaser, whoever gave the price.
 */
export function wholeReturn(stake: Money, at: Price, bonusBet?: Quote['bonusBet']): Money {
  const gross = returnFor(bonusBet?.amount ?? stake, at)
  return bonusBet && !bonusBet.stakeReturned ? money(gross.minor - bonusBet.amount.minor, gross.currency) : gross
}

/** Why a return from bet365's pricing can't describe this slip, or null when it can. */
function returnProblem(r: Money | undefined, currency: string, totalStake: Money, bonusBet?: Quote['bonusBet']): string | null {
  if (!r || r.currency !== currency || !Number.isInteger(r.minor) || r.minor <= 0) return 'its return'
  if ((!bonusBet || bonusBet.stakeReturned) && r.minor <= totalStake.minor) return `a return of ${r.display} on ${totalStake.display} staked`
  return null
}

const NO_SGP_PRICE = 'bet365 did not return a price for this same game parlay.'

/**
 * One bet on these legs, priced the way a quote prices a slip of its type: a single at its leg's
 * price, a parlay of independent legs from every leg's true price, a same game parlay by bet365's
 * correlation pricer; then bet365's bet slip service over that, where it is wired, with the return
 * worked out from its price when it gives a price and no return. Used again at approval for a same
 * game parlay, and for Edit Bet's kept legs, so the figure the customer approves is the pricer's.
 * Throws NOT_PRICED_BY_PROVIDER when nothing can price it, or what comes back doesn't add up.
 */
export async function priceOneBet(caller: Caller, req: QuoteRequest, rs: ResolvedSelection[], stake: Money, p: Providers, bonusBet?: Quote['bonusBet']): Promise<{ combinedPrice?: Price; potentialReturn: Money }> {
  const prices = rs.map((r) => r.selection.price)
  let combinedPrice: Price | undefined
  let potentialReturn: Money | undefined
  if (req.betType === 'parlay') {
    combinedPrice = parlayPrice(prices)
    const gross = parlayReturn(bonusBet?.amount ?? stake, prices)
    potentialReturn = bonusBet && !bonusBet.stakeReturned ? money(gross.minor - bonusBet.amount.minor, gross.currency) : gross
  } else if (req.betType === 'single' && rs.length === 1) combinedPrice = prices[0]
  else if (req.betType === 'same_game_parlay') {
    if (rs.some((r) => r.market.sameGameParlayEligible === false)) throw new Bet365Error('INVALID_COMBINATION', 'A leg is not available in same game parlays.')
    if (!p.odds.priceSameGameParlay && !p.betting.priceSlip) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Same game parlays are priced by bet365 at bet time; the connected odds service cannot price them.')
    combinedPrice = p.odds.priceSameGameParlay ? await p.odds.priceSameGameParlay(rs) : undefined
  } else throw new Bet365Error('NOT_PRICED_BY_PROVIDER', `A ${req.betType.replace(/_/g, ' ')} on these legs can't be priced here.`)
  let fromSlip = false
  if (p.betting.priceSlip) {
    const priced = await p.betting.priceSlip(caller, req, rs)
    if (priced.betCount !== undefined && priced.betCount !== 1) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', `bet365's price for this slip didn't add up (${priced.betCount} bets on a slip of 1), so it can't be priced. Nothing was placed.`)
    if (priced.combinedPrice !== undefined) combinedPrice = priced.combinedPrice
    if (priced.potentialReturn !== undefined) {
      potentialReturn = priced.potentialReturn
      fromSlip = true
    }
  }
  // A parlay's return is the product of its legs' true prices (its combined price is only for
  // showing); a bet priced as a whole returns its price, whoever gave it.
  if (!fromSlip && combinedPrice && req.betType !== 'parlay') potentialReturn = wholeReturn(stake, combinedPrice, bonusBet)
  if (!potentialReturn) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', NO_SGP_PRICE)
  const why = returnProblem(potentialReturn, stake.currency, bonusBet?.amount ?? stake, bonusBet)
  if (why) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', `bet365's price for this slip didn't add up (${why}), so it can't be priced. Nothing was placed.`)
  return { combinedPrice, potentialReturn }
}

/** Price every combination of the given sizes; returns bet count and total potential return. */
function priceCombos(legs: QuotedLeg[], sizes: number[], stake: Money) {
  let count = 0
  let ret = 0
  for (const k of sizes)
    for (const combo of combinations(legs, k)) {
      count++
      ret += parlayReturn(stake, combo.map((l) => l.price)).minor
    }
  return { count, potentialReturn: money(ret, stake.currency) }
}

export async function buildQuote(caller: Caller | null, req: QuoteRequest, p: Providers): Promise<QuoteRecord> {
  const ids = [...new Set(req.legs.map((l) => l.selectionId))]
  if (ids.length !== req.legs.length) throw new Bet365Error('INVALID_COMBINATION', 'The same selection appears twice.')
  const resolved = await p.odds.resolveSelections(ids)
  const missing = ids.filter((id) => !resolved.has(id))
  if (missing.length) throw new Bet365Error('SELECTION_NOT_FOUND', undefined, { selectionIds: missing })
  const rs = ids.map((id) => resolved.get(id)!)
  const closed = rs.filter((r) => r.selection.status !== 'open' || r.market.status !== 'open')
  if (closed.length) throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${closed.map((r) => r.selection.label).join('; ')}.`)
  if (!p.betting.capabilities.betTypes.includes(req.betType) && !(req.betType === 'same_game_parlay' && p.odds.priceSameGameParlay) && !(req.betType === 'teaser' && p.odds.priceTeaser))
    throw new Bet365Error('BET_TYPE_NOT_SUPPORTED', `${req.betType.replace(/_/g, ' ')} bets are not available through the connected betting service.`)
  if (rs.length > p.betting.capabilities.maxLegs) throw new Bet365Error('INVALID_COMBINATION', `At most ${p.betting.capabilities.maxLegs} legs.`)

  const account = caller ? await p.account.getAccount(caller) : null
  // No prices for accounts that can't bet: a slip is the first step towards a bet.
  if (account?.status === 'self_excluded') throw new Bet365Error('SELF_EXCLUDED')
  if (account?.status === 'timed_out') throw new Bet365Error('TIMED_OUT')
  const currency = account?.currency ?? 'USD'
  let legs = rs.map(toLeg)
  const events = new Set(legs.map((l) => l.eventId))
  const warnings: string[] = []
  const stakePerBet = req.bonusBetId ? null : moneyFromMajor(req.stake, currency)
  const unit = stakePerBet ?? moneyFromMajor(req.stake, currency)

  let betCount = 1
  let combinedPrice: Price | undefined
  let potentialReturn: Money
  /** What one bet on this slip returns for a stake, where the slip is a single bet. */
  let payout: ((stake: Money) => Money) | undefined

  const needDistinctEvents = (t: BetType) => {
    if (events.size !== legs.length)
      throw new Bet365Error('INVALID_COMBINATION', `A ${t.replace(/_/g, ' ')} can't have two legs from the same event. Use same_game_parlay for legs from one game.`)
  }

  switch (req.betType) {
    case 'single': {
      betCount = legs.length
      potentialReturn = money(legs.reduce((s, l) => s + returnFor(unit, l.price).minor, 0), currency)
      if (legs.length === 1) {
        combinedPrice = legs[0].price
        payout = (stake) => returnFor(stake, legs[0].price)
      }
      break
    }
    case 'parlay': {
      if (legs.length < 2) throw new Bet365Error('INVALID_COMBINATION', 'A parlay needs at least 2 legs.')
      needDistinctEvents('parlay')
      // The combined price is rounded for showing; the return is worked out from the legs.
      combinedPrice = parlayPrice(legs.map((l) => l.price))
      payout = (stake) => parlayReturn(stake, legs.map((l) => l.price))
      potentialReturn = payout(unit)
      break
    }
    case 'same_game_parlay': {
      if (legs.length < 2) throw new Bet365Error('INVALID_COMBINATION', 'A same game parlay needs at least 2 legs.')
      if (events.size !== 1) throw new Bet365Error('INVALID_COMBINATION', 'Every leg of a same game parlay must be from the same event.')
      if (rs.some((r) => r.market.sameGameParlayEligible === false)) throw new Bet365Error('INVALID_COMBINATION', 'A leg is not available in same game parlays.')
      // Correlated legs: only bet365's pricer can price these, never the product of the legs.
      if (!p.odds.priceSameGameParlay && !p.betting.priceSlip) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Same game parlays are priced by bet365 at bet time; the connected odds service cannot price them.')
      combinedPrice = p.odds.priceSameGameParlay ? await p.odds.priceSameGameParlay(rs) : undefined
      if (combinedPrice) {
        const sgp = combinedPrice
        payout = (stake) => returnFor(stake, sgp)
      }
      potentialReturn = payout ? payout(unit) : money(0, currency)
      break
    }
    case 'round_robin': {
      if (legs.length < 3) throw new Bet365Error('INVALID_COMBINATION', 'A round robin needs at least 3 legs.')
      needDistinctEvents('round_robin')
      // Every size asked for, or none: a slip without one of them is not the bet the customer asked for.
      const sizes = [...new Set(req.roundRobinSizes?.length ? req.roundRobinSizes : [2])].sort((a, b) => a - b)
      if (sizes.some((k) => k < 2 || k >= legs.length)) throw new Bet365Error('INVALID_COMBINATION', `Round robin sizes must be between 2 and ${legs.length - 1}.`)
      // Counted before anything is priced: twenty legs by tens is 184,756 parlays, far over the ceiling.
      const count = sizes.reduce((n, k) => n + choose(legs.length, k), 0)
      if (unit.minor * count > perSlipCeiling(currency).minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per slip is ${perSlipCeiling(currency).display}.`)
      const r = priceCombos(legs, sizes, unit)
      betCount = r.count
      potentialReturn = r.potentialReturn
      warnings.push(`${betCount} parlays (by ${sizes.join('s, ')}s) at ${unit.display} each.`)
      break
    }
    case 'system': {
      const sys = SYSTEMS[(req.systemName ?? '').toLowerCase()]
      if (!sys) throw new Bet365Error('BET_TYPE_NOT_SUPPORTED', `Unknown system bet. Options: ${Object.keys(SYSTEMS).join(', ')}.`)
      if (legs.length !== sys.legs) throw new Bet365Error('INVALID_COMBINATION', `A ${req.systemName} needs exactly ${sys.legs} selections.`)
      needDistinctEvents('system')
      const r = priceCombos(legs, sys.sizes, unit)
      betCount = r.count
      potentialReturn = r.potentialReturn
      break
    }
    case 'teaser': {
      if (!req.teaserPoints) throw new Bet365Error('INVALID_COMBINATION', 'Say how many points to tease, e.g. 6.')
      if (rs.some((r) => r.market.type !== 'spread' && r.market.type !== 'total')) throw new Bet365Error('INVALID_COMBINATION', 'Teasers take spread and total legs only.')
      if (!p.odds.priceTeaser) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Teasers are priced from bet365 teaser tables; the connected odds service does not have them.')
      const t = await p.odds.priceTeaser(rs, req.teaserPoints)
      legs = t.legs.map(toLeg)
      combinedPrice = t.price
      payout = (stake) => returnFor(stake, t.price)
      potentialReturn = payout(unit)
      break
    }
  }

  let bonusBet: Quote['bonusBet']
  let totalStake = money(unit.minor * betCount, currency)
  // A bonus bet or a boost is a promotion: not applied where promotions are off through an assistant.
  if (caller && (req.bonusBetId || req.boostId)) {
    const avail = await availabilityFor(caller, p)
    if (!avail.can.promotions) throw new Bet365Error('JURISDICTION_BLOCKED', `Bonus bets and boosts are not available through an assistant here. ${avail.reasons.join(' ')}`.trim(), { appLink: avail.appLink })
  }
  if (req.bonusBetId) {
    if (!caller) throw new Bet365Error('NOT_SIGNED_IN', 'Sign in to use a bonus bet.')
    const bb = (await p.promotions.listBonusBets(caller)).find((b) => b.id === req.bonusBetId)
    if (!bb) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That bonus bet is not available on this account.')
    if (betCount !== 1) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'A bonus bet covers one bet, not a multi-bet slip.')
    if (bb.betTypes && !bb.betTypes.includes(req.betType)) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `This bonus bet can't be used on a ${req.betType.replace(/_/g, ' ')}.`)
    // Compared at the true prices, not the rounded ones shown.
    const trueOdds = req.betType === 'parlay' ? parlayDecimal(legs.map((l) => l.price)) : combinedPrice ? decimalOf(combinedPrice) : undefined
    if (bb.minOdds && trueOdds !== undefined && trueOdds < decimalOf(bb.minOdds) - 1e-9) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `This bonus bet needs odds of ${showPrice(bb.minOdds, await oddsFormatOf(caller, p))} or longer.`)
    totalStake = bb.amount
    bonusBet = { id: bb.id, amount: bb.amount, stakeReturned: bb.stakeReturned }
    if (payout) potentialReturn = payout(bb.amount)
    if (!bb.stakeReturned) {
      potentialReturn = money(potentialReturn!.minor - bb.amount.minor, currency)
      warnings.push('Bonus bet: the stake is not returned with winnings.')
    }
  }

  // Stake rules: bet365's minimum, and the assistant channel's own caps.
  const min = p.betting.capabilities.minStakeMinor
  if (!bonusBet && unit.minor < min) throw new Bet365Error('STAKE_TOO_LOW', `Minimum stake is ${money(min, currency).display}.`)
  // bet365's ceiling for the assistant channel; each customer's own allowance sits under it. The
  // per-slip caps are on the size of the slip, cash or bonus bet alike; the daily budgets, the
  // customer's own limits and the balance count cash only.
  if (totalStake.minor > perSlipCeiling(currency).minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per slip is ${perSlipCeiling(currency).display}.`)
  // The customer's assistant allowance: checked at quote time so the read-back is honest.
  if (caller) {
    // Every check runs whatever this connection may see. An amount goes into what it is told only
    // when it holds the scope that shows that amount: account:read for the balance and the
    // allowance, safer_gambling:read for limits. Otherwise it hears what would stop the bet, not the figure.
    const sees = (scope: string) => caller.scopes.includes(scope)
    const allowance = await p.account.getAssistantAllowance(caller)
    if (!allowance.enabled || allowance.paused)
      warnings.push(`Betting through assistants is ${allowance.paused ? 'paused' : 'off'} for this account; the customer can turn it on in bet365.`)
    else {
      if (totalStake.minor > allowance.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', sees('account:read') ? `The customer's assistant allowance is ${allowance.perBet.display} a slip.` : "This is over the customer's assistant allowance for one slip.")
      if (!allowance.betTypes.includes(req.betType)) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance doesn't include ${req.betType.replace(/_/g, ' ')} bets.`)
      if (!allowance.inPlay && rs.some((r) => r.event.status === 'in_play')) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
      // The daily budget is enforced at approval (it rolls); say now if it wouldn't fit.
      if (!bonusBet && totalStake.minor > allowance.remainingToday.minor)
        warnings.push(sees('account:read') ? `Over today's assistant allowance (${allowance.remainingToday.display} left of ${allowance.perDay.display}): it would be refused at approval.` : "Over today's assistant allowance: it would be refused at approval.")
    }
    // The customer's own limits and balance are enforced at approval too; say now if they'd stop it.
    if (!bonusBet) {
      try {
        await p.saferGambling.assertCanBet(caller, totalStake)
      } catch (e) {
        if (!isBet365Error(e) || e.code !== 'LIMIT_REACHED') throw e
        warnings.push(`${sees('safer_gambling:read') ? e.message : ERROR_CODES.LIMIT_REACHED} It would be refused at approval.`)
      }
      const balance = await p.account.getBalance(caller)
      if (balance.total.minor < totalStake.minor) warnings.push(sees('account:read') ? `The balance is ${balance.total.display}; this slip needs ${totalStake.display}.` : "The balance isn't enough for this slip: it would be refused at approval.")
    }
  }
  if (caller && p.betting.maxStake) {
    // Held to what each bet stakes: a bonus bet's amount, not the stake argument beside it.
    const max = await p.betting.maxStake(caller, rs, req.betType)
    if (max && (bonusBet?.amount ?? unit).minor > max.minor) throw new Bet365Error('STAKE_TOO_HIGH', `bet365 will accept up to ${max.display} on this bet.`)
  }

  const inPlay = legs.some((l) => l.inPlay)
  const now = Date.now()
  let quote: Quote = {
    quoteId: `Q${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    status: 'quoted',
    betType: req.betType,
    legs,
    betCount,
    stakePerBet: bonusBet ? bonusBet.amount : unit,
    totalStake,
    combinedPrice,
    potentialReturn: potentialReturn!,
    bonusBet,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 1000 * (inPlay ? config.quoteTtlSeconds.inPlay : config.quoteTtlSeconds.preMatch)).toISOString(),
    warnings,
  }

  // bet365's bet slip service, when wired, is authoritative over the prices and returns computed
  // above. Only those fields are taken, and what comes back has to describe this slip: the same
  // number of bets, so the stakes (never bet365's to change here) and the caps and warnings worked
  // out above are still the final slip's; and a return in the slip's currency, above the stake
  // unless a bonus bet's stake isn't returned. A price with no return, on a bet priced as a whole,
  // has its return worked out from that price (`wholeReturn`); a parlay's return stays the product
  // of its legs. A price that doesn't add up is refused, not shown.
  let slipReturn = false
  if (caller && p.betting.priceSlip) {
    const priced = await p.betting.priceSlip(caller, req, rs)
    quote = {
      ...quote,
      ...(priced.combinedPrice !== undefined ? { combinedPrice: priced.combinedPrice } : {}),
      ...(priced.potentialReturn !== undefined ? { potentialReturn: priced.potentialReturn } : {}),
      ...(priced.betCount !== undefined ? { betCount: priced.betCount } : {}),
      // bet365's notes go with the server's own, never in place of them.
      warnings: [...quote.warnings, ...(priced.warnings ?? [])],
    }
    slipReturn = priced.potentialReturn !== undefined
    if (!slipReturn && priced.combinedPrice !== undefined && betCount === 1 && quote.betCount === 1 && req.betType !== 'parlay') quote.potentialReturn = wholeReturn(unit, priced.combinedPrice, bonusBet)
    if (req.betType === 'same_game_parlay' && !quote.combinedPrice && !slipReturn) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', NO_SGP_PRICE)
    const why = quote.betCount !== betCount ? `${quote.betCount} bets on a slip of ${betCount}` : returnProblem(quote.potentialReturn, currency, totalStake, bonusBet)
    if (why) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', `bet365's price for this slip didn't add up (${why}), so it can't be quoted. Nothing was placed; try again.`)
  }
  // Refused only when bet365 gave neither a price nor a return for it.
  if (req.betType === 'same_game_parlay' && !quote.combinedPrice && !slipReturn) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', NO_SGP_PRICE)
  if (req.boostId) {
    if (!caller || !p.promotions.applyBoost) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'Sign in to apply a boost.')
    quote.boost = await p.promotions.applyBoost(caller, req.boostId, quote)
    if (quote.boost.extraReturn) quote.potentialReturn = money(quote.potentialReturn.minor + quote.boost.extraReturn.minor, currency)
  }
  if (inPlay) quote.warnings.push('In-play: prices can move quickly, and bet365 may apply a short bet delay.')
  if (!caller) quote.warnings.push(`Not signed in: priced in USD at ${p.odds.priceRegion} prices. Sign in to place it.`)

  const record: QuoteRecord = { quote, request: req, userId: caller?.userId ?? null, jurisdiction: account?.jurisdiction ?? null }
  await saveQuote(record)
  return record
}

/**
 * One decision per quote: the first of execute, cancel or decline wins, atomically, so a cancel
 * can't race a placement and a placed bet can't later be reported as cancelled. `failed` is set
 * when an approval was refused for good.
 *
 * An approval under way holds `executing <request id>`, and only for as long as a request can run
 * (`APPROVAL_CLAIM_SECONDS`): one killed part way, as a serverless function is at its time limit,
 * lets go by itself, and the quote is back to waiting for approval. The request id says which
 * approval holds it, so one that has lost it neither places the bet nor settles the quote.
 */
type Claim = 'executing' | 'cancelled' | 'declined' | 'failed'
/** The longest an approval request runs (`maxDuration` in app/confirm/[quoteId]/route.ts), and a margin. */
export const APPROVAL_CLAIM_SECONDS = 75
const claimKey = (quoteId: string) => `quote-claim:${quoteId}`
const claimOf = (held: string | null): Claim | null => (held?.startsWith('executing') ? 'executing' : (held as Claim | null))
const heldClaim = (quoteId: string) => getStore().get<string>(claimKey(quoteId))
export async function claimQuote(quoteId: string, claim: Claim): Promise<{ ok: true; held: string } | { ok: false; current: Claim | null }> {
  const held = claim === 'executing' ? `executing ${crypto.randomUUID()}` : claim
  if (await getStore().setIfAbsent(claimKey(quoteId), held, claim === 'executing' ? APPROVAL_CLAIM_SECONDS : QUOTE_RECORD_TTL)) return { ok: true, held }
  return { ok: false, current: claimOf(await heldClaim(quoteId)) }
}
/** Let go of an approval's claim, unless another approval holds it now. */
const releaseClaim = (quoteId: string, held: string) => getStore().delIfEquals(claimKey(quoteId), held)

/**
 * Whether the customer has pressed Approve on this quote at least once: one is under way (its claim
 * is held), one reached bet365, or one didn't go through. From then on what they approved under,
 * such as the price-change policy, stays as it was.
 */
export const approvalTried = async (rec: QuoteRecord) => !!rec.attempted || !!rec.failure || claimOf(await heldClaim(rec.quote.quoteId)) === 'executing'

/**
 * What an error from an approval means, in one place for bets, cash outs and edits.
 *  - `happened`: 'no' when bet365 definitely did nothing; 'unknown' when it may have acted and we
 *    never heard (a timeout, a fault); 'decided' when another request already settled the matter.
 *  - `final`: the request is finished and has to be started again. Otherwise the same request can
 *    still be approved, which repeats the same call with the same idempotency key.
 *  - `retry`: turned away before anything was tried, so there is nothing to record and the same
 *    approval link can be used again: busy with another request for the account (`withLock`), or
 *    the terms the customer was shown are no longer the request's (CONFIRMATION_REQUIRED).
 */
export function outcomeOf(e: unknown): { happened: 'no' | 'unknown' | 'decided'; final: boolean; retry?: true } {
  // A fault in the checks before bet365 was asked (`beforeSending`): nothing happened, and the request still waits.
  if (isBet365Error(e) && e.details?.notSent) return { happened: 'no', final: false }
  if (!isBet365Error(e) || e.code === 'UPSTREAM_UNAVAILABLE') return { happened: 'unknown', final: false }
  if (e.code === 'DUPLICATE_REQUEST') return { happened: 'decided', final: false }
  if (e.code === 'RATE_LIMITED' || e.code === 'CONFIRMATION_REQUIRED') return { happened: 'no', final: false, retry: true }
  // Nothing about the request itself was wrong: a location check to do, or a service not connected.
  if (e.code === 'LOCATION_REQUIRED' || e.code === 'NOT_WIRED') return { happened: 'no', final: false }
  return { happened: 'no', final: true }
}
const AGAIN = 'This bet could not be placed when it was approved. Quote it again.'

/**
 * An error from an approval's checks, which only read (the legs, the account, the rules), before
 * bet365 is asked to act. A fault there (UPSTREAM_UNAVAILABLE, such as the odds feed down while
 * the legs are re-checked, or an error that isn't a Bet365Error) did nothing, so `outcomeOf` reads
 * it as nothing happened rather than unknown: the request keeps waiting (not final) and the
 * customer is told nothing was placed and to try again. Any other error is returned as it is.
 */
export function beforeSending(e: unknown): unknown {
  if (outcomeOf(e).happened !== 'unknown') return e
  return isBet365Error(e) ? new Bet365Error(e.code, e.message, { ...e.details, notSent: true }) : new Bet365Error('UPSTREAM_UNAVAILABLE', 'bet365 did not answer.', { notSent: true })
}

/**
 * A placement whose answer may have been lost: ask bet365 whether the bet exists before saying
 * anything about the quote. Returns the record, marked placed if the bet was found.
 */
export async function recoverPlacement(caller: Caller, rec: QuoteRecord, p: Providers): Promise<QuoteRecord> {
  if (rec.betId || !rec.pending || !rec.attempted) return rec
  const found = await p.betting.findByIdempotencyKey(caller, rec.pending.idempotencyKey).catch(() => null)
  if (!found) return rec
  if (found.status === 'rejected') {
    // bet365's own answer for this key: it refused the bet. That settles it, as not placed.
    if (rec.failure?.final) return rec
    const failure = { at: new Date().toISOString(), code: 'BET_REJECTED' as const, message: ERROR_CODES.BET_REJECTED, final: true }
    const refused: QuoteRecord = { ...rec, failure, quote: { ...rec.quote, status: 'rejected' } }
    await bookkeeping('record a rejected bet on its quote', async () => {
      await updateQuote(rec.quote.quoteId, (fresh) => (fresh.betId ? null : { ...fresh, failure, quote: { ...fresh.quote, status: 'rejected' } }))
      await getStore().setIfAbsent(claimKey(rec.quote.quoteId), 'failed' satisfies Claim, QUOTE_RECORD_TTL)
    })
    return refused
  }
  const receipt = { status: found.status, reference: found.reference }
  const placed: QuoteRecord = { ...rec, betId: found.betId, receipt, failure: undefined, quote: { ...rec.quote, status: 'placed' } }
  await bookkeeping('record a recovered bet on its quote', () => updateQuote(rec.quote.quoteId, (fresh) => ({ ...fresh, betId: found.betId, receipt, failure: undefined, quote: { ...fresh.quote, status: 'placed' } })))
  return placed
}

/**
 * Place an approved quote. Called by the approval surface (the bet365 app or page). Re-checks
 * everything at the moment of placement: owner, expiry, the events, markets, lines and prices as
 * they are now, jurisdiction, location, account state, limits, the assistant allowance and the
 * channel ceilings.
 */
export async function executeQuote(quoteId: string, caller: Caller, p: Providers, shown?: { priceChange: string }): Promise<Bet> {
  const loaded = await loadQuote(quoteId)
  if (!loaded || loaded.userId !== caller.userId) throw new Bet365Error('QUOTE_NOT_FOUND')
  const first = await recoverPlacement(caller, loaded, p)
  if (first.betId) return placedBet(caller, first, p)
  const claim = await claimQuote(quoteId, 'executing')
  let held = claim.ok ? claim.held : ''
  if (!claim.ok) {
    const latest = await loadQuote(quoteId)
    const again = latest && (await recoverPlacement(caller, latest, p))
    if (again?.betId) return placedBet(caller, again, p)
    if (claim.current === 'cancelled' || claim.current === 'declined') throw new Bet365Error('CONFIRMATION_DECLINED', `This bet was ${claim.current}.`)
    if (claim.current === 'failed') throw new Bet365Error('QUOTE_EXPIRED', AGAIN)
    // An approval that reached bet365 and was never answered is repeated now, as a cash out is:
    // the same call with the same key, which bet365 can't act on twice. This request takes the
    // claim over from the one that went quiet (killed, most likely).
    if (!again || quoteState(again) !== 'unresolved') throw new Bet365Error('DUPLICATE_REQUEST', 'This bet is already being placed. Check it with get_bet_status.')
    held = `executing ${crypto.randomUUID()}`
    await getStore().set(claimKey(quoteId), held, APPROVAL_CLAIM_SECONDS)
  }
  try {
    // One placement at a time per customer, so two approvals can't both fit under one allowance.
    return await withLock(`place:${caller.userId}`, () => placeClaimed(quoteId, caller, p, held, shown))
  } catch (e) {
    // Only the approval that still holds the claim settles the quote. One that lost it (it ran
    // past APPROVAL_CLAIM_SECONDS, and the quote was cancelled or approved again since) leaves
    // that to whoever holds it now.
    if ((await heldClaim(quoteId).catch(() => null)) !== held) throw e
    // Keep the reason where get_bet_status can find it, and settle the quote: a definite refusal
    // finishes it; a fault that says nothing about the bet leaves it approvable (and, once the
    // request has reached bet365, unresolved: see quoteState). Turned away before anything was
    // tried (`retry`), there is nothing to keep.
    const { final, retry } = outcomeOf(e)
    if (!retry)
      await bookkeeping('record a failed approval', async () => {
        const failure = { at: new Date().toISOString(), code: isBet365Error(e) ? e.code : ('UPSTREAM_UNAVAILABLE' as const), message: isBet365Error(e) ? e.message : 'bet365 did not answer.', final, withheld: withheldOf(e) }
        const { changed } = await updateQuote(quoteId, (rec) => (rec.betId ? null : { ...rec, failure, quote: final ? { ...rec.quote, status: 'rejected' } : rec.quote }))
        if (changed) await audit(caller, 'bet_approval_failed', { quoteId, code: failure.code, final })
      })
    await bookkeeping('settle the claim', () => (final ? getStore().set(claimKey(quoteId), 'failed' satisfies Claim, QUOTE_RECORD_TTL) : releaseClaim(quoteId, held)))
    throw e
  }
}

/**
 * Record-keeping around a money action. Once bet365 has placed or refused something, a failure to
 * write it down must not change what the customer is told, so it is logged and not thrown.
 */
export async function bookkeeping(what: string, fn: () => Promise<unknown>) {
  try {
    await fn()
  } catch (e) {
    console.error(`[bet365-mcp] could not ${what}`, e)
  }
}

/**
 * A same game parlay priced again now, through the path its quote took (`priceOneBet`), against
 * what was quoted: its combined price and return now, and whether that is the same, better or worse
 * for the customer. The approval and the approval page both ask this, so the page says what
 * approving will do. Throws NOT_PRICED_BY_PROVIDER when it can't be priced again.
 */
export async function repriceSameGame(caller: Caller, rec: QuoteRecord, rs: ResolvedSelection[], p: Providers): Promise<{ combinedPrice?: Price; potentialReturn: Money; move: 'same' | 'better' | 'worse' }> {
  const q = rec.quote
  const now = await priceOneBet(caller, rec.request, rs, q.stakePerBet, p, q.bonusBet)
  // The quoted return without any boost: the pricer's figure is compared with the pricer's figure.
  const before = q.potentialReturn.minor - (q.boost?.extraReturn?.minor ?? 0)
  const both = q.combinedPrice && now.combinedPrice ? { was: q.combinedPrice, is: now.combinedPrice } : null
  const worse = now.potentialReturn.minor < before || (!!both && shorterThan(both.is, both.was))
  const same = now.potentialReturn.minor === before && (both ? samePrice(both.is, both.was) : !q.combinedPrice === !now.combinedPrice)
  return { ...now, move: worse ? 'worse' : same ? 'same' : 'better' }
}

async function placeClaimed(quoteId: string, caller: Caller, p: Providers, held: string, shown?: { priceChange: string }): Promise<Bet> {
  const rec = (await loadQuote(quoteId))!
  // Another approval repeating a lost one may have placed it while this one waited for the lock.
  if (rec.betId) return placedBet(caller, rec, p)
  // Read after the claim is taken, from when place_bet can no longer change the policy: what the
  // page showed is what is placed, or nothing is.
  if (shown && rec.pending && shown.priceChange !== rec.pending.priceChange)
    throw new Bet365Error('CONFIRMATION_REQUIRED', "This bet's price-change rule changed while the page was open. Check it here and approve again.")
  let legs: Awaited<ReturnType<typeof recheckLegs>>
  /** The slip as it is placed: as quoted, or a same game parlay at a better price bet365 gives now. */
  let quote = rec.quote
  let slipMove: string | undefined
  try {
    if (!rec.pending) throw new Bet365Error('CONFIRMATION_REQUIRED', 'Ask to place this bet first.')
    if (rec.declinedAt || rec.cancelledAt) throw new Bet365Error('CONFIRMATION_DECLINED', rec.cancelledAt ? 'This bet was cancelled.' : undefined)
    if (rec.failure?.final) throw new Bet365Error('QUOTE_EXPIRED', AGAIN)
    if (Date.parse(rec.quote.expiresAt) < Date.now()) throw new Bet365Error('QUOTE_EXPIRED')

    // The events, markets, lines and prices as they are now, against what was quoted. A game that
    // kicked off, a suspended market or a moved line each stop the bet even when the price is the same.
    // A teaser's lines and price come from bet365's teaser table, not from the live legs, so only
    // the state of its events and markets is checked here; bet365 prices it again when it is placed.
    // A same game parlay's price is bet365's combined price, not its legs': its lines are checked
    // here, and the policy is applied to the combined price below.
    const teaser = rec.quote.betType === 'teaser'
    const sgp = rec.quote.betType === 'same_game_parlay'
    const format = await oddsFormatOf(caller, p)
    legs = await recheckLegs(rec.quote.legs, rec.pending.priceChange, p, { lines: !teaser, prices: !teaser && !sgp }, format)
    const inPlay = legs.some((l) => l.inPlay)
    // A slip of several bets (singles, a round robin, a system) was priced as a whole at the quoted
    // prices. Any move, even a better one, would leave its total out of step: quote it again.
    if (rec.quote.betCount !== 1 && legs.some((l) => l.moved))
      throw new Bet365Error('PRICE_CHANGED', `Prices moved: ${legs.flatMap((l) => (l.moved ? [l.moved] : [])).join('; ')}. A slip of several bets is only placed at the prices quoted. Quote again to see the new prices.`)
    if (sgp) {
      const again = await repriceSameGame(caller, rec, legs.map((l) => l.resolved), p)
      // Placed at the legs' prices now, which are what bet365 priced it from.
      legs = legs.map((l) => ({ ...l, leg: { ...l.leg, price: l.resolved.selection.price } }))
      if (again.move !== 'same') {
        const terms = (c: Price | undefined, r: Money) => `${c ? `${showPrice(c, format)}, ` : ''}returning ${r.display}`
        const moved = `Same game parlay: ${terms(rec.quote.combinedPrice, rec.quote.potentialReturn)} → ${terms(again.combinedPrice, again.potentialReturn)}`
        // A boost was worked out on the quoted price, so any move needs a fresh quote.
        if (again.move === 'worse' || rec.pending.priceChange === 'reject' || rec.quote.boost)
          throw new Bet365Error('PRICE_CHANGED', `bet365's price for this same game parlay moved: ${moved}. Quote again to see the new price.`)
        quote = { ...rec.quote, combinedPrice: again.combinedPrice, potentialReturn: again.potentialReturn }
        slipMove = moved
      }
    }

    const avail = await availabilityFor(caller, p)
    if (!avail.can[inPlay ? 'place_in_play' : 'place_pre_match']) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' ') || undefined, { appLink: avail.appLink })
    if ((rec.quote.bonusBet || rec.quote.boost) && !avail.can.promotions)
      throw new Bet365Error('JURISDICTION_BLOCKED', `Bonus bets and boosts are not available through an assistant here. ${avail.reasons.join(' ')}`.trim(), { appLink: avail.appLink })
    if (config.accountProvider === 'internal' && !avail.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
    // The customer's own limits count cash only: a bonus bet stakes none (exclusion and time-outs still apply).
    const bonus = !!rec.quote.bonusBet
    await p.saferGambling.assertCanBet(caller, bonus ? money(0, rec.quote.totalStake.currency) : rec.quote.totalStake)
    // The per-slip caps apply to the slip's size, cash or bonus bet; the day's budgets to cash only.
    await assertAllowance(caller, { stake: rec.quote.totalStake, inPlay, betType: rec.quote.betType, newMoney: !bonus }, p)
  } catch (e) {
    // An earlier approval reached bet365 and its answer was lost, so that bet may exist. A check
    // that fails now is about this try only: it must not settle the quote as "not placed".
    if (quoteState(rec) === 'unresolved') throw new Bet365Error('UPSTREAM_UNAVAILABLE', `${isBet365Error(e) ? `${e.message} ` : ''}${UNRESOLVED_BET}`)
    throw beforeSending(e)
  }

  const key = rec.pending!.idempotencyKey
  // Written before bet365 is asked: if this can't be recorded, nothing is placed. Afterwards the
  // bet may exist whatever happens to the answer, and every later check looks for it first. Only
  // the approval holding the claim goes on, checked under the quote's lock, which a cancel or a
  // decline also takes: one that ran past its claim may find the quote cancelled since.
  await updateQuote(quoteId, async (fresh) => {
    if (fresh.betId) return null
    if ((await heldClaim(quoteId)) !== held) throw new Bet365Error('DUPLICATE_REQUEST', 'This approval took too long and another request has this bet now, so nothing was placed by this one. Check it with get_bet_status.')
    return fresh.attempted ? null : { ...fresh, attempted: true }
  })
  let bet: Bet
  try {
    bet = await p.betting.placeBet(caller, { quote, legs: legs.map((l) => l.leg), idempotencyKey: key, channel: rec.pending!.channel })
  } catch (e) {
    // bet365 may have placed it before failing to answer: look before calling this a failure.
    const found = await p.betting.findByIdempotencyKey(caller, key).catch(() => null)
    if (!found) throw e
    bet = found
  }
  if (bet.status === 'rejected') throw new Bet365Error('BET_REJECTED')

  // The bet exists from here on. Nothing below may turn that into "nothing was placed".
  await bookkeeping('record a placed bet on its quote', () => updateQuote(quoteId, (latest) => ({ ...latest, betId: bet.betId, receipt: { status: bet.status, reference: bet.reference }, quote: { ...latest.quote, status: 'placed' } })))
  const moved = [...legs.flatMap((l) => (l.moved ? [l.moved] : [])), ...(slipMove ? [slipMove] : [])]
  await audit(caller, 'bet_placed', { quoteId, betId: bet.betId, stake: bet.stake, legs: legs.map((l) => l.leg.selectionId), priceMoves: moved, channel: rec.pending!.channel })
  return bet
}

/**
 * Check quoted legs against the live event, market, line and price. Returns each leg at the price
 * it would be placed at, with the selection as it is now (to price a slip again from), or throws
 * the reason the slip can't go ahead as quoted.
 */
export async function recheckLegs(
  quoted: QuotedLeg[],
  priceChange: 'reject' | 'accept_better',
  p: Providers,
  check: { lines: boolean; prices: boolean } = { lines: true, prices: true },
  /** The format to name moved prices in: the customer's. */
  format: OddsFormat = DEFAULT_ODDS_FORMAT,
): Promise<{ leg: QuotedLeg; inPlay: boolean; moved?: string; resolved: ResolvedSelection }[]> {
  const current = await p.odds.resolveSelections(quoted.map((l) => l.selectionId))
  const out: { leg: QuotedLeg; inPlay: boolean; moved?: string; resolved: ResolvedSelection }[] = []
  const moves: string[] = []
  for (const l of quoted) {
    const c = current.get(l.selectionId)
    if (!c || c.selection.status !== 'open' || c.market.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
    if (c.event.status !== 'pre_match' && c.event.status !== 'in_play') throw new Bet365Error('SELECTION_SUSPENDED', `${l.eventName} is ${c.event.status.replace(/_/g, ' ')}.`)
    const inPlay = c.event.status === 'in_play'
    if (inPlay !== l.inPlay) throw new Bet365Error('QUOTE_EXPIRED', `${l.eventName} has ${inPlay ? 'started' : 'not started'} since this was quoted. Quote it again for the current price.`)
    // The clock as well as the feed: a status that lags must not let a pre-match price through.
    const startsAt = Date.parse(c.event.startsAt ?? l.startsAt ?? '')
    if (!l.inPlay && Number.isFinite(startsAt) && startsAt <= Date.now()) throw new Bet365Error('QUOTE_EXPIRED', `${l.eventName} was due to start by now, so this pre-match quote can't be placed. Quote it again for the current price.`)
    // A leg taken at a line goes ahead only when the selection still says that line: one that no
    // longer gives a line has moved as far as anyone here can tell.
    if (check.lines && l.line !== undefined && c.selection.line !== l.line)
      throw new Bet365Error('PRICE_CHANGED', `The line moved: ${l.label} is now ${c.selection.label}. Quote again to see it.`)
    let moved: string | undefined
    if (check.prices && !samePrice(c.selection.price, l.price)) {
      moved = `${l.label}: ${showPrice(l.price, format)} → ${showPrice(c.selection.price, format)}`
      moves.push(moved)
      if (priceChange === 'reject' || shorterThan(c.selection.price, l.price)) throw new Bet365Error('PRICE_CHANGED', `Prices moved: ${moves.join('; ')}. Quote again to see the new prices.`)
    }
    out.push({ leg: check.prices ? { ...l, price: c.selection.price } : l, inPlay, moved, resolved: c })
  }
  return out
}

/** bet365's ceiling on one slip through an assistant (ASSISTANT_MAX_STAKE, major units) in this currency. */
const perSlipCeiling = (currency: string) => moneyFromMajor(config.maxStake, currency)

/**
 * The customer's assistant allowance and bet365's channel ceilings, at the moment money is staked.
 * Every stake an assistant causes goes through this: a new bet, and the re-stake of an edited one.
 * `stake` is the size of the slip, cash or bonus bet. `newMoney: false` is for a slip that stakes no
 * new cash (an edit re-stakes the same money; a bonus bet stakes bet365's credit), so the per-slip
 * ceilings and the rules apply but it neither needs nor uses any of the day's budget.
 */
export async function assertAllowance(caller: Caller, slip: { stake: Money; inPlay: boolean; betType: BetType; newMoney?: boolean }, p: Providers) {
  const a = await p.account.getAssistantAllowance(caller)
  const { stake } = slip
  if (!a.enabled) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is off for this account. The customer can turn it on in bet365.')
  if (a.paused) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is paused for this account.')
  const perSlip = perSlipCeiling(stake.currency)
  if (stake.minor > perSlip.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per slip is ${perSlip.display}.`)
  // The allowance's figures are the customer's: `withheld` words them for a connection without account:read.
  const withheld = (message: string) => ({ withheld: { scope: 'account:read', message } satisfies Withheld })
  if (stake.minor > a.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance of ${a.perBet.display} a slip.`, withheld("Over the customer's assistant allowance for one slip."))
  if (slip.newMoney !== false) {
    if (stake.minor > a.remainingToday.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance for today: ${a.remainingToday.display} left of ${a.perDay.display}.`, withheld("Over the customer's assistant allowance for today."))
    const perDay = moneyFromMajor(config.dailyStake, stake.currency)
    if (a.usedToday.minor + stake.minor > perDay.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per day is ${perDay.display}.`)
  }
  if (!a.inPlay && slip.inPlay) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
  if (!a.betTypes.includes(slip.betType)) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance doesn't include ${slip.betType.replace(/_/g, ' ')} bets.`)
  /** The most one slip may stake through an assistant for this customer, in their currency. */
  return { maxStake: money(Math.min(a.perBet.minor, perSlip.minor), stake.currency) }
}

/**
 * Where a quote stands, in the customer's terms (after Robinhood's approval states). `placed` means
 * bet365 gave a bet for it; what that bet's status means now is `betOutcome`'s to say. `unresolved`:
 * an approval reached bet365 and bet365 hasn't said since whether it placed the bet. Only bet365's
 * answer ends that (the bet found by its key, or a definite refusal): never the clock, a cancel or a decline.
 */
export function quoteState(rec: QuoteRecord): 'quoted' | 'pending_approval' | 'placed' | 'unresolved' | 'declined' | 'cancelled' | 'failed' | 'expired' {
  if (rec.betId) return 'placed'
  if (rec.attempted && !rec.failure?.final) return 'unresolved'
  if (rec.cancelledAt) return 'cancelled'
  if (rec.declinedAt) return 'declined'
  if (rec.failure?.final) return 'failed'
  if (Date.parse(rec.quote.expiresAt) < Date.now()) return 'expired'
  return rec.pending ? 'pending_approval' : 'quoted'
}

/**
 * Audit trail per customer: every money action through the assistant channel. A failed write is
 * logged with the entry and never thrown, so it can't change the outcome of the action it records.
 */
export async function audit(caller: Caller, action: string, details: Record<string, unknown>) {
  const entry = { at: new Date().toISOString(), action, client: caller.clientId, host: caller.host, ...details }
  try {
    await getStore().push(`audit:${caller.userId}`, entry, 1000)
  } catch (e) {
    console.error('[bet365-mcp] audit write failed', JSON.stringify({ userId: caller.userId, ...entry }), e)
  }
}
