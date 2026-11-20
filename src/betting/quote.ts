// Quoting and placing. A quote pins the exact legs, prices, stake and customer on the server;
// placing only ever takes a quote id, so nothing the model says later can change what is bet.
// Placement happens in one place, `executeQuote`, after the customer has confirmed.
import { Bet365Error } from '../canonical/errors.js'
import { money, moneyFromMajor, parlayPrice, returnFor } from '../canonical/price.js'
import type { Bet, BetType, Money, Price, Quote, QuoteRequest, QuotedLeg } from '../canonical/schemas.js'
import { config } from '../config.js'
import { getStore, withLock } from '../store/index.js'
import type { Caller, Providers, ResolvedSelection } from '../providers/types.js'
import { availabilityFor } from '../tools/define.js'

export interface QuoteRecord {
  quote: Quote
  request: QuoteRequest
  userId: string | null
  jurisdiction: string | null
  /** Set when place_bet asks for confirmation. */
  pending?: { idempotencyKey: string; priceChange: 'reject' | 'accept_better'; channel: string; requestedAt: string }
  betId?: string
  approvalId?: string
  declinedAt?: string
  cancelledAt?: string
}

const qkey = (id: string) => `quote:${id}`
const QUOTE_RECORD_TTL = 24 * 3600 // receipts stay findable by quote id for a day

export const loadQuote = (quoteId: string) => getStore().get<QuoteRecord>(qkey(quoteId))
export const saveQuote = (r: QuoteRecord) => getStore().set(qkey(r.quote.quoteId), r, QUOTE_RECORD_TTL)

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
})

/** Price every combination of the given sizes; returns bet count and total potential return. */
function priceCombos(legs: QuotedLeg[], sizes: number[], stake: Money) {
  let count = 0
  let ret = 0
  for (const k of sizes)
    for (const combo of combinations(legs, k)) {
      count++
      ret += returnFor(stake, parlayPrice(combo.map((l) => l.price))).minor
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

  const needDistinctEvents = (t: BetType) => {
    if (events.size !== legs.length)
      throw new Bet365Error('INVALID_COMBINATION', `A ${t.replace(/_/g, ' ')} can't have two legs from the same event. Use same_game_parlay for legs from one game.`)
  }

  switch (req.betType) {
    case 'single': {
      betCount = legs.length
      potentialReturn = money(legs.reduce((s, l) => s + returnFor(unit, l.price).minor, 0), currency)
      if (legs.length === 1) combinedPrice = legs[0].price
      break
    }
    case 'parlay': {
      if (legs.length < 2) throw new Bet365Error('INVALID_COMBINATION', 'A parlay needs at least 2 legs.')
      needDistinctEvents('parlay')
      combinedPrice = parlayPrice(legs.map((l) => l.price))
      potentialReturn = returnFor(unit, combinedPrice)
      break
    }
    case 'same_game_parlay': {
      if (legs.length < 2) throw new Bet365Error('INVALID_COMBINATION', 'A same game parlay needs at least 2 legs.')
      if (events.size !== 1) throw new Bet365Error('INVALID_COMBINATION', 'Every leg of a same game parlay must be from the same event.')
      if (rs.some((r) => r.market.sameGameParlayEligible === false)) throw new Bet365Error('INVALID_COMBINATION', 'A leg is not available in same game parlays.')
      // Correlated legs: only bet365's pricer can price these, never the product of the legs.
      if (!p.odds.priceSameGameParlay && !p.betting.priceSlip) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Same game parlays are priced by bet365 at bet time; the connected odds service cannot price them.')
      combinedPrice = p.odds.priceSameGameParlay ? await p.odds.priceSameGameParlay(rs) : undefined
      potentialReturn = combinedPrice ? returnFor(unit, combinedPrice) : money(0, currency)
      break
    }
    case 'round_robin': {
      if (legs.length < 3) throw new Bet365Error('INVALID_COMBINATION', 'A round robin needs at least 3 legs.')
      needDistinctEvents('round_robin')
      const sizes = (req.roundRobinSizes?.length ? req.roundRobinSizes : [2]).filter((k) => k >= 2 && k < legs.length)
      if (!sizes.length) throw new Bet365Error('INVALID_COMBINATION', `Round robin sizes must be between 2 and ${legs.length - 1}.`)
      const r = priceCombos(legs, [...new Set(sizes)].sort(), unit)
      betCount = r.count
      potentialReturn = r.potentialReturn
      warnings.push(`${betCount} parlays (by ${[...new Set(sizes)].sort().join('s, ')}s) at ${unit.display} each.`)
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
      potentialReturn = returnFor(unit, t.price)
      break
    }
  }

  let bonusBet: Quote['bonusBet']
  let totalStake = money(unit.minor * betCount, currency)
  if (req.bonusBetId) {
    if (!caller) throw new Bet365Error('NOT_SIGNED_IN', 'Sign in to use a bonus bet.')
    const bb = (await p.promotions.listBonusBets(caller)).find((b) => b.id === req.bonusBetId)
    if (!bb) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That bonus bet is not available on this account.')
    if (betCount !== 1) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'A bonus bet covers one bet, not a multi-bet slip.')
    if (bb.betTypes && !bb.betTypes.includes(req.betType)) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `This bonus bet can't be used on a ${req.betType.replace(/_/g, ' ')}.`)
    if (bb.minOdds && combinedPrice && combinedPrice.decimal < bb.minOdds.decimal) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `This bonus bet needs odds of ${bb.minOdds.american} or longer.`)
    totalStake = bb.amount
    bonusBet = { id: bb.id, amount: bb.amount, stakeReturned: bb.stakeReturned }
    if (combinedPrice) potentialReturn = returnFor(bb.amount, combinedPrice)
    if (!bb.stakeReturned) {
      potentialReturn = money(potentialReturn!.minor - bb.amount.minor, currency)
      warnings.push('Bonus bet: the stake is not returned with winnings.')
    }
  }

  // Stake rules: bet365's minimum, and the assistant channel's own caps.
  const min = p.betting.capabilities.minStake
  if (!bonusBet && unit.minor < min.minor) throw new Bet365Error('STAKE_TOO_LOW', `Minimum stake is ${money(min.minor, currency).display}.`)
  // bet365's ceiling for the assistant channel; each customer's own allowance sits under it.
  if (!bonusBet && totalStake.minor > config.maxStakeMinor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per slip is ${money(config.maxStakeMinor, currency).display}.`)
  // The customer's assistant allowance: checked at quote time so the read-back is honest.
  if (caller) {
    const allowance = await p.account.getAssistantAllowance(caller)
    if (!allowance.enabled || allowance.paused)
      warnings.push(`Betting through assistants is ${allowance.paused ? 'paused' : 'off'} for this account; the customer can turn it on in bet365.`)
    else {
      if (!bonusBet && totalStake.minor > allowance.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance is ${allowance.perBet.display} a slip.`)
      if (!allowance.betTypes.includes(req.betType)) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance doesn't include ${req.betType.replace(/_/g, ' ')} bets.`)
      if (!allowance.inPlay && rs.some((r) => r.event.status === 'in_play')) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
    }
  }
  if (caller && p.betting.maxStake) {
    const max = await p.betting.maxStake(caller, rs, req.betType)
    if (max && unit.minor > max.minor) throw new Bet365Error('STAKE_TOO_HIGH', `bet365 will accept up to ${max.display} on this bet.`)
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

  // bet365's bet slip service, when wired, is authoritative over everything computed above.
  if (caller && p.betting.priceSlip) quote = { ...quote, ...(await p.betting.priceSlip(caller, req, rs)) }
  if (req.betType === 'same_game_parlay' && !quote.combinedPrice) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'bet365 did not return a same game parlay price.')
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

