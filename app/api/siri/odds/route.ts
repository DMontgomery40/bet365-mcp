// Siri & Apple Shortcuts JSON odds endpoint: accepts GET query params or POST JSON (including
// raw text or markdown-fenced JSON produced by iOS 27's on-device Apple Intelligence "Use Model"
// action) and returns voice-ready speech, plain text, structured markets, retina PNG card URL,
// and interactive mobile card URL backed by the exact same bet365 providers and compliance rules.
import { authenticate } from '@/src/auth/verify'
import { config } from '@/src/config'
import type { OddsFormat } from '@/src/canonical/schemas'
import { resolveSiriQuery, type SiriIntent, type SiriRequest } from '@/src/siri/resolve'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, accept',
  'cache-control': 'no-store',
}

const VALID_INTENTS = new Set<SiriIntent>(['odds', 'live', 'props', 'futures', 'boosts', 'events'])

function originOf(req: Request): string {
  try {
    const u = new URL(req.url)
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return u.origin
  } catch {
    // fall through
  }
  return config.baseUrl
}

function stripFences(raw: string): string {
  const t = raw.trim()
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(t)
  return fenced ? fenced[1].trim() : t
}

function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.replace(/[£$€,\s]/g, ''))
    if (Number.isFinite(n) && n > 0) return n
  }
  return undefined
}

function normalizeIntent(v: unknown): SiriIntent | undefined {
  const s = asString(v)?.toLowerCase() as SiriIntent | undefined
  return s && VALID_INTENTS.has(s) ? s : undefined
}

async function optionalCaller(req: Request) {
  if (!req.headers.get('authorization')) return null
  const res = await authenticate(req, config.mcpUrl)
  if (!res.ok || !res.auth) return null
  const sub = res.auth.extra?.sub
  return typeof sub === 'string' && sub ? { userId: sub, scopes: res.auth.scopes, clientId: res.auth.clientId, host: 'siri-shortcuts' } : null
}

function parseAiEnvelope(obj: Record<string, unknown>): Partial<SiriRequest> {
  // If iOS 27 `Use Model` returned JSON inside `ai` or `modelJson`, merge it gently.
  const aiRaw = asString(obj.ai) ?? asString(obj.modelJson)
  let parsedAi: Record<string, unknown> = {}
  if (aiRaw) {
    try {
      const cleaned = stripFences(aiRaw)
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')
      if (start !== -1 && end > start) {
        const candidate = JSON.parse(cleaned.slice(start, end + 1))
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) parsedAi = candidate as Record<string, unknown>
      }
    } catch {
      // Model returned plain text; fall back to raw query cleanly
    }
  }
  const src = { ...parsedAi, ...obj }
  const q = asString(obj.query) ?? asString(obj.q) ?? asString(parsedAi.query) ?? asString(parsedAi.matchup) ?? asString(parsedAi.team) ?? asString(parsedAi.player)
  return {
    query: q,
    intent: normalizeIntent(src.intent),
    team: asString(parsedAi.team) ?? asString(obj.team),
    player: asString(parsedAi.player) ?? asString(obj.player),
    league: asString(parsedAi.league) ?? asString(obj.league),
    sport: asString(parsedAi.sport) ?? asString(obj.sport),
    market: asString(parsedAi.market) ?? asString(obj.market),
    eventId: asString(src.eventId),
    format: asString(src.format) as OddsFormat | undefined,
    tz: asString(src.tz) ?? asString(src.timeZone),
    locale: asString(src.locale),
    stake: asNumber(parsedAi.stake) ?? asNumber(obj.stake),
    currency: asString(parsedAi.currency) ?? asString(obj.currency),
    includeAlternates: src.includeAlternates === true || src.includeAlternates === 'true' || src.includeAlternates === '1',
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const p = url.searchParams
    const caller = await optionalCaller(req)
    const result = await resolveSiriQuery({
      query: asString(p.get('q')) ?? asString(p.get('query')),
      intent: normalizeIntent(p.get('intent')),
      team: asString(p.get('team')),
      player: asString(p.get('player')),
      league: asString(p.get('league')),
      sport: asString(p.get('sport')),
      market: asString(p.get('market')),
      eventId: asString(p.get('eventId')),
      format: asString(p.get('format')) as OddsFormat | undefined,
      tz: asString(p.get('tz')) ?? asString(p.get('timeZone')),
      locale: asString(p.get('locale')),
      stake: asNumber(p.get('stake')),
      currency: asString(p.get('currency')),
      includeAlternates: p.get('alternates') === '1' || p.get('includeAlternates') === 'true',
      origin: originOf(req),
      caller,
    })
    return Response.json(result, { headers: CORS })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unable to fetch bet365 odds right now.'
    return Response.json({ ok: false, spoken: message, text: message, error: message }, { status: 500, headers: CORS })
  }
}

export async function POST(req: Request) {
  try {
    const raw = await req.text()
    let body: Record<string, unknown> = {}
    if (raw.trim()) {
      try {
        const parsed = JSON.parse(stripFences(raw))
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>
        else body = { query: String(parsed) }
      } catch {
        // Plain text POST body works too (super friendly for minimal Shortcuts!)
        body = { query: raw.trim() }
      }
    }
    const caller = await optionalCaller(req)
    const result = await resolveSiriQuery({
      ...parseAiEnvelope(body),
      origin: originOf(req),
      caller,
    })
    return Response.json(result, { headers: CORS })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Unable to fetch bet365 odds right now.'
    return Response.json({ ok: false, spoken: message, text: message, error: message }, { status: 500, headers: CORS })
  }
}
