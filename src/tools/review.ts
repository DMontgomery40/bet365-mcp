// A review of the customer's own settled bets: totals, then the same figures split several ways.
// It reports what happened and nothing else: no tips, no selections, no suggested stakes. The net
// result is stated plainly, losses included, the way an activity statement would.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { decimalOf, money, price, shorterThan, showPrice } from '../canonical/price'
import { IsoTime, Money, type Bet, type MarketType, type OddsFormat } from '../canonical/schemas'
import { SPORT_CATALOG, sportFromText, sportName } from '../canonical/sports'
import { timeZoneFor } from '../jurisdiction'
import { recordReviewUptake } from '../suggestions'
import { defineTool, ok, requireCaller } from './define'
import { requireCapability } from './account'

const PAGE = 100
/** The most bets one review reads. Beyond it the review covers the most recent and says so. */
const MAX_BETS = 2000
const DAY = 864e5

const DIMENSIONS = ['sport', 'market', 'bet_type', 'odds', 'stake', 'month', 'timing'] as const
type Dimension = (typeof DIMENSIONS)[number]
const DIMENSION_LABEL: Record<Dimension, string> = { sport: 'By sport', market: 'By market', bet_type: 'By bet type', odds: 'By odds', stake: 'By stake', month: 'By month', timing: 'By timing' }

const Group = z.object({
  by: z.enum(DIMENSIONS),
  label: z.string(),
  bets: z.number().int(),
  staked: Money,
  returned: Money,
  net: Money.describe('Returned minus staked: negative means a loss'),
  won: z.number().int(),
  lost: z.number().int(),
})

const Standout = z.object({ reference: z.string(), description: z.string(), net: Money, placedAt: IsoTime })

export const BettingReview = z
  .object({
    from: IsoTime,
    to: IsoTime.describe('The last moment the period covers'),
    bets: z.number().int().describe('Settled bets in the period'),
    staked: Money,
    returned: Money,
    net: Money.describe('Returned minus staked: negative means the customer is down over the period'),
    won: z.number().int(),
    lost: z.number().int(),
    void: z.number().int(),
    cashedOut: z.number().int(),
    averageStake: Money.optional(),
    breakdown: z.array(Group).describe('The same figures split by sport, market, bet type, odds, stake size, month and pre-match or in-play'),
    closingPrice: z
      .object({ legs: z.number().int(), better: z.number().int(), worse: z.number().int() })
      .optional()
      .describe('Where bet365 keeps closing prices: on how many legs the price taken was better or worse than the last price before the start'),
    biggestWin: Standout.optional(),
    biggestLoss: Standout.optional(),
    longestLosingRun: z.number().int(),
    openBets: z.number().int().describe('Open bets, which the figures leave out'),
    truncated: z.boolean().describe('True when the period held more bets than one review reads; the figures then cover the most recent'),
    saferGamblingUrl: z.string(),
  })
  .describe("A review of the customer's settled bets over a period")

const MARKET_LABEL: Partial<Record<MarketType, string>> = {
  moneyline: 'Money line', result_1x2: 'Match result', spread: 'Spread / handicap', total: 'Totals', team_total: 'Team totals', player_prop: 'Player props',
  both_teams_to_score: 'Both teams to score', race_winner: 'Race winner', each_way: 'Each way', futures: 'Futures',
}
const titled = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

const ODDS_EDGES = [1.5, 2, 3, 5, 10]
/** The odds bands, with their edges named in the customer's odds format (1.50 / 1/2 / -200). */
function oddsBands(format: OddsFormat): [number, string][] {
  const at = (d: number) => showPrice(price(d), format)
  return [
    [ODDS_EDGES[0], `Shorter than ${at(ODDS_EDGES[0])}`],
    ...ODDS_EDGES.slice(1).map((top, i): [number, string] => [top, `${at(ODDS_EDGES[i])} up to ${at(top)}`]),
    [Infinity, `${at(ODDS_EDGES.at(-1)!)} or longer`],
  ]
}
const STAKE_BANDS: [number, string][] = [[500, 'Under 5'], [1000, '5 to 9.99'], [2500, '10 to 24.99'], [5000, '25 to 49.99'], [Infinity, '50 or more']]
const band = (value: number, bands: [number, string][]) => bands.find(([top]) => value < top)![1]

