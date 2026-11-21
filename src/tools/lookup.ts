// Sports lookup: answers an everyday sports question (who plays next and when, the live score, a
// player's next game) with the facts, and shows bet365's card for that game or player beside the
// answer. Works signed out. When and why the card carries markets: src/sportsCards.ts.
//
// The facts go where the model reads them (`content`, and `structuredContent` against the declared
// `outputSchema`); the prices go only to the card, in vendor-prefixed result `_meta`
// (https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta); ChatGPT's reference says a
// result's `_meta` is "Delivered only to the component. Hidden from the model."
// (https://developers.openai.com/plugins/reference).
// So the assistant answers in its own words and has no prices to recite or rank. A request served no
// cards gets the main lines in the text instead, since there the text is all the customer sees; the
// same lines, the prices line and the first-time notice also go into `structuredContent`
// (`mainLines`, `pricesNote`, `accountNotes`, `stopNotice`), because some hosts give the model only
// `structuredContent` when a result has both (Claude Code: docs/per-lab.md, sections 10 and 17).
// Served a card, or with markets held back, `structuredContent` has none of these.
// Whether a request is served cards is the answer negotiated for it (`ToolContext.cards`, read
// through `cardsOf`): the card, the lines in the text and the first-time notice all follow it, so a
// Claude Code style client on /mcp/claude gets the lines as text and a client that declares MCP Apps
// on /mcp/grok gets the card. A client that never said whether it shows cards (2025-era, on an
// endpoint that negotiates: `ToolContext.cardsByDefault`) is served the card and the lines in the
// text, and is not told a card is shown: it may not show one.
// There is never a promotion, a boost or a bonus bet on this card.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { EventStatus, Helpline, Market, type Event, type MarketType, type OddsFormat } from '../canonical/schemas'
import { sportFromText, sportName } from '../canonical/sports'
import { helplineFor, timeZoneFor } from '../jurisdiction'
import { norm, teamMatches } from '../lib/names'
import { choiceNotSaved, realAccountsWithoutSharedStore } from '../config'
import { firstShowing, sportsCardsHeld, stopSportsCards as stopCards } from '../sportsCards'
import { priceAccess } from '../prices'
import { cardsOf, defineTool, oddsFormatFor, ok, type ToolContext } from './define'
import { marketLine } from './odds'

/** Reverse-DNS vendor `_meta` key for the card's markets and prices, beside `com.bet365/oddsFormat`. Outside `outputSchema`. */
export const CARD_META_KEY = 'com.bet365/card'

const MAIN = ['moneyline', 'result_1x2', 'spread', 'total'] as const
const HEADLINE = ['moneyline', 'result_1x2'] as const
/** Games listed for a league or a sport. */
const LIST_MAX = 8
/** Other games a team name also matches, named so the model can check which one was meant. */
const OTHERS_MAX = 5
/** Markets written into the text on a host that shows no cards. */
const TEXT_MARKETS = 5
/** Account states that never see bet365's markets here. `verification_required` can still view odds. */
const HELD_STATUSES = ['self_excluded', 'timed_out', 'restricted', 'closed']

const Fixture = z.object({
  eventId: z.string().describe('The fixture id, for get_event_markets or another lookup'),
  name: z.string().describe('e.g. "Las Vegas Raiders @ Denver Broncos"'),
  sport: z.string(),
  league: z.string(),
  home: z.string(),
  away: z.string(),
  startsAt: z.string().describe('Start time, ISO 8601 UTC'),
  localStartTime: z.string().describe("Start time in the customer's time zone (UTC when not signed in), e.g. \"Sun, Nov 22, 4:05 PM EST\""),
  status: EventStatus,
  score: z.object({ home: z.number().int(), away: z.number().int() }).optional().describe('The score, once the game has started'),
  clock: z.string().optional().describe('Game clock while live, e.g. "08:12"'),
  period: z.string().optional().describe('Period while live, e.g. "Q2", "2nd half"'),
})
type Fixture = z.infer<typeof Fixture>

