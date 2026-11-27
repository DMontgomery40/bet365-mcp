// Direct Odds-API.io v3 odds provider: live bet365 prices straight from api.odds-api.io/v3
// (money lines, 3-way soccer, spreads + alternates, totals + alternates, team totals, BTTS,
// live scores, and full player prop ladders with exact hdp thresholds).
import { Bet365Error } from '../../canonical/errors'
import { price as mkPrice } from '../../canonical/price'
import type { Event, EventStatus, Market, MarketType, Price, Selection, Sport } from '../../canonical/schemas'
import { matchName, norm, teamMatches } from '../../lib/names'
import { getStore } from '../../store'
import type { EventQuery, OddsProvider, PlayerPropsMatch, ResolvedSelection } from '../types'

const API_BASE = 'https://api.odds-api.io/v3'
const EVENTS_TTL_MS = 60_000
const LIVE_TTL_MS = 5_000
const ODDS_TTL_MS = 30_000
const LIVE_ODDS_TTL_MS = 5_000
const LIVE_MARKET_HOLD_MS = 10 * 60_000
const LIVE_UPDATED_WINDOW_SEC = 84
const BATCH_MAX = 10

interface ApiClock {
  minute?: number
  playedSeconds?: number
  period?: number
  running?: boolean
  statusDetail?: string
}

interface ApiEvent {
  id: number | string
  home: string
  away: string
  date: string
  status?: string
  sport?: { name?: string; slug?: string }
  league?: { name?: string; slug?: string }
  scores?: { home?: number; away?: number; periods?: Record<string, unknown> } | null
  clock?: ApiClock | null
  bookmakers?: Record<string, ApiMarket[]>
}

interface ApiMarket {
  name: string
  updatedAt?: string
  basis?: string
  odds?: ApiOddsRow[]
  /** Internal flag: carried over briefly from the live cache while bet365 pauses between plays. */
  _suspended?: boolean
}

interface ApiOddsRow {
  label?: string
  hdp?: number | string | null
  home?: string | number
  away?: string | number
  draw?: string | number
  over?: string | number
  under?: string | number
  yes?: string | number
  no?: string | number
}

interface SportCfg {
  sport: Sport
  apiSport: string
  draw: boolean
  unit: string
  defaultLeagues: string[]
}

const SPORT_CFGS: SportCfg[] = [
  { sport: 'basketball', apiSport: 'basketball', draw: false, unit: 'Points', defaultLeagues: ['usa-nba'] },
  { sport: 'american_football', apiSport: 'american-football', draw: false, unit: 'Points', defaultLeagues: ['usa-nfl'] },
  { sport: 'ice_hockey', apiSport: 'ice-hockey', draw: false, unit: 'Goals', defaultLeagues: ['usa-nhl'] },
  { sport: 'soccer', apiSport: 'football', draw: true, unit: 'Goals', defaultLeagues: ['england-premier-league', 'international-clubs-uefa-champions-league'] },
  { sport: 'baseball', apiSport: 'baseball', draw: false, unit: 'Runs', defaultLeagues: ['usa-mlb'] },
  { sport: 'tennis', apiSport: 'tennis', draw: false, unit: 'Games', defaultLeagues: [] },
  { sport: 'mma', apiSport: 'mixed-martial-arts', draw: false, unit: 'Rounds', defaultLeagues: [] },
  { sport: 'boxing', apiSport: 'boxing', draw: false, unit: 'Rounds', defaultLeagues: [] },
  { sport: 'cricket', apiSport: 'cricket', draw: false, unit: 'Runs', defaultLeagues: [] },
  { sport: 'rugby_union', apiSport: 'rugby', draw: true, unit: 'Points', defaultLeagues: [] },
  { sport: 'darts', apiSport: 'darts', draw: false, unit: 'Legs', defaultLeagues: [] },
  { sport: 'esports', apiSport: 'esports', draw: false, unit: 'Maps', defaultLeagues: [] },
]

const CORE_SLATES: { apiSport: string; league: string }[] = [
  { apiSport: 'basketball', league: 'usa-nba' },
  { apiSport: 'ice-hockey', league: 'usa-nhl' },
  { apiSport: 'american-football', league: 'usa-nfl' },
  { apiSport: 'football', league: 'england-premier-league' },
]

/** Top-tier pro leagues prioritized first in unfiltered live scoreboards. */
const MAJOR_LEAGUE_SLUGS = new Set([
  'usa-nfl',
  'usa-nba',
  'usa-nhl',
  'usa-mlb',
  'england-premier-league',
  'international-clubs-uefa-champions-league',
  'spain-laliga',
  'italy-serie-a',
  'germany-bundesliga',
  'france-ligue-1',
  'usa-mls',
])

const SECONDARY_LEAGUE_SLUGS = new Set([
  'usa-ncaa',
  'international-clubs-uefa-europa-league',
  'england-championship',
  'usa-wnba',
])

function leaguePriority(e: Event): number {
  const slug = norm(e.league.id ?? '').replace(/\s+/g, '-')
  if (MAJOR_LEAGUE_SLUGS.has(slug)) return 0
  if (SECONDARY_LEAGUE_SLUGS.has(slug) || /^(usa-ncaa|atp|wta|ufc)\b/.test(slug)) return 1
  return 2
}

const STAT_ALIASES: [RegExp, string[]][] = [
  [/\btouchdowns?\b|\btds?\b/, ['td', 'touchdown']],
  [/\b3[- ]?pointers?\b|\bthrees?\b|\b3pt\b|\b3 point/, ['3 point', '3pt', 'three']],
  [/\bgoals?\b|\bgoalscorer\b/, ['goal', 'scorer']],
]

export function statMatches(market: { stat?: string; name: string }, query: string): boolean {
  const hay = norm(`${market.stat ?? ''} ${market.name}`)
  const q = norm(query)
  if (!q || hay.includes(q)) return true
  for (const [re, alts] of STAT_ALIASES) {
    if (re.test(q) && alts.some((a) => hay.includes(a))) return true
  }
  return false
}

const BY_SPORT = new Map(SPORT_CFGS.map((c) => [c.sport, c]))
const BY_API_SPORT = new Map(SPORT_CFGS.map((c) => [c.apiSport, c]))

const LEAGUE_HINTS: [RegExp, { apiSport: string; league?: string }][] = [
  [/\bnba\b/, { apiSport: 'basketball', league: 'usa-nba' }],
  [/\bncaa.*basket|\bncaab\b|\bcollege basket/, { apiSport: 'basketball', league: 'usa-ncaa' }],
  [/\bnfl\b/, { apiSport: 'american-football', league: 'usa-nfl' }],
  [/\bncaa.*foot|\bncaaf\b|\bcollege foot/, { apiSport: 'american-football', league: 'usa-ncaa' }],
  [/\bnhl\b/, { apiSport: 'ice-hockey', league: 'usa-nhl' }],
  [/\bpremier league\b|\bepl\b/, { apiSport: 'football', league: 'england-premier-league' }],
  [/\bchampions league\b|\bucl\b/, { apiSport: 'football', league: 'international-clubs-uefa-champions-league' }],
  [/\bla ?liga\b/, { apiSport: 'football', league: 'spain-laliga' }],
  [/\bserie a\b/, { apiSport: 'football', league: 'italy-serie-a' }],
  [/\bbundesliga\b/, { apiSport: 'football', league: 'germany-bundesliga' }],
  [/\bmls\b/, { apiSport: 'football', league: 'usa-mls' }],
  [/\bmlb\b/, { apiSport: 'baseball', league: 'usa-mlb' }],
  [/\bufc\b|\bmma\b/, { apiSport: 'mixed-martial-arts' }],
  [/\batp\b|\bwta\b|\btennis\b/, { apiSport: 'tennis' }],
]

