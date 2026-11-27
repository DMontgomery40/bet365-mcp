// Odds tools: work logged out, pre-match and in-play. They never suggest a bet; they answer.
// Who is shown prices is decided once, by `priceAccess` (src/prices.ts), for these tools and the
// sports card alike. Where it withholds them a tool still answers with what is not a price (the
// games, start times, scores) and says why, in its text and in `pricesWithheld`; prices are read
// only when they may be shown.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { showPrice } from '../canonical/price'
import { Availability, Event, Market, MarketType, type OddsFormat, type Price } from '../canonical/schemas'
import { sportFromText } from '../canonical/sports'
import { teamMatches } from '../lib/names'
import { statMatches } from '../providers/odds-api-io/odds'
import { timeZoneFor } from '../jurisdiction'
import { PricesWithheld, priceAccess } from '../prices'
import { defineTool, oddsFormatFor, ok, type ToolContext } from './define'
import { Suggestion, suggestionLine, teamNewsSuggestion } from '../suggestions'
import { GameWeather, getEventWeather } from '../weather'

const kickoff = (iso: string, tz = 'UTC') =>
  new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

const EventRow = Event.extend({
  kickoff: z.string().describe("Start time in the customer's local time zone (UTC when not signed in), e.g. \"Sun, Nov 22, 6:00 PM GMT\""),
  headline: z.array(Market).describe('Money line (or full time result) and main total'),
})

/** A selection as text: the name, the price and the id quote_bet_slip takes. Text-only hosts bet from this. */
export const selectionText = (s: { name: string; price: Price; id: string; status?: string }, format: OddsFormat) => `${s.name} ${showPrice(s.price, format)}${s.status && s.status !== 'open' ? ' (suspended)' : ''} [${s.id}]`
/** One market as a line of text. */
export const marketLine = (m: z.infer<typeof Market>, format: OddsFormat, name = m.name) => `${name}${m.status !== 'open' ? ' (suspended)' : ''}: ` + m.selections.map((s) => selectionText(s, format)).join(', ')
/** What a signed-in customer can't do here, said in the text as well as in the availability block. */
const availabilityNote = (ctx: ToolContext, a: z.infer<typeof Availability>) => (ctx.caller && a.reasons.length ? `\n${a.reasons.join(' ')}` : '')
const TEXT_MARKETS = 20

const HEADLINE: MarketType[] = ['moneyline', 'result_1x2', 'total']
const MAIN: MarketType[] = ['moneyline', 'result_1x2', 'spread', 'total']

/** Market types that come as a ladder of lines: one main line and its alternates. */
const LADDERS: MarketType[] = ['spread', 'total', 'team_total']
const ladderKey = (m: z.infer<typeof Market>) => `${m.type}|${m.period}|${m.name}|${m.player?.name ?? ''}|${m.stat ?? ''}`

/**
 * Keeps, in each ladder (spreads, totals, each team total), every main line and the `perSide` lines
 * either side of it; a ladder with no main line is centred on its middle line. A main line is never
 * left out, even where two ladders share a name and so a key. Other markets are kept as they are.
 * Returns the markets in their own order, how many were left out, and each kept ladder line's
 * distance in lines from the nearest main line (main lines and other markets are absent: 0).
 */
export function windowAlternates(markets: z.infer<typeof Market>[], perSide: number) {
  const ladders = new Map<string, z.infer<typeof Market>[]>()
  for (const m of markets) if (LADDERS.includes(m.type) && m.line != null) ladders.set(ladderKey(m), [...(ladders.get(ladderKey(m)) ?? []), m])
  const distance = new Map<string, number>()
  const dropped = new Set<z.infer<typeof Market>>()
  for (const ladder of ladders.values()) {
    const sorted = [...ladder].sort((a, b) => a.line! - b.line!)
    const mains = sorted.flatMap((m, i) => (m.isMainLine === true ? [i] : []))
    const centres = mains.length ? mains : [Math.floor((sorted.length - 1) / 2)]
    sorted.forEach((m, i) => {
      const d = Math.min(...centres.map((c) => Math.abs(i - c)))
      if (d > perSide && m.isMainLine !== true) dropped.add(m)
      else if (d) distance.set(m.id, d)
    })
  }
  return { markets: markets.filter((m) => !dropped.has(m)), omitted: dropped.size, distance }
}