const MarketsShown = z.object({
  shownOn: z.enum(['card', 'text', 'none']).describe("Where bet365's markets for this answer are shown: on bet365's card, in this result's text (where no card is known to be shown), or nowhere"),
  count: z.number().int().describe('How many markets are shown there'),
  reason: z
    .enum(['account_status', 'support_period', 'turned_off', 'not_offered_here', 'check_failed', 'no_in_play_prices', 'none_listed', 'unavailable'])
    .optional()
    .describe("Why none are shown. not_offered_here: the law where the customer is forbids showing odds through an assistant; check_failed: bet365 could not check this customer's settings; unavailable: bet365's prices could not be read just now"),
})

const Output = z.object({
  matched: z.object({ kind: z.enum(['player', 'team', 'fixture', 'league', 'sport']), name: z.string() }).nullable().describe('Who or what was found; null when nothing matched'),
  fixture: Fixture.nullable().describe("The game the answer is about: the player's or team's live or next game, or the fixture asked for"),
  fixtures: z.array(Fixture).describe('For a league or a sport: games live now, then the next ones, soonest first'),
  otherMatches: z.array(Fixture.pick({ eventId: true, name: true, startsAt: true, localStartTime: true, status: true })).describe('Other games the team name also matches'),
  didYouMean: z.array(z.string()).describe('Close player names when there was no exact match'),
  timeZone: z.string().describe('The time zone local times are in'),
  markets: MarketsShown,
  mainLines: z
    .array(z.string())
    .optional()
    .describe("bet365's main lines, exactly as the text gives them. Present only when markets.shownOn is \"text\" (no card is known to be shown); absent on a card or with no markets"),
  pricesNote: z
    .string()
    .optional()
    .describe('The line after them in the text: where the prices are from, what the ids in [brackets] are, and where to get more. Present only with mainLines'),
  accountNotes: z.array(z.string()).optional().describe("What this signed-in customer can't do through an assistant here, as the text gives it. Present only with mainLines, and only when there is something to say"),
  stopNotice: z
    .string()
    .optional()
    .describe("Said once, the first time a signed-in customer is shown bet365's prices as text: they can ask to stop seeing them. Present only with mainLines, that first time"),
})

/** What travels to the card in `_meta[CARD_META_KEY]`. */
export interface CardData {
  /** Markets by event id: a player's markets, a game's main markets, or each listed game's headline market. */
  markets: Record<string, z.infer<typeof Market>[]>
  priceRegion: string
  inPlayPrices: boolean
  /** What this signed-in customer can't do through an assistant here. */
  notes: string[]
  /** The gambling help line for a signed-in customer's jurisdiction. */
  helpline?: Pick<Helpline, 'name' | 'phone' | 'url'>
}