const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function toPrice(v: unknown): Price | null {
  const d = num(v)
  if (d == null || d <= 1) return null
  return mkPrice(d)
}

function cleanLeagueName(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback
  return raw
    .replace(/^USA\s*-\s*/i, '')
    .replace(/^England\s*-\s*/i, '')
    .replace(/^International Clubs\s*-\s*/i, '')
    .trim() || fallback
}

function nickname(team: string, draw: boolean): string {
  if (draw) return team
  const parts = team.trim().split(/\s+/)
  return parts.length > 1 ? parts[parts.length - 1] : team
}

function mapStatus(startsAt: string, raw?: string): EventStatus {
  const s = norm(raw)
  if (s === 'settled' || s === 'finished' || s === 'ended' || s === 'final' || s === 'closed') return 'finished'
  if (s === 'live' || s === 'inplay' || s === 'in play' || s === 'in progress') return 'in_play'
  if (s === 'cancelled' || s === 'canceled' || s === 'postponed' || s === 'abandoned') return 'cancelled'
  const start = Date.parse(startsAt)
  if (!Number.isFinite(start)) return 'pre_match'
  const elapsed = Date.now() - start
  if (elapsed > 5 * 3600_000) return 'finished'
  return elapsed >= 0 ? 'in_play' : 'pre_match'
}

function rawMarketCount(raw: ApiMarket[] | undefined): number | undefined {
  if (!raw) return undefined
  let count = 0
  for (const m of raw) {
    if (!m.odds?.length) continue
    if (m.name === 'Player Props' || STANDALONE_PLAYER_MARKETS.has(m.name)) count += m.odds.length
    else count += 1
  }
  return count
}

function formatPeriod(c: ApiClock | null | undefined): string | undefined {
  const detail = c?.statusDetail?.trim()
  if (!detail) return undefined
  const lower = detail.toLowerCase()
  if (/halftime|half\s*time/.test(lower)) return 'HT'
  if (/overtime|\bot\b/.test(lower)) return 'OT'
  const q = /^([1-4])(?:st|nd|rd|th)\s+quarter/.exec(lower)
  if (q) return `Q${q[1]}`
  const p = /^([1-3])(?:st|nd|rd|th)\s+period/.exec(lower)
  if (p) return `P${p[1]}`
  const h = /^([1-2])(?:st|nd)\s+half/.exec(lower)
  if (h) return `${h[1]}H`
  return detail
}

function formatClock(c: ApiClock | null | undefined, sport: Sport): string | undefined {
  if (!c || typeof c.minute !== 'number' || !Number.isFinite(c.minute) || c.minute < 0) return undefined
  // Soccer / rugby minute is the official match clock (e.g. "62'"). For US quarter/period sports,
  // Odds-API.io reports cumulative elapsed minutes since tip/kickoff rather than countdown clock,
  // so only display the period ("Q1", "P3") there to avoid misleading countdown numbers.
  if (sport === 'soccer' || sport === 'rugby_union') return `${Math.floor(c.minute)}'`
  return undefined
}

export function toCanonicalEvent(e: ApiEvent, bookmaker?: string): Event {
  const cfg = BY_API_SPORT.get(e.sport?.slug ?? '') ?? { sport: 'other' as Sport, apiSport: e.sport?.slug ?? 'other', draw: false, unit: 'Points', defaultLeagues: [] }
  const id = String(e.id)
  const startsAt = e.date ?? new Date().toISOString()
  const status = mapStatus(startsAt, e.status)
  const leagueName = cleanLeagueName(e.league?.name, e.sport?.name ?? cfg.sport)
  const score =
    e.scores && typeof e.scores.home === 'number' && typeof e.scores.away === 'number' && status !== 'pre_match'
      ? { home: e.scores.home, away: e.scores.away }
      : undefined
  const period = status === 'in_play' ? formatPeriod(e.clock) : undefined
  const clock = status === 'in_play' ? formatClock(e.clock, cfg.sport) : undefined
  const inPlay = score || period || clock ? { ...(score ? { score } : {}), ...(period ? { period } : {}), ...(clock ? { clock } : {}) } : undefined
  const raw = e.bookmakers ? (bookmaker ? e.bookmakers[bookmaker] : Object.values(e.bookmakers)[0]) : undefined
  const marketCount = rawMarketCount(raw)
  return {
    id,
    sport: cfg.sport,
    league: { id: e.league?.slug, name: leagueName },
    name: cfg.draw ? `${e.home} v ${e.away}` : `${e.away} @ ${e.home}`,
    home: { name: e.home, shortName: nickname(e.home, cfg.draw) },
    away: { name: e.away, shortName: nickname(e.away, cfg.draw) },
    startsAt,
    status,
    inPlay,
    ...(marketCount !== undefined ? { marketCount } : {}),
  }
}

/** An upstream `updatedAt` as ISO 8601 UTC, or undefined when absent or unreadable. */
const stamp = (v: unknown): string | undefined => {
  if (typeof v !== 'string' || !v) return undefined
  const t = Date.parse(v)
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined
}

const fmtHandicap = (n: number) => (n > 0 ? `+${n}` : `${n}`)

function milestoneDisplay(hdp: number): string {
  if (hdp >= 0 && Math.abs((hdp % 1) - 0.5) < 1e-6) return `${Math.ceil(hdp)}+`
  return `Over ${hdp}`
}

/**
 * Fair-probability balance a line may be off 50/50 and still count as a main-line candidate (a fair
 * split between 42.5% and 57.5%, roughly 1.70 / 2.25 at bet365's margins).
 */
const MAIN_LINE_BALANCE = 0.075

/**
 * Picks the main (headline) line from a two-way ladder. Odds-API.io v3 sends bet365's spreads and
 * totals as one undifferentiated ladder of every line (the main line is not flagged), so it is
 * inferred. bet365 prices its main line with the smallest margin and alternates with more, so among
 * the lines priced near an even split the one with the lowest overround is the main line. Picking
 * just the closest-to-even prices (the old rule) chose an alternate whenever one happened to be
 * near 50/50: on Broncos @ Steelers it took the whole-number Total 37 at 1.84 / 1.81 (9.6% margin)
 * over the real main line, 36.5 at 1.83 / 2.00 (4.6%). Overrounds within 0.5% of each other tie,
 * and then the better balanced line wins. With nothing near even, the best balanced line is taken.
 */
