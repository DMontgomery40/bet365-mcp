// Quoting and placing. A quote pins the exact legs, prices, stake and customer on the server;
// placing only ever takes a quote id, so nothing the model says later can change what is bet.
// Placement happens in one place, `executeQuote`, after the customer has confirmed.
import { Bet365Error, isBet365Error, type ErrorCode } from '../canonical/errors'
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
  /** Set just before bet365 is asked to place it. From then on the bet may exist even if we never heard back. */
  attempted?: boolean
  approvalId?: string
  declinedAt?: string
  cancelledAt?: string
  /**
   * The last approval that did not go through, so the assistant can say why. `final` means the
   * quote is finished and has to be quoted again; otherwise the same quote can still be approved.
   */
  failure?: { at: string; code: ErrorCode; message: string; final: boolean }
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
  sport: r.event.sport,
  league: r.event.league.name,
  marketType: r.market.type,
  line: r.selection.line,
})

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
      payout = (stake) => returnFor(stake, t.price)
      potentialReturn = payout(unit)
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
      // The daily budget is enforced at approval (it rolls); say now if it wouldn't fit.
      if (!bonusBet && totalStake.minor > allowance.remainingToday.minor)
        warnings.push(`Over today's assistant allowance (${allowance.remainingToday.display} left of ${allowance.perDay.display}): it would be refused at approval.`)
    }
    // The customer's own limits and balance are enforced at approval too; say now if they'd stop it.
    if (!bonusBet) {
      try {
        await p.saferGambling.assertCanBet(caller, totalStake)
      } catch (e) {
        if (!isBet365Error(e) || e.code !== 'LIMIT_REACHED') throw e
        warnings.push(`${e.message} It would be refused at approval.`)
      }
      const balance = await p.account.getBalance(caller)
      if (balance.total.minor < totalStake.minor) warnings.push(`The balance is ${balance.total.display}; this slip needs ${totalStake.display}.`)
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

/**
 * One decision per quote: the first of execute, cancel or decline wins, atomically, so a cancel
 * can't race a placement and a placed bet can't later be reported as cancelled. `failed` is set
 * when an approval was refused for good.
 */
type Claim = 'executing' | 'cancelled' | 'declined' | 'failed'
const claimKey = (quoteId: string) => `quote-claim:${quoteId}`
export async function claimQuote(quoteId: string, claim: Claim): Promise<{ ok: true } | { ok: false; current: Claim | null }> {
  if (await getStore().setIfAbsent(claimKey(quoteId), claim, QUOTE_RECORD_TTL)) return { ok: true }
  return { ok: false, current: await getStore().get<Claim>(claimKey(quoteId)) }
}
const releaseClaim = (quoteId: string) => getStore().del(claimKey(quoteId))

/**
 * What an error from an approval means, in one place for bets, cash outs and edits.
 *  - `happened`: 'no' when bet365 definitely did nothing; 'unknown' when it may have acted and we
 *    never heard (a timeout, a fault); 'decided' when another request already settled the matter.
 *  - `final`: the request is finished and has to be started again. Otherwise the same request can
 *    still be approved, which repeats the same call with the same idempotency key.
 */
export function outcomeOf(e: unknown): { happened: 'no' | 'unknown' | 'decided'; final: boolean } {
  if (!isBet365Error(e) || e.code === 'UPSTREAM_UNAVAILABLE') return { happened: 'unknown', final: false }
  if (e.code === 'DUPLICATE_REQUEST') return { happened: 'decided', final: false }
  // Nothing about the request itself was wrong: a location check to do, or a service not connected.
  if (e.code === 'LOCATION_REQUIRED' || e.code === 'NOT_WIRED') return { happened: 'no', final: false }
  return { happened: 'no', final: true }
}
const AGAIN = 'This bet could not be placed when it was approved. Quote it again.'

/**
 * A placement whose answer may have been lost: ask bet365 whether the bet exists before saying
 * anything about the quote. Returns the record, marked placed if the bet was found.
 */
export async function recoverPlacement(caller: Caller, rec: QuoteRecord, p: Providers): Promise<QuoteRecord> {
  if (rec.betId || !rec.pending || !rec.attempted) return rec
  const found = await p.betting.findByIdempotencyKey(caller, rec.pending.idempotencyKey).catch(() => null)
  if (!found || found.status === 'rejected') return rec
  const placed: QuoteRecord = { ...rec, betId: found.betId, failure: undefined, quote: { ...rec.quote, status: 'placed' } }
  await bookkeeping('record a recovered bet on its quote', () => saveQuote(placed))
  return placed
}

/**
 * Place an approved quote. Called by the approval surface (the bet365 app or page). Re-checks
 * everything at the moment of placement: owner, expiry, the events, markets, lines and prices as
 * they are now, jurisdiction, location, account state, limits, the assistant allowance and the
 * channel ceilings.
 */
export async function executeQuote(quoteId: string, caller: Caller, p: Providers): Promise<Bet> {
  const loaded = await loadQuote(quoteId)
  if (!loaded || loaded.userId !== caller.userId) throw new Bet365Error('QUOTE_NOT_FOUND')
  const first = await recoverPlacement(caller, loaded, p)
  if (first.betId) return (await p.betting.getBet(caller, first.betId))!
  const claim = await claimQuote(quoteId, 'executing')
  if (!claim.ok) {
    const latest = await loadQuote(quoteId)
    const again = latest && (await recoverPlacement(caller, latest, p))
    if (again?.betId) return (await p.betting.getBet(caller, again.betId))!
    if (claim.current === 'cancelled' || claim.current === 'declined') throw new Bet365Error('CONFIRMATION_DECLINED', `This bet was ${claim.current}.`)
    if (claim.current === 'failed') throw new Bet365Error('QUOTE_EXPIRED', AGAIN)
    throw new Bet365Error('DUPLICATE_REQUEST', 'This bet is already being placed. Check it with get_bet_status.')
  }
  try {
    // One placement at a time per customer, so two approvals can't both fit under one allowance.
    return await withLock(`place:${caller.userId}`, () => placeClaimed(quoteId, caller, p))
  } catch (e) {
    // Nothing was placed. Keep the reason where get_bet_status can find it, and settle the quote:
    // a definite refusal finishes it; a fault that says nothing about the bet leaves it approvable.
    const { final } = outcomeOf(e)
    await bookkeeping('record a failed approval', async () => {
      const rec = await loadQuote(quoteId)
      if (!rec || rec.betId) return
      rec.failure = { at: new Date().toISOString(), code: isBet365Error(e) ? e.code : 'UPSTREAM_UNAVAILABLE', message: isBet365Error(e) ? e.message : 'bet365 did not answer.', final }
      if (final) rec.quote = { ...rec.quote, status: 'rejected' }
      await saveQuote(rec)
      await audit(caller, 'bet_approval_failed', { quoteId, code: rec.failure.code, final })
    })
    await bookkeeping('settle the claim', () => (final ? getStore().set(claimKey(quoteId), 'failed' satisfies Claim, QUOTE_RECORD_TTL) : releaseClaim(quoteId)))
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

async function placeClaimed(quoteId: string, caller: Caller, p: Providers): Promise<Bet> {
  const rec = (await loadQuote(quoteId))!
  if (!rec.pending) throw new Bet365Error('CONFIRMATION_REQUIRED', 'Ask to place this bet first.')
  if (rec.declinedAt || rec.cancelledAt) throw new Bet365Error('CONFIRMATION_DECLINED', rec.cancelledAt ? 'This bet was cancelled.' : undefined)
  if (rec.failure?.final) throw new Bet365Error('QUOTE_EXPIRED', AGAIN)
  if (Date.parse(rec.quote.expiresAt) < Date.now()) throw new Bet365Error('QUOTE_EXPIRED')

  // The events, markets, lines and prices as they are now, against what was quoted. A game that
  // kicked off, a suspended market or a moved line each stop the bet even when the price is the same.
  // A teaser's lines and price come from bet365's teaser table, not from the live legs, so only
  // the state of its events and markets is checked here; bet365 prices it again when it is placed.
  const teaser = rec.quote.betType === 'teaser'
  const legs = await recheckLegs(rec.quote.legs, rec.pending.priceChange, p, { lines: !teaser, prices: !teaser }, await oddsFormatOf(caller, p))
  const inPlay = legs.some((l) => l.inPlay)
  // A slip of several bets (singles, a round robin, a system) was priced as a whole at the quoted
  // prices. Any move, even a better one, would leave its total out of step: quote it again.
  if (rec.quote.betCount !== 1 && legs.some((l) => l.moved))
    throw new Bet365Error('PRICE_CHANGED', `Prices moved: ${legs.flatMap((l) => (l.moved ? [l.moved] : [])).join('; ')}. A slip of several bets is only placed at the prices quoted. Quote again to see the new prices.`)

  const avail = await availabilityFor(caller, p)
  if (!avail.can[inPlay ? 'place_in_play' : 'place_pre_match']) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' ') || undefined, { appLink: avail.appLink })
  if (!avail.locationVerified) throw new Bet365Error('LOCATION_REQUIRED')
  await p.saferGambling.assertCanBet(caller, rec.quote.totalStake)
  await assertAllowance(caller, { stake: rec.quote.bonusBet ? money(0, rec.quote.totalStake.currency) : rec.quote.totalStake, inPlay, betType: rec.quote.betType }, p)

  const key = rec.pending.idempotencyKey
  // Written before bet365 is asked: if this can't be recorded, nothing is placed. Afterwards the
  // bet may exist whatever happens to the answer, and every later check looks for it first.
  await saveQuote({ ...rec, attempted: true })
  let bet: Bet
  try {
    bet = await p.betting.placeBet(caller, { quote: rec.quote, legs: legs.map((l) => l.leg), idempotencyKey: key, channel: rec.pending.channel })
  } catch (e) {
    // bet365 may have placed it before failing to answer: look before calling this a failure.
    const found = await p.betting.findByIdempotencyKey(caller, key).catch(() => null)
    if (!found) throw e
    bet = found
  }
  if (bet.status === 'rejected') throw new Bet365Error('BET_REJECTED')

  // The bet exists from here on. Nothing below may turn that into "nothing was placed".
  await bookkeeping('record a placed bet on its quote', async () => {
    const latest = (await loadQuote(quoteId))!
    latest.betId = bet.betId
    latest.quote = { ...latest.quote, status: 'placed' }
    await saveQuote(latest)
  })
  const moved = legs.flatMap((l) => (l.moved ? [l.moved] : []))
  await audit(caller, 'bet_placed', { quoteId, betId: bet.betId, stake: bet.stake, legs: legs.map((l) => l.leg.selectionId), priceMoves: moved, channel: rec.pending.channel })
  return bet
}

/**
 * Check quoted legs against the live event, market, line and price. Returns each leg at the price
 * it would be placed at, or throws the reason the slip can't go ahead as quoted.
 */
export async function recheckLegs(
  quoted: QuotedLeg[],
  priceChange: 'reject' | 'accept_better',
  p: Providers,
  check: { lines: boolean; prices: boolean } = { lines: true, prices: true },
  /** The format to name moved prices in: the customer's. */
  format: OddsFormat = DEFAULT_ODDS_FORMAT,
): Promise<{ leg: QuotedLeg; inPlay: boolean; moved?: string }[]> {
  const current = await p.odds.resolveSelections(quoted.map((l) => l.selectionId))
  const out: { leg: QuotedLeg; inPlay: boolean; moved?: string }[] = []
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
    if (check.lines && l.line !== undefined && c.selection.line !== undefined && c.selection.line !== l.line)
      throw new Bet365Error('PRICE_CHANGED', `The line moved: ${l.label} is now ${c.selection.label}. Quote again to see it.`)
    let moved: string | undefined
    if (check.prices && !samePrice(c.selection.price, l.price)) {
      moved = `${l.label}: ${showPrice(l.price, format)} → ${showPrice(c.selection.price, format)}`
      moves.push(moved)
      if (priceChange === 'reject' || shorterThan(c.selection.price, l.price)) throw new Bet365Error('PRICE_CHANGED', `Prices moved: ${moves.join('; ')}. Quote again to see the new prices.`)
    }
    out.push({ leg: check.prices ? { ...l, price: c.selection.price } : l, inPlay, moved })
  }
  return out
}