const localTime = (iso: string, tz: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

function fixtureOf(e: Event, tz: string): Fixture {
  return {
    eventId: e.id,
    name: e.name,
    sport: e.sport,
    league: e.league.name,
    home: e.home.name,
    away: e.away.name,
    startsAt: e.startsAt,
    localStartTime: localTime(e.startsAt, tz),
    status: e.status,
    ...(e.status !== 'pre_match' && e.inPlay?.score ? { score: { home: e.inPlay.score.home, away: e.inPlay.score.away } } : {}),
    ...(e.status === 'in_play' && e.inPlay?.clock ? { clock: e.inPlay.clock } : {}),
    ...(e.status === 'in_play' && e.inPlay?.period ? { period: e.inPlay.period } : {}),
  }
}

/** The score in the order the game is named: away first for "Away @ Home", home first otherwise. */
const scoreText = (f: Fixture) => {
  if (!f.score) return ''
  const sides: [string, number][] = [[f.home, f.score.home], [f.away, f.score.away]]
  if (/ @ /.test(f.name)) sides.reverse()
  return sides.map(([team, n]) => `${team} ${n}`).join(', ')
}

function stateText(f: Fixture) {
  const score = scoreText(f)
  const clock = [f.period, f.clock].filter(Boolean).join(' ')
  switch (f.status) {
    case 'in_play':
      return `live${score ? `: ${score}` : `, started ${f.localStartTime}`}${clock ? ` (${clock})` : ''}`
    case 'suspended':
      return `play suspended${score ? `: ${score}` : ''}`
    case 'finished':
      return `finished${score ? `: ${score}` : ''}`
    case 'cancelled':
      return `cancelled (was due ${f.localStartTime})`
    default:
      return `starts ${f.localStartTime}`
  }
}

const gameText = (f: Fixture) => `${f.name} (${f.league}), ${stateText(f)} [${f.eventId}]`
const upcomingOrLive = (e: Event) => e.status === 'pre_match' || e.status === 'in_play' || e.status === 'suspended'
const liveFirst = (a: Event, b: Event) => Number(b.status !== 'pre_match') - Number(a.status !== 'pre_match') || Date.parse(a.startsAt) - Date.parse(b.startsAt)

/** Only what a market and its prices are: nothing else a provider attaches travels to the card. */
const cardMarket = (m: z.infer<typeof Market>): z.infer<typeof Market> => ({
  id: m.id,
  eventId: m.eventId,
  type: m.type,
  name: m.name,
  period: m.period,
  ...(m.line !== undefined ? { line: m.line } : {}),
  ...(m.isMainLine !== undefined ? { isMainLine: m.isMainLine } : {}),
  ...(m.player ? { player: { name: m.player.name } } : {}),
  ...(m.stat ? { stat: m.stat } : {}),
  status: m.status,
  inPlay: m.inPlay,
  selections: m.selections.map((s) => ({
    id: s.id,
    marketId: s.marketId,
    eventId: s.eventId,
    name: s.name,
    label: s.label,
    ...(s.side ? { side: s.side } : {}),
    ...(s.line !== undefined ? { line: s.line } : {}),
    price: { decimal: s.price.decimal, american: s.price.american, ...(s.price.fractional ? { fractional: s.price.fractional } : {}), ...(s.price.exact ? { exact: s.price.exact } : {}) },
    status: s.status,
  })),
})

type Args = { playerName?: string; teamName?: string; leagueName?: string; eventId?: string; sport?: string }
type Subject = z.infer<typeof Output>['matched']

interface Found {
  matched: Subject
  /** The game the answer is about (player, team or fixture). */
  event: Event | null
  /** For a league or a sport. */
  list: Event[]
  others: Event[]
  didYouMean: string[]
  /** A player's markets for `event`, from the player search. */
  playerMarkets?: z.infer<typeof Market>[]
  /** Said when nothing was found. */
  notFound?: string
}

async function resolve(args: Args, ctx: ToolContext): Promise<Found> {
  const { odds } = ctx.providers
  const sport = sportFromText(args.sport)
  const none = { list: [], others: [], didYouMean: [] }

  if (args.playerName) {
    if (!odds.capabilities.playerProps) return { ...none, matched: null, event: null, notFound: `Players can't be looked up with the connected odds service, so "${args.playerName}" wasn't found.` }
    const { matches, didYouMean } = await odds.findPlayerProps({ player: args.playerName, team: args.teamName, eventId: args.eventId })
    const open = matches.filter((m) => upcomingOrLive(m.event))
    const ofTeam = args.teamName ? open.filter((m) => teamMatches(args.teamName!, m.event.home.name) || teamMatches(args.teamName!, m.event.away.name)) : open
    const pool = ofTeam.length ? ofTeam : open
    // Their game now if there is one, otherwise the next.
    const hit = pool.find((m) => m.event.status !== 'pre_match') ?? [...pool].sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))[0]
    if (!hit) return { ...none, matched: null, event: null, didYouMean, notFound: didYouMean.length ? `No exact match for "${args.playerName}". Did you mean: ${didYouMean.join(', ')}?` : `No live or upcoming game found for "${args.playerName}".` }
    // The player search may carry an older copy of the event: the score and status are read fresh.
    const event = (await odds.getEvent(hit.event.id)) ?? hit.event
    return { ...none, matched: { kind: 'player', name: hit.player }, event, playerMarkets: hit.markets }
  }

  if (args.eventId) {
    const event = await odds.getEvent(args.eventId)
    if (!event) throw new Bet365Error('NOT_FOUND', `No fixture with the id "${args.eventId}". Look it up by team, league or sport instead.`)
    return { ...none, matched: { kind: 'fixture', name: event.name }, event }
  }

  if (args.teamName) {
    const hits = (await odds.searchEvents({ text: args.teamName, sport, league: args.leagueName, status: 'all', limit: 20 })).filter(upcomingOrLive).sort(liveFirst)
    if (!hits.length) return { ...none, matched: null, event: null, notFound: `No live or upcoming game found for "${args.teamName}".` }
    const [event, ...others] = hits
    const team = [event.home.name, event.away.name].find((t) => teamMatches(args.teamName!, t)) ?? args.teamName
    return { ...none, matched: { kind: 'team', name: team }, event, others: others.slice(0, OTHERS_MAX) }
  }

  // A league or a sport on its own: what is live, then what is coming up, soonest first.
  if (args.sport && !sport && !args.leagueName) return { ...none, matched: null, event: null, notFound: `No sport called "${args.sport}" found.` }
  const league = args.leagueName ? norm(args.leagueName) : ''
  const events = (await odds.searchEvents({ sport, league: args.leagueName, status: 'all', limit: 100 }))
    // Not every provider filters by league, so it is checked here as well.
    .filter((e) => !league || norm(e.league.name).includes(league) || (!!e.league.id && norm(e.league.id).includes(league)))
    .filter(upcomingOrLive)
    .sort(liveFirst)
    .slice(0, LIST_MAX)
  const what = args.leagueName ?? args.sport!
  if (!events.length) return { ...none, matched: !args.leagueName && sport ? { kind: 'sport', name: sportName(sport) } : null, event: null, notFound: `No live or upcoming games found for "${what}".` }
  const matched: Subject = args.leagueName ? { kind: 'league', name: events[0].league.name } : { kind: 'sport', name: sportName(sport!) }
  return { ...none, matched, event: null, list: events }
}