export function pickMainLine<T>(candidates: T[], prices: (c: T) => [unknown, unknown]): T | null {
  const scored = candidates
    .map((c) => {
      const [a, b] = prices(c).map((p) => num(p))
      if (a == null || b == null || a <= 1 || b <= 1) return null
      // Fair probability of the first side is b / (a + b); its distance from 50%, written so that
      // swapping the two prices gives exactly the same number.
      return { c, overround: 1 / a + 1 / b, balance: Math.abs(b - a) / (2 * (a + b)) }
    })
    .filter((s): s is { c: T; overround: number; balance: number } => !!s)
  if (!scored.length) return null
  // A row priced under 100% (a stale or crossed pair) is never bet365's main line while a real one
  // exists. Exactly 100% counts as priced: 1/1.08 + 1/13.5 is 0.9999999999999999 in floating point.
  const isPriced = (s: { overround: number }) => s.overround >= 1 - 1e-9
  const bestBalanced = (rows: typeof scored) => rows.reduce((best, s) => (s.balance < best.balance ? s : best)).c
  // Every row under 100%: margins say nothing, so the best balanced row.
  if (!scored.some(isPriced)) return bestBalanced(scored)
  const priced = scored.filter(isPriced)
  const near = priced.filter((s) => s.balance <= MAIN_LINE_BALANCE + 1e-9)
  if (!near.length) return bestBalanced(priced)
  const lowest = Math.min(...near.map((s) => s.overround))
  return near.filter((s) => s.overround <= lowest + 0.005).reduce((best, s) => (s.balance < best.balance ? s : best)).c
}

const STANDALONE_PLAYER_MARKETS = new Set([
  'Anytime Goalscorer',
  'First Goalscorer',
  'Last Goalscorer',
  'Anytime Goalscorer 2H',
  'Anytime Goalscorer HT',
  'Anytime Goalscorer Header',
  'Anytime Goalscorer Outside Box',
  'To Score 2+ Goals',
  'To Score 3+ Goals',
  'Anytime Touchdown Scorer',
  'First Touchdown Scorer',
  'Player First Rebound',
  'Player First Assist',
  'Player First Basket',
  'Player Shots',
  'Player Shots on Target',
  'Player Shots on Target Outside Box',
  'Player Headed Shots on Target',
  'Player To Assist',
  'Player To Score or Assist',
  'Player Cards',
  'Player to be Booked',
  'Player Tackles',
  'Player Fouls',
  'Player To Be Fouled',
  'Player Offsides',
])

const STANDALONE_LADDER_MARKETS = new Set([
  'Player Shots',
  'Player Shots on Target',
  'Player Shots on Target Outside Box',
  'Player Headed Shots on Target',
  'Player Tackles',
  'Player Fouls',
  'Player To Be Fouled',
  'Player Offsides',
])

const isPlayerPropApiMarket = (m: ApiMarket) => m.name === 'Player Props' || STANDALONE_PLAYER_MARKETS.has(m.name)

