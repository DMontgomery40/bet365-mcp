// Real support meetings (Gamblers Anonymous, Gam-Anon, SMART Recovery) from public feeds in the
// Meeting Guide format (the JSON the 12 Step Meeting List plugin and the Meeting Guide app use).
// Feeds are configured, never invented: SUPPORT_MEETING_FEEDS is a JSON array of
// {name, org, url, timezone?}; src/support/sources.ts holds the verified defaults.
import { SUPPORT_SOURCES } from './sources'

export interface MeetingFeed {
  name: string
  org: string
  url: string
  /** IANA zone for feeds whose times have none. */
  timezone?: string
}

interface GuideMeeting {
  name?: string
  slug?: string
  day?: number | number[] | string
  time?: string
  end_time?: string
  timezone?: string
  formatted_address?: string
  address?: string
  city?: string
  region?: string
  location?: string
  latitude?: number | string
  longitude?: number | string
  conference_url?: string
  conference_phone?: string
  attendance_option?: string
  types?: string[]
  url?: string
}

export interface SupportMeeting {
  name: string
  org: string
  startsAt: string
  localTime: string
  timezone: string
  inPerson: boolean
  online: boolean
  address?: string
  distanceKm?: number
  joinUrl?: string
  joinPhone?: string
  infoUrl?: string
  source: string
}

const cache = new Map<string, { at: number; data: GuideMeeting[] }>()

async function fetchFeed(feed: MeetingFeed): Promise<GuideMeeting[]> {
  const hit = cache.get(feed.url)
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.data
  try {
    const res = await fetch(feed.url, { headers: { accept: 'application/json', 'user-agent': 'bet365-mcp-support/0.1' }, signal: AbortSignal.timeout(8000) })
    if (!res.ok) return []
    const body = await res.json()
    const data = (Array.isArray(body) ? body : Array.isArray(body?.meetings) ? body.meetings : []) as GuideMeeting[]
    cache.set(feed.url, { at: Date.now(), data })
    return data
  } catch {
    return []
  }
}

export function feeds(): MeetingFeed[] {
  try {
    const extra = JSON.parse(process.env.SUPPORT_MEETING_FEEDS || '[]') as MeetingFeed[]
    return [...SUPPORT_SOURCES.meetingFeeds, ...extra]
  } catch {
    return SUPPORT_SOURCES.meetingFeeds
  }
}

const toRad = (d: number) => (d * Math.PI) / 180
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10
}

/** Wall-clock time in `tz` → the UTC instant (Intl does the offset, DST included). */
function zonedToUtc(dateYmd: string, hhmm: string, tz: string): Date {
  const guess = new Date(`${dateYmd}T${hhmm}:00Z`)
  const asLocal = new Date(guess.toLocaleString('en-US', { timeZone: tz }))
  const asUtc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }))
  return new Date(guess.getTime() - (asLocal.getTime() - asUtc.getTime()))
}

const ymdIn = (d: Date, tz: string) => d.toLocaleDateString('en-CA', { timeZone: tz })
const weekdayIn = (d: Date, tz: string) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short' }))

/** Meetings starting between now and `days` days ahead, nearest first, then soonest. */
export async function findMeetings(q: { near?: { lat: number; lng: number }; days: number; includeOnline: boolean; family?: boolean; limit: number }): Promise<{ meetings: SupportMeeting[]; sourcesChecked: number }> {
  const all = feeds()
  const out: SupportMeeting[] = []
  const now = Date.now()
  const until = now + q.days * 864e5
  await Promise.all(
    all.map(async (feed) => {
      if (q.family !== undefined && /anon/i.test(feed.org) !== q.family) return
      for (const m of await fetchFeed(feed)) {
        const tz = m.timezone || feed.timezone || 'UTC'
        const days = (Array.isArray(m.day) ? m.day : [m.day]).map(Number).filter((d) => d >= 0 && d <= 6)
        if (!m.time || !days.length) continue
        const lat = Number(m.latitude)
        const lng = Number(m.longitude)
        const online = !!(m.conference_url || m.conference_phone) || /online|hybrid/i.test(m.attendance_option ?? '')
        const inPerson = !/^online$/i.test(m.attendance_option ?? '') && !!(m.formatted_address || m.address)
        const dist = q.near && Number.isFinite(lat) && Number.isFinite(lng) && inPerson ? distanceKm(q.near, { lat, lng }) : undefined
        // In person: within about 60 km of the place they gave. Online and phone: anywhere, if wanted.
        const nearOk = inPerson && (!q.near || (dist !== undefined && dist <= 60))
        const onlineOk = online && q.includeOnline
        if (!nearOk && !onlineOk) continue
        // Next occurrences within the window, in the meeting's own time zone.
        for (let i = 0; i <= q.days; i++) {
          const day = new Date(now + i * 864e5)
          if (!days.includes(weekdayIn(day, tz))) continue
          const start = zonedToUtc(ymdIn(day, tz), m.time.slice(0, 5), tz)
          if (start.getTime() < now - 15 * 60e3 || start.getTime() > until) continue
          out.push({
            name: m.name ?? 'Meeting',
            org: feed.org,
            startsAt: start.toISOString(),
            localTime: start.toLocaleString('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }),
            timezone: tz,
            inPerson: nearOk,
            online,
            address: m.formatted_address ?? m.address,
            distanceKm: dist,
            joinUrl: m.conference_url,
            joinPhone: m.conference_phone,
            infoUrl: m.url,
            source: feed.name,
          })
        }
      }
    }),
  )
  const sorted = out.sort((a, b) => (a.inPerson === b.inPerson ? 0 : a.inPerson ? -1 : 1) || (a.distanceKm ?? 999) - (b.distanceKm ?? 999) || Date.parse(a.startsAt) - Date.parse(b.startsAt))
  return { meetings: sorted.slice(0, q.limit), sourcesChecked: all.length }
}

/**
 * Place name → coordinates, only when the customer gave a place and asked for nearby meetings.
 * OpenStreetMap Nominatim by default (low volume, identified, cached); set SUPPORT_GEOCODER=none
 * to switch it off, or replace this with bet365's own geocoder.
 */
const geoCache = new Map<string, { lat: number; lng: number; label: string } | null>()
export async function geocode(text: string): Promise<{ lat: number; lng: number; label: string } | null> {
  if (process.env.SUPPORT_GEOCODER === 'none') return null
  const key = text.trim().toLowerCase()
  if (geoCache.has(key)) return geoCache.get(key)!
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(text)}`, {
      headers: { 'user-agent': 'bet365-mcp-support/0.1', accept: 'application/json' },
      signal: AbortSignal.timeout(6000),
    })
    const [hit] = (await res.json()) as { lat: string; lon: string; display_name: string }[]
    const out = hit ? { lat: Number(hit.lat), lng: Number(hit.lon), label: hit.display_name } : null
    geoCache.set(key, out)
    return out
  } catch {
    return null
  }
}