type Gate = { show: true; jurisdiction: string | null; notes: string[] } | { show: false; reason: z.infer<typeof MarketsShown>['reason']; jurisdiction: string | null }

/**
 * Whether bet365's markets may go with this answer (src/sportsCards.ts). Who may see prices at all
 * is decided by `priceAccess` (src/prices.ts), the same rule every odds tool applies; the other
 * reasons here are the card's own, because they are about what bet365 volunteers beside an answer.
 * Anything that can't be checked leaves the markets off: the question is still answered with the facts.
 */
async function gate(ctx: ToolContext): Promise<Gate> {
  const caller = ctx.caller
  const access = await priceAccess(ctx)
  if (!access.show && access.withheld.reason === 'check_failed') return { show: false, reason: 'check_failed', jurisdiction: null }
  const jurisdiction = access.availability.jurisdiction
  if (caller) {
    // The customer's own choices (their stop, the quiet period) live in the store. On a deployment
    // whose store forgets them (`realAccountsWithoutSharedStore` in src/config.ts) they can't be
    // known, so a signed-in customer is shown no markets: a fault on bet365's side, reported as one.
    if (realAccountsWithoutSharedStore()) return { show: false, reason: 'check_failed', jurisdiction }
    try {
      const [account, held] = await Promise.all([ctx.providers.account.getAccount(caller), sportsCardsHeld(caller.userId)])
      if (HELD_STATUSES.includes(account.status)) return { show: false, reason: 'account_status', jurisdiction }
      if (held) return { show: false, reason: held, jurisdiction }
    } catch (e) {
      console.error('[bet365-mcp] sports lookup: account or card settings not read, so no markets', e)
      return { show: false, reason: 'check_failed', jurisdiction }
    }
  }
  if (!access.show) return { show: false, reason: access.withheld.reason, jurisdiction }
  // For someone not signed in the only note is an invitation to sign in and bet, which this card doesn't make.
  return { show: true, jurisdiction, notes: caller ? access.availability.reasons : [] }
}