/** Build canonical bet365 markets from one Odds-API.io v3 event + bookmaker market array. */
export function buildOddsApiMarkets(apiEvent: ApiEvent, rawMarkets: ApiMarket[] | undefined): Market[] {
  const event = toCanonicalEvent(apiEvent)
  const cfg = BY_API_SPORT.get(apiEvent.sport?.slug ?? '') ?? { sport: event.sport, apiSport: apiEvent.sport?.slug ?? 'other', draw: event.sport === 'soccer', unit: event.sport === 'soccer' || event.sport === 'ice_hockey' ? 'Goals' : 'Points', defaultLeagues: [] }
  const isLive = event.status === 'in_play'
  const closed = event.status === 'finished' || event.status === 'cancelled' || event.status === 'suspended'
  const markets: Market[] = []
  const raw = rawMarkets ?? []

  const marketStatus = (from?: ApiMarket): Market['status'] => (closed || from?._suspended ? 'suspended' : 'open')

  const makeSel = (marketId: string, key: string, name: string, label: string, rawPrice: unknown, side?: Selection['side'], line?: number, selStatus: Market['status'] = 'open'): Selection | null => {
    const pr = toPrice(rawPrice)
    return pr ? { id: `${event.id}|${key}`, marketId, eventId: event.id, name, label, side, line, price: pr, status: selStatus } : null
  }

  const push = (m: Omit<Market, 'selections' | 'eventId' | 'status' | 'inPlay' | 'period' | 'updatedAt'> & { period?: Market['period'] }, sels: (Selection | null)[], from?: ApiMarket) => {
    const st = marketStatus(from)
    const selections = sels.filter((s): s is Selection => !!s).map((s) => (s.status === st ? s : { ...s, status: st }))
    const updatedAt = stamp(from?.updatedAt)
    if (selections.length) markets.push({ period: 'full_game', ...m, eventId: event.id, status: st, inPlay: isLive, ...(updatedAt ? { updatedAt } : {}), selections })
  }

  // 1. Money Line / Full Time Result (1X2)
  const mlRaw = raw.find((m) => m.name === 'ML' || m.name === 'Moneyline' || m.name === 'Match Result')
  if (mlRaw?.odds?.[0]) {
    const row = mlRaw.odds[0]
    const hasDraw = row.draw != null && toPrice(row.draw) !== null
    const id = `${event.id}:ml`
    push(
      { id, type: hasDraw ? 'result_1x2' : 'moneyline', name: hasDraw ? 'Full Time Result' : 'Money Line', isMainLine: true, cashOutEligible: true, sameGameParlayEligible: true },
      hasDraw
        ? [
            makeSel(id, 'ml|home', event.home.shortName ?? event.home.name, `${event.home.name} to win`, row.home, 'home'),
            makeSel(id, 'ml|draw', 'Draw', `${event.name}: draw`, row.draw, 'draw'),
            makeSel(id, 'ml|away', event.away.shortName ?? event.away.name, `${event.away.name} to win`, row.away, 'away'),
          ]
        : [
            makeSel(id, 'ml|away', event.away.shortName ?? event.away.name, `${event.away.name} to win`, row.away, 'away'),
            makeSel(id, 'ml|home', event.home.shortName ?? event.home.name, `${event.home.name} to win`, row.home, 'home'),
          ],
      mlRaw,
    )
  }

  // 2. Spread / Handicap (`hdp` on Odds-API.io v3 is always the HOME team's handicap)
  const spreadRaw = raw.find((m) => m.name === 'Spread' || m.name === 'Asian Handicap' || m.name === 'Handicap')
  if (spreadRaw?.odds?.length) {
    const byLine = new Map<number, ApiOddsRow>()
    for (const row of spreadRaw.odds) {
      const hdp = num(row.hdp)
      if (hdp == null || !toPrice(row.home) || !toPrice(row.away)) continue
      if (!byLine.has(hdp)) byLine.set(hdp, row)
    }
    const candidates = [...byLine.entries()].map(([hdp, row]) => ({ hdp, row }))
    const main = pickMainLine(candidates, (c) => [c.row.home, c.row.away])
    const homeShort = event.home.shortName ?? event.home.name
    const awayShort = event.away.shortName ?? event.away.name
    const spreadLabel = spreadRaw.basis === 'rest_of_match' ? (cfg.draw ? 'Handicap (Rest of Match)' : 'Spread (Rest of Match)') : (cfg.draw ? 'Handicap' : 'Spread')
    for (const c of candidates.sort((a, b) => a.hdp - b.hdp)) {
      const id = `${event.id}:spread:${c.hdp}`
      const awayLine = c.hdp === 0 ? 0 : -c.hdp
      push(
        { id, type: 'spread', name: spreadLabel, line: c.hdp, isMainLine: c === main, cashOutEligible: true, sameGameParlayEligible: true },
        [
          makeSel(id, `spread:${c.hdp}|home`, `${homeShort} ${fmtHandicap(c.hdp)}`, `${event.home.name} ${fmtHandicap(c.hdp)}`, c.row.home, 'home', c.hdp),
          makeSel(id, `spread:${c.hdp}|away`, `${awayShort} ${fmtHandicap(awayLine)}`, `${event.away.name} ${fmtHandicap(awayLine)}`, c.row.away, 'away', awayLine),
        ],
        spreadRaw,
      )
    }
  }

  // 3. Totals (Totals + Goals Over/Under merged, main line = closest even split)
  const totalMap = new Map<number, { row: ApiOddsRow; from: ApiMarket }>()
  for (const m of raw) {
    if (m.name !== 'Totals' && m.name !== 'Goals Over/Under') continue
    for (const row of m.odds ?? []) {
      const hdp = num(row.hdp)
      if (hdp == null || !toPrice(row.over) || !toPrice(row.under)) continue
      if (!totalMap.has(hdp)) totalMap.set(hdp, { row, from: m })
    }
  }
  if (totalMap.size) {
    const candidates = [...totalMap.entries()].map(([hdp, { row, from }]) => ({ hdp, row, from }))
    const main = pickMainLine(candidates, (c) => [c.row.over, c.row.under])
    for (const c of candidates.sort((a, b) => a.hdp - b.hdp)) {
      const id = `${event.id}:total:${c.hdp}`
      push(
        { id, type: 'total', name: `Total ${cfg.unit}`, line: c.hdp, isMainLine: c === main, cashOutEligible: true, sameGameParlayEligible: true },
        [
          makeSel(id, `total:${c.hdp}|over`, `Over ${c.hdp}`, `${event.name}: Over ${c.hdp} ${cfg.unit.toLowerCase()}`, c.row.over, 'over', c.hdp),
          makeSel(id, `total:${c.hdp}|under`, `Under ${c.hdp}`, `${event.name}: Under ${c.hdp} ${cfg.unit.toLowerCase()}`, c.row.under, 'under', c.hdp),
        ],
        c.from,
      )
    }
  }

  // 4. Team Totals
  // Team totals are named by short name unless both teams share one (Auburn Tigers v LSU Tigers).
  const sameShort = (event.home.shortName ?? event.home.name) === (event.away.shortName ?? event.away.name)
  for (const [mName, side, team] of [
    ['Team Total Home', 'home', event.home],
    ['Team Total Away', 'away', event.away],
  ] as const) {
    const tt = raw.find((m) => m.name === mName)
    if (!tt?.odds?.length) continue
    const valid = tt.odds.filter((r) => num(r.hdp) != null && toPrice(r.over) && toPrice(r.under))
    const best = pickMainLine(valid, (r) => [r.over, r.under])
    for (const r of valid) {
      const hdp = num(r.hdp)!
      const id = `${event.id}:tt:${side}:${hdp}`
      push(
        { id, type: 'team_total', name: `${sameShort ? team.name : (team.shortName ?? team.name)} Team Total`, line: hdp, isMainLine: r === best, sameGameParlayEligible: true },
        [
          makeSel(id, `tt:${side}:${hdp}|over`, `Over ${hdp}`, `${team.name} Over ${hdp} ${cfg.unit.toLowerCase()}`, r.over, 'over', hdp),
          makeSel(id, `tt:${side}:${hdp}|under`, `Under ${hdp}`, `${team.name} Under ${hdp} ${cfg.unit.toLowerCase()}`, r.under, 'under', hdp),
        ],
        tt,
      )
    }
  }

  // 5. Both Teams To Score (soccer)
  const btts = raw.find((m) => m.name === 'Both Teams To Score')
  if (btts?.odds?.[0]) {
    const row = btts.odds[0]
    const id = `${event.id}:btts`
    push(
      { id, type: 'both_teams_to_score', name: 'Both Teams To Score', isMainLine: true, cashOutEligible: true, sameGameParlayEligible: true },
      [
        makeSel(id, 'btts|yes', 'Yes', `${event.name}: Both teams to score Yes`, row.yes, 'yes'),
        makeSel(id, 'btts|no', 'No', `${event.name}: Both teams to score No`, row.no, 'no'),
      ],
      btts,
    )
  }

  // 6. Player Props — group milestone ladders ("Player (Stat)" over-only) into one clean market per (player, stat)
  const ladders = new Map<string, { player: string; stat: string; rows: { hdp: number; price: unknown }[] }>()
  const ouSeen = new Set<string>()
  const propsRaw = raw.find((m) => m.name === 'Player Props')
  for (const row of propsRaw?.odds ?? []) {
    const label = String(row.label ?? '').trim()
    const match = /^(.+?)\s*\(([^()]+)\)$/.exec(label)
    if (!match) continue
    const player = match[1].trim()
    const stat = match[2].trim()
    const hdp = num(row.hdp)
    if (!player || !stat) continue

    const hasOver = toPrice(row.over) !== null
    const hasUnder = toPrice(row.under) !== null
    if (hasOver && hasUnder && hdp != null) {
      const id = `${event.id}:prop:${player}:${stat}:${hdp}`
      if (ouSeen.has(id)) continue
      ouSeen.add(id)
      const key = `prop:${player}:${stat}:${hdp}`
      push(
        { id, type: 'player_prop', name: `${player} ${stat} ${hdp}`, line: hdp, player: { name: player }, stat, sameGameParlayEligible: true },
        [
          makeSel(id, `${key}|over`, `Over ${hdp}`, `${player} Over ${hdp} ${stat}`, row.over, 'over', hdp),
          makeSel(id, `${key}|under`, `Under ${hdp}`, `${player} Under ${hdp} ${stat}`, row.under, 'under', hdp),
        ],
        propsRaw,
      )
    } else if (hasOver && hdp != null) {
      const lk = `${player}|${stat}`
      const grp = ladders.get(lk) ?? { player, stat, rows: [] }
      if (!grp.rows.some((r) => r.hdp === hdp)) grp.rows.push({ hdp, price: row.over })
      ladders.set(lk, grp)
    } else if (toPrice(row.yes) !== null || hasOver) {
      const pVal = toPrice(row.yes) !== null ? row.yes : row.over
      const id = `${event.id}:prop:${player}:${stat}:yes`
      if (ouSeen.has(id)) continue
      ouSeen.add(id)
      push(
        { id, type: 'player_prop', name: `${player} ${stat}`, player: { name: player }, stat, sameGameParlayEligible: true },
        [makeSel(id, `prop:${player}:${stat}|yes`, stat, `${player} ${stat}`, pVal, 'yes')],
        propsRaw,
      )
    }
  }

  for (const grp of ladders.values()) {
    grp.rows.sort((a, b) => a.hdp - b.hdp)
    const id = `${event.id}:prop:${grp.player}:${grp.stat}`
    push(
      { id, type: 'player_prop', name: `${grp.player} ${grp.stat}`, player: { name: grp.player }, stat: grp.stat, sameGameParlayEligible: true },
      grp.rows.map((r) => {
        const pill = milestoneDisplay(r.hdp)
        return makeSel(id, `prop:${grp.player}:${grp.stat}:${r.hdp}|over`, pill, `${grp.player} ${pill} ${grp.stat}`, r.price, 'over', r.hdp)
      }),
      propsRaw,
    )
  }

  // 7. Standalone player prop markets (e.g. NHL/Soccer Anytime Goalscorer, Player Shots, Player Tackles, Player Cards)
  const standaloneLadders = new Map<string, { player: string; stat: string; from: ApiMarket; rows: { hdp: number; price: unknown }[] }>()
  for (const m of raw) {
    if (!STANDALONE_PLAYER_MARKETS.has(m.name)) continue
    const isCountLadder = STANDALONE_LADDER_MARKETS.has(m.name)
    for (const row of m.odds ?? []) {
      const cleaned = String(row.label ?? '').replace(/\s*\(\d+\)$/, '').trim()
      if (!cleaned) continue
      const subMatch = /^(.+?)\s*\(([^()]+)\)$/.exec(cleaned)
      const player = (subMatch ? subMatch[1] : cleaned).trim()
      const stat = (subMatch ? subMatch[2] : m.name).trim()
      const hdp = num(row.hdp)
      const hasOver = toPrice(row.over) !== null
      const hasUnder = toPrice(row.under) !== null
      if (!player) continue

      if (hasOver && hasUnder && hdp != null) {
        const id = `${event.id}:prop:${player}:${stat}:${hdp}`
        if (ouSeen.has(id)) continue
        ouSeen.add(id)
        const key = `prop:${player}:${stat}:${hdp}`
        push(
          { id, type: 'player_prop', name: `${player} ${stat} ${hdp}`, line: hdp, player: { name: player }, stat, sameGameParlayEligible: true },
          [
            makeSel(id, `${key}|over`, `Over ${hdp}`, `${player} Over ${hdp} ${stat}`, row.over, 'over', hdp),
            makeSel(id, `${key}|under`, `Under ${hdp}`, `${player} Under ${hdp} ${stat}`, row.under, 'under', hdp),
          ],
          m,
        )
      } else if (isCountLadder && hasOver && hdp != null) {
        const lk = `${player}|${stat}`
        const grp = standaloneLadders.get(lk) ?? { player, stat, from: m, rows: [] }
        if (!grp.rows.some((r) => r.hdp === hdp)) grp.rows.push({ hdp, price: row.over })
        standaloneLadders.set(lk, grp)
      } else {
        const pVal = hasOver ? row.over : toPrice(row.yes) !== null ? row.yes : null
        if (pVal == null) continue
        const id = `${event.id}:prop:${player}:${stat}`
        if (ouSeen.has(id)) continue
        ouSeen.add(id)
        const short = stat === 'Anytime Goalscorer' ? 'Anytime' : stat
        push(
          { id, type: 'player_prop', name: `${player} ${stat}`, player: { name: player }, stat, sameGameParlayEligible: true },
          [makeSel(id, `prop:${player}:${stat}|yes`, short, `${player} ${stat}`, pVal, 'yes')],
          m,
        )
      }
    }
  }
  for (const grp of standaloneLadders.values()) {
    grp.rows.sort((a, b) => a.hdp - b.hdp)
    const id = `${event.id}:prop:${grp.player}:${grp.stat}`
    if (ouSeen.has(id)) continue
    ouSeen.add(id)
    push(
      { id, type: 'player_prop', name: `${grp.player} ${grp.stat}`, player: { name: grp.player }, stat: grp.stat, sameGameParlayEligible: true },
      grp.rows.map((r) => {
        const pill = milestoneDisplay(r.hdp)
        return makeSel(id, `prop:${grp.player}:${grp.stat}:${r.hdp}|over`, pill, `${grp.player} ${pill} ${grp.stat}`, r.price, 'over', r.hdp)
      }),
      grp.from,
    )
  }

  const order: MarketType[] = ['moneyline', 'result_1x2', 'spread', 'total', 'team_total', 'both_teams_to_score', 'player_prop']
  return markets
    .map((m) => (m.type === 'player_prop' ? { ...m, isMainLine: undefined } : m))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || (a.type === 'player_prop' ? a.name.localeCompare(b.name) : (a.line ?? 0) - (b.line ?? 0)))
}