/** Real money staked: the stake at placement, and nothing for a bonus bet. */
const stakedOn = (b: Bet) => (b.bonusBetUsed ? 0 : (b.originalStake ?? b.stake).minor)
const netOf = (b: Bet) => (b.returned?.minor ?? 0) - stakedOn(b)

function labelsFor(b: Bet, timeZone: string, oddsBand: [number, string][]): Record<Dimension, string> {
  const one = <T,>(values: (T | undefined)[]) => (values.every((v) => v !== undefined && v === values[0]) ? values[0] : undefined)
  const sport = one(b.legs.map((l) => l.sport))
  const market = one(b.legs.map((l) => l.marketType))
  return {
    sport: sport ? sportName(sport) : b.legs.some((l) => !l.sport) ? 'Not recorded' : 'Several sports',
    market: b.legs.length > 1 ? 'Several legs' : market ? (MARKET_LABEL[market] ?? titled(market)) : 'Not recorded',
    bet_type: titled(b.betType),
    odds: b.price ? band(decimalOf(b.price), oddsBand) : 'Not recorded',
    stake: band((b.originalStake ?? b.stake).minor, STAKE_BANDS),
    month: new Date(b.placedAt).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone }),
    timing: b.legs.some((l) => l.inPlay) ? 'In-play' : 'Pre-match',
  }
}

const day = (iso: string, timeZone: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone })

const BARE_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** The instant a calendar day begins in a time zone. */
function dayStart(y: number, m: number, d: number, timeZone: string): number {
  const wall = Date.UTC(y, m - 1, d)
  // The zone's offset from UTC at an instant, read from its wall clock at that instant.
  const offset = (t: number) => {
    const f = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(t).map((x) => [x.type, Number(x.value)]))
    return Date.UTC(f.year, f.month - 1, f.day, f.hour, f.minute, f.second) - t
  }
  // Twice, so a day that begins on the other side of a clock change gets that side's offset.
  return wall - offset(wall - offset(wall))
}

/**
 * A date the customer gave, as an instant. A bare YYYY-MM-DD is a whole day in the account's time
 * zone: as the start of a period, the moment it begins; as the end, the moment the next day begins,
 * so a period up to the 21st takes in all of the 21st. A full timestamp is taken exactly as given.
 */
export function parseDay(text: string | undefined, name: string, timeZone: string, edge: 'start' | 'end'): number | undefined {
  if (!text) return undefined
  const unreadable = () => new Bet365Error('NOT_FOUND', `Couldn't read "${text}" as a date for ${name}. Use YYYY-MM-DD.`)
  const bare = BARE_DAY.exec(text.trim())
  if (bare) {
    const [y, m, d] = bare.slice(1).map(Number)
    const given = new Date(Date.UTC(y, m - 1, d))
    if (given.getUTCMonth() !== m - 1 || given.getUTCDate() !== d) throw unreadable()
    const day = new Date(Date.UTC(y, m - 1, d + (edge === 'end' ? 1 : 0)))
    return dayStart(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), timeZone)
  }
  const t = Date.parse(text)
  if (!Number.isFinite(t)) throw unreadable()
  return t
}

