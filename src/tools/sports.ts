// Sports directory, live scores, market search, futures, price history, alternate lines, boosts,
// racing, and two calculators. All work logged out. Every bet365 sport is listed; what has events
// depends on the connected odds service. The tools here that return a price ask `priceAccess`
// (src/prices.ts) first, the same rule as the sports card and the odds tools: where it withholds
// prices they answer with what is not a price, if there is any, and say why in `pricesWithheld`.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { CURRENCIES, decimalOf, money, moneyFromMajor, parlayPrice, parlayReturn, parsePrice, returnFor, shorterThan, showPrice } from '../canonical/price'
import { Boost, Event, Market, Meeting, PricePoint, Race, SportSummary } from '../canonical/schemas'
import { SPORT_CATALOG, sportFromText, sportName } from '../canonical/sports'
import { norm } from '../lib/names'
import { PricesWithheld, priceAccess } from '../prices'
import { defineTool, oddsFormatFor, ok, type ToolContext } from './define'
import { marketLine, selectionText } from './odds'

const SportText = z.string().max(40).optional().describe('Any sport, as the customer said it: "soccer", "NFL", "horse racing", "the dogs", "darts", "F1"…')
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const

export const listSports = defineTool({
  name: 'list_sports', group: 'Sports and odds',
  title: 'Sports and competitions',
  guide: {
    returns: 'Every sport bet365 covers, with its competitions and how many games are open and live in each right now',
    when: "the customer asks what sports or leagues are on, what's live, or which competitions bet365 has",
    examples: ['what sports are on today', 'is there any tennis on', 'which football leagues does bet365 have'],
    notFor: "a single game's details or odds",
    next: 'Search a sport or league it names with search_events, or see the games in play with get_live_scores',
  },
  input: z.object({ sport: SportText }),
  output: z.object({ sports: z.array(SportSummary), note: z.string().optional() }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const { odds } = ctx.providers
    const only = sportFromText(args.sport)
    const events = await odds.searchEvents({ status: 'all', limit: 2000, sport: only })
    const sports: z.infer<typeof SportSummary>[] = SPORT_CATALOG.filter((s) => s.slug !== 'other' && (!only || s.slug === only)).map((s) => {
      const evs = events.filter((e) => e.sport === s.slug && e.status !== 'finished')
      const comps = new Map<string, { id?: string; name: string; eventCount: number; inPlayCount: number }>()
      for (const e of evs) {
        const c = comps.get(e.league.name) ?? { id: e.league.id, name: e.league.name, eventCount: 0, inPlayCount: 0 }
        c.eventCount++
        if (e.status === 'in_play') c.inPlayCount++
        comps.set(e.league.name, c)
      }
      return { sport: s.slug, name: s.name, eventCount: evs.length, inPlayCount: evs.filter((e) => e.status === 'in_play').length, competitions: [...comps.values()] }
    })
    const covered = new Set(odds.capabilities.sports)
    const note = SPORT_CATALOG.some((s) => !covered.has(s.slug)) ? `The connected odds service carries ${odds.capabilities.sports.map(sportName).join(', ')}; bet365's full service carries every sport listed.` : undefined
    const withEvents = sports.filter((s) => s.eventCount > 0)
    const text = (withEvents.length ? withEvents : sports.slice(0, 12)).map((s) => `${s.name}: ${s.eventCount} events${s.inPlayCount ? `, ${s.inPlayCount} live` : ''}${s.competitions.length ? ` (${s.competitions.map((c) => c.name).slice(0, 6).join(', ')})` : ''}`).join('\n')
    return ok({ sports, note }, text + (note ? `\n${note}` : ''))
  },
})

export const getLiveScores = defineTool({
  name: 'get_live_scores', group: 'Sports and odds',
  title: 'Live scores',
  guide: {
    returns: 'Live scores for games in play right now on bet365: each game, its competition, the score and the game clock where available',
    when: 'the customer wants every game in play right now listed with its score, across sports or in one sport',
    examples: ['anything on live right now', 'all the live scores', "what's in play in the tennis"],
    caveats:
      "It lists every game in play, or every one in a sport, with no team filter; the score of one team's or player's game is for sports_lookup, which answers with the facts and bet365's card",
    notFor: 'games that have not started or have finished, or match statistics',
    next: "For a live game's odds, pass its event id to get_event_markets",
  },
  input: z.object({ sport: SportText, limit: z.number().int().min(1).max(50).optional().describe('How many games to list, 1 to 50. Default 30') }),
  output: z.object({ events: z.array(Event), inPlayPrices: z.boolean() }),
  annotations: READ,
  scope: null,
  widget: 'events',
  async run(args, ctx) {
    const events = await ctx.providers.odds.searchEvents({ sport: sportFromText(args.sport), status: 'in_play', limit: args.limit ?? 30 })
    const text = events.length
      ? events.map((e) => `${e.name} (${e.league.name})${e.inPlay?.score ? ` ${e.away.shortName ?? e.away.name} ${e.inPlay.score.away}-${e.inPlay.score.home} ${e.home.shortName ?? e.home.name}` : ''}${e.inPlay?.clock ? `, ${e.inPlay.clock}` : ''} [${e.id}]`).join('\n')
      : 'Nothing in play right now.'
    return ok({ events, inPlayPrices: ctx.providers.odds.capabilities.inPlayPrices }, text)
  },
})

