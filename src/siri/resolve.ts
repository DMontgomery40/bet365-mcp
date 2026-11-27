// Natural-language Siri & Apple Shortcuts resolver for bet365 odds, live scores, player props,
// futures, boosts, and read-only stake return previews. Reuses the exact same providers, fuzzy
// team/player matching, odds formatting, exact payout math, and jurisdiction priceAccess rules as
// the MCP tools so Siri Shortcuts never drift from the MCP server's compliance boundaries.
import { bet365Links, config, getProviders } from '../config'
import { money, moneyFromMajor, returnFor, showPrice } from '../canonical/price'
import type { Event, Market, MarketType, OddsFormat, Selection } from '../canonical/schemas'
import { sportFromText, sportName } from '../canonical/sports'
import { timeZoneFor } from '../jurisdiction'
import { norm, teamMatches } from '../lib/names'
import { priceAccess } from '../prices'
import type { Caller } from '../providers/types'
import { PLATFORMS } from '../platforms'
import type { ToolContext } from '../tools/define'
import { getEventWeather, type GameWeather } from '../weather'

export type SiriIntent = 'odds' | 'live' | 'props' | 'futures' | 'boosts' | 'events'

export interface SiriRequest {
  query?: string
  intent?: SiriIntent
  team?: string
  player?: string
  league?: string
  sport?: string
  market?: string
  eventId?: string
  format?: OddsFormat
  tz?: string
  locale?: string
  stake?: number
  currency?: string
  includeAlternates?: boolean
  origin?: string
  caller?: Caller | null
}

export interface SiriStakePreview {
  selectionLabel: string
  selectionName: string
  marketName: string
  priceDisplay: string
  stakeDisplay: string
  returnDisplay: string
  profitDisplay: string
  currency: string
  note: string
}

export interface SiriEventItem {
  eventId: string
  name: string
  sport: string
  league: string
  home: string
  away: string
  startsAt: string
  localStartTime: string
  status: Event['status']
  score?: { home: number; away: number }
  clock?: string
  period?: string
  headlineMarkets?: Market[]
  weather?: GameWeather
}

export interface SiriResponse {
  ok: boolean
  kind: 'event' | 'events' | 'props' | 'futures' | 'boosts' | 'empty'
  query: string
  title: string
  subtitle: string
  spoken: string
  text: string
  format: OddsFormat
  timeZone: string
  priceRegion: string
  inPlayPrices: boolean
  eventId?: string
  event?: SiriEventItem
  markets: Market[]
  events: SiriEventItem[]
  otherMatches: { eventId: string; name: string; localStartTime: string; status: Event['status'] }[]
  didYouMean: string[]
  stakePreview?: SiriStakePreview
  pricesWithheld?: { reason: string; message: string }
  cardImageUrl: string
  cardWebUrl: string
  bet365Url: string
  generatedAt: string
}

const MAIN_TYPES: MarketType[] = ['moneyline', 'result_1x2', 'spread', 'total']
const HEADLINE_TYPES: MarketType[] = ['moneyline', 'result_1x2']
const SLATE_MAX = 6

const upcomingOrLive = (e: Event) => e.status === 'pre_match' || e.status === 'in_play' || e.status === 'suspended'
const liveFirst = (a: Event, b: Event) => Number(b.status !== 'pre_match') - Number(a.status !== 'pre_match') || Date.parse(a.startsAt) - Date.parse(b.startsAt)

function validTimeZone(tz?: string): string | null {
  if (!tz) return null
  const clean = tz.trim()
  if (!clean || clean.length > 60) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: clean }).format(new Date())
    return clean
  } catch {
    return null
  }
}

export function defaultOddsFormat(format?: string, locale?: string, tz?: string): OddsFormat {
  const f = (format ?? '').trim().toLowerCase()
  if (f === 'american' || f === 'us') return 'american'
  if (f === 'fractional' || f === 'uk' || f === 'fraction') return 'fractional'
  if (f === 'decimal' || f === 'eu' || f === 'dec') return 'decimal'
  const loc = (locale ?? '').trim().toLowerCase()
  if (loc.startsWith('en-gb') || loc.startsWith('en_gb') || tz === 'Europe/London') return 'fractional'
  if (loc.startsWith('en-us') || loc.startsWith('en_us') || (tz && tz.startsWith('America/'))) return 'american'
  return 'american'
}

function currencyFor(currency?: string, format?: OddsFormat, locale?: string): string {
  const c = (currency ?? '').trim().toUpperCase()
  if (c === 'GBP' || c === 'USD' || c === 'EUR' || c === 'CAD' || c === 'AUD') return c
  const loc = (locale ?? '').toLowerCase()
  if (format === 'fractional' || loc.includes('gb')) return 'GBP'
  return 'USD'
}