export const getBettingReview = defineTool({
  name: 'get_betting_review',
  title: 'Betting review',
  guide: {
    returns:
      "A review of the customer's settled bets on bet365 over a period (the last 12 months unless dates are given): staked, returned and the net result, then the same by sport, market, bet type, odds, stake size, month and pre-match or in-play, with the biggest win and loss, the longest run of losing bets, and how often the price taken beat the closing price where bet365 keeps it",
    when: 'the customer asks how their betting has gone or wants their history looked at',
    examples: ['how have my bets gone this season', 'am I up or down this year', 'break down my betting by sport'],
    caveats: 'It reports past bets only and suggests none',
    notFor: 'a list of individual bets (list_bets)',
  },
  input: z.object({
    from: z.string().max(30).optional().describe('First day to include, YYYY-MM-DD, in the account’s time zone. Default: 12 months ago'),
    to: z.string().max(30).optional().describe('Last day to include, YYYY-MM-DD: the whole of that day, in the account’s time zone. Default: now'),
    sport: z.string().max(40).optional().describe('Only bets on this sport, as the customer said it'),
  }),
  output: z.object({ review: BettingReview }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    await requireCapability(caller, 'view_account', ctx)
    const { account: accounts, betting } = ctx.providers
    const account = await accounts.getAccount(caller)
    const tz = timeZoneFor(account.jurisdiction)
    // A bare date is a whole day where the customer is: `to` runs to the end of its day.
    const to = parseDay(args.to, 'to', tz, 'end') ?? Date.now()
    const from = parseDay(args.from, 'from', tz, 'start') ?? to - 365 * DAY
    if (from >= to) throw new Bet365Error('NOT_FOUND', 'The start date has to be before the end date.')
    const sport = sportFromText(args.sport)
    // A sport the customer named that matches none is answered as such, never with every sport.
    if (args.sport && !sport)
      throw new Bet365Error('NOT_FOUND', `Found nothing for "${args.sport}": it doesn't match a sport bet365 offers, so no bets were reviewed. Ask for one of these instead: ${SPORT_CATALOG.filter((s) => s.slug !== 'other').map((s) => s.name).join(', ')}; or leave the sport out to review every sport.`)
    await recordReviewUptake(caller)

    // Read the period a page at a time, newest first.
    const bets: Bet[] = []
    const seen = new Set<string>()
    let after: { placedAt: string; betId: string } | undefined
    let truncated = false
    for (;;) {
      const page = await betting.listBets(caller, { status: 'settled', limit: PAGE, from: new Date(from).toISOString(), to: new Date(to).toISOString(), sport, after })
      // Counted once each, even if a bet365 page overlaps the one before it.
      const fresh = page.filter((b) => !seen.has(b.betId))
      for (const b of fresh) seen.add(b.betId)
      bets.push(...fresh)
      const last = page.at(-1)
      if (page.length < PAGE || !last || !fresh.length) break
      if (bets.length >= MAX_BETS) {
        truncated = true
        break
      }
      after = { placedAt: last.placedAt, betId: last.betId }
    }
    // Every open bet, a page at a time as above, so the count never stops at one page.
    const open = new Set<string>()
    let openAfter: { placedAt: string; betId: string } | undefined
    for (;;) {
      const page = await betting.listBets(caller, { status: 'open', limit: PAGE, after: openAfter })
      const fresh = page.filter((b) => !open.has(b.betId))
      for (const b of fresh) open.add(b.betId)
      const last = page.at(-1)
      if (page.length < PAGE || !last || !fresh.length) break
      openAfter = { placedAt: last.placedAt, betId: last.betId }
    }
    const openBets = open.size

    const m = (minor: number) => money(minor, account.currency)
    const sum = (list: Bet[], f: (b: Bet) => number) => list.reduce((s, b) => s + f(b), 0)
    const figures = (list: Bet[]) => {
      const staked = sum(list, stakedOn)
      const returned = sum(list, (b) => b.returned?.minor ?? 0)
      return { bets: list.length, staked: m(staked), returned: m(returned), net: m(returned - staked), won: list.filter((b) => b.status === 'won').length, lost: list.filter((b) => b.status === 'lost').length }
    }

    const ODDS_BANDS = oddsBands(account.oddsFormat)
    const labelled = bets.map((b) => ({ bet: b, labels: labelsFor(b, tz, ODDS_BANDS) }))
    const breakdown: z.infer<typeof Group>[] = []
    for (const by of DIMENSIONS) {
      const groups = new Map<string, Bet[]>()
      for (const { bet, labels } of labelled) groups.set(labels[by], [...(groups.get(labels[by]) ?? []), bet])
      const rows = [...groups].map(([label, list]) => ({ by, label, ...figures(list), first: Math.min(...list.map((b) => Date.parse(b.placedAt))) }))
      // Months run in order; bands keep their natural order; everything else, most bets first.
      const order = by === 'odds' ? ODDS_BANDS.map((b) => b[1]) : by === 'stake' ? STAKE_BANDS.map((b) => b[1]) : null
      rows.sort((a, b) => (by === 'month' ? a.first - b.first : order ? order.indexOf(a.label) - order.indexOf(b.label) : b.bets - a.bets))
      breakdown.push(...rows.map(({ first: _first, ...row }) => row))
    }

    const closingLegs = bets.flatMap((b) => b.legs).filter((l) => l.closingPrice)
    const closingPrice = closingLegs.length
      ? { legs: closingLegs.length, better: closingLegs.filter((l) => shorterThan(l.closingPrice!, l.price)).length, worse: closingLegs.filter((l) => shorterThan(l.price, l.closingPrice!)).length }
      : undefined

    const standout = (b: Bet | undefined) => (b ? { reference: b.reference, description: `${titled(b.betType)}: ${b.legs.map((l) => l.label).join(' + ')}${b.legs.length === 1 ? `, ${b.legs[0].eventName}` : ''}`, net: m(netOf(b)), placedAt: b.placedAt } : undefined)
    const byNet = [...bets].sort((a, b) => netOf(b) - netOf(a))
    const biggestWin = byNet[0] && netOf(byNet[0]) > 0 ? standout(byNet[0]) : undefined
    const biggestLoss = byNet.at(-1) && netOf(byNet.at(-1)!) < 0 ? standout(byNet.at(-1)) : undefined
    let run = 0
    let longestLosingRun = 0
    for (const b of [...bets].sort((a, b) => Date.parse(a.settledAt ?? a.placedAt) - Date.parse(b.settledAt ?? b.placedAt))) {
      run = b.status === 'lost' ? run + 1 : 0
      longestLosingRun = Math.max(longestLosingRun, run)
    }

    const totals = figures(bets)
    const realStakes = bets.filter((b) => !b.bonusBetUsed)
    const saferGamblingUrl = accounts.links(caller).saferGambling
    const review: z.infer<typeof BettingReview> = {
      from: new Date(from).toISOString(),
      // `to` is where the period stops (bets before it count): the last moment covered is just before.
      to: new Date(to - 1).toISOString(),
      ...totals,
      void: bets.filter((b) => b.status === 'void').length,
      cashedOut: bets.filter((b) => b.status === 'cashed_out').length,
      averageStake: realStakes.length ? m(Math.round(totals.staked.minor / realStakes.length)) : undefined,
      breakdown,
      closingPrice,
      biggestWin,
      biggestLoss,
      longestLosingRun,
      openBets,
      truncated,
      saferGamblingUrl,
    }

    const period = `${day(review.from, tz)} to ${day(review.to, tz)}${sport ? `, ${sportName(sport)}` : ''}`
    if (!bets.length) return ok({ review }, `No settled bets from ${period}.${openBets ? ` ${openBets} open bet${openBets === 1 ? '' : 's'}.` : ''}`)
    const signed = (x: z.infer<typeof Money>) => (x.minor > 0 ? `+${x.display}` : x.display)
    const lines = [
      `Betting review, ${period}: ${review.bets} settled bets. Staked ${review.staked.display}, returned ${review.returned.display}, net result ${signed(review.net)}. Won ${review.won}, lost ${review.lost}, void ${review.void}, cashed out ${review.cashedOut}.${review.averageStake ? ` Average stake ${review.averageStake.display}.` : ''}`,
      ...DIMENSIONS.map((by) => `${DIMENSION_LABEL[by]}: ` + breakdown.filter((g) => g.by === by).map((g) => `${g.label} ${g.bets} bets, net ${signed(g.net)} (won ${g.won}, lost ${g.lost})`).join('; ')),
      closingPrice ? `Price taken against the closing price, ${closingPrice.legs} legs: better on ${closingPrice.better}, worse on ${closingPrice.worse}.` : '',
      biggestWin ? `Biggest win: ${signed(biggestWin.net)} on ${biggestWin.reference} (${biggestWin.description}, ${day(biggestWin.placedAt, tz)}).` : '',
      biggestLoss ? `Biggest loss: ${signed(biggestLoss.net)} on ${biggestLoss.reference} (${biggestLoss.description}, ${day(biggestLoss.placedAt, tz)}).` : '',
      `Longest run of losing bets: ${longestLosingRun}.`,
      openBets ? `${openBets} open bet${openBets === 1 ? ' is' : 's are'} not included.` : '',
      truncated ? `The period holds more than ${MAX_BETS} bets; these figures cover the most recent ${bets.length}. Ask for a shorter period for exact totals.` : '',
      `Limits, time-outs and other safer gambling tools: ${saferGamblingUrl}`,
    ]
    return ok({ review }, lines.filter(Boolean).join('\n'))
  },
})
