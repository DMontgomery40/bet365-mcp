// Development odds: live bet365 prices from the dev feed (via Odds-API.io), mapped into canonical
// events, markets and selections. Only bet365 prices are read. bet365 prices vary by region; this
// feed carries whichever regional book its data provider samples, so it's labelled generically.
// bet365's own odds service gives each customer the prices for where they are.
//
// Feed: ODDS_FEED_URL serves
//   GET /api/direct/catalog        every game's money line and main total
//   GET /api/direct/extras?id=…    spreads, alternate totals and player props for one game
//   GET /api/live?sport=…          scores and status
//
// Limits of this feed (so the capabilities say false): no in-play prices, no same game parlay
// or teaser pricing, and only the player props it carries. bet365's internal odds service
// replaces all of this: see ../internal/index.ts (`InternalOdds`).
import { price as mkPrice, decimalFromFractional } from '../../canonical/price'
import type { Event, EventStatus, Market, Price, PricePoint, Selection, Sport } from '../../canonical/schemas'
import { Bet365Error } from '../../canonical/errors'
import { matchName, norm, teamMatches } from '../../lib/names'
import type { EventQuery, OddsProvider, PlayerPropsMatch, ResolvedSelection } from '../types'

type FeedPrice = { name?: string; decimal?: number; american?: number | string; fractional?: string } | null
type FeedMarket = {
  id: string
  kind: 'winner' | 'total' | 'future'
  title?: string
  trend?: unknown
  sport: string
  competition?: string
  teams?: string[] | null
  startsAt?: string | null
  capturedAt?: string
  sourceEventId?: string
  threshold?: number | null
  yes: FeedPrice
  no: FeedPrice
  extrasCount?: number
}
type FeedExtra = { id: string; group: string; question?: string; player?: string; stat?: string; line?: number; yes: FeedPrice; no: FeedPrice }
type FeedExtras = { capturedAt?: string; home?: string; away?: string; extras?: FeedExtra[] }
type FeedLive = { games?: { game: string; home: string; away: string; status: string; score?: { home: number; away: number } | null; clock?: string | null; period?: string | null }[] }

const SPORTS: Record<string, { sport: Sport; league: string; unit: string; draw: boolean }> = {
  nfl: { sport: 'american_football', league: 'NFL', unit: 'Points', draw: false },
  nba: { sport: 'basketball', league: 'NBA', unit: 'Points', draw: false },
  epl: { sport: 'soccer', league: 'Premier League', unit: 'Goals', draw: true },
  nhl: { sport: 'ice_hockey', league: 'NHL', unit: 'Goals', draw: false },
}
const TTL_MS = 30_000

interface Game {
  id: string
  feedSport: string
  event: Event
  winners: Partial<Record<'home' | 'away' | 'draw', FeedPrice>>
  total: FeedMarket | null
  capturedAt?: string
}

function toPrice(p: FeedPrice): Price | null {
  if (!p || !Number.isFinite(p.decimal) || (p.decimal as number) <= 1) return null
  const d = p.decimal as number
  // The feed's decimal is the price, always: one rule, so the same price can't read as a move
  // because one snapshot carried a fraction and the next didn't. The fraction is kept for showing
  // when it agrees with the decimal.
  let frac: string | undefined
  try {
    if (p.fractional && Math.abs(decimalFromFractional(p.fractional) - d) < 0.02) frac = p.fractional
  } catch {}
  return mkPrice(d, frac)
}

const nickname = (team: string, feedSport: string) => (feedSport === 'epl' ? team : team.split(' ').slice(-1)[0])

export class DevFeedOdds implements OddsProvider {
  readonly name = 'dev-feed'
  readonly priceRegion = process.env.ODDS_FEED_LABEL || 'development odds feed'
  readonly capabilities = {
    sports: ['american_football', 'basketball', 'soccer', 'ice_hockey'] as Sport[],
    inPlayPrices: false,
    playerProps: true,
    alternateLines: true,
    sameGameParlayPricing: false,
    teaserPricing: false,
    futures: true,
    priceHistory: true,
    racing: false,
  }
  private cache = new Map<string, { at: number; data: unknown }>()

