// Kickoff weather lookup for outdoor stadiums (OpenWeatherMap primary when OPENWEATHER_API_KEY
// is configured, with automatic free Open-Meteo fallback). Always best-effort with a tight
// timeout and 15-minute cache so weather never slows down or breaks odds responses.
import * as z from 'zod'
import type { Event } from '../canonical/schemas'
import { isIndoorSport, lookupVenue, type Venue } from './venues'

export const WeatherCondition = z.enum(['clear', 'partly_cloudy', 'cloudy', 'rain', 'drizzle', 'storm', 'snow', 'fog', 'indoor'])
export type WeatherCondition = z.infer<typeof WeatherCondition>

export const GameWeather = z
  .object({
    tempF: z.number().int().optional().describe('Forecast temperature at kickoff in °F (omitted for indoor domes)'),
    tempC: z.number().int().optional().describe('Forecast temperature at kickoff in °C (omitted for indoor domes)'),
    precipChance: z.number().int().min(0).max(100).optional().describe('Precipitation probability % at kickoff (0-100)'),
    windMph: z.number().int().min(0).optional().describe('Forecast wind speed at kickoff in mph'),
    condition: WeatherCondition.describe('Compact icon bucket for weather badges'),
    summary: z.string().describe('Short condition label, e.g. "Partly cloudy" or "Indoor dome"'),
    venue: z.string().describe('Home stadium name, e.g. "Acrisure Stadium"'),
    city: z.string().optional().describe('Stadium city'),
    country: z.enum(['US', 'INTL']).optional().describe('Default display unit hint (US -> °F, INTL -> °C)'),
    indoor: z.boolean().optional().describe('True for fixed domes or default-closed retractable roofs'),
    source: z.enum(['openweather', 'open-meteo', 'venue']).describe('Upstream weather provider'),
  })
  .describe('Compact kickoff weather forecast for an outdoor venue, or indoor dome badge')
export type GameWeather = z.infer<typeof GameWeather>

const CACHE_TTL_MS = 15 * 60_000
const MAX_CACHE_ENTRIES = 256
const FETCH_TIMEOUT_MS = 1_800
const FIVE_DAYS_MS = 5 * 24 * 3_600_000
const FOURTEEN_DAYS_MS = 14 * 24 * 3_600_000
const PAST_GRACE_MS = 4 * 3_600_000

const cache = new Map<string, { value: GameWeather; expiresAt: number }>()
let customFetcher: typeof fetch | null = null

/** Tests swap in a mock fetcher (pass `null` to restore global `fetch`). */
export function setWeatherFetcher(fn: typeof fetch | null) {
  customFetcher = fn
}

/** Clears the in-memory weather cache (for tests). */
export function clearWeatherCache() {
  cache.clear()
}

const fToC = (f: number) => Math.round(((f - 32) * 5) / 9)
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

/** Maps OpenWeather condition code (https://openweathermap.org/weather-conditions) to our compact icon bucket. */
function owmCondition(id: number | undefined): WeatherCondition {
  if (!id) return 'cloudy'
  if (id >= 200 && id < 300) return 'storm'
  if (id >= 300 && id < 400) return 'drizzle'
  if (id >= 500 && id < 600) return 'rain'
  if (id >= 600 && id < 700) return 'snow'
  if (id >= 700 && id < 800) return 'fog'
  if (id === 800) return 'clear'
  if (id === 801 || id === 802) return 'partly_cloudy'
  return 'cloudy'
}

