// Sports directory, live scores, market search, futures, price history, alternate lines, boosts,
// racing, and two calculators. All work logged out. Every bet365 sport is listed; what has events
// depends on the connected odds service.
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { decimalOf, money, moneyFromMajor, parlayPrice, parlayReturn, parsePrice, returnFor, shorterThan, showPrice } from '../canonical/price'
import { Boost, Event, Market, Meeting, PricePoint, Race, SportSummary } from '../canonical/schemas'
import { SPORT_CATALOG, sportFromText, sportName } from '../canonical/sports'
import { norm } from '../lib/names'
import { availabilityFor, defineTool, oddsFormatFor, ok, type ToolContext } from './define'
import { marketLine, selectionText } from './odds'

const SportText = z.string().max(40).optional().describe('Any sport, as the customer said it: "soccer", "NFL", "horse racing", "the dogs", "darts", "F1"…')
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const

export const listSports = defineTool({
  name: 'list_sports',
  title: 'Sports and competitions',
  description: 'Every sport bet365 covers, with its competitions and how many events are open and live right now. Use it to see what is on, or to find the sport and league names to search with.',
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
  name: 'get_live_scores',
  title: 'Live scores',
  description: 'Events in play right now on bet365, with scores and the clock where available.',
  input: z.object({ sport: SportText, limit: z.number().int().min(1).max(50).optional() }),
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
  name: 'search_markets',
  title: 'Search markets',
  description: 'Find specific bets across upcoming events by what they are: "anytime touchdown", "first goalscorer", "over 2.5 goals", "both teams to score", "receiving yards". Narrow it with a sport or team.',
  input: z.object({ query: z.string().min(2).max(80), sport: SportText, team: z.string().max(100).optional(), limit: z.number().int().min(1).max(40).optional() }),
  output: z.object({ results: z.array(z.object({ event: Event, market: Market })) }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const { odds } = ctx.providers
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
  name: 'get_futures',
  title: 'Futures and outrights',
  description: 'Outright markets: who wins the championship, the league, the tournament, top scorer and so on. Search by sport or competition.',
  input: z.object({ sport: SportText, query: z.string().max(80).optional().describe('Competition or team, e.g. "NBA Championship", "Premier League", "Chiefs"') }),
  output: z.object({ markets: z.array(Market), priceRegion: z.string() }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const { odds } = ctx.providers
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
  name: 'get_price_history',
  title: 'Price history',
  description: 'How a selection’s price has moved (shortened or drifted), for a selection id from get_event_markets.',
  input: z.object({ selectionId: z.string().min(1).max(200) }),
  output: z.object({ selectionId: z.string(), points: z.array(PricePoint), summary: z.string() }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const { odds } = ctx.providers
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
  name: 'get_alternate_lines',
  title: 'Alternate lines',
  description: 'All the alternate spreads (handicaps) or totals for an event, not just the main line.',
  input: z.object({ eventId: z.string().min(1).max(200), type: z.enum(['spread', 'total']) }),
  output: z.object({ markets: z.array(Market) }),
  annotations: READ,
  scope: null,
  widget: 'event',
  async run(args, ctx) {
    const markets = await ctx.providers.odds.getMarkets(args.eventId, { types: [args.type], includeAlternates: true })
    if (!markets.length) throw new Bet365Error('NOT_FOUND', 'No alternate lines for that event.')
    const format = await oddsFormatFor(ctx)
    return ok({ markets }, markets.map((m) => marketLine(m, format, `${m.name} ${m.line}${m.isMainLine ? ' (main)' : ''}`)).join('\n'))
  },
})

export const getBetBoosts = defineTool({
  name: 'get_bet_boosts',
  title: 'Bet boosts',
  description: 'Boosted prices on bet365 right now. Only when the customer asks about boosts or offers; never bring them up unprompted. Quote one with quote_bet_slip and its boostId.',
  input: z.object({ sport: SportText, eventId: z.string().max(200).optional() }),
  output: z.object({ boosts: z.array(Boost) }),
  annotations: READ,
  scope: null,
  optionalAuth: true,
  widget: 'promos',
  async run(args, ctx) {
    const availability = await availabilityFor(ctx.caller, ctx.providers)
    if (ctx.caller && !availability.can.promotions) return ok({ boosts: [] }, `Boosts are not available through an assistant here. ${availability.reasons.join(' ')}`)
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
  name: 'list_race_meetings',
  title: 'Race meetings',
  description: "Today's (or a given day's) horse and greyhound race meetings, with each race's off time.",
  input: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), country: z.string().max(40).optional() }),
  output: z.object({ meetings: z.array(Meeting) }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const meetings = await racing(ctx).listMeetings(args)
    return ok({ meetings }, meetings.map((m) => `${m.course} (${m.country}): ${m.races.map((r) => `${r.startsAt.slice(11, 16)} ${r.name} [${r.id}]`).join(', ')}`).join('\n') || 'No meetings.')
  },
})

export const getRacecard = defineTool({
  name: 'get_racecard',
  title: 'Racecard',
  description: 'A race with its runners, jockeys, trainers, form, fixed odds and each-way terms. Runner ids are what quote_bet_slip takes.',
  input: z.object({ raceId: z.string().min(1).max(200) }),
  output: z.object({ race: Race }),
  annotations: READ,
  scope: null,
  async run(args, ctx) {
    const race = await racing(ctx).getRace(args.raceId)
    if (!race) throw new Bet365Error('NOT_FOUND', 'No race with that id.')
    return ok({ race }, `${race.startsAt.slice(11, 16)} ${race.course} ${race.name}${race.eachWay ? ` (each way ${race.eachWay.fraction} ${race.eachWay.places} places)` : ''}\n` + race.runners.map((r) => `${r.number}. ${r.name}${r.status === 'non_runner' ? ' (NR)' : ''} ${r.price?.fractional ?? 'SP'}${r.jockey ? `, ${r.jockey}` : ''} [${r.id}]`).join('\n'))
  },
})

export const convertOdds = defineTool({
  name: 'convert_odds',
  title: 'Convert odds',
  description: 'Convert odds between American (+150 / -120), decimal (2.50) and fractional (6/4), with the implied probability.',
  input: z.object({ odds: z.string().min(1).max(20).describe('e.g. "+150", "-120", "2.5", "6/4"') }),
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
  name: 'calculate_returns',
  title: 'Returns calculator',
  description: 'What a stake would return at given odds, for a single or a parlay of independent legs. A calculator only: it quotes nothing. For a real price, use quote_bet_slip.',
  input: z.object({
    stake: z.number().positive().max(1_000_000),
    odds: z.array(z.string().min(1).max(20)).min(1).max(20).describe('One entry per leg: "+150", "-110", "2.5" or "6/4"'),
    currency: z.string().regex(/^[A-Z]{3}$/).optional(),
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