const worse = (now: Price, then: Price) => now.decimal < then.decimal - 1e-9

/**
 * Place a confirmed quote. Called by the confirmation surface (or by place_bet after an in-chat
 * confirmation). Re-checks everything at the moment of placement: owner, expiry, jurisdiction,
 * location, account state, limits, the assistant's daily cap and the live prices.
 */
/**
 * One decision per quote: the first of execute, cancel or decline wins, atomically, so a cancel
 * can't race a placement and a placed bet can't later be reported as cancelled.
 */
type Claim = 'executing' | 'cancelled' | 'declined'
const claimKey = (quoteId: string) => `quote-claim:${quoteId}`
export async function claimQuote(quoteId: string, claim: Claim): Promise<{ ok: true } | { ok: false; current: Claim | null }> {
  if (await getStore().setIfAbsent(claimKey(quoteId), claim, QUOTE_RECORD_TTL)) return { ok: true }
  return { ok: false, current: await getStore().get<Claim>(claimKey(quoteId)) }
}
const releaseClaim = (quoteId: string) => getStore().del(claimKey(quoteId))

/**
 * Place an approved quote. Called by the approval surface (the bet365 app or page). Re-checks
 * everything at the moment of placement: owner, expiry, jurisdiction, location, account state,
 * limits, the assistant allowance and channel ceilings, and the live prices.
 */