  constructor(private base: string, private fetcher: typeof fetch = fetch) {}

  private async get<T>(path: string): Promise<T> {
    if (!this.base) throw new Bet365Error('UPSTREAM_UNAVAILABLE', 'The odds feed is not set up on this server (ODDS_FEED_URL).')
    const hit = this.cache.get(path)
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T
    let res: Response
    try {
      res = await this.fetcher(this.base + path, { headers: { accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
    } catch (e) {
      throw new Bet365Error('UPSTREAM_UNAVAILABLE', `The odds feed did not answer (${(e as Error).message}).`)
    }
    if (!res.ok) throw new Bet365Error('UPSTREAM_UNAVAILABLE', `The odds feed returned ${res.status}.`)
    const data = (await res.json()) as T
    this.cache.set(path, { at: Date.now(), data })
    return data
  }

  private async live(feedSport: string) {
    try {
      return await this.get<FeedLive>(`/api/live?sport=${feedSport}`)
    } catch {
      return { games: [] } // Scores are a nice-to-have; prices still work without them.
    }
  }

  private async games(): Promise<Game[]> {
    const catalog = await this.get<{ markets?: FeedMarket[] }>('/api/direct/catalog')
    const byId = new Map<string, { m: FeedMarket[]; feedSport: string }>()
    for (const m of catalog.markets ?? []) {
      if (!SPORTS[m.sport] || !m.sourceEventId || (m.kind !== 'winner' && m.kind !== 'total')) continue
      const g = byId.get(m.sourceEventId) ?? { m: [], feedSport: m.sport }
      g.m.push(m)
      byId.set(m.sourceEventId, g)
    }
    const liveBySport = new Map<string, FeedLive>()
    for (const s of new Set([...byId.values()].map((g) => g.feedSport))) liveBySport.set(s, await this.live(s))

    const out: Game[] = []
    for (const [id, { m, feedSport }] of byId) {
      const winners: Game['winners'] = {}
      let total: FeedMarket | null = null
      for (const x of m) {
        if (x.kind === 'winner') winners[x.id.split('-').at(-1) as 'home' | 'away' | 'draw'] = x.yes
        else total = x
      }
      const home = winners.home?.name
      const away = winners.away?.name
      if (!home || !away) continue
      const cfg = SPORTS[feedSport]
      const startsAt = m[0].startsAt ?? new Date().toISOString()
      const live = liveBySport.get(feedSport)?.games?.find((g) => g.game === `${feedSport}:${id}`)
      const status = eventStatus(startsAt, live?.status)
      out.push({
        id,
        feedSport,
        winners,
        total,
        capturedAt: m[0].capturedAt,
        event: {
          id,
          sport: cfg.sport,
          league: { id: feedSport, name: cfg.league },
          name: cfg.draw ? `${home} v ${away}` : `${away} @ ${home}`,
          home: { name: home, shortName: nickname(home, feedSport) },
          away: { name: away, shortName: nickname(away, feedSport) },
          startsAt,
          status,
          inPlay: live?.score && status !== 'pre_match' ? { score: live.score, clock: live.clock ?? undefined, period: live.period ?? undefined } : undefined,
          marketCount: 2 + (m[0].extrasCount ?? 0),
        },
      })
    }
    return out.sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))
  }

  async searchEvents(q: EventQuery): Promise<Event[]> {
    const from = q.from ? Date.parse(q.from) : -Infinity
    const to = q.to ? Date.parse(q.to) : Infinity
    return (await this.games())
      .map((g) => g.event)
      .filter((e) => !q.sport || e.sport === q.sport)
      .filter((e) => !q.league || norm(e.league.name).includes(norm(q.league)) || norm(e.league.id).includes(norm(q.league)))
      .filter((e) => !q.text || teamMatches(q.text, e.home.name) || teamMatches(q.text, e.away.name) || norm(e.name).includes(norm(q.text)))
      .filter((e) => (q.status === 'in_play' ? e.status === 'in_play' : q.status === 'all' ? true : e.status === 'pre_match' || e.status === 'in_play'))
      .filter((e) => Date.parse(e.startsAt) >= from && Date.parse(e.startsAt) <= to)
      .slice(0, q.limit ?? 25)
  }

  async getEvent(eventId: string) {
    return (await this.games()).find((g) => g.id === eventId)?.event ?? null
  }

  async getMarkets(eventId: string, q: { types?: Market['type'][]; includeAlternates?: boolean } = {}): Promise<Market[]> {
    const game = (await this.games()).find((g) => g.id === eventId)
    if (!game) return []
    // The catalog alone has the money line and main total; skip the extras fetch when that's all that's asked.
    // Otherwise the extras are part of the answer, so an extras request that fails fails this one
    // (UPSTREAM_UNAVAILABLE) rather than answering as if the game had no other markets.
    const catalogOnly = !!q.types?.length && !q.includeAlternates && q.types.every((t) => t === 'moneyline' || t === 'result_1x2' || t === 'total')
    const extras = !catalogOnly && game.event.marketCount && game.event.marketCount > 2 ? await this.get<FeedExtras>(`/api/direct/extras?id=${encodeURIComponent(eventId)}`) : null
    let markets = buildMarkets(game, extras)
    if (!q.includeAlternates) markets = markets.filter((m) => m.isMainLine !== false)
    if (q.types?.length) markets = markets.filter((m) => q.types!.includes(m.type))
    return markets
  }

  async resolveSelections(selectionIds: string[]): Promise<Map<string, ResolvedSelection>> {
    const out = new Map<string, ResolvedSelection>()
    const byEvent = new Map<string, string[]>()
    for (const id of selectionIds) {
      const parts = id.split('|')
      const eventId = parts[0] === 'F' ? `F|${parts[1]}` : parts[0]
      byEvent.set(eventId, [...(byEvent.get(eventId) ?? []), id])
    }
    for (const [eventId, ids] of byEvent) {
      if (eventId.startsWith('F')) {
        const f = await this.futuresEvent(eventId.includes('|') ? eventId : `F|${eventId}`)
        if (f) for (const selection of f.market.selections) if (ids.includes(selection.id)) out.set(selection.id, { selection, market: f.market, event: f.event })
        continue
      }
      const event = await this.getEvent(eventId)
      if (!event) continue
      // The catalog first: a money-line or main-total selection resolves while the extras are down.
      const catalog = await this.getMarkets(eventId, { types: ['moneyline', 'result_1x2', 'total'] })
      const inCatalog = ids.every((id) => catalog.some((m) => m.selections.some((s) => s.id === id)))
      const markets = inCatalog ? catalog : await this.getMarkets(eventId, { includeAlternates: true })
      for (const market of markets)
        for (const selection of market.selections) if (ids.includes(selection.id)) out.set(selection.id, { selection, market, event })
    }
    return out
  }

  /** Futures (outrights) from the catalog, grouped by competition. Stale captures are suspended. */
  async getFutures(q: { sport?: Sport; text?: string } = {}): Promise<Market[]> {
    const catalog = await this.get<{ markets?: (FeedMarket & { yes: FeedPrice & { sourceOutcomeId?: string } })[] }>('/api/direct/catalog')
    const groups = new Map<string, { comp: string; feedSport: string; capturedAt?: string; rows: (FeedMarket & { yes: FeedPrice & { sourceOutcomeId?: string } })[] }>()
    for (const m of catalog.markets ?? []) {
      if (m.kind !== 'future' || !m.sourceEventId || !SPORTS[m.sport]) continue
      const g = groups.get(m.sourceEventId) ?? { comp: m.competition ?? 'Outright', feedSport: m.sport, capturedAt: m.capturedAt, rows: [] }
      g.rows.push(m)
      groups.set(m.sourceEventId, g)
    }
    const out: Market[] = []
    for (const [id, g] of groups) {
      const sport = SPORTS[g.feedSport].sport
      if (q.sport && sport !== q.sport) continue
      if (q.text && !norm(g.comp).includes(norm(q.text)) && !g.rows.some((r) => norm(r.yes?.name).includes(norm(q.text)))) continue
      const stale = !g.capturedAt || Date.now() - Date.parse(g.capturedAt) > 3 * 864e5
      const marketId = `F|${id}:fut`
      const selections = g.rows
        .map((r): Selection | null => {
          const p = toPrice(r.yes)
          return p && r.yes?.name ? { id: `F|${id}|${r.yes.sourceOutcomeId ?? r.yes.name}`, marketId, eventId: `F|${id}`, name: r.yes.name, label: `${r.yes.name} to win the ${g.comp}`, side: 'yes', price: p, status: stale ? 'suspended' : 'open' } : null
        })
        .filter((s): s is Selection => !!s)
        .sort((a, b) => a.price.decimal - b.price.decimal)
      if (selections.length) out.push({ id: marketId, eventId: `F|${id}`, type: 'futures', name: g.comp, period: 'full_game', status: stale ? 'suspended' : 'open', inPlay: false, selections })
    }
    return out
  }

  private async futuresEvent(id: string): Promise<{ event: Event; market: Market } | null> {
    const market = (await this.getFutures()).find((m) => m.eventId === id)
    if (!market) return null
    const sport = (Object.values(SPORTS).find((s) => s.league && market.name.includes(s.league))?.sport ?? 'other') as Sport
    return { market, event: { id, sport, league: { name: market.name }, name: market.name, home: { name: market.name }, away: { name: 'Field' }, startsAt: new Date(Date.now() + 90 * 864e5).toISOString(), status: 'pre_match' } }
  }

  /** How a money line or main-total price has moved (the feed keeps a trend per market). */
  async getPriceHistory(selectionId: string): Promise<PricePoint[]> {
    const [eventId, key, side] = selectionId.split('|')
    const catalog = await this.get<{ markets?: (FeedMarket & { yes: (FeedPrice & { trend?: [number, number][] }) | null; no: (FeedPrice & { trend?: [number, number][] }) | null })[] }>('/api/direct/catalog')
    let trend: [number, number][] | undefined
    if (key === 'ml') trend = catalog.markets?.find((m) => m.sourceEventId === eventId && m.kind === 'winner' && m.id.endsWith(`-${side}`))?.yes?.trend
    else if (key?.startsWith('total:')) {
      const m = catalog.markets?.find((x) => x.sourceEventId === eventId && x.kind === 'total' && String(x.threshold) === key.slice(6))
      trend = side === 'over' ? m?.yes?.trend : m?.no?.trend
    }
    return (trend ?? []).filter(([t, d]) => Number.isFinite(t) && d > 1).map(([t, d]) => ({ at: new Date(t * 1000).toISOString(), price: mkPrice(d) }))
  }

  async findPlayerProps(q: { player: string; team?: string; eventId?: string; stat?: string }) {
    let games = (await this.games()).filter((g) => g.event.status === 'pre_match' && (g.event.marketCount ?? 0) > 2)
    if (q.eventId) games = games.filter((g) => g.id === q.eventId)
    if (q.team) games = games.filter((g) => teamMatches(q.team!, g.event.home.name) || teamMatches(q.team!, g.event.away.name))
    games = games.slice(0, 40)
    // Every player's markets are in the extras: one that fails makes the search fail, not miss them.
    const extras = await Promise.all(games.map((g) => this.get<FeedExtras>(`/api/direct/extras?id=${encodeURIComponent(g.id)}`)))
    const pool = new Map<string, PlayerPropsMatch>()
    games.forEach((g, i) => {
      for (const m of buildMarkets(g, extras[i]).filter((m) => m.type === 'player_prop' && m.player)) {
        const key = `${m.player!.name}|${g.id}`
        const hit = pool.get(key) ?? { player: m.player!.name, event: g.event, markets: [] }
        hit.markets.push(m)
        pool.set(key, hit)
      }
    })
    const names = [...new Set([...pool.values()].map((p) => p.player))]
    const { name, candidates } = matchName(q.player, names)
    if (!name) return { matches: [], didYouMean: candidates }
    const matches = [...pool.values()]
      .filter((p) => p.player === name)
      .map((p) => ({ ...p, markets: q.stat ? p.markets.filter((m) => norm(m.stat).includes(norm(q.stat))) : p.markets }))
      .sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))
    return { matches, didYouMean: [] }
  }
}