/**
 * The widest of `windows` (lines either side of each main line) whose markets measure within
 * `budget` by `size`, so a game with 150+ alternate lines (an NFL game: ~78 spreads and ~80 totals,
 * about 127,000 characters of markets) still fits the host's result limit instead of failing with
 * RESULT_TOO_LARGE. The last window is used when none fits; `src/server.ts` still has the last word.
 */
export function fitAlternates(markets: z.infer<typeof Market>[], budget: number, windows: number[], size = (ms: z.infer<typeof Market>[]) => JSON.stringify(ms).length) {
  let fit = windowAlternates(markets, windows.at(-1) ?? 0)
  for (const w of windows) {
    const tried = windowAlternates(markets, w)
    if (size(tried.markets) <= budget) {
      fit = tried
      break
    }
  }
  return fit
}

/** Alternate lines get_event_markets keeps either side of each main line, widest first. */
const EVENT_ALT_WINDOWS = [16, 10, 6, 3, 0]
/** Room left for the card's `_meta` (odds format, site link, price-history flag) that `src/server.ts` adds and counts. */
const RESULT_META_HEADROOM = 1_000
/** Share of the host's result limit the markets of get_event_markets may take; text, event and card data share the rest. */
const MARKETS_SHARE = 0.6

/** Freshness is reported per kind of market: every player prop is one entry, as are team totals. */
const FRESHNESS_GROUP: Partial<Record<MarketType, string>> = { player_prop: 'Player Props', team_total: 'Team Totals' }

export const OddsUpdatedAt = z
  .array(z.object({ market: z.string(), at: z.string().describe('ISO 8601 UTC') }))
  .describe('When the odds service last saw each kind of market shown change, the latest time in each')

/**
 * When the odds service last saw the markets change: one entry per market type (every player prop
 * is one entry, as are team totals), the latest time in each, read as UTC. Short however many
 * markets there are, so tools send this once rather than a time on every market.
 */
export function oddsFreshness(markets: z.infer<typeof Market>[]): z.infer<typeof OddsUpdatedAt> {
  const seen = new Map<MarketType, { market: string; at: number }>()
  for (const m of markets) {
    const at = m.updatedAt ? Date.parse(m.updatedAt) : NaN
    if (!Number.isFinite(at)) continue
    const prev = seen.get(m.type)
    if (!prev || at > prev.at) seen.set(m.type, { market: FRESHNESS_GROUP[m.type] ?? prev?.market ?? m.name, at })
  }
  return [...seen.values()].map(({ market, at }) => ({ market, at: new Date(at).toISOString() }))
}

/** `oddsFreshness` as a line of text, e.g. "Odds last changed upstream: Spread 2026-11-27 14:56 UTC." */
export function freshnessLine(markets: z.infer<typeof Market>[]): string {
  const times = oddsFreshness(markets)
  return times.length ? `\nOdds last changed upstream: ${times.map(({ market, at }) => `${market} ${at.slice(0, 16).replace('T', ' ')} UTC`).join(', ')}.` : ''
}

/** A market without its own update time: ladders repeat one time on every line, so tools send it once (`oddsFreshness`). */
export function withoutTime(m: z.infer<typeof Market>): z.infer<typeof Market> {
  const { updatedAt, ...rest } = m
  void updatedAt
  return rest
}
/** Positive-side price (`over`/`yes`) so 50-to-1 longshots with a 1.01 `under` never outrank starters. */
function positiveSidePrice(m: z.infer<typeof Market>): number {
  const pos = m.selections.filter((s) => s.side === 'over' || s.side === 'yes' || !s.side)
  const pool = pos.length ? pos : m.selections
  return Math.min(...pool.map((s) => s.price.decimal), 999)
}

/** Distance from a 50/50 split on a two-way market (0 = even money, 1 = extreme longshot). */
function twoWayBalance(m: z.infer<typeof Market>): number {
  if (m.selections.length !== 2) return 1
  const [a, b] = m.selections.map((s) => s.price.decimal)
  if (!(a > 1 && b > 1)) return 1
  return Math.abs(b - a) / (a + b)
}