function mergeEventMeta(prev: ApiEvent | undefined, next: ApiEvent): ApiEvent {
  const { bookmakers: _drop, ...meta } = next
  void _drop
  if (!prev) return meta
  return {
    ...prev,
    ...meta,
    scores: meta.scores ?? prev.scores,
    clock: meta.clock ?? prev.clock,
  }
}

const LIVE_UPDATED_MARKETS: Record<string, string> = {
  football: 'ML,Spread,Totals,Both Teams To Score',
  'american-football': 'ML,Spread,Totals',
  basketball: 'ML,Spread,Totals',
  'ice-hockey': 'ML,Spread,Totals',
  baseball: 'ML,Spread,Totals',
  tennis: 'ML,Spread,Totals',
}

interface CachedLiveMarket {
  market: ApiMarket
  seenAt: number
}

export class OddsApiIoOdds implements OddsProvider {
  readonly name = 'odds-api-io'
  readonly priceRegion: string
  readonly capabilities = {
    sports: SPORT_CFGS.map((c) => c.sport),
    inPlayPrices: true,
    playerProps: true,
    alternateLines: true,
    sameGameParlayPricing: false,
    teaserPricing: false,
    futures: false,
    priceHistory: false,
    racing: false,
  }

  private cache = new Map<string, { at: number; ttl: number; data: unknown }>()
  private eventsById = new Map<string, { at: number; event: ApiEvent }>()
  private oddsCache = new Map<string, { at: number; ttl: number; event: ApiEvent }>()
  private liveMarketsCache = new Map<string, Map<string, CachedLiveMarket>>()
  private pendingBatch = new Map<string, { resolve: (e: ApiEvent | null) => void; reject: (err: unknown) => void }[]>()
  private batchTimer: ReturnType<typeof setTimeout> | null = null

  private livePropsFallbackBookmaker: string | null

  constructor(
    private apiKey: string,
    private bookmaker = 'bet365 NJ',
    private fetcher: typeof fetch = fetch,
    priceRegion?: string,
    livePropsFallbackBookmaker: string | null = 'Kalshi',
  ) {
    this.priceRegion = priceRegion || bookmaker
    const fb = livePropsFallbackBookmaker?.trim()
    this.livePropsFallbackBookmaker =
      fb && fb.toLowerCase() !== 'off' && fb.toLowerCase() !== 'none' && fb !== bookmaker ? fb : null
  }