function localTime(iso: string, tz: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: tz,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
}

function eventItemOf(e: Event, tz: string, headlineMarkets?: Market[], weather?: GameWeather): SiriEventItem {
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
    ...(headlineMarkets?.length ? { headlineMarkets } : {}),
    ...(weather ? { weather } : {}),
  }
}

export interface ParsedSiriQuery {
  cleaned: string
  intent: SiriIntent
  teams: string[]
  sport?: string
  marketTypes?: MarketType[]
  includeAlternates: boolean
  stake?: number
  currency?: string
  sideHint?: string
}

/**
 * Parses messy spoken Siri text ("Hey Siri, show me the odds on Brentford vs Everton over under",
 * "what does $25 on Brentford to win pay", "live NBA scores") into structured lookup hints.
 */
export function parseSiriQuery(rawQuery: string, explicit?: Partial<SiriRequest>): ParsedSiriQuery {
  let q = rawQuery.trim()
  let stake = explicit?.stake && Number.isFinite(explicit.stake) && explicit.stake > 0 ? explicit.stake : undefined
  let currency = explicit?.currency

  // Extract stake expressions like "$25", "£10", "€20", "25 dollars", "10 pounds", "quote 50 on ..."
  if (stake === undefined) {
    const sym = q.match(/(?:^|\s)([£$€])\s*(\d+(?:\.\d{1,2})?)\b/)
    const word = !sym ? q.match(/\b(\d+(?:\.\d{1,2})?)\s*(dollars?|bucks?|usd|pounds?|quid|gbp|euros?|eur)\b/i) : null
    const verb = !sym && !word ? q.match(/\b(?:quote|bet|stake|wager|put)\s+(\d+(?:\.\d{1,2})?)\s+(?:on|for)\b/i) : null
    if (sym) {
      stake = Number(sym[2])
      currency = currency ?? (sym[1] === '£' ? 'GBP' : sym[1] === '€' ? 'EUR' : 'USD')
      q = q.replace(sym[0], ' ')
    } else if (word) {
      stake = Number(word[1])
      const u = word[2].toLowerCase()
      currency = currency ?? (u.startsWith('pound') || u === 'quid' || u === 'gbp' ? 'GBP' : u.startsWith('eur') ? 'EUR' : 'USD')
      q = q.replace(word[0], ' ')
    } else if (verb) {
      stake = Number(verb[1])
      q = q.replace(verb[0], ' on ')
    }
  }

  const lower = norm(q)
  let intent: SiriIntent = explicit?.intent ?? 'odds'
  if (!explicit?.intent) {
    if (/\b(live scores?|in play|inplay|playing right now|games? live|live games?)\b/.test(lower)) intent = 'live'
    else if (/\b(bet boosts?|boosts?|super boosts?)\b/.test(lower)) intent = 'boosts'
    else if (/\b(futures?|outrights?|championship odds|win the league|super bowl winner|world cup winner|mvp odds)\b/.test(lower)) intent = 'futures'
    else if (/\b(player props?|props?|anytime touchdown|anytime goalscorer|first goalscorer|passing yards|rushing yards|receiving yards|points rebounds|strikeouts|three pointers)\b/.test(lower)) intent = 'props'
  }

  const marketHint = norm(`${explicit?.market ?? ''} ${q}`)
  let marketTypes: MarketType[] | undefined
  let includeAlternates = Boolean(explicit?.includeAlternates)
  if (/\b(alternates?|alt lines?|alt spread|alt total)\b/.test(marketHint)) includeAlternates = true
  if (/\b(spread|spreads|handicap|handicaps|point spread|puck line|run line)\b/.test(marketHint)) marketTypes = ['spread']
  else if (/\b(over under|over\/under|totals?|total goals|total points|total runs)\b/.test(marketHint)) marketTypes = ['total']
  else if (/\b(both teams to score|btts)\b/.test(marketHint)) marketTypes = ['both_teams_to_score']
  else if (/\b(moneyline|money line|full time result|match result|1x2)\b/.test(marketHint)) marketTypes = ['moneyline', 'result_1x2']
  else if (/\b(correct score)\b/.test(marketHint)) marketTypes = ['correct_score']
  else if (/\b(double chance)\b/.test(marketHint)) marketTypes = ['double_chance']

  // Capture side hints like "over 2.5", "under 2.5", "draw", or "<team> to win"
  let sideHint: string | undefined
  const ouMatch = lower.match(/\b(over|under)\s*(\d+(?:\.\d+)?)\b/)
  if (ouMatch) sideHint = `${ouMatch[1]} ${ouMatch[2]}`
  else if (/\bdraw\b/.test(lower)) sideHint = 'draw'

  // Strip conversational Siri lead-ins & market noise so team/player/league names stay crisp
  let cleaned = q
    .replace(/\b(?:hey\s+siri|siri|ok\s+siri)\b/gi, ' ')
    .replace(/\b(?:can\s+you|could\s+you|please|tell\s+me|show\s+me|give\s+me|check|get|find|look\s+up|what\s+are|what(?:'s|s| is)|how\s+much\s+(?:does|would|do))\b/gi, ' ')
    .replace(/\b(?:the\s+)?(?:latest\s+|current\s+|bet365\s+)?(?:betting\s+)?(?:odds|lines?|prices?|bet\s+boosts?|boosts?|player\s+props?|props?|futures?|outrights?|live\s+scores?|scores?|spreads?|handicaps?|over\s*\/?\s*under|totals?|total\s+goals|total\s+points|money\s*line|both\s+teams\s+to\s+score|btts|alternates?|alt\s+lines?)\b/gi, ' ')
    .replace(/\b(?:on\s+bet365|at\s+bet365|from\s+bet365|with\s+bet365|bet365)\b/gi, ' ')
    .replace(/\b(?:to\s+win|pay(?:s|out)?|return(?:s)?|win\s+me|quote|single|parlay|in\s+play|live\s+now|right\s+now|games?|matches?|tonight|today|tomorrow|next\s+game|upcoming)\b/gi, ' ')
    .replace(/^\s*(?:on|for|of|in|the|about|a|an)\b/gi, ' ')
    .replace(/\b(?:on|for|of|in|the)\s*$/gi, ' ')
    .replace(/[?!.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Strip lingering leading/trailing prepositions after multiple replacements
  while (/^(?:on|for|of|in|the|about|a|an)\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^(?:on|for|of|in|the|about|a|an)\s+/i, '').trim()
  }

  const sport = sportFromText(explicit?.sport) ?? (explicit?.league ? sportFromText(explicit.league) : undefined) ?? sportFromText(cleaned)
  const parts = cleaned
    .split(/\s+(?:vs\.?|versus|v\.?|@|at|against|playing)\s+/i)
    .map((p) => p.replace(/^(?:(?:on|for|of|in|the|a|an)\s+)+/i, '').trim())
    .filter((p) => p.length >= 2)

  return {
    cleaned,
    intent,
    teams: parts,
    sport,
    marketTypes,
    includeAlternates,
    stake,
    currency,
    sideHint,
  }
}

/** Strips `[id]` brackets and formats prices for Siri speech. */
function speakPrice(p: Selection['price'], format: OddsFormat): string {
  const s = showPrice(p, format)
  if (format === 'american') {
    if (s.startsWith('+')) return `plus ${s.slice(1)}`
    if (s.startsWith('-')) return `minus ${s.slice(1)}`
  }
  return s
}

function summarizeMarketSpoken(m: Market, format: OddsFormat): string {
  const picks = m.selections
    .slice(0, 3)
    .map((s) => `${s.name} ${speakPrice(s.price, format)}`)
    .join(', ')
  return `${m.name}: ${picks}`
}

function summarizeMarketText(m: Market, format: OddsFormat): string {
  const picks = m.selections
    .slice(0, 4)
    .map((s) => `${s.name} ${showPrice(s.price, format)}${s.status !== 'open' ? ' (susp.)' : ''}`)
    .join(' · ')
  return `${m.name}: ${picks}`
}

function statePhrase(e: SiriEventItem): string {
  if (e.status === 'in_play') {
    const score = e.score ? `${e.away} ${e.score.away}, ${e.home} ${e.score.home}` : ''
    const clock = [e.period, e.clock].filter(Boolean).join(' ')
    return `live${score ? ` (${score})` : ''}${clock ? `, ${clock}` : ''}`
  }
  if (e.status === 'suspended') return 'play suspended'
  if (e.status === 'finished') return 'final'
  return `starts ${e.localStartTime}`
}

function pickStakeSelection(markets: Market[], parsed: ParsedSiriQuery, rawQuery: string): { market: Market; selection: Selection } | null {
  const all = markets.flatMap((m) => m.selections.filter((s) => s.status === 'open').map((selection) => ({ market: m, selection })))
  if (!all.length) return null
  if (parsed.sideHint) {
    const h = norm(parsed.sideHint)
    const hit = all.find((x) => norm(x.selection.name).includes(h) || norm(x.selection.label).includes(h))
    if (hit) return hit
  }
  // If user mentioned a team explicitly alongside a stake ("$20 on Brentford vs Everton"), match selection.name first
  // (never match selection.label first, because labels like "Brentford v Everton — Draw" contain both team names).
  const mlPool = all.filter((x) => x.market.type === 'moneyline' || x.market.type === 'result_1x2')
  const searchPool = mlPool.length ? mlPool : all
  if (parsed.teams[0]) {
    const byName = searchPool.find((cand) => teamMatches(parsed.teams[0], cand.selection.name))
    if (byName) return byName
  }
  const qNorm = norm(rawQuery)
  for (const cand of searchPool) {
    if (teamMatches(cand.selection.name, qNorm)) return cand
  }
  return searchPool[0] ?? null
}

function buildCardUrls(origin: string, req: SiriRequest, resolved: { eventId?: string; query: string; intent: SiriIntent; format: OddsFormat; tz: string; stake?: number; currency?: string; market?: string }) {
  const params = new URLSearchParams()
  if (resolved.eventId) params.set('eventId', resolved.eventId)
  else if (resolved.query) params.set('q', resolved.query)
  if (resolved.intent && resolved.intent !== 'odds') params.set('intent', resolved.intent)
  params.set('format', resolved.format)
  params.set('tz', resolved.tz)
  if (resolved.market) params.set('market', resolved.market)
  if (resolved.stake && resolved.stake > 0) params.set('stake', String(resolved.stake))
  if (resolved.currency) params.set('currency', resolved.currency)
  const qs = params.toString()
  return {
    cardImageUrl: `${origin}/api/siri/card.png?${qs}`,
    cardWebUrl: `${origin}/siri/card?${qs}`,
  }
}

export async function resolveSiriQuery(req: SiriRequest): Promise<SiriResponse> {
  const providers = getProviders()
  const { odds } = providers
  const origin = (req.origin || config.baseUrl).replace(/\/+$/, '')
  const rawQuery = (req.query ?? req.player ?? req.team ?? req.league ?? req.sport ?? '').trim()
  const parsed = parseSiriQuery(rawQuery, req)

  const ctx: ToolContext = {
    caller: req.caller ?? null,
    platform: PLATFORMS.generic,
    cards: true,
    cardsByDefault: false,
    providers,
  }
  const access = await priceAccess(ctx)
  const tz = validTimeZone(req.tz) ?? timeZoneFor(access.availability.jurisdiction)
  const format = defaultOddsFormat(req.format, req.locale, tz)
  const currency = currencyFor(parsed.currency ?? req.currency, format, req.locale)
  const bet365Url = bet365Links().account
  const nowIso = new Date().toISOString()

  const base = (over: Partial<SiriResponse> & Pick<SiriResponse, 'kind' | 'title' | 'subtitle' | 'spoken' | 'text'>): SiriResponse => {
    const urls = buildCardUrls(origin, req, {
      eventId: over.eventId,
      query: rawQuery || parsed.cleaned,
      intent: parsed.intent,
      format,
      tz,
      stake: parsed.stake,
      currency,
      market: req.market ?? parsed.marketTypes?.[0],
    })
    return {
      ok: over.ok ?? true,
      kind: over.kind,
      query: rawQuery,
      title: over.title,
      subtitle: over.subtitle,
      spoken: over.spoken,
      text: over.text,
      format,
      timeZone: tz,
      priceRegion: odds.priceRegion,
      inPlayPrices: odds.capabilities.inPlayPrices,
      eventId: over.eventId,
      event: over.event,
      markets: over.markets ?? [],
      events: over.events ?? [],
      otherMatches: over.otherMatches ?? [],
      didYouMean: over.didYouMean ?? [],
      stakePreview: over.stakePreview,
      pricesWithheld: !access.show ? access.withheld : undefined,
      ...urls,
      bet365Url,
      generatedAt: nowIso,
    }
  }

  // ── 1. Bet Boosts ──────────────────────────────────────────────────────────
  if (parsed.intent === 'boosts') {
    if (!access.show) {
      return base({ kind: 'empty', title: 'Bet Boosts', subtitle: 'bet365', spoken: access.withheld.message, text: access.withheld.message })
    }
    const boosts = providers.promotions.listBoosts ? await providers.promotions.listBoosts(req.caller ?? null, { sport: parsed.sport }) : []
    if (!boosts.length) {
      const msg = 'There are no Bet Boosts listed on bet365 right now.'
      return base({ kind: 'empty', title: 'Bet Boosts', subtitle: 'bet365', spoken: msg, text: msg })
    }
    const top = boosts.slice(0, 5)
    const lines = top.map((b) => `${b.label}: ${showPrice(b.boostedPrice, format)} (was ${showPrice(b.price, format)})`)
    const spoken = `bet365 Bet Boosts: ${top.slice(0, 3).map((b) => `${b.label} boosted to ${speakPrice(b.boostedPrice, format)} from ${speakPrice(b.price, format)}`).join('. ')}.`
    const syntheticMarkets: Market[] = top.map((b) => ({
      id: b.id,
      eventId: b.eventId ?? b.id,
      type: 'other',
      name: b.eventName ? `${b.eventName} · Boost` : 'Bet Boost',
      period: 'full_game',
      status: 'open',
      inPlay: false,
      selections: [
        {
          id: b.selectionId,
          marketId: b.id,
          eventId: b.eventId ?? b.id,
          name: `${b.label} (was ${showPrice(b.price, format)})`,
          label: b.label,
          price: b.boostedPrice,
          status: 'open',
        },
      ],
    }))
    return base({ kind: 'boosts', title: 'Bet Boosts', subtitle: `${boosts.length} boosted on bet365`, spoken, text: lines.join('\n'), markets: syntheticMarkets })
  }

  // ── 2. Futures / Outrights ─────────────────────────────────────────────────
  if (parsed.intent === 'futures') {
    if (!access.show) {
      return base({ kind: 'empty', title: 'Futures', subtitle: 'bet365', spoken: access.withheld.message, text: access.withheld.message })
    }
    const markets = odds.getFutures ? await odds.getFutures({ sport: parsed.sport, text: parsed.cleaned || undefined }) : []
    if (!markets.length) {
      const msg = `No futures markets matched "${rawQuery || 'that query'}" on bet365 right now.`
      return base({ kind: 'empty', title: 'Futures', subtitle: 'bet365', spoken: msg, text: msg })
    }
    const first = markets[0]
    const shown = markets.slice(0, 3)
    const topSels = first.selections.slice(0, 4)
    const spoken = `${first.name} on bet365: ${topSels.map((s) => `${s.name} ${speakPrice(s.price, format)}`).join(', ')}.`
    const text = shown.map((m) => summarizeMarketText(m, format)).join('\n')
    return base({ kind: 'futures', title: first.name, subtitle: 'Outright futures · bet365', spoken, text, markets: shown })
  }

  // ── 3. Live Scores & In-Play Odds ──────────────────────────────────────────
  if (parsed.intent === 'live') {
    const live = (await odds.searchEvents({ sport: parsed.sport, status: 'in_play', limit: SLATE_MAX })).sort(liveFirst)
    if (live.length) {
      const rows = await Promise.all(
        live.map(async (e) => {
          const ms = access.show && odds.capabilities.inPlayPrices ? (await odds.getMarkets(e.id, { types: HEADLINE_TYPES })).filter((m) => m.isMainLine !== false).slice(0, 1) : []
          return eventItemOf(e, tz, ms)
        }),
      )
      const spoken = `Live now on bet365: ${rows
        .slice(0, 3)
        .map((r) => `${r.name}, ${statePhrase(r)}`)
        .join('. ')}.`
      const text = rows.map((r) => `${r.name} (${r.league}) · ${statePhrase(r)}`).join('\n')
      return base({
        kind: 'events',
        title: parsed.sport ? `Live ${sportName(parsed.sport)}` : 'Live Scores',
        subtitle: `${rows.length} game${rows.length === 1 ? '' : 's'} in play · bet365`,
        spoken,
        text,
        events: rows,
      })
    }
    // Nothing live — show soonest upcoming games cleanly so Siri is still useful.
    const upcoming = (await odds.searchEvents({ sport: parsed.sport, status: 'pre_match', limit: SLATE_MAX })).filter(upcomingOrLive).sort(liveFirst)
    const rows = await Promise.all(
      upcoming.map(async (e) => {
        const ms = access.show ? (await odds.getMarkets(e.id, { types: HEADLINE_TYPES })).filter((m) => m.isMainLine !== false).slice(0, 1) : []
        return eventItemOf(e, tz, ms)
      }),
    )
    const spoken = rows.length
      ? `Nothing is in play right now. Coming up next on bet365: ${rows.slice(0, 3).map((r) => `${r.name} at ${r.localStartTime}`).join('; ')}.`
      : 'No live or upcoming games are listed on bet365 right now.'
    const text = rows.length ? `Nothing in play right now.\n` + rows.map((r) => `${r.name} (${r.league}) · ${r.localStartTime}`).join('\n') : spoken
    return base({
      kind: rows.length ? 'events' : 'empty',
      title: parsed.sport ? `${sportName(parsed.sport)} Upcoming` : 'Nothing Live Right Now',
      subtitle: rows.length ? `Next ${rows.length} games on bet365` : 'bet365',
      spoken,
      text,
      events: rows,
    })
  }

  // ── 4. Explicit Event ID ───────────────────────────────────────────────────
  let targetEvent: Event | null = null
  let otherEvents: Event[] = []

  if (req.eventId) {
    targetEvent = await odds.getEvent(req.eventId)
  }

  // ── 5. Player Props (explicit or player-named) ─────────────────────────────
  const explicitPlayer = req.player?.trim()
  if (!targetEvent && (explicitPlayer || parsed.intent === 'props') && odds.capabilities.playerProps) {
    const who = explicitPlayer || parsed.cleaned
    if (who.length >= 2) {
      const { matches, didYouMean } = await odds.findPlayerProps({ player: who, team: req.team })
      const open = matches.filter((m) => upcomingOrLive(m.event))
      const hit = open.find((m) => m.event.status !== 'pre_match') ?? [...open].sort((a, b) => Date.parse(a.event.startsAt) - Date.parse(b.event.startsAt))[0]
      if (hit) {
        const fresh = (await odds.getEvent(hit.event.id)) ?? hit.event
        const item = eventItemOf(fresh, tz, undefined, await getEventWeather(fresh))
        const ms = access.show ? hit.markets.slice(0, 6) : []
        const spoken = access.show && ms.length
          ? `${hit.player} in ${item.name}, ${statePhrase(item)}. On bet365: ${ms.slice(0, 2).map((m) => summarizeMarketSpoken(m, format)).join('. ')}.`
          : `${hit.player} plays in ${item.name}, ${statePhrase(item)}.${access.show ? '' : ` ${access.withheld.message}`}`
        const text = `${hit.player} · ${item.name} (${item.localStartTime})\n` + (ms.length ? ms.map((m) => summarizeMarketText(m, format)).join('\n') : access.show ? 'No player props listed.' : access.withheld.message)
        return base({
          kind: 'props',
          title: hit.player,
          subtitle: `${item.name} · ${item.localStartTime}`,
          spoken,
          text,
          eventId: item.eventId,
          event: item,
          markets: ms,
        })
      }
      if (didYouMean.length && parsed.intent === 'props') {
        const msg = `I couldn't find exact props for ${who}. Did you mean ${didYouMean.join(', ')}?`
        return base({ kind: 'empty', title: who, subtitle: 'Player props · bet365', spoken: msg, text: msg, didYouMean })
      }
    }
  }

  // ── 6. Matchup / Team / League / Sport Resolution ──────────────────────────
  if (!targetEvent) {
    const teamQuery = req.team?.trim() || ''
    const leagueQuery = req.league?.trim() || ''

    // (a) Two teams explicitly named ("Brentford vs Everton", "Grizzlies @ Hornets")
    if (parsed.teams.length >= 2) {
      const [t1, t2] = parsed.teams
      const pool = (await odds.searchEvents({ text: t1, sport: parsed.sport, status: 'all', limit: 25 })).filter(upcomingOrLive).sort(liveFirst)
      const both = pool.filter(
        (e) =>
          (teamMatches(t1, e.home.name) || teamMatches(t1, e.away.name)) &&
          (teamMatches(t2, e.home.name) || teamMatches(t2, e.away.name)),
      )
      if (both.length) {
        targetEvent = both[0]
        otherEvents = both.slice(1, 5)
      } else {
        const pool2 = (await odds.searchEvents({ text: t2, sport: parsed.sport, status: 'all', limit: 25 })).filter(upcomingOrLive).sort(liveFirst)
        const combined = [...pool, ...pool2]
        if (combined.length) {
          targetEvent = combined[0]
          otherEvents = combined.slice(1, 5)
        }
      }
    }

    // (b) Single team / text search (unless the whole cleaned query is literally just a sport or league name)
    const isPureSportOrLeague =
      !teamQuery &&
      (Boolean(leagueQuery) ||
        (Boolean(parsed.sport) &&
          (norm(parsed.cleaned) === norm(sportName(parsed.sport!)) ||
            ['nba', 'nfl', 'nhl', 'mlb', 'mls', 'ufc', 'mma', 'epl', 'premier league', 'champions league', 'la liga', 'serie a', 'bundesliga', 'soccer', 'football', 'basketball', 'hockey', 'baseball', 'tennis', 'golf'].includes(norm(parsed.cleaned)))))

    if (!targetEvent && !isPureSportOrLeague && (teamQuery || parsed.cleaned)) {
      const searchStr = teamQuery || parsed.cleaned
      const hits = (await odds.searchEvents({ text: searchStr, sport: parsed.sport, league: leagueQuery || undefined, status: 'all', limit: 20 })).filter(upcomingOrLive).sort(liveFirst)
      if (hits.length) {
        // If searchStr matches a league name directly across multiple games (e.g. "Premier League"), return a slate!
        const allSameLeague = hits.length > 1 && hits.every((e) => norm(e.league.name).includes(norm(searchStr)))
        if (!allSameLeague) {
          targetEvent = hits[0]
          otherEvents = hits.slice(1, 5)
        }
      } else if (searchStr.includes(' ')) {
        // Try matching individual words (e.g. "Brentford Everton" without "vs")
        const tokens = norm(searchStr).split(' ').filter((w) => w.length >= 3)
        if (tokens.length >= 2) {
          const broad = (await odds.searchEvents({ sport: parsed.sport, status: 'all', limit: 100 })).filter(upcomingOrLive).sort(liveFirst)
          const scored = broad
            .map((e) => {
              const hay = `${e.home.name} ${e.away.name} ${e.league.name}`
              const score = tokens.filter((w) => teamMatches(w, e.home.name) || teamMatches(w, e.away.name) || norm(hay).includes(w)).length
              return { e, score }
            })
            .filter((x) => x.score >= Math.min(2, tokens.length))
            .sort((a, b) => b.score - a.score)
          if (scored.length) {
            targetEvent = scored[0].e
            otherEvents = scored.slice(1, 5).map((x) => x.e)
          }
        }
      }
    }

    // (c) League or sport slate (or empty query → upcoming slate)
    if (!targetEvent) {
      const leagueFilter = leagueQuery || (!parsed.sport && parsed.cleaned ? parsed.cleaned : '')
      const all = (await odds.searchEvents({ sport: parsed.sport, league: leagueFilter || undefined, status: 'all', limit: 100 }))
        .filter((e) => !leagueFilter || norm(e.league.name).includes(norm(leagueFilter)) || (!!e.league.id && norm(e.league.id).includes(norm(leagueFilter))) || (parsed.sport && e.sport === parsed.sport))
        .filter(upcomingOrLive)
        .sort(liveFirst)
        .slice(0, SLATE_MAX)

      if (all.length) {
        const rows = await Promise.all(
          all.map(async (e) => {
            const ms = access.show && (e.status === 'pre_match' || odds.capabilities.inPlayPrices) ? (await odds.getMarkets(e.id, { types: HEADLINE_TYPES })).filter((m) => m.isMainLine !== false).slice(0, 1) : []
            return eventItemOf(e, tz, ms)
          }),
        )
        const label = leagueQuery || (parsed.sport ? sportName(parsed.sport) : rawQuery ? all[0].league.name : 'Upcoming Games')
        const spokenParts = rows.slice(0, 3).map((r) => {
          const ml = r.headlineMarkets?.[0]
          const line = ml ? `: ${ml.selections.slice(0, 3).map((s) => `${s.name} ${speakPrice(s.price, format)}`).join(', ')}` : `, ${statePhrase(r)}`
          return `${r.name}${line}`
        })
        const spoken = access.show
          ? `${label} on bet365. ${spokenParts.join('. ')}.`
          : `${label}: ${rows.slice(0, 3).map((r) => `${r.name} (${statePhrase(r)})`).join(', ')}. ${access.withheld.message}`
        const text = rows
          .map((r) => {
            const ml = r.headlineMarkets?.[0]
            return `${r.name} (${r.league}, ${r.status === 'in_play' ? 'LIVE' : r.localStartTime})${ml ? ` — ${summarizeMarketText(ml, format)}` : ''}`
          })
          .join('\n')
        return base({
          kind: 'events',
          title: label,
          subtitle: `${rows.length} game${rows.length === 1 ? '' : 's'} on bet365`,
          spoken,
          text,
          events: rows,
        })
      }

      // (d) Fallback: maybe the customer spoke a player's name without saying "props"
      if (parsed.cleaned.length >= 2 && odds.capabilities.playerProps) {
        const { matches, didYouMean } = await odds.findPlayerProps({ player: parsed.cleaned })
        const open = matches.filter((m) => upcomingOrLive(m.event))
        if (open.length) {
          const hit = open[0]
          const fresh = (await odds.getEvent(hit.event.id)) ?? hit.event
          const item = eventItemOf(fresh, tz, undefined, await getEventWeather(fresh))
          const ms = access.show ? hit.markets.slice(0, 6) : []
          const spoken = access.show && ms.length
            ? `${hit.player} in ${item.name}, ${statePhrase(item)}. On bet365: ${ms.slice(0, 2).map((m) => summarizeMarketSpoken(m, format)).join('. ')}.`
            : `${hit.player} plays in ${item.name}, ${statePhrase(item)}.`
          const text = `${hit.player} · ${item.name}\n` + ms.map((m) => summarizeMarketText(m, format)).join('\n')
          return base({
            kind: 'props',
            title: hit.player,
            subtitle: `${item.name} · ${item.localStartTime}`,
            spoken,
            text,
            eventId: item.eventId,
            event: item,
            markets: ms,
          })
        }
        if (didYouMean.length) {
          const msg = `No match found for "${rawQuery}". Did you mean ${didYouMean.join(', ')}?`
          return base({ ok: false, kind: 'empty', title: rawQuery || 'bet365 Odds', subtitle: 'No exact match', spoken: msg, text: msg, didYouMean })
        }
      }

      const msg = rawQuery ? `No live or upcoming bet365 odds found for "${rawQuery}" right now.` : 'No live or upcoming games are listed on bet365 right now.'
      return base({ ok: false, kind: 'empty', title: rawQuery || 'bet365 Odds', subtitle: 'No match found', spoken: msg, text: msg })
    }
  }

  // ── 7. Single Event Odds (+ optional read-only Stake Return Preview) ───────
  const weatherPromise = getEventWeather(targetEvent)
  const canShowPrices = access.show && (targetEvent.status === 'pre_match' || odds.capabilities.inPlayPrices)
  let markets: Market[] = []
  if (canShowPrices) {
    const wantedTypes = parsed.marketTypes ?? MAIN_TYPES
    markets = await odds.getMarkets(targetEvent.id, { types: wantedTypes, includeAlternates: parsed.includeAlternates })
    if (!parsed.includeAlternates) markets = markets.filter((m) => m.isMainLine !== false)
    if (!markets.length && parsed.marketTypes) {
      markets = (await odds.getMarkets(targetEvent.id, { types: MAIN_TYPES })).filter((m) => m.isMainLine !== false)
    }
  }
  const item = eventItemOf(targetEvent, tz, undefined, await weatherPromise)

  let stakePreview: SiriStakePreview | undefined
  if (parsed.stake && parsed.stake > 0 && markets.length) {
    const picked = pickStakeSelection(markets, parsed, rawQuery)
    if (picked) {
      try {
        const stakeMoney = moneyFromMajor(parsed.stake, currency)
        const retMoney = returnFor(stakeMoney, picked.selection.price)
        const profitMoney = money(retMoney.minor - stakeMoney.minor, currency)
        stakePreview = {
          selectionLabel: picked.selection.label,
          selectionName: picked.selection.name,
          marketName: picked.market.name,
          priceDisplay: showPrice(picked.selection.price, format),
          stakeDisplay: stakeMoney.display ?? `${stakeMoney.minor}`,
          returnDisplay: retMoney.display ?? `${retMoney.minor}`,
          profitDisplay: profitMoney.display ?? `${profitMoney.minor}`,
          currency,
          note: 'Preview only — nothing is placed. Open bet365 to place a bet.',
        }
      } catch {
        // Ignore unreasonable stake numbers cleanly
      }
    }
  }

  const spokenParts: string[] = [`${item.name} in ${item.league} ${statePhrase(item)}.`]
  if (!access.show) {
    spokenParts.push(access.withheld.message)
  } else if (markets.length) {
    spokenParts.push(`On bet365: ${markets.slice(0, 3).map((m) => summarizeMarketSpoken(m, format)).join('. ')}.`)
  } else if (targetEvent.status === 'in_play' && !odds.capabilities.inPlayPrices) {
    spokenParts.push('In-play prices are not available from this feed.')
  } else {
    spokenParts.push('No markets are currently open for this match.')
  }
  if (stakePreview) {
    spokenParts.push(`${stakePreview.stakeDisplay} on ${stakePreview.selectionName} at ${stakePreview.priceDisplay} would return ${stakePreview.returnDisplay}. Preview only; nothing was placed.`)
  }

  const textLines = [
    `${item.name} (${item.league}) · ${item.status === 'in_play' ? statePhrase(item).toUpperCase() : item.localStartTime}`,
    ...markets.slice(0, 6).map((m) => summarizeMarketText(m, format)),
    ...(stakePreview ? [`Quote preview: ${stakePreview.stakeDisplay} on ${stakePreview.selectionName} (${stakePreview.priceDisplay}) → returns ${stakePreview.returnDisplay} (+${stakePreview.profitDisplay} profit). ${stakePreview.note}`] : []),
    ...(!access.show ? [access.withheld.message] : []),
    `Prices: ${odds.priceRegion}. Odds can change.`,
  ]

  return base({
    kind: 'event',
    title: item.name,
    subtitle: `${item.league} · ${item.status === 'in_play' ? statePhrase(item) : item.localStartTime}`,
    spoken: spokenParts.join(' '),
    text: textLines.join('\n'),
    eventId: item.eventId,
    event: item,
    markets: markets.slice(0, 8),
    otherMatches: otherEvents.map((e) => ({
      eventId: e.id,
      name: e.name,
      localStartTime: localTime(e.startsAt, tz),
      status: e.status,
    })),
    stakePreview,
  })
}