/**
 * The customer's assistant allowance and bet365's channel ceilings, at the moment money is staked.
 * Every stake an assistant causes goes through this: a new bet, and the re-stake of an edited one.
 * `newMoney: false` is for an edit: the same money staked again, so the per-slip ceilings and the
 * rules apply but it neither needs nor uses any of the day's budget.
 */
export async function assertAllowance(caller: Caller, slip: { stake: Money; inPlay: boolean; betType: BetType; newMoney?: boolean }, p: Providers) {
  const a = await p.account.getAssistantAllowance(caller)
  const { stake } = slip
  if (!a.enabled) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is off for this account. The customer can turn it on in bet365.')
  if (a.paused) throw new Bet365Error('ASSISTANT_STAKE_CAP', 'Betting through assistants is paused for this account.')
  if (stake.minor > config.maxStakeMinor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per slip is ${money(config.maxStakeMinor, stake.currency).display}.`)
  if (stake.minor > a.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance of ${a.perBet.display} a slip.`)
  if (slip.newMoney !== false) {
    if (stake.minor > a.remainingToday.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance for today: ${a.remainingToday.display} left of ${a.perDay.display}.`)
    if (a.usedToday.minor + stake.minor > config.dailyStakeMinor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Through an assistant the most per day is ${money(config.dailyStakeMinor, stake.currency).display}.`)
  }
  if (!a.inPlay && slip.inPlay) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
  if (!a.betTypes.includes(slip.betType)) throw new Bet365Error('ASSISTANT_STAKE_CAP', `The customer's assistant allowance doesn't include ${slip.betType.replace(/_/g, ' ')} bets.`)
  /** The most one slip may stake through an assistant for this customer, in their currency. */
  return { maxStake: money(Math.min(a.perBet.minor, config.maxStakeMinor), stake.currency) }
}

/** Where a quote stands, in the customer's terms (after Robinhood's approval states). */
export function quoteState(rec: QuoteRecord): 'quoted' | 'pending_approval' | 'placed' | 'declined' | 'cancelled' | 'failed' | 'expired' {
  if (rec.betId) return 'placed'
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
