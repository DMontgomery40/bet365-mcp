// Stadium weather badge: venue lookup, dome/retractable roof handling, OpenWeatherMap primary,
// Open-Meteo fallback, caching, MCP tool wiring, and top-bar widget rendering.
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { call, connect, reset } from './helpers'
import { lookupVenue } from '../src/weather/venues'
import { clearWeatherCache, getEventWeather, setWeatherFetcher } from '../src/weather'
import { WIDGET_JS } from '../src/widgets/generated'

const prevWeatherEnv = process.env.BET365_WEATHER
const prevOwmKey = process.env.OPENWEATHER_API_KEY

beforeEach(() => {
  reset()
  clearWeatherCache()
  setWeatherFetcher(null)
  delete process.env.BET365_WEATHER
  delete process.env.OPENWEATHER_API_KEY
})

afterEach(() => {
  clearWeatherCache()
  setWeatherFetcher(null)
  if (prevWeatherEnv === undefined) delete process.env.BET365_WEATHER
  else process.env.BET365_WEATHER = prevWeatherEnv
  if (prevOwmKey === undefined) delete process.env.OPENWEATHER_API_KEY
  else process.env.OPENWEATHER_API_KEY = prevOwmKey
})

test('venue lookup resolves NFL, MLB, Premier League, European soccer, MLS, and NCAAF venues and skips indoor sports', () => {
  assert.equal(lookupVenue('Pittsburgh Steelers', 'american_football', 'NFL')?.name, 'Acrisure Stadium')
  assert.equal(lookupVenue('Denver Broncos', 'american_football', 'NFL')?.name, 'Empower Field at Mile High')
  assert.equal(lookupVenue('Detroit Lions', 'american_football', 'NFL')?.roof, 'dome')
  assert.equal(lookupVenue('Houston Texans', 'american_football', 'NFL')?.roof, 'retractable_closed')
  assert.equal(lookupVenue('Dallas Cowboys', 'american_football', 'NFL')?.roof, 'retractable_open')
  assert.equal(lookupVenue('Colorado Buffaloes', 'american_football', 'NCAAF')?.name, 'Folsom Field')
  assert.equal(lookupVenue('Colorado Rockies', 'baseball', 'MLB')?.name, 'Coors Field')
  assert.equal(lookupVenue('Toronto Blue Jays', 'baseball', 'MLB')?.roof, 'retractable_closed')
  assert.equal(lookupVenue('Manchester City', 'soccer', 'Premier League')?.name, 'Etihad Stadium')
  assert.equal(lookupVenue('Manchester City', 'soccer', 'Premier League')?.country, 'INTL')
  assert.equal(lookupVenue('Real Madrid', 'soccer', 'Champions League')?.name, 'Santiago Bernabéu')
  assert.equal(lookupVenue('Inter Miami CF', 'soccer', 'MLS')?.name, 'Chase Stadium')
  // Indoor sports always return null
  assert.equal(lookupVenue('Denver Nuggets', 'basketball', 'NBA'), null)
  assert.equal(lookupVenue('Colorado Avalanche', 'ice_hockey', 'NHL'), null)
  assert.equal(lookupVenue('Unknown FC', 'soccer', 'Friendly'), null)
})

test('domed and default-closed retractable stadiums return an instant indoor badge with zero network calls', async () => {
  let called = 0
  const spyFetch: typeof fetch = async () => {
    called++
    throw new Error('should not fetch for domes')
  }
  const wx = await getEventWeather(
    { home: { name: 'Detroit Lions' }, sport: 'american_football', league: { name: 'NFL' }, startsAt: new Date(Date.now() + 3600_000).toISOString(), status: 'pre_match' },
    { fetchImpl: spyFetch, apiKey: 'test-key' },
  )
  assert.equal(called, 0)
  assert.equal(wx?.indoor, true)
  assert.equal(wx?.condition, 'indoor')
  assert.equal(wx?.venue, 'Ford Field')
  assert.equal(wx?.source, 'venue')
})