/** Maps Open-Meteo WMO weather interpretation code to our compact icon bucket + human summary. */
function wmoCondition(code: number | undefined): { condition: WeatherCondition; summary: string } {
  if (code == null) return { condition: 'cloudy', summary: 'Cloudy' }
  if (code === 0) return { condition: 'clear', summary: 'Clear' }
  if (code === 1) return { condition: 'partly_cloudy', summary: 'Mostly clear' }
  if (code === 2) return { condition: 'partly_cloudy', summary: 'Partly cloudy' }
  if (code === 3) return { condition: 'cloudy', summary: 'Overcast' }
  if (code === 45 || code === 48) return { condition: 'fog', summary: 'Fog' }
  if (code >= 51 && code <= 57) return { condition: 'drizzle', summary: 'Drizzle' }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { condition: 'rain', summary: code >= 65 || code === 82 ? 'Heavy rain' : 'Rain' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { condition: 'snow', summary: 'Snow' }
  if (code >= 95) return { condition: 'storm', summary: 'Thunderstorm' }
  return { condition: 'cloudy', summary: 'Cloudy' }
}

interface OwmForecastSlot {
  dt?: number
  main?: { temp?: number }
  pop?: number
  wind?: { speed?: number }
  weather?: { id?: number; main?: string; description?: string }[]
}

async function fetchOpenWeather(venue: Venue, targetMs: number, apiKey: string, fetchImpl: typeof fetch): Promise<GameWeather | undefined> {
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${venue.lat}&lon=${venue.lon}&units=imperial&appid=${encodeURIComponent(apiKey)}`
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: 'application/json' } })
  if (!res.ok) return undefined
  const body = (await res.json()) as { list?: OwmForecastSlot[] }
  const slots = body.list
  if (!Array.isArray(slots) || !slots.length) return undefined

  let best = slots[0]
  let bestDiff = Infinity
  for (const s of slots) {
    if (typeof s.dt !== 'number') continue
    const diff = Math.abs(s.dt * 1000 - targetMs)
    if (diff < bestDiff) {
      bestDiff = diff
      best = s
    }
  }
  const rawTemp = best.main?.temp
  if (typeof rawTemp !== 'number' || !Number.isFinite(rawTemp)) return undefined
  const tempF = Math.round(rawTemp)
  const precipChance = Math.min(100, Math.max(0, Math.round((typeof best.pop === 'number' && Number.isFinite(best.pop) ? best.pop : 0) * 100)))
  const windMph = typeof best.wind?.speed === 'number' && Number.isFinite(best.wind.speed) ? Math.max(0, Math.round(best.wind.speed)) : undefined
  const wx = best.weather?.[0]
  const condition = owmCondition(wx?.id)
  const summary = cap(wx?.description || wx?.main || 'Forecast')
  return {
    tempF,
    tempC: fToC(tempF),
    precipChance,
    ...(windMph !== undefined ? { windMph } : {}),
    condition,
    summary,
    venue: venue.name,
    city: venue.city,
    country: venue.country,
    source: 'openweather',
  }
}

interface OpenMeteoResponse {
  hourly?: {
    time?: string[]
    temperature_2m?: (number | null)[]
    precipitation_probability?: (number | null)[]
    weather_code?: (number | null)[]
    wind_speed_10m?: (number | null)[]
  }
}

async function fetchOpenMeteo(venue: Venue, targetMs: number, nowMs: number, fetchImpl: typeof fetch): Promise<GameWeather | undefined> {
  const days = Math.min(16, Math.max(2, Math.ceil((Math.max(targetMs, nowMs) - nowMs) / 86_400_000) + 2))
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${venue.lat}&longitude=${venue.lon}&hourly=temperature_2m,precipitation_probability,weather_code,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=UTC&forecast_days=${days}`
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: 'application/json' } })
  if (!res.ok) return undefined
  const body = (await res.json()) as OpenMeteoResponse
  const times = body.hourly?.time
  if (!Array.isArray(times) || !times.length) return undefined

  let idx = 0
  let bestDiff = Infinity
  for (let i = 0; i < times.length; i++) {
    const t = Date.parse(times[i].endsWith('Z') ? times[i] : `${times[i]}Z`)
    if (!Number.isFinite(t)) continue
    const diff = Math.abs(t - targetMs)
    if (diff < bestDiff) {
      bestDiff = diff
      idx = i
    }
  }
  const rawTemp = body.hourly?.temperature_2m?.[idx]
  if (typeof rawTemp !== 'number' || !Number.isFinite(rawTemp)) return undefined
  const tempF = Math.round(rawTemp)
  const rawPop = body.hourly?.precipitation_probability?.[idx]
  const precipChance = Math.min(100, Math.max(0, Math.round(typeof rawPop === 'number' && Number.isFinite(rawPop) ? rawPop : 0)))
  const rawWind = body.hourly?.wind_speed_10m?.[idx]
  const windMph = typeof rawWind === 'number' && Number.isFinite(rawWind) ? Math.max(0, Math.round(rawWind)) : undefined
  const rawCode = body.hourly?.weather_code?.[idx]
  const { condition, summary } = wmoCondition(typeof rawCode === 'number' ? rawCode : undefined)
  return {
    tempF,
    tempC: fToC(tempF),
    precipChance,
    ...(windMph !== undefined ? { windMph } : {}),
    condition,
    summary,
    venue: venue.name,
    city: venue.city,
    country: venue.country,
    source: 'open-meteo',
  }
}

function putCache(key: string, value: GameWeather, nowMs: number) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  cache.set(key, { value, expiresAt: nowMs + CACHE_TTL_MS })
}

/**
 * Best-effort kickoff weather forecast (or indoor dome indicator) for a single event.
 * Never throws; returns `undefined` for indoor sports, unknown venues, finished games, or fetch failures.
 */
export async function getEventWeather(
  event: Pick<Event, 'home' | 'sport' | 'league' | 'startsAt' | 'status'>,
  opts: { nowMs?: number; fetchImpl?: typeof fetch; apiKey?: string } = {},
): Promise<GameWeather | undefined> {
  if (process.env.BET365_WEATHER?.trim().toLowerCase() === 'off') return undefined
  if (event.status === 'finished' || event.status === 'cancelled') return undefined
  if (isIndoorSport(event.sport)) return undefined

  const venue = lookupVenue(event.home.name, event.sport, event.league?.name)
  if (!venue) return undefined

  if (venue.roof === 'dome' || venue.roof === 'retractable_closed') {
    return {
      condition: 'indoor',
      summary: venue.roof === 'dome' ? 'Indoor dome' : 'Retractable roof (closed)',
      venue: venue.name,
      city: venue.city,
      country: venue.country,
      indoor: true,
      source: 'venue',
    }
  }

  const nowMs = opts.nowMs ?? Date.now()
  const startMs = Date.parse(event.startsAt)
  if (!Number.isFinite(startMs)) return undefined
  const targetMs = event.status === 'in_play' ? nowMs : startMs
  const deltaMs = targetMs - nowMs
  if (deltaMs < -PAST_GRACE_MS || deltaMs > FOURTEEN_DAYS_MS) return undefined

  const hourBucket = Math.floor(targetMs / 3_600_000)
  const cacheKey = `${venue.key}:${hourBucket}`
  const hit = cache.get(cacheKey)
  if (hit && hit.expiresAt > nowMs) return hit.value

  const fetchImpl = opts.fetchImpl ?? customFetcher ?? fetch
  const apiKey = opts.apiKey ?? process.env.OPENWEATHER_API_KEY?.trim()

  try {
    let wx: GameWeather | undefined
    if (apiKey && deltaMs <= FIVE_DAYS_MS) {
      wx = await fetchOpenWeather(venue, targetMs, apiKey, fetchImpl).catch(() => undefined)
    }
    if (!wx) {
      wx = await fetchOpenMeteo(venue, targetMs, nowMs, fetchImpl).catch(() => undefined)
    }
    if (wx) putCache(cacheKey, wx, nowMs)
    return wx
  } catch {
    return undefined
  }
}