/** Rank player props by headline likelihood (real players ahead of "No ... Scorer", shortest positive-side price first). */
function rankPlayerProps(props: z.infer<typeof Market>[]): z.infer<typeof Market>[] {
  const isNoneLabel = (m: z.infer<typeof Market>) => /^no\s/i.test(m.player?.name ?? m.name)
  return [...props].sort(
    (a, b) => Number(isNoneLabel(a)) - Number(isNoneLabel(b)) || positiveSidePrice(a) - positiveSidePrice(b) || a.name.localeCompare(b.name),
  )
}

/** For game-wide prop lists, lead with the single most balanced headline line per (player, stat). */
function rankGamePlayerProps(props: z.infer<typeof Market>[]): z.infer<typeof Market>[] {
  const groups = new Map<string, z.infer<typeof Market>[]>()
  for (const m of props) {
    const k = `${m.player?.name ?? ''}|${m.stat ?? m.name}`
    const list = groups.get(k)
    if (list) list.push(m)
    else groups.set(k, [m])
  }
  const primary: z.infer<typeof Market>[] = []
  const extras: z.infer<typeof Market>[] = []
  for (const list of groups.values()) {
    if (list.length === 1) {
      primary.push(list[0])
      continue
    }
    const sorted = [...list].sort((a, b) => twoWayBalance(a) - twoWayBalance(b) || positiveSidePrice(a) - positiveSidePrice(b) || (a.line ?? 0) - (b.line ?? 0))
    primary.push(sorted[0])
    extras.push(...sorted.slice(1))
  }
  return [...rankPlayerProps(primary), ...rankPlayerProps(extras)]
}

const sentSize = (ms: z.infer<typeof Market>[]) => JSON.stringify(ms.map(withoutTime)).length

async function findEvent(ctx: ToolContext, args: { eventId?: string; team?: string; sport?: string }) {
  const { odds } = ctx.providers
  if (args.eventId) {
    const e = await odds.getEvent(args.eventId)
    if (!e) throw new Bet365Error('NOT_FOUND', 'No event with that id. Search with search_events.')
    return { event: e, others: [] as z.infer<typeof Event>[] }
  }
  if (!args.team) throw new Bet365Error('NOT_FOUND', 'Give an eventId (from search_events) or a team name.')
  const hits = (await odds.searchEvents({ text: args.team, sport: sportFromText(args.sport), status: 'all', limit: 10 })).filter((e) => e.status !== 'finished')
  if (!hits.length) throw new Bet365Error('NOT_FOUND', `No upcoming or live ${args.sport ? args.sport + ' ' : ''}event for "${args.team}" on bet365 right now.`)
  return { event: hits[0], others: hits.slice(1) }
}