test('OpenWeatherMap forecast picks the slot nearest kickoff, converts tempF/tempC and precip %, and caches', async () => {
  const nowMs = Date.parse('2026-11-27T15:00:00Z')
  const kickoffMs = Date.parse('2026-11-29T18:00:00Z')
  let calls = 0
  const mockFetch: typeof fetch = async (input) => {
    calls++
    const u = String(input)
    assert.ok(u.includes('api.openweathermap.org/data/2.5/forecast'), u)
    assert.ok(u.includes('lat=40.4468') && u.includes('lon=-80.0158'), u)
    return Response.json({
      list: [
        { dt: Math.floor((kickoffMs - 6 * 3600_000) / 1000), main: { temp: 30.1 }, pop: 0.1, wind: { speed: 5 }, weather: [{ id: 800, main: 'Clear', description: 'clear sky' }] },
        { dt: Math.floor(kickoffMs / 1000), main: { temp: 41.4 }, pop: 0.65, wind: { speed: 12.6 }, weather: [{ id: 500, main: 'Rain', description: 'light rain' }] },
        { dt: Math.floor((kickoffMs + 6 * 3600_000) / 1000), main: { temp: 34.0 }, pop: 0.2, wind: { speed: 8 }, weather: [{ id: 804, main: 'Clouds', description: 'overcast clouds' }] },
      ],
    })
  }
  const ev = { home: { name: 'Pittsburgh Steelers' }, sport: 'american_football', league: { name: 'NFL' }, startsAt: new Date(kickoffMs).toISOString(), status: 'pre_match' as const }
  const first = await getEventWeather(ev, { nowMs, fetchImpl: mockFetch, apiKey: 'test-owm-key' })
  assert.deepEqual(first, {
    tempF: 41,
    tempC: 5,
    precipChance: 65,
    windMph: 13,
    condition: 'rain',
    summary: 'Light rain',
    venue: 'Acrisure Stadium',
    city: 'Pittsburgh, PA',
    country: 'US',
    source: 'openweather',
  })
  // Second call within TTL hits cache without calling fetch again.
  const second = await getEventWeather(ev, { nowMs: nowMs + 60_000, fetchImpl: mockFetch, apiKey: 'test-owm-key' })
  assert.deepEqual(second, first)
  assert.equal(calls, 1)
})

test('falls back cleanly to free Open-Meteo when OPENWEATHER_API_KEY is unset or OpenWeather errors', async () => {
  const nowMs = Date.parse('2026-11-27T15:00:00Z')
  const kickoffMs = Date.parse('2026-11-28T15:00:00Z')
  const urls: string[] = []
  const mockFetch: typeof fetch = async (input) => {
    const u = String(input)
    urls.push(u)
    if (u.includes('openweathermap.org')) return new Response('rate limit', { status: 429 })
    return Response.json({
      hourly: {
        time: ['2026-11-28T14:00', '2026-11-28T15:00', '2026-11-28T16:00'],
        temperature_2m: [47.2, 48.6, 46.9],
        precipitation_probability: [15, 25, 40],
        weather_code: [2, 3, 61],
        wind_speed_10m: [9.2, 11.4, 13.0],
      },
    })
  }
  const wx = await getEventWeather(
    { home: { name: 'Manchester City' }, sport: 'soccer', league: { name: 'Premier League' }, startsAt: new Date(kickoffMs).toISOString(), status: 'pre_match' },
    { nowMs, fetchImpl: mockFetch, apiKey: 'flaky-key' },
  )
  assert.equal(urls.length, 2)
  assert.ok(urls[0].includes('openweathermap.org'))
  assert.ok(urls[1].includes('api.open-meteo.com'))
  assert.equal(wx?.source, 'open-meteo')
  assert.equal(wx?.tempF, 49)
  assert.equal(wx?.tempC, 9)
  assert.equal(wx?.precipChance, 25)
  assert.equal(wx?.condition, 'cloudy')
  assert.equal(wx?.country, 'INTL')
})

test('weather failures never throw and BET365_WEATHER=off disables lookups completely', async () => {
  const ev = { home: { name: 'Denver Broncos' }, sport: 'american_football', league: { name: 'NFL' }, startsAt: new Date(Date.now() + 7200_000).toISOString(), status: 'pre_match' as const }
  const failed = await getEventWeather(ev, { fetchImpl: async () => { throw new Error('network down') } })
  assert.equal(failed, undefined)

  process.env.BET365_WEATHER = 'off'
  let called = 0
  const off = await getEventWeather(ev, { fetchImpl: async () => { called++; return Response.json({}) } })
  assert.equal(off, undefined)
  assert.equal(called, 0)
})