/** The markets that go with the answer, by event id, as shown: open or suspended, never alternates. */
async function marketsFor(found: Found, ctx: ToolContext): Promise<{ byEvent: Record<string, z.infer<typeof Market>[]>; noInPlay: boolean; unread: boolean }> {
  const { odds } = ctx.providers
  const priced = (e: Event) => e.status === 'pre_match' || (e.status === 'in_play' && odds.capabilities.inPlayPrices)
  // The markets go beside the answer; they are not the answer. A game whose markets can't be read
  // just now is shown without them, and the sports question is still answered.
  let unread = false
  const marketsOf = (id: string, types: readonly MarketType[]) =>
    odds.getMarkets(id, { types: [...types] }).catch((e) => {
      console.error(`[bet365-mcp] sports_lookup: markets for ${id} not read`, e)
      unread = true
      return []
    })
  const byEvent: Record<string, z.infer<typeof Market>[]> = {}
  const main = found.event
  if (main && priced(main)) {
    const markets = found.matched?.kind === 'player' ? (found.playerMarkets ?? []) : await marketsOf(main.id, MAIN)
    const shown = markets.filter((m) => m.eventId === main.id && (m.type === 'player_prop' || m.isMainLine !== false)).map(cardMarket)
    if (shown.length) byEvent[main.id] = shown
  }
  const listed = await Promise.all(found.list.filter(priced).map(async (e) => [e.id, (await marketsOf(e.id, HEADLINE)).filter((m) => m.isMainLine !== false).slice(0, 1).map(cardMarket)] as const))
  for (const [id, ms] of listed) if (ms.length) byEvent[id] = ms
  const noInPlay = !!main && main.status === 'in_play' && !odds.capabilities.inPlayPrices
  return { byEvent, noInPlay, unread }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function factsText(found: Found, fixture: Fixture | null, list: Fixture[], others: Fixture[], args: Args) {
  if (found.notFound) return found.notFound
  const lines: string[] = []
  const now = (f: Fixture) => (f.status === 'pre_match' ? 'next game' : 'playing now')
  if (fixture && found.matched?.kind === 'player') lines.push(`${found.matched.name}, ${now(fixture)}: ${gameText(fixture)}.`)
  else if (fixture && found.matched?.kind === 'team') lines.push(`${found.matched.name}, ${now(fixture)}: ${gameText(fixture)}.`)
  else if (fixture) lines.push(`${gameText(fixture)}.`)
  if (list.length) {
    const name = found.matched?.name ?? ''
    const live = list.filter((f) => f.status !== 'pre_match')
    const next = list.filter((f) => f.status === 'pre_match')
    if (live.length) lines.push(`${name}, live now: ${live.map(gameText).join('; ')}.`)
    if (next.length) lines.push(`${name}, coming up: ${next.map(gameText).join('; ')}.`)
  }
  // A team name can match more than one game ("United", or a team that plays twice this week). The
  // first is answered; the others are named, so the model can check which one the customer meant.
  if (others.length) lines.push(`"${args.teamName}" also matches: ${others.map((f) => `${f.name} (${f.status === 'pre_match' ? f.localStartTime : 'live now'}) [${f.eventId}]`).join('; ')}. Check with the customer which game they mean; look up another with its eventId.`)
  return lines.join('\n')
}

/** The main lines as text, for a host that shows no cards: there the text is the only way the customer sees them. */
function linesText(found: Found, byEvent: CardData['markets'], format: OddsFormat, priceRegion: string) {
  const names = new Map([...(found.event ? [found.event] : []), ...found.list].map((e) => [e.id, e.name]))
  const rows = Object.entries(byEvent).flatMap(([id, ms]) => ms.map((m) => (found.list.length ? `${names.get(id)}: ${marketLine(m, format)}` : marketLine(m, format))))
  const shown = rows.slice(0, TEXT_MARKETS)
  const event = found.event
  const more =
    found.matched?.kind === 'player' && event ? `More: get_player_props for ${found.matched.name}'s other markets, get_event_markets with eventId ${event.id} for the game's.`
    : event ? `More: get_event_markets with eventId ${event.id}, get_player_props for a player's markets.`
    : 'More: get_event_markets with an eventId.'
  const note = `Prices: ${priceRegion}. The id in [brackets] after each price is its selection id. ${more}`
  return { lines: shown, note, text: `bet365's main lines:\n${shown.join('\n')}\n${note}` }
}

export const sportsLookup = defineTool({
  name: 'sports_lookup', group: 'Sports and odds',
  title: "Fixtures and scores, with bet365's card",
  // The line between this and search_events, get_live_scores, get_event_markets and
  // get_player_props, said from both sides: a question about a sport, team, player, fixture or
  // score comes here and is answered with the facts and bet365's card; odds, a list of games or a
  // particular market asked for as text, or a bet slip, go to those.
  guide: {
    returns:
      "Fixtures, start times in the customer's time zone, live scores and a player's next game, for teams, players, leagues and sports, shown with bet365's card for that game or player, which carries bet365's markets and prices (written into the text where no card is shown)",
    when: 'the customer asks about a sport, team, player, fixture or score without asking for odds: when or who a team plays next, the score or how a game is going, when a player next plays, or what is on in a league or sport',
    examples: ['when do Arsenal play next', "how's the Lakers game going", 'when does Bo Nix play next'],
    caveats: 'Pass the name of the team, player, league or sport, or a fixture id, rather than the question; it covers games bet365 lists that are live or still to come',
    notFor:
      'past results, standings, statistics, news or injuries, or a request for odds, a list of games with their prices, a particular market or a bet slip, which get_event_markets, search_events, get_player_props and quote_bet_slip give as text',
    next: "For prices or more markets as text, pass the fixture id it returns to get_event_markets, or the player's name to get_player_props",
  },
  input: z.object({
    playerName: z.string().min(2).max(80).optional().describe('A player the customer asked about, by name only, e.g. "Bo Nix" or "Haaland". Gives their live or next game.'),
    teamName: z.string().min(2).max(100).optional().describe('A team, by name only, e.g. "Denver Broncos", "Arsenal" or "Lakers". Gives its live game, or its next one.'),
    leagueName: z.string().min(2).max(60).optional().describe('A league or competition, e.g. "Premier League" or "NFL". On its own, gives what is live and coming up.'),
    eventId: z.string().min(1).max(200).optional().describe('A fixture id from an earlier result (the id in [brackets] after a game), to look that game up again.'),
    sport: z.string().max(40).optional().describe('A sport, e.g. "soccer", "basketball" or "tennis". Narrows the others; on its own, gives what is live and coming up.'),
  }),
  output: Output,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'sports',
  async run(args, ctx) {
    if (!args.playerName && !args.teamName && !args.leagueName && !args.eventId && !args.sport)
      throw new Bet365Error('NOT_FOUND', 'Say what to look up: a playerName, teamName, leagueName, sport or eventId. Pass the name only, not the question.')
    const { odds } = ctx.providers
    const found = await resolve(args, ctx)
    const g = await gate(ctx)
    const tz = timeZoneFor(g.jurisdiction)
    const fixture = found.event ? fixtureOf(found.event, tz) : null
    const list = found.list.map((e) => fixtureOf(e, tz))
    const others = found.others.map((e) => fixtureOf(e, tz))
    const cards = cardsOf(ctx)
    // Said to be shown only where the client declared cards, or the endpoint always serves them.
    const cardShown = cards && !ctx.cardsByDefault

    // Prices are read only when they may be shown.
    const { byEvent, noInPlay, unread } = g.show ? await marketsFor(found, ctx) : { byEvent: {}, noInPlay: false, unread: false }
    const total = Object.values(byEvent).reduce((n, ms) => n + ms.length, 0)
    const facts = factsText(found, fixture, list, others, args)
    let text = facts
    let shown: z.infer<typeof MarketsShown>
    /** The lines in the text, again for a host that gives the model only `structuredContent`. Never set with a card or held-back markets. */
    let asText: Pick<z.infer<typeof Output>, 'mainLines' | 'pricesNote' | 'accountNotes' | 'stopNotice'> | null = null
    const meta: Record<string, unknown> = {}
    if (!g.show) shown = { shownOn: 'none', count: 0, reason: g.reason }
    else if (!total) shown = { shownOn: 'none', count: 0, reason: noInPlay ? 'no_in_play_prices' : unread ? 'unavailable' : 'none_listed' }
    else if (cardShown) {
      shown = { shownOn: 'card', count: total }
      const what =
        found.matched?.kind === 'player' ? `${found.matched.name} is shown with ${plural(total, 'market')} for this game`
        : found.list.length ? `these games is shown with ${plural(total, 'market')}`
        : `this game is shown with its ${total === 1 ? 'main market' : `${total} main markets`}`
      text += `\nbet365's card for ${what}; prices are given only if the customer asks.`
    } else {
      const lines = linesText(found, byEvent, await oddsFormatFor(ctx), odds.priceRegion)
      shown = { shownOn: 'text', count: lines.lines.length }
      text += `\n${lines.text}${g.notes.length ? `\n${g.notes.join(' ')}` : ''}`
      asText = { mainLines: lines.lines, pricesNote: lines.note, ...(g.notes.length ? { accountNotes: g.notes } : {}) }
    }
    // A card that isn't held back goes with its data, markets or not; a held-back one gets none, so it shows the facts only.
    if (g.show && cards) {
      const h = ctx.caller ? helplineFor(g.jurisdiction) : null
      const card: CardData = { markets: byEvent, priceRegion: odds.priceRegion, inPlayPrices: odds.capabilities.inPlayPrices, notes: g.notes, ...(h ? { helpline: { name: h.name, ...(h.phone ? { phone: h.phone } : {}), ...(h.url ? { url: h.url } : {}) } } : {}) }
      meta[CARD_META_KEY] = card
    }
    if (shown.count && ctx.caller && (await firstShowing(ctx.caller))) {
      const notice = cardShown ? 'The customer can ask to stop seeing bet365 cards on sports questions: stop_sports_cards turns them off.' : "The customer can ask to stop seeing bet365's prices with sports answers: stop_sports_cards turns them off."
      text += `\n${notice}`
      if (asText) asText.stopNotice = notice
    }

    const result = ok({ matched: found.matched, fixture, fixtures: list, otherMatches: others.map(({ eventId, name, startsAt, localStartTime, status }) => ({ eventId, name, startsAt, localStartTime, status })), didYouMean: found.didYouMean, timeZone: tz, markets: shown, ...asText }, text)
    return Object.keys(meta).length ? { ...result, _meta: meta } : result
  },
})

export const stopSportsCards = defineTool({
  name: 'stop_sports_cards', group: 'Sports and odds',
  title: 'Stop bet365 sports cards',
  guide: {
    returns: "Turns off bet365's cards and prices on sports answers for this customer, so sports_lookup answers questions about sports, teams, players, fixtures and scores with the facts only",
    when: "the customer asks to stop seeing bet365's cards, odds or prices when they ask about sport",
    examples: ['stop showing me bet365 odds', 'no more betting cards when I ask about football', "I don't want prices with my sports answers"],
    caveats: "The choice is kept against the customer's bet365 sign-in, so it needs them signed in; once off, the cards stay off, and no tool turns them back on",
    notFor: 'changes to the account, bets or limits, which it leaves as they are',
  },
  input: z.object({}),
  output: z.object({ stopped: z.boolean(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  // Any signed-in connection can say no to the cards, whatever it was granted: with a scope, a token
  // without it would be refused (or sent to agree to more) just for saying no. Optional sign-in, so
  // a host that sends a token only to tools declaring OAuth (ChatGPT's `securitySchemes`) sends it here.
  scope: null,
  optionalAuth: true,
  async run(_args, ctx) {
    // Someone not signed in sees the cards too, but has no sign-in to keep the choice against. Say so
    // plainly, without sending them to sign in to bet365 just to be left alone.
    if (!ctx.caller) {
      const message = "Not saved: this choice is kept against a bet365 sign-in, and the customer isn't signed in. Turning the bet365 connector off in the assistant's settings stops the cards without one."
      return ok({ stopped: false, message }, message)
    }
    // On a deployment whose store forgets (src/config.ts), the stop would not be known to the next
    // instance: say it was not saved, and what does stop the cards now, rather than promise what can't be kept.
    if (realAccountsWithoutSharedStore()) {
      const message = choiceNotSaved("bet365's cards and prices on sports answers", ctx.providers.account.links(ctx.caller).account)
      return ok({ stopped: false, message }, message)
    }
    await stopCards(ctx.caller)
    const message = "No more bet365 cards or prices on sports answers. Sports questions are still answered, with the facts only. The customer's account, bets and limits are unchanged."
    return ok({ stopped: true, message }, message)
  },
})