export const searchEvents = defineTool({
  name: 'search_events', group: 'Sports and odds',
  title: 'Search events',
  guide: {
    returns: "Multi-game schedule of live and upcoming games on bet365 across a league or sport, with start times, event ids and headline odds (for one team's odds or game analysis, call get_event_markets with team directly).",
  },
  input: z.object({
    query: z.string().max(100).optional().describe('Optional text filter when browsing multiple games, e.g. "Lakers Kings"; omit for a whole league or sport'),
    sport: z.string().max(40).optional().describe('A sport in the customer\'s words, e.g. "NFL", "soccer"'),
    league: z.string().max(50).optional().describe('A league or competition, e.g. "NFL", "NBA", "Premier League"'),
    status: z.enum(['upcoming_and_live', 'in_play', 'all']).optional().describe('Default upcoming_and_live; all includes finished games'),
    limit: z.number().int().min(1).max(30).optional().describe('Games to list. Default 12'),
  }),
  output: z.object({ events: z.array(EventRow), priceRegion: z.string(), inPlayPrices: z.boolean(), availability: Availability, pricesWithheld: PricesWithheld.optional() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'events',
  async run(args, ctx) {
    const { odds } = ctx.providers
    const access = await priceAccess(ctx)
    const availability = access.availability
    const events = await odds.searchEvents({
      text: args.query,
      sport: sportFromText(args.sport),
      league: args.league,
      status: args.status === 'in_play' ? 'in_play' : args.status === 'all' ? 'all' : 'pre_match',
      limit: args.limit ?? 12,
    })
    const tz = timeZoneFor(availability.jurisdiction)
    const rows = await Promise.all(
      events.map(async (e) => ({ ...e, kickoff: kickoff(e.startsAt, tz), headline: access.show ? (await odds.getMarkets(e.id, { types: HEADLINE })).filter((m) => m.isMainLine !== false) : [] })),
    )
    // A full page usually means there is more: say so, so nobody takes the list for everything.
    const more = rows.length === (args.limit ?? 12) ? `\nShowing the first ${rows.length}. There may be more: raise limit (up to 30) or narrow by team, sport or league.` : ''
    if (!access.show) {
      const games = rows.length ? rows.map((e) => `${e.name} (${e.league.name}, ${e.status === 'in_play' ? 'LIVE' : e.kickoff}) [${e.id}]`).join('\n') : 'No matching events on bet365 right now.'
      return ok({ events: rows, priceRegion: odds.priceRegion, inPlayPrices: odds.capabilities.inPlayPrices, availability, pricesWithheld: access.withheld }, `${games}${more}\n${access.withheld.message}`)
    }
    const format = await oddsFormatFor(ctx)
    const text = rows.length
      ? rows
          .map((e) => {
            const ml = e.headline.find((m) => m.type === 'moneyline' || m.type === 'result_1x2')
            const prices = ml ? ' ' + ml.selections.map((s) => selectionText(s, format)).join(', ') : ''
            return `${e.name} (${e.league.name}, ${e.status === 'in_play' ? 'LIVE' : e.kickoff}) [${e.id}]${prices}`
          })
          .join('\n')
      : 'No matching events on bet365 right now.'
    return ok({ events: rows, priceRegion: odds.priceRegion, inPlayPrices: odds.capabilities.inPlayPrices, availability }, `${text}${more}\nPrices: ${odds.priceRegion}. Ids in [brackets]: an event id for get_event_markets, a selection id for quote_bet_slip.${availabilityNote(ctx, availability)}`)
  },
})

export const getEventMarkets = defineTool({
  name: 'get_event_markets', group: 'Sports and odds',
  title: 'Get event odds',
  guide: {
    returns: "bet365's full interactive odds and match workbench for one game, pre-match or live, directly by team name or event id: main lines, implied win probabilities, compare, alternate lines and EV/Kelly.",
  },
  input: z.object({
    team: z.string().max(100).optional().describe('Team name for its live or next game directly (no prior search needed), e.g. "Broncos", "Chiefs"'),
    eventId: z.string().max(200).optional().describe('Optional event id when already known; omit when passing team'),
    sport: z.string().max(40).optional().describe('With team: its sport, where teams share a name'),
    marketTypes: z.array(MarketType).max(10).optional().describe('Default: moneyline, result_1x2, spread, total'),
    includeAlternates: z.boolean().optional().describe('Include alternate spreads and totals (default false)'),
  }),
  output: z.object({
    event: Event.extend({ kickoff: z.string() }),
    markets: z.array(Market),
    playerPropsAvailable: z.boolean(),
    otherEvents: z.array(z.object({ id: z.string(), name: z.string(), startsAt: z.string() })),
    priceRegion: z.string(),
    inPlayPrices: z.boolean(),
    availability: Availability,
    suggestion: Suggestion.optional(),
    alternatesOmitted: z.number().int().optional().describe('Alternate lines left out, furthest from the main lines first; get_alternate_lines has more of the spread and total ladders'),
    oddsUpdatedAt: OddsUpdatedAt.optional(),
    weather: GameWeather.optional(),
    pricesWithheld: PricesWithheld.optional(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'event',
  async run(args, ctx) {
    const { odds } = ctx.providers
    const access = await priceAccess(ctx)
    const availability = access.availability
    const { event, others } = await findEvent(ctx, args)
    const weatherPromise = getEventWeather(event)
    const tz = timeZoneFor(availability.jurisdiction)
    const live = event.status === 'in_play' ? `LIVE${event.inPlay?.score ? ` ${event.away.name} ${event.inPlay.score.away}-${event.inPlay.score.home} ${event.home.name}` : ''}` : kickoff(event.startsAt, tz)
    // A team name can match more than one game ("United", or a team that plays twice this week), and
    // the first match is taken. On a host that shows only text the others are invisible unless named
    // here, so name them, and have the model check which game is meant before it quotes a price.
    const otherGames = others.map((e) => `${e.name} (${e.status === 'in_play' ? 'LIVE, started ' : ''}${kickoff(e.startsAt, tz)}) [${e.id}]`).join('; ')
    const otherEvents = others.map((e) => ({ id: e.id, name: e.name, startsAt: e.startsAt }))
    if (!access.show) {
      // Team news is not a price, so the occasional offer of it is unchanged (src/suggestions.ts).
      const [suggestion, weather] = await Promise.all([teamNewsSuggestion(ctx, event), weatherPromise])
      const alsoMatches = others.length ? `\n"${args.team}" also matches: ${otherGames}. This is ${event.name}: check with the customer which game they mean. For another game, call get_event_markets with its eventId.` : ''
      return ok(
        { event: { ...event, kickoff: kickoff(event.startsAt, tz) }, markets: [], playerPropsAvailable: false, otherEvents, priceRegion: odds.priceRegion, inPlayPrices: odds.capabilities.inPlayPrices, availability, suggestion, ...(weather ? { weather } : {}), pricesWithheld: access.withheld },
        `${event.name} (${event.league.name}, ${live}) [${event.id}]${alsoMatches}\n${access.withheld.message}${suggestionLine(suggestion)}`,
      )
    }
    const [fetched, weather] = await Promise.all([
      odds.getMarkets(event.id, { types: args.marketTypes?.length ? args.marketTypes : MAIN, includeAlternates: args.includeAlternates }),
      weatherPromise,
    ])
    // Alternates are windowed around each main line to fit the host's result limit
    // (`fitAlternates`); without them, main lines only. The text says when it leaves markets out.
    const windowed = args.includeAlternates ? fitAlternates(fetched, ctx.platform.limits.maxResultChars * MARKETS_SHARE, EVENT_ALT_WINDOWS, sentSize) : null
    const format = await oddsFormatFor(ctx)
    const stale = event.status === 'in_play' && !odds.capabilities.inPlayPrices ? ' In-play prices are not available from the connected odds service, so these markets are suspended.' : ''
    const alsoMatches = others.length
      ? `\n"${args.team}" also matches: ${otherGames}. These prices are for ${event.name} only: check with the customer which game they mean before quoting any of them. For another game, call get_event_markets with its eventId.`
      : ''
    // Now and then, on hosts without cards, an offer to check the team news for this game (src/suggestions.ts).
    const suggestion = await teamNewsSuggestion(ctx, event)
    const playerPropsAvailable =
      odds.capabilities.playerProps &&
      // Against everything fetched: the windowed list is shorter, and would read as props that aren't there.
      (odds.hasPlayerProps ? await odds.hasPlayerProps(event.id) : (event.marketCount ?? 0) > fetched.length)

    const buildPayload = (ms: z.infer<typeof Market>[], extraOmitted: number) => {
      const shown = windowed ? ms : ms.filter((m) => m.isMainLine !== false)
      // In the text, main lines lead and then the alternates nearest them, not the most extreme lines first.
      const ordered = windowed ? [...shown].sort((a, b) => (windowed.distance.get(a.id) ?? 0) - (windowed.distance.get(b.id) ?? 0)) : shown
      const marketText = (n: number) => {
        const lines = ordered.slice(0, n).map((m) => marketLine(m, format, m.isMainLine === false && m.line != null ? `${m.name} (alternate)` : m.name))
        const moreCount = Math.max(0, shown.length - n) + extraOmitted
        if (moreCount > 0) lines.push(`…and ${moreCount} more markets. Ask for specific marketTypes, or use search_markets or get_player_props.`)
        if (windowed?.omitted)
          lines.push(`${windowed.omitted} alternate lines further from the main lines are left out. For more of the spread or total ladder, call get_alternate_lines with this eventId and type spread or total.`)
        return lines
      }
      const oddsUpdatedAt = oddsFreshness(shown)
      const structured = {
        event: { ...event, kickoff: kickoff(event.startsAt, tz) },
        markets: ms.map(withoutTime),
        playerPropsAvailable,
        otherEvents,
        priceRegion: odds.priceRegion,
        inPlayPrices: odds.capabilities.inPlayPrices,
        availability,
        suggestion,
        ...(windowed?.omitted ? { alternatesOmitted: windowed.omitted } : {}),
        ...(oddsUpdatedAt.length ? { oddsUpdatedAt } : {}),
        ...(weather ? { weather } : {}),
      }
      const text = (n: number) =>
        `${event.name} (${event.league.name}, ${live}) [${event.id}]${alsoMatches}\n${marketText(n).join('\n')}${freshnessLine(shown)}\nPrices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id for quote_bet_slip.${stale}${availabilityNote(ctx, availability)}${suggestionLine(suggestion)}`
      return { structured, text }
    }

    let markets = windowed?.markets ?? fetched
    let extraOmitted = 0
    const maxChars = ctx.platform.limits.maxResultChars - RESULT_META_HEADROOM
    let payload = buildPayload(markets, 0)
    // When a game carries hundreds of player props (e.g. an NFL slate requested via
    // marketTypes: ['player_prop']), cap the prop list by headline likelihood only if the whole
    // result with minimal text would otherwise trip RESULT_TOO_LARGE.
    if (JSON.stringify(payload.structured).length + payload.text(0).length > maxChars && markets.some((m) => m.type === 'player_prop')) {
      const core = markets.filter((m) => m.type !== 'player_prop')
      const props = rankPlayerProps(markets.filter((m) => m.type === 'player_prop'))
      let lo = 0
      let hi = props.length
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2)
        const candidate = buildPayload([...core, ...props.slice(0, mid)], props.length - mid)
        if (JSON.stringify(candidate.structured).length + candidate.text(0).length <= maxChars) lo = mid
        else hi = mid - 1
      }
      markets = [...core, ...props.slice(0, lo)]
      extraOmitted = props.length - lo
      payload = buildPayload(markets, extraOmitted)
    }

    // The text repeats markets the structured content already holds: where the whole result would be
    // over the host's limit (many player props, say), it lists fewer of them rather than fail.
    const budget = maxChars - JSON.stringify(payload.structured).length
    let n = TEXT_MARKETS
    while (n > 0 && payload.text(n).length > budget) n--
    return ok(payload.structured, payload.text(n))
  },
})

const GAME_PROPS_MAX = 24

export const getPlayerProps = defineTool({
  name: 'get_player_props', group: 'Sports and odds',
  title: 'Get player props',
  guide: {
    returns: 'Player prop markets on bet365 for one player or an entire game (by player, team, or event id), such as touchdowns, points or goalscorer, with odds.',
  },
  input: z.object({
    player: z.string().min(2).max(80).optional().describe('Player name, e.g. "bo nix" (misspellings matched); omit with team or eventId to list a game\'s props'),
    team: z.string().max(100).optional().describe('Team name to narrow a player or list player props for that team\'s game'),
    eventId: z.string().max(200).optional().describe('Event id to narrow a player or list player props for that game'),
    stat: z.string().max(60).optional().describe('Only markets on this stat, e.g. "passing yards", "touchdown", "points"'),
  }),
  output: z.object({
    player: z.string().nullable(),
    event: Event.extend({ kickoff: z.string() }).nullable(),
    markets: z.array(Market),
    didYouMean: z.array(z.string()),
    priceRegion: z.string(),
    note: z.string().optional(),
    oddsUpdatedAt: OddsUpdatedAt.optional(),
    weather: GameWeather.optional(),
    pricesWithheld: PricesWithheld.optional(),
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'props',
  async run(args, ctx) {
    const { odds } = ctx.providers
    if (!odds.capabilities.playerProps) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Player props are not available from the connected odds service.')
    const access = await priceAccess(ctx)
    const withheld = access.show ? {} : { pricesWithheld: access.withheld }
    const withheldLine = access.show ? '' : `\n${access.withheld.message}`
    const tz = timeZoneFor(access.availability.jurisdiction)

    // Game-wide player props lookup when `player` is omitted and `eventId` or `team` is given.
    if (!args.player) {
      if (!args.eventId && !args.team) throw new Bet365Error('NOT_FOUND', 'Give a player name, a team name, or an eventId.')
      const { event } = await findEvent(ctx, { eventId: args.eventId, team: args.team })
      const weatherPromise = getEventWeather(event)
      if (!access.show) {
        const weather = await weatherPromise
        return ok(
          { player: event.name, event: { ...event, kickoff: kickoff(event.startsAt, tz) }, markets: [], didYouMean: [], priceRegion: odds.priceRegion, ...(weather ? { weather } : {}), ...withheld },
          `${event.name} (${kickoff(event.startsAt, tz)}) [${event.id}]${withheldLine}`,
        )
      }
      let [allProps, weather] = await Promise.all([odds.getMarkets(event.id, { types: ['player_prop'], includeAlternates: true }), weatherPromise])
      if (args.stat) allProps = allProps.filter((m) => statMatches(m, args.stat!))
      if (!allProps.length) {
        const msg = `bet365 lists no${args.stat ? ` ${args.stat}` : ''} player props for ${event.name} right now.`
        return ok({ player: null, event: { ...event, kickoff: kickoff(event.startsAt, tz) }, markets: [], didYouMean: [], priceRegion: odds.priceRegion, ...(weather ? { weather } : {}), note: msg }, msg)
      }
      // Rank game-wide props by headline likelihood (one balanced line per player+stat ahead of alternates
      // and longshots, real players ahead of "No ... Scorer") rather than A-Z alphabetically.
      allProps = rankGamePlayerProps(allProps)
      const shown = allProps.slice(0, GAME_PROPS_MAX)
      const oddsUpdatedAt = oddsFreshness(shown)
      const players = [...new Set(allProps.map((m) => m.player?.name).filter((n): n is string => !!n))]
      const more =
        allProps.length > shown.length
          ? `\n…and ${allProps.length - shown.length} more prop markets across ${players.length} players (${players.slice(0, 12).join(', ')}${players.length > 12 ? ', …' : ''}). Pass player or stat to narrow.`
          : ''
      const format = await oddsFormatFor(ctx)
      const lines = shown.map((m) => marketLine(m, format))
      return ok(
        {
          player: event.name,
          event: { ...event, kickoff: kickoff(event.startsAt, tz) },
          markets: shown.map(withoutTime),
          didYouMean: [],
          priceRegion: odds.priceRegion,
          ...(oddsUpdatedAt.length ? { oddsUpdatedAt } : {}),
          ...(weather ? { weather } : {}),
        },
        `${event.name} player props (${kickoff(event.startsAt, tz)}) [${event.id}]\n${lines.join('\n')}${more}${freshnessLine(shown)}\nPrices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id for quote_bet_slip.`,
      )
    }

    // The player search is also how their game is found, so it runs either way; its markets are
    // returned only when prices may be shown.
    const { matches, didYouMean } = await odds.findPlayerProps({ ...args, player: args.player })
    const hit = matches.find((m) => !args.team || teamMatches(args.team, m.event.home.name) || teamMatches(args.team, m.event.away.name)) ?? matches[0]
    if (!hit)
      return ok(
        { player: null, event: null, markets: [], didYouMean, priceRegion: odds.priceRegion, note: 'bet365 lists no props for that player right now.', ...withheld },
        (didYouMean.length ? `No exact match. Did you mean: ${didYouMean.join(', ')}?` : 'bet365 lists no props for that player right now.') + withheldLine,
      )
    const weather = await getEventWeather(hit.event)
    if (!access.show)
      return ok(
        { player: hit.player, event: { ...hit.event, kickoff: kickoff(hit.event.startsAt, tz) }, markets: [], didYouMean: [], priceRegion: odds.priceRegion, ...(weather ? { weather } : {}), ...withheld },
        `${hit.player}, ${hit.event.name} (${kickoff(hit.event.startsAt, tz)}) [${hit.event.id}]${withheldLine}`,
      )
    const ordered = [...hit.markets].sort((a, b) => (a.stat ?? a.name).localeCompare(b.stat ?? b.name) || (a.line ?? 0) - (b.line ?? 0))
    const oddsUpdatedAt = oddsFreshness(ordered)
    const format = await oddsFormatFor(ctx)
    const lines = ordered.map((m) => marketLine(m, format))
    return ok(
      {
        player: hit.player,
        event: { ...hit.event, kickoff: kickoff(hit.event.startsAt, tz) },
        markets: ordered.map(withoutTime),
        didYouMean: [],
        priceRegion: odds.priceRegion,
        ...(oddsUpdatedAt.length ? { oddsUpdatedAt } : {}),
        ...(weather ? { weather } : {}),
      },
      `${hit.player}, ${hit.event.name} (${kickoff(hit.event.startsAt, tz)}) [${hit.event.id}]\n${lines.join('\n')}${freshnessLine(ordered)}\nPrices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id for quote_bet_slip.`,
    )
  },
})