export const searchMarkets = defineTool({
  name: 'search_markets', group: 'Sports and odds',
  title: 'Search markets',
  guide: {
    returns: 'Specific bets on upcoming games on bet365, found by what they are, with odds: anytime touchdown, first goalscorer, over 2.5 goals, both teams to score, receiving yards and so on',
    when: 'the customer names a kind of bet rather than a game, or wants it across several games',
    examples: ['anytime touchdown odds this week', 'both teams to score in the Premier League', 'first goalscorer prices tonight'],
    caveats: 'Narrow it with a sport or a team; it looks through the next few games, not the whole season',
    notFor: "one game's full list of markets (get_event_markets)",
    next: 'Selection ids in the result go to quote_bet_slip when the customer asks to price a bet',
  },
  input: z.object({
    query: z.string().min(2).max(80).describe('The kind of bet in the customer\'s words, e.g. "anytime touchdown", "first goalscorer", "over 2.5 goals"'),
    sport: SportText,
    team: z.string().max(100).optional().describe('Only games with this team, e.g. "Chiefs"'),
    limit: z.number().int().min(1).max(40).optional().describe('How many markets to list, 1 to 40. Default 20'),
  }),
  output: z.object({ results: z.array(z.object({ event: Event, market: Market })), pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    const { odds } = ctx.providers
    // Every result is a market, so there is nothing to give without prices but the reason.
    const access = await priceAccess(ctx)
    if (!access.show) return ok({ results: [], pricesWithheld: access.withheld }, access.withheld.message)
    const events = await odds.searchEvents({ sport: sportFromText(args.sport), text: args.team, status: 'pre_match', limit: args.team ? 6 : 12 })
    const words = norm(args.query).split(' ').filter((w) => w.length > 1)
    const results: { event: z.infer<typeof Event>; market: z.infer<typeof Market> }[] = []
    for (const event of events) {
      for (const market of await odds.getMarkets(event.id, { includeAlternates: true })) {
        const hay = norm(`${market.name} ${market.stat ?? ''} ${market.type.replace(/_/g, ' ')} ${market.selections.map((s) => s.name).join(' ')}`)
        if (words.every((w) => hay.includes(w))) results.push({ event, market })
      }
      if (results.length >= (args.limit ?? 20)) break
    }
    const list = results.slice(0, args.limit ?? 20)
    const format = await oddsFormatFor(ctx)
    const text = list.length ? list.map((r) => `${r.event.name} [${r.event.id}]: ${marketLine(r.market, format)}`).join('\n') : `No markets matching "${args.query}" in the next events.`
    return ok({ results: list }, text)
  },
})

export const getFutures = defineTool({
  name: 'get_futures', group: 'Sports and odds',
  title: 'Futures and outrights',
  guide: {
    returns: 'Outright odds on bet365 for who wins a championship, league, tournament or award, top scorer and the like',
    when: 'the customer asks who is favourite to win a competition, or the odds on a team or player winning it',
    examples: ["who's favourite to win the Super Bowl", 'Premier League winner odds', 'odds on the Chiefs winning it all'],
    notFor: "league tables or standings, or a single game's odds",
    next: 'Selection ids in the result go to quote_bet_slip when the customer asks to price a bet',
  },
  input: z.object({ sport: SportText, query: z.string().max(80).optional().describe('Competition or team, e.g. "NBA Championship", "Premier League", "Chiefs"') }),
  output: z.object({ markets: z.array(Market), priceRegion: z.string(), pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    const { odds } = ctx.providers
    const access = await priceAccess(ctx)
    if (!access.show) return ok({ markets: [], priceRegion: odds.priceRegion, pricesWithheld: access.withheld }, access.withheld.message)
    if (!odds.capabilities.futures || !odds.getFutures) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Futures are not available from the connected odds service.')
    const markets = await odds.getFutures({ sport: sportFromText(args.sport), text: args.query })
    const format = await oddsFormatFor(ctx)
    const text = markets.length
      ? markets.map((m) => `${m.name}${m.status !== 'open' ? ' (suspended)' : ''}: ${m.selections.slice(0, 8).map((s) => selectionText(s, format)).join(', ')}${m.selections.length > 8 ? `, and ${m.selections.length - 8} more` : ''}`).join('\n')
      : 'No futures found.'
    return ok({ markets, priceRegion: odds.priceRegion }, text)
  },
})

export const getPriceHistory = defineTool({
  name: 'get_price_history', group: 'Sports and odds',
  title: 'Price history',
  guide: {
    returns: "How one selection's price on bet365 has moved: shortened, drifted or held, from what to what, since when",
    when: 'the customer asks whether odds have moved or how a price has changed',
    examples: ['have the Chiefs odds moved', 'has that price shortened since this morning'],
    caveats: 'Takes a selection id from get_event_markets or get_player_props',
    notFor: 'where a price will go next: it reports past moves only',
  },
  input: z.object({ selectionId: z.string().min(1).max(200).describe('A selection id, exactly as get_event_markets or get_player_props returned it') }),
  output: z.object({ selectionId: z.string(), points: z.array(PricePoint), summary: z.string(), pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    const { odds } = ctx.providers
    const access = await priceAccess(ctx)
    if (!access.show) return ok({ selectionId: args.selectionId, points: [], summary: access.withheld.message, pricesWithheld: access.withheld }, access.withheld.message)
    if (!odds.capabilities.priceHistory || !odds.getPriceHistory) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'Price history is not available from the connected odds service.')
    const points = await odds.getPriceHistory(args.selectionId)
    if (!points.length) return ok({ selectionId: args.selectionId, points, summary: 'No price history for this selection.' }, 'No price history for this selection.')
    const first = points[0].price
    const last = points.at(-1)!.price
    const format = await oddsFormatFor(ctx)
    // The true prices, not the rounded decimals: -201 to -202 is a move although both show 1.50.
    const dir = shorterThan(last, first) ? 'shortened' : shorterThan(first, last) ? 'drifted' : 'held'
    const summary = `${dir === 'held' ? 'Held' : dir[0].toUpperCase() + dir.slice(1)} from ${showPrice(first, format)} to ${showPrice(last, format)} since ${points[0].at.slice(0, 16).replace('T', ' ')} UTC (${points.length} readings).`
    return ok({ selectionId: args.selectionId, points, summary }, summary)
  },
})

export const getAlternateLines = defineTool({
  name: 'get_alternate_lines', group: 'Sports and odds',
  title: 'Alternate lines',
  guide: {
    returns: 'Every alternate spread (handicap) or total (over/under) bet365 offers on one game, not just the main line, with odds',
    when: 'the customer asks for other spreads, handicaps or totals than the main one',
    examples: ['alternate spreads for the Chiefs game', 'what other totals are there', 'Arsenal -1.5 handicap odds'],
    caveats: 'Takes an event id from search_events',
    notFor: 'the main lines on their own (get_event_markets has them)',
    next: 'Selection ids in the result go to quote_bet_slip when the customer asks to price a bet',
  },
  input: z.object({
    eventId: z.string().min(1).max(200).describe('The game\'s event id, exactly as search_events returned it'),
    type: z.enum(['spread', 'total']).describe('spread: handicaps; total: over/under lines'),
  }),
  output: z.object({ markets: z.array(Market), pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  // No card: the event card shows main lines only, so it would hide the alternates asked for.
  async run(args, ctx) {
    const access = await priceAccess(ctx)
    if (!access.show) return ok({ markets: [], pricesWithheld: access.withheld }, access.withheld.message)
    const markets = await ctx.providers.odds.getMarkets(args.eventId, { types: [args.type], includeAlternates: true })
    if (!markets.length) throw new Bet365Error('NOT_FOUND', 'No alternate lines for that event.')
    const format = await oddsFormatFor(ctx)
    return ok({ markets }, markets.map((m) => marketLine(m, format, `${m.name} ${m.line}${m.isMainLine ? ' (main)' : ''}`)).join('\n'))
  },
})

export const getBetBoosts = defineTool({
  name: 'get_bet_boosts', group: 'Sports and odds',
  title: 'Bet boosts',
  guide: {
    returns: 'Boosted prices on bet365 right now: the selection, its usual price and the boosted price',
    when: 'the customer asks about boosts, boosted odds or offers, and only then',
    examples: ['any boosts today', 'what boosted odds are there on the NFL'],
    caveats: 'Never bring boosts up unprompted',
    notFor: 'ordinary odds (get_event_markets)',
    next: 'When the customer asks, quote one with quote_bet_slip and its boostId',
  },
  input: z.object({ sport: SportText, eventId: z.string().max(200).optional().describe('Only boosts on this game: its event id from search_events') }),
  output: z.object({ boosts: z.array(Boost), message: z.string().optional().describe('Why no boosts are shown, where boosts are not available to this customer through an assistant'), pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  widget: 'promos',
  async run(args, ctx) {
    // A boost is a price, so the price rule comes first; then a signed-in customer's promotions.
    const access = await priceAccess(ctx)
    if (!access.show) return ok({ boosts: [], pricesWithheld: access.withheld }, access.withheld.message)
    const availability = access.availability
    if (ctx.caller && !availability.can.promotions) {
      const message = `Boosts are not available through an assistant here. ${availability.reasons.join(' ')}`
      return ok({ boosts: [], message }, message)
    }
    const boosts = (await ctx.providers.promotions.listBoosts?.(ctx.caller, { sport: sportFromText(args.sport), eventId: args.eventId })) ?? []
    const format = await oddsFormatFor(ctx)
    return ok({ boosts }, boosts.length ? boosts.map((b) => `${b.label} (${b.eventName}): ${showPrice(b.price, format)} boosted to ${showPrice(b.boostedPrice, format)}. Boost [${b.id}], selection [${b.selectionId}]`).join('\n') : 'No boosts right now.')
  },
})

const racing = (ctx: ToolContext) => {
  const { odds } = ctx.providers
  if (!odds.capabilities.racing || !odds.listMeetings || !odds.getRace) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', "Racing isn't in the connected odds service; bet365's racing service provides meetings, racecards and each-way terms.")
  return { listMeetings: odds.listMeetings.bind(odds), getRace: odds.getRace.bind(odds) }
}

export const listRaceMeetings = defineTool({
  name: 'list_race_meetings', group: 'Sports and odds',
  title: 'Race meetings',
  guide: {
    returns: "Horse and greyhound race meetings for today or a given day, with each race's off time and race id",
    when: 'the customer asks what racing is on, which meetings are running, or what time a race is off',
    examples: ['what racing is on today', 'what time is the first race at Cheltenham', 'any greyhounds tonight'],
    notFor: 'results of races already run',
    next: 'Pass a race id to get_racecard for its runners and odds',
  },
  input: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('The day, YYYY-MM-DD, e.g. "2026-11-21". Default today'),
    country: z.string().max(40).optional().describe('Only meetings in this country, e.g. "UK", "Ireland", "USA"'),
  }),
  output: z.object({ meetings: z.array(Meeting) }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const meetings = await racing(ctx).listMeetings(args)
    return ok({ meetings }, meetings.map((m) => `${m.course} (${m.country}): ${m.races.map((r) => `${r.startsAt.slice(11, 16)} ${r.name} [${r.id}]`).join(', ')}`).join('\n') || 'No meetings.')
  },
})

export const getRacecard = defineTool({
  name: 'get_racecard', group: 'Sports and odds',
  title: 'Racecard',
  guide: {
    returns: "One race's card on bet365: the runners and their numbers, jockeys, trainers, form, fixed odds, non-runners and each-way terms, with the off time",
    when: 'the customer asks who is running or riding in a race, or the odds on a runner',
    examples: ["who's running in the 3:30 at Ascot", "who's favourite in the next race", 'racecard for the Gold Cup'],
    caveats: 'Takes a race id from list_race_meetings',
    notFor: 'results of races already run',
    next: 'Runner ids go to quote_bet_slip when the customer asks to price a bet',
  },
  input: z.object({ raceId: z.string().min(1).max(200).describe('A race id, exactly as list_race_meetings returned it') }),
  output: z.object({ race: Race, pricesWithheld: PricesWithheld.optional() }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  async run(args, ctx) {
    const race = await racing(ctx).getRace(args.raceId)
    if (!race) throw new Bet365Error('NOT_FOUND', 'No race with that id.')
    const access = await priceAccess(ctx)
    if (!access.show) {
      // The race as it is, without a price on any runner or the each-way terms, which are betting
      // terms rather than a fact about the race. Runner ids stay in the structured result (the
      // schema requires them) and out of the text, which has nothing to quote.
      const { eachWay: _terms, ...rest } = race
      const bare = { ...rest, runners: race.runners.map(({ price: _price, ...runner }) => runner) }
      return ok(
        { race: bare, pricesWithheld: access.withheld },
        `${race.startsAt.slice(11, 16)} ${race.course} ${race.name}\n` + race.runners.map((r) => `${r.number}. ${r.name}${r.status === 'non_runner' ? ' (NR)' : ''}${r.jockey ? `, ${r.jockey}` : ''}`).join('\n') + `\n${access.withheld.message}`,
      )
    }
    const format = await oddsFormatFor(ctx)
    return ok({ race }, `${race.startsAt.slice(11, 16)} ${race.course} ${race.name}${race.eachWay ? ` (each way ${race.eachWay.fraction} ${race.eachWay.places} places)` : ''}\n` + race.runners.map((r) => `${r.number}. ${r.name}${r.status === 'non_runner' ? ' (NR)' : ''} ${r.price ? showPrice(r.price, format) : 'SP'}${r.jockey ? `, ${r.jockey}` : ''} [${r.id}]`).join('\n'))
  },
})

export const convertOdds = defineTool({
  name: 'convert_odds', group: 'Sports and odds',
  title: 'Convert odds',
  guide: {
    returns: 'The same odds in American (+150 / -120), decimal (2.50) and fractional (6/4) form, with the implied probability',
    when: 'the customer asks what odds mean in another format, or what chance they imply',
    examples: ['what is 6/4 in decimal', 'what does +150 mean', "what's the implied probability of 2.5"],
    notFor: 'a current price on bet365: it is a calculator',
  },
  input: z.object({ odds: z.string().min(1).max(20).describe('The odds as the customer gave them, e.g. "+150", "-120", "2.5", "6/4"') }),
  output: z.object({ american: z.string(), decimal: z.number(), fractional: z.string(), impliedProbability: z.number() }),
  annotations: { ...READ, openWorldHint: false },
  scope: null,
  async run(args) {
    const p = parsePrice(args.odds)
    if (!p) throw new Bet365Error('NOT_FOUND', `Couldn't read "${args.odds}" as odds.`)
    const implied = Math.round((1 / decimalOf(p)) * 1000) / 10
    return ok({ american: p.american, decimal: p.decimal, fractional: p.fractional!, impliedProbability: implied }, `${p.american} = ${p.decimal} decimal = ${p.fractional} fractional, implied ${implied}%.`)
  },
})

export const calculateReturns = defineTool({
  name: 'calculate_returns', group: 'Sports and odds',
  title: 'Returns calculator',
  guide: {
    returns: 'What a stake would return, and the profit, at given odds, for a single or a parlay (accumulator) of independent legs',
    when: 'the customer asks what they would win at some odds',
    examples: ['what would £10 at 6/4 pay', 'how much does a $20 three-leg parlay at -110 each return'],
    caveats: 'A calculator only: it prices nothing on bet365 and places nothing',
    notFor: 'a real price for a bet slip (quote_bet_slip gives that)',
  },
  input: z.object({
    stake: z.number().positive().max(1_000_000).describe('The stake in major units, e.g. 10 for £10 or $10'),
    odds: z.array(z.string().min(1).max(20)).min(1).max(20).describe('One entry per leg: "+150", "-110", "2.5" or "6/4"'),
    currency: z.string().refine((c) => CURRENCIES.includes(c), { message: `One of ${CURRENCIES.join(', ')}` }).optional().describe('Three-letter currency code, e.g. "GBP", "USD". Default USD'),
  }),
  output: z.object({ combinedOdds: z.string(), decimal: z.number(), returns: z.string(), profit: z.string() }),
  annotations: { ...READ, openWorldHint: false },
  scope: null,
  async run(args) {
    const prices = args.odds.map((o) => {
      const p = parsePrice(o)
      if (!p) throw new Bet365Error('NOT_FOUND', `Couldn't read "${o}" as odds.`)
      return p
    })
    const combined = prices.length === 1 ? prices[0] : parlayPrice(prices)
    const stake = moneyFromMajor(args.stake, args.currency ?? 'USD')
    // Worked out from each leg's true price; the combined odds shown are rounded.
    const ret = prices.length === 1 ? returnFor(stake, prices[0]) : parlayReturn(stake, prices)
    const profit = money(ret.minor - stake.minor, stake.currency)
    return ok({ combinedOdds: combined.american, decimal: combined.decimal, returns: ret.display!, profit: profit.display! }, `${stake.display} at ${combined.american}${prices.length > 1 ? ` (${prices.length}-leg parlay)` : ''} returns ${ret.display} (${profit.display} profit).`)
  },
})
