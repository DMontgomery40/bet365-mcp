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
import { timeZoneFor } from '../jurisdiction'
import { PricesWithheld, priceAccess } from '../prices'
import { defineTool, oddsFormatFor, ok, type ToolContext } from './define'
import { Suggestion, suggestionLine, teamNewsSuggestion } from '../suggestions'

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
    returns:
      "Upcoming and live games on bet365, found by team, league or sport: who plays whom, the competition, the start time in the customer's time zone (UTC when not signed in) or LIVE once it has started, and the headline odds",
    when: "the customer wants games listed with their odds, by team, league or sport, or a game's event id to get its odds or price a bet",
    examples: ['NBA games tonight with odds', "list this weekend's Premier League games", 'find the Broncos game so I can bet on it'],
    caveats:
      "With no filters it lists what starts soonest, and a full page means there may be more, so narrow it by team, league or sport; a question about when a team plays or what is on, asked without odds, is for sports_lookup, which answers with the facts and bet365's card",
    notFor: 'final scores of finished games, league tables, team news or injuries, which a news or results source covers',
    next: "For one game's odds, or its score once it is live, pass its event id to get_event_markets; for a player in it, use get_player_props",
  },
  input: z.object({
    query: z.string().max(100).optional().describe('A team, or both teams, as the customer said them, e.g. "Broncos", "man city", "Lakers Kings"'),
    sport: z.string().max(40).optional().describe('Any sport as the customer said it: "soccer", "NFL", "tennis", "darts"…'),
    league: z.string().max(50).optional().describe('A league or competition, e.g. "NFL", "NBA", "Premier League"'),
    status: z.enum(['upcoming_and_live', 'in_play', 'all']).optional().describe('upcoming_and_live (default): games not yet finished; in_play: only games live now; all: finished games too'),
    limit: z.number().int().min(1).max(30).optional().describe('How many games to list, 1 to 30. Default 12'),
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
    returns:
      "bet365's current odds for one game, pre-match or live: the money line or match result, spread and total by default, or any market types asked for, with the start time, or the live score once it has started",
    when: 'the customer asks for the odds, the line or the spread on a game, or who is favourite to win it',
    examples: ['what are the odds on Chiefs v Bills', "what's the spread on the Lakers game", "who's favourite in Arsenal's game tonight"],
    caveats:
      "Give an event id from search_events, or just a team name for that team's next or live game (if the name matches more than one game, the result names the others); a question about a game asked without odds, such as when it starts or the score, is for sports_lookup, which answers with the facts and bet365's card",
    notFor: "a player's markets (get_player_props), team news or injuries",
    next: 'Selection ids in the result go to quote_bet_slip when the customer asks to price a bet; quote only prices returned here',
  },
  input: z.object({
    eventId: z.string().max(200).optional().describe('The game\'s event id, exactly as search_events or get_live_scores returned it. Give this or team'),
    team: z.string().max(100).optional().describe('Instead of eventId: a team as the customer said it, e.g. "Chiefs", "man utd"; gives that team\'s next or live game'),
    sport: z.string().max(40).optional().describe('With team: the sport, for teams that share a name, e.g. "NFL", "soccer"'),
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
    const tz = timeZoneFor(availability.jurisdiction)
    const live = event.status === 'in_play' ? `LIVE${event.inPlay?.score ? ` ${event.away.name} ${event.inPlay.score.away}-${event.inPlay.score.home} ${event.home.name}` : ''}` : kickoff(event.startsAt, tz)
    // A team name can match more than one game ("United", or a team that plays twice this week), and
    // the first match is taken. On a host that shows only text the others are invisible unless named
    // here, so name them, and have the model check which game is meant before it quotes a price.
    const otherGames = others.map((e) => `${e.name} (${e.status === 'in_play' ? 'LIVE, started ' : ''}${kickoff(e.startsAt, tz)}) [${e.id}]`).join('; ')
    const otherEvents = others.map((e) => ({ id: e.id, name: e.name, startsAt: e.startsAt }))
    if (!access.show) {
      // Team news is not a price, so the occasional offer of it is unchanged (src/suggestions.ts).
      const suggestion = await teamNewsSuggestion(ctx, event)
      const alsoMatches = others.length ? `\n"${args.team}" also matches: ${otherGames}. This is ${event.name}: check with the customer which game they mean. For another game, call get_event_markets with its eventId.` : ''
      return ok(
        { event: { ...event, kickoff: kickoff(event.startsAt, tz) }, markets: [], playerPropsAvailable: false, otherEvents, priceRegion: odds.priceRegion, inPlayPrices: odds.capabilities.inPlayPrices, availability, suggestion, pricesWithheld: access.withheld },
        `${event.name} (${event.league.name}, ${live}) [${event.id}]${alsoMatches}\n${access.withheld.message}${suggestionLine(suggestion)}`,
      )
    }
    const markets = await odds.getMarkets(event.id, { types: args.marketTypes?.length ? args.marketTypes : MAIN, includeAlternates: args.includeAlternates })
    // Main lines unless alternates were asked for; the text says when it leaves markets out.
    const shown = markets.filter((m) => args.includeAlternates || m.isMainLine !== false)
    const format = await oddsFormatFor(ctx)
    const lines = shown.slice(0, TEXT_MARKETS).map((m) => marketLine(m, format))
    if (shown.length > TEXT_MARKETS) lines.push(`…and ${shown.length - TEXT_MARKETS} more markets. Ask for specific marketTypes, or use search_markets or get_player_props.`)
    const stale = event.status === 'in_play' && !odds.capabilities.inPlayPrices ? ' In-play prices are not available from the connected odds service, so these markets are suspended.' : ''
    const alsoMatches = others.length
      ? `\n"${args.team}" also matches: ${otherGames}. These prices are for ${event.name} only: check with the customer which game they mean before quoting any of them. For another game, call get_event_markets with its eventId.`
      : ''
    // Now and then, on hosts without cards, an offer to check the team news for this game (src/suggestions.ts).
    const suggestion = await teamNewsSuggestion(ctx, event)
    return ok(
      {
        event: { ...event, kickoff: kickoff(event.startsAt, tz) },
        markets,
        playerPropsAvailable: odds.capabilities.playerProps && (event.marketCount ?? 0) > markets.length,
        otherEvents,
        priceRegion: odds.priceRegion,
        inPlayPrices: odds.capabilities.inPlayPrices,
        availability,
        suggestion,
      },
      `${event.name} (${event.league.name}, ${live}) [${event.id}]${alsoMatches}\n${lines.join('\n')}\nPrices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id for quote_bet_slip.${stale}${availabilityNote(ctx, availability)}${suggestionLine(suggestion)}`,
    )
  },
})