test('get_event_markets, sports_lookup, and get_player_props include weather in structuredContent', async () => {
  setWeatherFetcher(async () =>
    Response.json({
      hourly: {
        time: [new Date(Date.now() + 3600_000).toISOString().slice(0, 16)],
        temperature_2m: [38.2],
        precipitation_probability: [20],
        weather_code: [2],
        wind_speed_10m: [9.5],
      },
    }),
  )
  const c = await connect()
  const ev = await call(c, 'get_event_markets', { team: 'broncos' })
  assert.equal(ev.isError, undefined, ev.content[0].text)
  assert.equal(ev.structuredContent!.weather.venue, 'Empower Field at Mile High')
  assert.equal(ev.structuredContent!.weather.tempF, 38)
  assert.equal(ev.structuredContent!.weather.precipChance, 20)

  const lk = await call(c, 'sports_lookup', { teamName: 'broncos' })
  assert.equal(lk.isError, undefined, lk.content[0].text)
  assert.equal(lk.structuredContent!.fixture.weather.tempF, 38)
  assert.equal(lk.structuredContent!.fixture.weather.precipChance, 20)

  const props = await call(c, 'get_player_props', { player: 'Bo Nix' })
  assert.equal(props.isError, undefined, props.content[0].text)
  assert.equal(props.structuredContent!.weather.tempF, 38)
})

test('top-bar weather pill renders temperature + precip %, toggles °F/°C on click, and renders Dome for indoor venues', async () => {
  function mount(widget: string) {
    let clicks: (e: unknown) => void = () => {}
    const root: Record<string, any> = {
      innerHTML: '',
      addEventListener: (type: string, fn: (e: unknown) => void) => {
        if (type === 'click') clicks = fn
      },
    }
    const window: Record<string, any> = { addEventListener: () => {} }
    window.parent = window
    vm.runInNewContext(WIDGET_JS, {
      window,
      document: { getElementById: () => root, body: { dataset: { widget } }, documentElement: { dataset: {}, style: { setProperty() {} }, getBoundingClientRect: () => ({ height: 1 }) } },
      setInterval: () => 1,
      clearInterval: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      ResizeObserver: class { observe() {} },
      console,
    })
    return {
      root,
      render: (data: Record<string, any>, meta?: Record<string, any>) => window.bet365Render(data, false, meta),
      click: (dataset: Record<string, string>) => clicks({ target: { closest: () => ({ dataset }) } }),
    }
  }

  const evCard = mount('event')
  evCard.render({
    event: { id: 'E1', name: 'Denver Broncos @ Pittsburgh Steelers', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-29T18:00:00Z', kickoff: 'Sun, Nov 29, 1:00 PM EST' },
    markets: [],
    weather: { tempF: 41, tempC: 5, precipChance: 65, windMph: 13, condition: 'rain', summary: 'Light rain', venue: 'Acrisure Stadium', city: 'Pittsburgh, PA', country: 'US', source: 'openweather' },
  })
  assert.match(evCard.root.innerHTML, /class="wx-pill"/)
  assert.match(evCard.root.innerHTML, /41°F/)
  assert.match(evCard.root.innerHTML, /wx-rain wet/)
  assert.match(evCard.root.innerHTML, /65%/)
  assert.match(evCard.root.innerHTML, /Acrisure Stadium, Pittsburgh, PA/)

  // Clicking toggles °F -> °C
  evCard.click({ act: 'toggle-temp' })
  assert.match(evCard.root.innerHTML, /5°C/)
  assert.doesNotMatch(evCard.root.innerHTML, />41°F</)

  // Dome renders cleanly without temp/precip toggle
  const domeCard = mount('event')
  domeCard.render({
    event: { id: 'E2', name: 'Packers @ Lions', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-29T18:00:00Z', kickoff: 'Sun, Nov 29, 1:00 PM EST' },
    markets: [],
    weather: { condition: 'indoor', summary: 'Indoor dome', venue: 'Ford Field', city: 'Detroit, MI', country: 'US', indoor: true, source: 'venue' },
  })
  assert.match(domeCard.root.innerHTML, /class="wx-pill indoor"/)
  assert.match(domeCard.root.innerHTML, />Dome</)

  // sports_lookup card renders weather in its top bar too
  const sportsCard = mount('sports')
  sportsCard.render(
    {
      matched: { kind: 'team', name: 'Denver Broncos' },
      fixture: { eventId: 'E1', name: 'Denver Broncos @ Pittsburgh Steelers', league: 'NFL', home: 'Pittsburgh Steelers', away: 'Denver Broncos', status: 'pre_match', localStartTime: 'Sun, Nov 29, 1:00 PM EST', weather: { tempF: 41, tempC: 5, precipChance: 20, condition: 'partly_cloudy', summary: 'Partly cloudy', venue: 'Acrisure Stadium', country: 'US', source: 'openweather' } },
      fixtures: [],
    },
    { 'com.bet365/card': { markets: {}, priceRegion: 'bet365 NJ', inPlayPrices: false, notes: [] } },
  )
  assert.match(sportsCard.root.innerHTML, /41°F/)
  assert.match(sportsCard.root.innerHTML, /20%/)
})