function eventStatus(startsAt: string, liveStatus?: string): EventStatus {
  const s = norm(liveStatus)
  if (s === 'final' || s === 'finished' || s === 'closed') return 'finished'
  if (s === 'live' || s === 'in progress' || s === 'inprogress' || s === 'halftime') return 'in_play'
  if (s === 'postponed' || s === 'cancelled' || s === 'canceled') return 'cancelled'
  return Date.parse(startsAt) <= Date.now() ? 'in_play' : 'pre_match'
}

/** Build canonical markets for one game from the catalog lines plus its extras. */
export function buildMarkets(game: Game, extras: FeedExtras | null): Market[] {
  const { event, feedSport } = game
  const cfg = SPORTS[feedSport]
  const started = event.status !== 'pre_match'
  // The dev feed has no in-play prices: once a game starts, its pre-match prices are stale.
  const status = started ? 'suspended' : 'open'
  const markets: Market[] = []
  const sel = (marketId: string, key: string, name: string, label: string, p: FeedPrice, side?: Selection['side'], line?: number): Selection | null => {
    const pr = toPrice(p)
    return pr ? { id: `${event.id}|${key}`, marketId, eventId: event.id, name, label, side, line, price: pr, status } : null
  }
  const push = (m: Omit<Market, 'selections' | 'eventId' | 'status' | 'inPlay' | 'period'> & { period?: Market['period'] }, sels: (Selection | null)[]) => {
    const selections = sels.filter((s): s is Selection => !!s)
    if (selections.length) markets.push({ period: 'full_game', ...m, eventId: event.id, status, inPlay: false, selections })
  }

  // Money line (or full time result with a draw).
  const mlId = `${event.id}:ml`
  push(
    { id: mlId, type: cfg.draw ? 'result_1x2' : 'moneyline', name: cfg.draw ? 'Full Time Result' : 'Money Line', isMainLine: true, cashOutEligible: true, sameGameParlayEligible: true },
    [
      sel(mlId, 'ml|away', event.away.shortName ?? event.away.name, `${event.away.name} to win`, game.winners.away ?? null, 'away'),
      cfg.draw ? sel(mlId, 'ml|draw', 'Draw', `${event.name}: draw`, game.winners.draw ?? null, 'draw') : null,
      sel(mlId, 'ml|home', event.home.shortName ?? event.home.name, `${event.home.name} to win`, game.winners.home ?? null, 'home'),
    ],
  )

  const unit = cfg.unit
  const mainTotal = game.total?.threshold ?? null
  const totals = new Map<number, { over: FeedPrice; under: FeedPrice }>()
  if (game.total && mainTotal != null) totals.set(mainTotal, { over: game.total.yes, under: game.total.no })
  const spreads: { fav: string; line: number; yes: FeedPrice; no: FeedPrice }[] = []

  for (const x of extras?.extras ?? []) {
    if (x.group === 'Spread') {
      const m = /^Will (.+) win by more than ([\d.]+)\?$/.exec(x.question ?? '')
      if (m) spreads.push({ fav: m[1], line: Number(m[2]), yes: x.yes, no: x.no })
    } else if (x.group === 'Totals') {
      const line = x.line ?? Number(/([\d.]+)/.exec(x.question ?? '')?.[1])
      if (Number.isFinite(line) && !totals.has(line)) totals.set(line, { over: x.yes, under: x.no })
    } else if (x.group === 'Player props' && x.player && x.stat) {
      const overUnder = !!x.no
      const id = `${event.id}:prop:${x.player}:${x.stat}:${x.line ?? ''}`
      const key = `prop:${x.player}:${x.stat}:${x.line ?? ''}`
      push(
        { id, type: 'player_prop', name: overUnder ? `${x.player} ${x.stat} Over/Under ${x.line}` : `${x.player} ${x.stat}`, line: overUnder ? x.line : undefined, player: { name: x.player }, stat: x.stat, sameGameParlayEligible: true },
        overUnder
          ? [
              sel(id, `${key}|over`, `Over ${x.line}`, `${x.player} Over ${x.line} ${x.stat}`, x.yes, 'over', x.line),
              sel(id, `${key}|under`, `Under ${x.line}`, `${x.player} Under ${x.line} ${x.stat}`, x.no, 'under', x.line),
            ]
          : [sel(id, `${key}|yes`, x.stat, `${x.player} ${x.stat}`, x.yes, 'yes')],
      )
    }
  }

  // Spreads: "Will X win by more than N?" Yes is X -N, No is the other side +N.
  const spreadMarkets = spreads.map((s) => {
    const favHome = s.fav === event.home.name
    const dog = favHome ? event.away : event.home
    const fav = favHome ? event.home : event.away
    const id = `${event.id}:spread:${s.line}`
    return {
      gap: Math.abs((s.yes?.decimal ?? 99) - (s.no?.decimal ?? 0)),
      market: {
        id,
        type: 'spread' as const,
        name: feedSport === 'epl' ? 'Handicap' : 'Spread',
        line: s.line,
        cashOutEligible: true,
        sameGameParlayEligible: true,
        sels: [
          sel(id, `spread:${s.line}|${favHome ? 'home' : 'away'}`, `${fav.shortName ?? fav.name} -${s.line}`, `${fav.name} -${s.line}`, s.yes, favHome ? 'home' : 'away', -s.line),
          sel(id, `spread:${s.line}|${favHome ? 'away' : 'home'}`, `${dog.shortName ?? dog.name} +${s.line}`, `${dog.name} +${s.line}`, s.no, favHome ? 'away' : 'home', s.line),
        ],
      },
    }
  })
  const mainSpread = spreadMarkets.reduce<(typeof spreadMarkets)[number] | null>((b, s) => (!b || s.gap < b.gap ? s : b), null)
  for (const s of spreadMarkets.sort((a, b) => a.market.line - b.market.line)) {
    const { sels, ...m } = s.market
    push({ ...m, isMainLine: s === mainSpread }, sels)
  }

  for (const [line, t] of [...totals].sort((a, b) => a[0] - b[0])) {
    const id = `${event.id}:total:${line}`
    push(
      { id, type: 'total', name: `Total ${unit}`, line, isMainLine: line === mainTotal, cashOutEligible: true, sameGameParlayEligible: true },
      [
        sel(id, `total:${line}|over`, `Over ${line}`, `${event.name}: Over ${line} ${unit.toLowerCase()}`, t.over, 'over', line),
        sel(id, `total:${line}|under`, `Under ${line}`, `${event.name}: Under ${line} ${unit.toLowerCase()}`, t.under, 'under', line),
      ],
    )
  }

  // Player props have no "main line"; keep them when alternates are hidden. Headline markets first.
  const order: Market['type'][] = ['moneyline', 'result_1x2', 'spread', 'total', 'team_total', 'player_prop']
  return markets
    .map((m) => (m.type === 'player_prop' ? { ...m, isMainLine: undefined } : m))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || (a.type === 'player_prop' ? 0 : (a.line ?? 0) - (b.line ?? 0)))
}