export const getPlayerProps = defineTool({
  name: 'get_player_props', group: 'Sports and odds',
  title: 'Get player props',
  guide: {
    returns:
      "A player's markets on bet365 for their next or live game, with odds (points, rebounds, touchdowns, passing yards, shots, goalscorer and so on), and which game that is and when it starts",
    when: "the customer asks for a player's props or player odds, or wants a player's markets for a bet slip",
    examples: ['LeBron props tonight', 'Haaland anytime goalscorer odds', 'Bo Nix passing yards line'],
    caveats:
      "Give the name as the customer said it: misspelled or misheard names are matched and close matches suggested, and it finds only players bet365 lists markets for in upcoming games; a question about a player asked without odds, such as when they next play, is for sports_lookup, which answers with the facts and bet365's card",
    notFor: 'player news, injuries or season statistics',
    next: 'Selection ids in the result go to quote_bet_slip when the customer asks to price a bet',
  },
  input: z.object({
    player: z.string().min(2).max(80).describe('The player as the customer said it, e.g. "LeBron James", "bo nix", "Haaland"'),
    team: z.string().max(100).optional().describe('The player\'s team, for players who share a name, e.g. "Broncos"'),
    eventId: z.string().max(200).optional().describe('A game\'s event id from search_events, for the player\'s markets in that game'),
    stat: z.string().max(60).optional().describe('Only markets on this stat, e.g. "passing yards", "touchdown", "points"'),
  }),
  output: z.object({
    player: z.string().nullable(),
    event: Event.extend({ kickoff: z.string() }).nullable(),
    markets: z.array(Market),
    didYouMean: z.array(z.string()),
    priceRegion: z.string(),
    note: z.string().optional(),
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
    // The player search is also how their game is found, so it runs either way; its markets are
    // returned only when prices may be shown.
    const { matches, didYouMean } = await odds.findPlayerProps(args)
    const hit = matches.find((m) => !args.team || teamMatches(args.team, m.event.home.name) || teamMatches(args.team, m.event.away.name)) ?? matches[0]
    if (!hit)
      return ok(
        { player: null, event: null, markets: [], didYouMean, priceRegion: odds.priceRegion, note: 'bet365 lists no props for that player in upcoming games right now.', ...withheld },
        (didYouMean.length ? `No exact match. Did you mean: ${didYouMean.join(', ')}?` : 'bet365 lists no props for that player in upcoming games right now.') + withheldLine,
      )
    const tz = timeZoneFor(access.availability.jurisdiction)
    if (!access.show)
      return ok(
        { player: hit.player, event: { ...hit.event, kickoff: kickoff(hit.event.startsAt, tz) }, markets: [], didYouMean: [], priceRegion: odds.priceRegion, ...withheld },
        `${hit.player}, ${hit.event.name} (${kickoff(hit.event.startsAt, tz)}) [${hit.event.id}]${withheldLine}`,
      )
    const format = await oddsFormatFor(ctx)
    const lines = hit.markets.map((m) => marketLine(m, format))
    return ok(
      { player: hit.player, event: { ...hit.event, kickoff: kickoff(hit.event.startsAt, tz) }, markets: hit.markets, didYouMean: [], priceRegion: odds.priceRegion },
      `${hit.player}, ${hit.event.name} (${kickoff(hit.event.startsAt, tz)}) [${hit.event.id}]\n${lines.join('\n')}\nPrices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id for quote_bet_slip.`,
    )
  },
})