  private async request<T>(path: string, params: Record<string, string>, ttlMs: number): Promise<T> {
    if (!this.apiKey) throw new Bet365Error('UPSTREAM_UNAVAILABLE', 'The Odds-API.io key is not set up on this server (ODDS_API_KEY).')
    const key = `${path}?${new URLSearchParams(params).toString()}`
    const hit = this.cache.get(key)
    if (hit && Date.now() - hit.at < hit.ttl) return hit.data as T
    const u = new URL(`${API_BASE}/${path}`)
    u.search = new URLSearchParams({ ...params, apiKey: this.apiKey }).toString()
    let res: Response
    try {
      res = await this.fetcher(u.toString(), { headers: { accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    } catch (e) {
      throw new Bet365Error('UPSTREAM_UNAVAILABLE', `Odds-API.io did not answer (${(e as Error).message}).`)
    }
    if (!res.ok) {
      const detail = res.status === 401 || res.status === 403 ? 'authentication or bookmaker access failed' : res.status === 429 ? 'rate limit reached' : `HTTP ${res.status}`
      throw new Bet365Error('UPSTREAM_UNAVAILABLE', `Odds-API.io returned ${detail}.`)
    }
    const data = (await res.json()) as T
    this.cache.set(key, { at: Date.now(), ttl: ttlMs, data })
    return data
  }

  /**
   * Cache event metadata (scores, clock, teams, status) in `eventsById` without ever storing or
   * carrying over `bookmakers`, so a subsequent live `/v3/odds` response with `bookmakers: {}`
   * never inherits stale lines and skips `/v3/odds/updated` hydration.
   */
  private rememberEvent(e: ApiEvent): ApiEvent {
    const sid = String(e.id)
    const meta = mergeEventMeta(this.eventsById.get(sid)?.event, e)
    this.eventsById.set(sid, { at: Date.now(), event: meta })
    return e.bookmakers ? { ...meta, bookmakers: { ...e.bookmakers } } : { ...meta }
  }

  private async fetchEvents(params: Record<string, string>, ttlMs: number): Promise<ApiEvent[]> {
    const rows = await this.request<ApiEvent[]>('events', { bookmaker: this.bookmaker, ...params }, ttlMs)
    const list = Array.isArray(rows) ? rows : []
    return list.map((e) => this.rememberEvent(e))
  }

  private liveStoreKey(eventId: string) {
    return `live-mkts:${this.bookmaker}:${eventId}`
  }

  private async loadLiveCache(eventId: string): Promise<Map<string, CachedLiveMarket>> {
    const now = Date.now()
    const merged = new Map<string, CachedLiveMarket>()
    const mem = this.liveMarketsCache.get(eventId)
    if (mem) {
      for (const [k, v] of mem) {
        if (now - v.seenAt <= LIVE_MARKET_HOLD_MS) merged.set(k, v)
      }
    }
    try {
      const saved = await getStore().get<CachedLiveMarket[]>(this.liveStoreKey(eventId))
      if (Array.isArray(saved) && saved.length) {
        for (const row of saved) {
          if (row?.market?.name && typeof row.seenAt === 'number' && now - row.seenAt <= LIVE_MARKET_HOLD_MS) {
            const prev = merged.get(row.market.name)
            if (!prev || row.seenAt > prev.seenAt) merged.set(row.market.name, row)
          }
        }
      }
    } catch {
      // Cache read failure is harmless; fall through to in-memory entries.
    }
    if (merged.size) this.liveMarketsCache.set(eventId, merged)
    return merged
  }

  private async saveLiveCache(eventId: string, entries: Map<string, CachedLiveMarket>) {
    this.liveMarketsCache.set(eventId, entries)
    try {
      await getStore().set(this.liveStoreKey(eventId), [...entries.values()], Math.ceil(LIVE_MARKET_HOLD_MS / 1000))
    } catch {
      // Best-effort cross-instance cache.
    }
  }

  /**
   * On Odds-API.io, `/v3/odds` and `/v3/odds/multi` return `bookmakers: {}` for live `bet365 NJ`
   * events while `/v3/odds/updated` streams their active live main lines (`ML`, `Spread`, `Totals`,
   * etc.) within the trailing 90-second window. Merge fresh live markets with a 10m cache (marking
   * paused-between-plays markets as `_suspended: true`) so live cards stay populated. When a live
   * event still has no player props on the primary bookmaker, hydrate ONLY live player prop markets
   * from `livePropsFallbackBookmaker` in parallel so live props stay available alongside bet365 main lines.
   */
  private async hydrateLiveMarkets(events: ApiEvent[]): Promise<void> {
    const liveEvents = events.filter((e) => mapStatus(e.date ?? '', e.status) === 'in_play')
    if (!liveEvents.length) return

    const needMain = liveEvents.filter((e) => {
      const existing = e.bookmakers?.[this.bookmaker]
      return (!existing || !existing.length) && !!e.sport?.slug
    })
    const needProps = this.livePropsFallbackBookmaker
      ? liveEvents.filter((e) => !(e.bookmakers?.[this.bookmaker] ?? []).some(isPlayerPropApiMarket))
      : []
    if (!needMain.length && !needProps.length) return

    const bySport = new Map<string, ApiEvent[]>()
    for (const e of needMain) {
      const slug = e.sport!.slug!
      bySport.set(slug, [...(bySport.get(slug) ?? []), e])
    }

    // Round `since` to 2-second buckets (84–86s window, safely under the 90s API ceiling) so concurrent
    // calls share the 5s request cache while live polls always fetch fresh odds.
    const bucketSec = Math.floor(Date.now() / 2_000) * 2 - LIVE_UPDATED_WINDOW_SEC
    const freshByEvent = new Map<string, ApiMarket[]>()
    const fallbackPropsByEvent = new Map<string, ApiMarket[]>()

    const fetchMainUpdates = [...bySport.keys()].map(async (apiSport) => {
      const markets = LIVE_UPDATED_MARKETS[apiSport] ?? 'ML,Spread,Totals'
      try {
        const rows = await this.request<ApiEvent[]>(
          'odds/updated',
          { since: String(bucketSec), bookmaker: this.bookmaker, sport: apiSport, markets },
          LIVE_ODDS_TTL_MS,
        )
        for (const row of Array.isArray(rows) ? rows : []) {
          if (row?.id == null) continue
          const ms = row.bookmakers?.[this.bookmaker]
          if (ms?.length) freshByEvent.set(String(row.id), ms)
        }
      } catch {
        // Non-fatal: fall back to any brief cached live snapshot or empty markets.
      }
    })

    const fetchLiveFallbackProps: Promise<void>[] = []
    if (this.livePropsFallbackBookmaker && needProps.length) {
      const fb = this.livePropsFallbackBookmaker
      const ids = needProps.map((e) => String(e.id))
      for (let i = 0; i < ids.length; i += BATCH_MAX) {
        const chunk = ids.slice(i, i + BATCH_MAX)
        fetchLiveFallbackProps.push(
          (async () => {
            try {
              const items: ApiEvent[] =
                chunk.length === 1
                  ? [await this.request<ApiEvent>('odds', { eventId: chunk[0], bookmakers: fb }, LIVE_ODDS_TTL_MS)]
                  : ((await this.request<ApiEvent[]>('odds/multi', { eventIds: chunk.join(','), bookmakers: fb }, LIVE_ODDS_TTL_MS)) ?? [])
              for (const item of Array.isArray(items) ? items : []) {
                if (item?.id == null) continue
                const props = (item.bookmakers?.[fb] ?? []).filter(isPlayerPropApiMarket)
                if (props.length) fallbackPropsByEvent.set(String(item.id), props)
              }
            } catch {
              // Non-fatal: live player prop fallback is best-effort.
            }
          })(),
        )
      }
    }

    await Promise.all([...fetchMainUpdates, ...fetchLiveFallbackProps])

    const now = Date.now()
    const needMainIds = new Set(needMain.map((e) => String(e.id)))
    const touchEvents = new Map<string, ApiEvent>()
    for (const ev of [...needMain, ...needProps]) touchEvents.set(String(ev.id), ev)

    await Promise.all([
      ...[...touchEvents.values()].map(async (ev) => {
        const sid = String(ev.id)
        const cached = await this.loadLiveCache(sid)
        const base = needMainIds.has(sid) ? (freshByEvent.get(sid) ?? []) : (ev.bookmakers?.[this.bookmaker] ?? [])
        const active: ApiMarket[] = [...base]
        if (!active.some(isPlayerPropApiMarket)) {
          const fbProps = fallbackPropsByEvent.get(sid)
          if (fbProps?.length) active.push(...fbProps)
        }
        const activeNames = new Set(active.map((m) => m.name))

        const merged: ApiMarket[] = []
        for (const m of active) {
          const clean: ApiMarket = { ...m, _suspended: false }
          cached.set(m.name, { market: clean, seenAt: now })
          merged.push(clean)
        }
        // Keep recently-seen markets (< 10m) marked suspended during mid-play pauses or TV timeouts.
        for (const [name, entry] of cached) {
          if (activeNames.has(name)) continue
          if (now - entry.seenAt <= LIVE_MARKET_HOLD_MS) {
            merged.push({ ...entry.market, _suspended: true })
          }
        }
        if (active.length) await this.saveLiveCache(sid, cached)
        if (merged.length) {
          ev.bookmakers = { ...(ev.bookmakers ?? {}), [this.bookmaker]: merged }
        }
      }),
      // Also opportunistically cache other live events returned by `/v3/odds/updated` (up to 15)
      // so sibling games asked about during a commercial break already have a recent snapshot in Redis.
      ...[...freshByEvent.entries()]
        .filter(([sid]) => !touchEvents.has(sid))
        .slice(0, 15)
        .map(async ([sid, ms]) => {
          const cached = await this.loadLiveCache(sid)
          for (const m of ms) cached.set(m.name, { market: { ...m, _suspended: false }, seenAt: now })
          await this.saveLiveCache(sid, cached)
        }),
    ])
  }

  private async fetchOddsBatch(ids: string[]): Promise<Map<string, ApiEvent>> {
    const out = new Map<string, ApiEvent>()
    const missing: string[] = []
    const now = Date.now()
    for (const id of ids) {
      const hit = this.oddsCache.get(id)
      if (hit && now - hit.at < hit.ttl) out.set(id, hit.event)
      else missing.push(id)
    }
    const fetched: ApiEvent[] = []
    for (let i = 0; i < missing.length; i += BATCH_MAX) {
      const chunk = missing.slice(i, i + BATCH_MAX)
      if (chunk.length === 1) {
        const single = await this.request<ApiEvent>('odds', { eventId: chunk[0], bookmakers: this.bookmaker }, LIVE_ODDS_TTL_MS)
        if (single && single.id != null) fetched.push(this.rememberEvent(single))
      } else {
        const multi = await this.request<ApiEvent[]>('odds/multi', { eventIds: chunk.join(','), bookmakers: this.bookmaker }, LIVE_ODDS_TTL_MS)
        for (const item of Array.isArray(multi) ? multi : []) {
          if (item && item.id != null) fetched.push(this.rememberEvent(item))
        }
      }
    }
    if (fetched.length) {
      await this.hydrateLiveMarkets(fetched)
      const stamped = Date.now()
      for (const ev of fetched) {
        const sid = String(ev.id)
        const merged = this.rememberEvent(ev)
        const isLive = mapStatus(merged.date ?? '', merged.status) === 'in_play'
        this.oddsCache.set(sid, { at: stamped, ttl: isLive ? LIVE_ODDS_TTL_MS : ODDS_TTL_MS, event: merged })
        out.set(sid, merged)
      }
    }
    return out
  }

  /** Coalesce concurrent getMarkets calls in the same tick into one /v3/odds/multi request. */
  private getEventWithOdds(eventId: string): Promise<ApiEvent | null> {
    const hit = this.oddsCache.get(eventId)
    if (hit && Date.now() - hit.at < hit.ttl) return Promise.resolve(hit.event)
    return new Promise((resolve, reject) => {
      const waiters = this.pendingBatch.get(eventId) ?? []
      waiters.push({ resolve, reject })
      this.pendingBatch.set(eventId, waiters)
      if (!this.batchTimer) {
        this.batchTimer = setTimeout(() => {
          const batch = this.pendingBatch
          this.pendingBatch = new Map()
          this.batchTimer = null
          const ids = [...batch.keys()]
          this.fetchOddsBatch(ids).then(
            (map) => {
              for (const [id, list] of batch) {
                const ev = map.get(id) ?? null
                for (const w of list) w.resolve(ev)
              }
            },
            (err) => {
              for (const list of batch.values()) for (const w of list) w.reject(err)
            },
          )
        }, 15)
      }
    })
  }

  private leagueTargetFor(q: EventQuery): { apiSport: string; league?: string }[] {
    if (q.league) {
      const l = norm(q.league)
      for (const [re, target] of LEAGUE_HINTS) if (re.test(l)) return [target]
    }
    if (q.sport) {
      const cfg = BY_SPORT.get(q.sport)
      if (!cfg) return []
      if (q.status === 'in_play' || !cfg.defaultLeagues.length) return [{ apiSport: cfg.apiSport }]
      return cfg.defaultLeagues.map((league) => ({ apiSport: cfg.apiSport, league }))
    }
    if (q.status === 'in_play') {
      return [
        { apiSport: 'basketball' },
        { apiSport: 'ice-hockey' },
        { apiSport: 'american-football' },
        { apiSport: 'football' },
        { apiSport: 'tennis' },
      ]
    }
    return CORE_SLATES
  }

  async searchEvents(q: EventQuery): Promise<Event[]> {
    const statuses: ('pending' | 'live')[] = q.status === 'in_play' ? ['live'] : q.status === 'all' ? ['live', 'pending'] : ['pending', 'live']
    const targets = this.leagueTargetFor(q)
    const calls: Promise<ApiEvent[]>[] = []
    for (const t of targets) {
      for (const st of statuses) {
        // For general upcoming slates, keep live lookups focused on league-less live or matching league
        const params: Record<string, string> = { sport: t.apiSport, status: st, limit: st === 'live' ? '30' : '40' }
        // Round `from` to 5-minute buckets so repeated calls within EVENTS_TTL_MS hit the cache.
        if (st === 'pending') params.from = new Date(Math.floor((Date.now() - 15 * 60_000) / 300_000) * 300_000).toISOString()
        if (t.league) params.league = t.league
        calls.push(this.fetchEvents(params, st === 'live' ? LIVE_TTL_MS : EVENTS_TTL_MS))
      }
    }
    const settled = await Promise.allSettled(calls)
    const ok = settled.filter((r): r is PromiseFulfilledResult<ApiEvent[]> => r.status === 'fulfilled').flatMap((r) => r.value)
    if (!ok.length && settled.length && settled.every((r) => r.status === 'rejected')) throw settled[0].reason

    const dedup = new Map<string, ApiEvent>()
    for (const e of ok) dedup.set(String(e.id), e)

    const filter = (rows: ApiEvent[]) => {
      const from = q.from ? Date.parse(q.from) : -Infinity
      const to = q.to ? Date.parse(q.to) : Infinity
      const rankLive = q.status === 'in_play' && !q.league && !q.text
      return rows
        .map((r) => toCanonicalEvent(r, this.bookmaker))
        .filter((e) => !q.sport || e.sport === q.sport)
        .filter((e) => !q.league || norm(e.league.name).includes(norm(q.league)) || norm(e.league.id).includes(norm(q.league)))
        .filter((e) => !q.text || teamMatches(q.text, e.home.name) || teamMatches(q.text, e.away.name) || norm(e.name).includes(norm(q.text)))
        .filter((e) => (q.status === 'in_play' ? e.status === 'in_play' : q.status === 'all' ? true : e.status === 'pre_match' || e.status === 'in_play'))
        .filter((e) => Date.parse(e.startsAt) >= from && Date.parse(e.startsAt) <= to)
        .sort((a, b) => (rankLive ? leaguePriority(a) - leaguePriority(b) : 0) || Date.parse(a.startsAt) - Date.parse(b.startsAt))
    }

    let matches = filter([...dedup.values()])

    // If a specific team/league query didn't match the default major leagues (e.g., college hoops, MLS, La Liga), widen to whole sport(s)
    if (!matches.length && (q.text || q.league) && q.status !== 'in_play') {
      const widenSports = q.sport
        ? [BY_SPORT.get(q.sport)?.apiSport].filter((s): s is string => !!s)
        : ['basketball', 'american-football', 'ice-hockey', 'football']
      const extra = await Promise.allSettled(widenSports.map((apiSport) => this.fetchEvents({ sport: apiSport, status: 'pending', limit: '80' }, EVENTS_TTL_MS)))
      for (const r of extra) if (r.status === 'fulfilled') for (const e of r.value) dedup.set(String(e.id), e)
      matches = filter([...dedup.values()])
    }

    return matches.slice(0, q.limit ?? 25)
  }

  async getEvent(eventId: string): Promise<Event | null> {
    const entry = this.eventsById.get(eventId)
    const isLive = entry ? mapStatus(entry.event.date ?? '', entry.event.status) === 'in_play' : false
    // For live games, refresh /v3/events/{id} every LIVE_TTL_MS so score and period/clock stay current
    // (because /v3/odds omits scores and clock).
    if (entry && (!isLive || (Date.now() - entry.at < LIVE_TTL_MS && entry.event.scores !== undefined))) {
      return toCanonicalEvent(entry.event, this.bookmaker)
    }
    const detail = await this.request<ApiEvent>(`events/${encodeURIComponent(eventId)}`, {}, LIVE_TTL_MS).catch(() => null)
    if (detail && detail.id != null) {
      return toCanonicalEvent(this.rememberEvent(detail), this.bookmaker)
    }
    if (entry) return toCanonicalEvent(entry.event, this.bookmaker)
    const fetched = await this.getEventWithOdds(eventId).catch(() => null)
    return fetched ? toCanonicalEvent(fetched, this.bookmaker) : null
  }

  hasPlayerProps(eventId: string): boolean {
    const ev = this.oddsCache.get(eventId)?.event ?? this.eventsById.get(eventId)?.event
    const raw = ev?.bookmakers?.[this.bookmaker]
    if (!raw) return false
    return buildOddsApiMarkets(ev, raw).some((m) => m.type === 'player_prop')
  }

  async getMarkets(eventId: string, q: { types?: MarketType[]; includeAlternates?: boolean } = {}): Promise<Market[]> {
    const ev = await this.getEventWithOdds(eventId)
    if (!ev) return []
    const raw = ev.bookmakers?.[this.bookmaker]
    let markets = buildOddsApiMarkets(ev, raw)
    if (!q.includeAlternates) markets = markets.filter((m) => m.isMainLine !== false)
    if (q.types?.length) markets = markets.filter((m) => q.types!.includes(m.type))
    return markets
  }

  async resolveSelections(selectionIds: string[]): Promise<Map<string, ResolvedSelection>> {
    const out = new Map<string, ResolvedSelection>()
    const byEvent = new Map<string, string[]>()
    for (const id of selectionIds) {
      const eventId = id.split('|')[0]
      if (!eventId) continue
      byEvent.set(eventId, [...(byEvent.get(eventId) ?? []), id])
    }
    const events = await this.fetchOddsBatch([...byEvent.keys()])
    for (const [eventId, ids] of byEvent) {
      const apiEvent = events.get(eventId)
      if (!apiEvent) continue
      const event = toCanonicalEvent(apiEvent, this.bookmaker)
      const markets = buildOddsApiMarkets(apiEvent, apiEvent.bookmakers?.[this.bookmaker])
      for (const market of markets) {
        for (const selection of market.selections) {
          if (ids.includes(selection.id)) out.set(selection.id, { selection, market, event })
        }
      }
    }
    return out
  }

  async findPlayerProps(q: { player: string; team?: string; eventId?: string; stat?: string }): Promise<{ matches: PlayerPropsMatch[]; didYouMean: string[] }> {
    let eventIds: string[]
    if (q.eventId) {
      eventIds = [q.eventId]
    } else {
      const evs = await this.searchEvents({ text: q.team, status: 'pre_match', limit: 25 })
      eventIds = evs.filter((e) => e.status === 'in_play' || e.status === 'pre_match').slice(0, 20).map((e) => e.id)
    }
    const fetched = await this.fetchOddsBatch(eventIds)
    const pool = new Map<string, PlayerPropsMatch>()
    for (const apiEvent of fetched.values()) {
      const event = toCanonicalEvent(apiEvent, this.bookmaker)
      for (const m of buildOddsApiMarkets(apiEvent, apiEvent.bookmakers?.[this.bookmaker])) {
        if (m.type !== 'player_prop' || !m.player) continue
        const key = `${m.player.name}|${event.id}`
        const hit = pool.get(key) ?? { player: m.player.name, event, markets: [] }
        hit.markets.push(m)
        pool.set(key, hit)
      }
    }
    const names = [...new Set([...pool.values()].map((p) => p.player))]
    const { name, candidates } = matchName(q.player, names)
    if (!name) return { matches: [], didYouMean: candidates }
    const matches = [...pool.values()]
      .filter((p) => p.player === name)
      .map((p) => ({ ...p, markets: q.stat ? p.markets.filter((m) => statMatches(m, q.stat!)) : p.markets }))
      .filter((p) => p.markets.length > 0)
      .sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))
    return { matches, didYouMean: [] }
  }
}