export async function executeQuote(quoteId: string, caller: Caller, p: Providers): Promise<Bet> {
  const first = await loadQuote(quoteId)
  if (!first || first.userId !== caller.userId) throw new Bet365Error('QUOTE_NOT_FOUND')
  if (first.betId) return (await p.betting.getBet(caller, first.betId))!
  const claim = await claimQuote(quoteId, 'executing')
  if (!claim.ok) {
    const again = await loadQuote(quoteId)
    if (again?.betId) return (await p.betting.getBet(caller, again.betId))!
    if (claim.current === 'cancelled' || claim.current === 'declined') throw new Bet365Error('CONFIRMATION_DECLINED', `This bet was ${claim.current}.`)
    throw new Bet365Error('DUPLICATE_REQUEST', 'This bet is already being placed. Check it with get_bet_status.')
  }
  try {
    // One placement at a time per customer, so two approvals can't both fit under one allowance.
    return await withLock(`place:${caller.userId}`, () => placeClaimed(quoteId, caller, p))
  } catch (e) {
    // Nothing was placed: let a later approval (after a re-quote, a top-up...) try again.
    const now = await loadQuote(quoteId)
    if (!now?.betId) await releaseClaim(quoteId)
    throw e
  }
}

async function placeClaimed(quoteId: string, caller: Caller, p: Providers): Promise<Bet> {
  {
    const rec = (await loadQuote(quoteId))!
    if (!rec.pending) throw new Bet365Error('CONFIRMATION_REQUIRED', 'Ask to place this bet first.')
    if (rec.declinedAt || rec.cancelledAt) throw new Bet365Error('CONFIRMATION_DECLINED', rec.cancelledAt ? 'This bet was cancelled.' : undefined)
    if (Date.parse(rec.quote.expiresAt) < Date.now()) throw new Bet365Error('QUOTE_EXPIRED')

    const avail = await availabilityFor(caller, p)
    const inPlay = rec.quote.legs.some((l) => l.inPlay)
    const needed = inPlay ? 'place_in_play' : 'place_pre_match'
    if (!avail.can[needed]) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' ') || undefined, { appLink: avail.appLink })
    if (!avail.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
    await p.saferGambling.assertCanBet(caller, rec.quote.totalStake)
    await assertAllowance(caller, rec.quote, p)

    // Prices now, against the quote.
    const current = await p.odds.resolveSelections(rec.quote.legs.map((l) => l.selectionId))
    const legs: QuotedLeg[] = []
    const moved: string[] = []
    for (const l of rec.quote.legs) {
      const c = current.get(l.selectionId)
      if (!c || c.selection.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
      if (c.selection.price.decimal !== l.price.decimal) {
        moved.push(`${l.label}: ${l.price.american} → ${c.selection.price.american}`)
        if (rec.pending.priceChange === 'reject' || worse(c.selection.price, l.price))
          throw new Bet365Error('PRICE_CHANGED', `Prices moved: ${moved.join('; ')}. Quote again to see the new prices.`)
      }
      legs.push({ ...l, price: c.selection.price })
    }

    const bet = await p.betting.placeBet(caller, { quote: rec.quote, legs, idempotencyKey: rec.pending.idempotencyKey, channel: rec.pending.channel })
    const latest = (await loadQuote(quoteId))!
    latest.betId = bet.betId
    latest.quote = { ...latest.quote, status: 'placed' }
    await saveQuote(latest)
    await audit(caller, 'bet_placed', { quoteId, betId: bet.betId, stake: bet.stake, legs: legs.map((l) => l.selectionId), priceMoves: moved, channel: rec.pending.channel })
    return bet
  }
}

/** The customer's assistant allowance and bet365's channel ceiling, at the moment of placement. */
async function assertAllowance(caller: Caller, quote: Quote, p: Providers) {
  const a = await p.account.getAssistantAllowance(caller)
  const stake = quote.bonusBet ? money(0, quote.totalStake.currency) : quote.totalStake
  if (!a.enabled) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is off for this account. The customer can turn it on in bet365.')
  if (a.paused) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is paused for this account.')
  if (stake.minor > a.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance of ${a.perBet.display} a slip.`)
  if (stake.minor > a.remainingToday.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance for today: ${a.remainingToday.display} left of ${a.perDay.display}.`)
  if (a.usedToday.minor + stake.minor > config.dailyStakeMinor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per day is ${money(config.dailyStakeMinor, stake.currency).display}.`)
  if (!a.inPlay && quote.legs.some((l) => l.inPlay)) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
  if (!a.betTypes.includes(quote.betType)) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance doesn't include ${quote.betType.replace(/_/g, ' ')} bets.`)
}

/** Where a quote stands, in the customer's terms (after Robinhood's approval states). */
export function quoteState(rec: QuoteRecord): 'quoted' | 'pending_approval' | 'placed' | 'declined' | 'cancelled' | 'expired' {
  if (rec.betId) return 'placed'
  if (rec.cancelledAt) return 'cancelled'
  if (rec.declinedAt) return 'declined'
  if (Date.parse(rec.quote.expiresAt) < Date.now()) return 'expired'
  return rec.pending ? 'pending_approval' : 'quoted'
}

/** Append-only audit trail per customer: every money action through the assistant channel. */
export async function audit(caller: Caller, action: string, details: Record<string, unknown>) {
  await getStore().push(`audit:${caller.userId}`, { at: new Date().toISOString(), action, client: caller.clientId, host: caller.host, ...details }, 1000)
}


