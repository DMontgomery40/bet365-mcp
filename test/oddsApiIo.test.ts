import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OddsApiIoOdds, buildOddsApiMarkets, pickMainLine, toCanonicalEvent } from '../src/providers/odds-api-io/odds'
import { freshnessLine, windowAlternates } from '../src/tools/odds'
import { config, configProblems, getProviders, setProviders } from '../src/config'
import { PLATFORMS, call, connect, customer, install, reset, tokenFor } from './helpers'

const future = new Date(Date.now() + 86_400_000).toISOString()

const nbaEvent = {
  id: 73697026,
  home: 'Philadelphia 76ers',
  away: 'Miami Heat',
  date: future,
  status: 'pending',
  sport: { name: 'Basketball', slug: 'basketball' },
  league: { name: 'USA - NBA', slug: 'usa-nba' },
  bookmakers: {
    'bet365 NJ': [
      { name: 'ML', odds: [{ home: '1.84', away: '1.99' }] },
      {
        name: 'Spread',
        odds: [
          { hdp: 6.5, home: '1.35', away: '3.05' },
          { hdp: -1.5, home: '1.93', away: '1.88' },
          { hdp: -4.5, home: '2.35', away: '1.62' },
        ],
      },
      {
        name: 'Totals',
        odds: [
          { hdp: 229.5, over: '1.38', under: '2.80' },
          { hdp: 237.5, over: '1.90', under: '1.91' },
        ],
      },
      { name: 'Team Total Home', odds: [{ hdp: 119.5, over: '1.86', under: '1.86' }] },
      {
        name: 'Player Props',
        odds: [
          { label: 'Tyrese Maxey (Points)', hdp: 19.5, over: '1.15' },
          { label: 'Tyrese Maxey (Points)', hdp: 24.5, over: '1.55' },
          { label: 'Tyrese Maxey (Points)', hdp: 29.5, over: '2.40' },
          { label: 'Tyrese Maxey (3 Point FG)', hdp: 1.5, over: '1.32' },
          { label: 'Tyrese Maxey (3 Point FG)', hdp: 2.5, over: '1.95' },
          { label: 'Joel Embiid (Rebounds)', hdp: 9.5, over: '1.85', under: '1.95' },
        ],
      },
    ],
  },
}

const eplEvent = {
  id: 72221428,
  home: 'Nottingham Forest',
  away: 'Chelsea FC',
  date: future,
  status: 'pending',
  sport: { name: 'Football', slug: 'football' },
  league: { name: 'England - Premier League', slug: 'england-premier-league' },
  bookmakers: {
    'bet365 NJ': [
      { name: 'ML', odds: [{ home: '2.550', draw: '3.400', away: '2.625' }] },
      { name: 'Both Teams To Score', odds: [{ yes: '1.615', no: '2.200' }] },
      { name: 'Anytime Goalscorer', odds: [{ label: 'Cole Palmer', hdp: 0.5, over: '2.40' }] },
    ],
  },
}

test('buildOddsApiMarkets maps NBA ML, home-handicap spread, main total, team total, and grouped milestone props', () => {
  const mkts = buildOddsApiMarkets(nbaEvent, nbaEvent.bookmakers['bet365 NJ'])
  const ml = mkts.find((m) => m.type === 'moneyline')!
  assert.deepEqual(
    ml.selections.map((s) => [s.name, s.price.decimal]),
    [['Heat', 1.99], ['76ers', 1.84]],
  )

  const spreads = mkts.filter((m) => m.type === 'spread')
  assert.equal(spreads.length, 3)
  const mainSpread = spreads.find((m) => m.isMainLine)!
  assert.equal(mainSpread.line, -1.5)
  assert.deepEqual(
    mainSpread.selections.map((s) => [s.name, s.line, s.price.decimal]),
    [['76ers -1.5', -1.5, 1.93], ['Heat +1.5', 1.5, 1.88]],
  )

  const mainTotal = mkts.find((m) => m.type === 'total' && m.isMainLine)!
  assert.equal(mainTotal.line, 237.5)

  const teamTotal = mkts.find((m) => m.type === 'team_total')!
  assert.equal(teamTotal.name, '76ers Team Total')
  assert.equal(teamTotal.line, 119.5)

  const maxeyPts = mkts.find((m) => m.type === 'player_prop' && m.player?.name === 'Tyrese Maxey' && m.stat === 'Points')!
  assert.deepEqual(
    maxeyPts.selections.map((s) => [s.name, s.label, s.price.decimal]),
    [
      ['20+', 'Tyrese Maxey 20+ Points', 1.15],
      ['25+', 'Tyrese Maxey 25+ Points', 1.55],
      ['30+', 'Tyrese Maxey 30+ Points', 2.4],
    ],
  )

  const embiidReb = mkts.find((m) => m.type === 'player_prop' && m.player?.name === 'Joel Embiid')!
  assert.equal(embiidReb.line, 9.5)
  assert.deepEqual(
    embiidReb.selections.map((s) => s.name),
    ['Over 9.5', 'Under 9.5'],
  )
})

test('buildOddsApiMarkets maps soccer 3-way 1X2, BTTS, and standalone goalscorer props', () => {
  const mkts = buildOddsApiMarkets(eplEvent, eplEvent.bookmakers['bet365 NJ'])
  const ft = mkts.find((m) => m.type === 'result_1x2')!
  assert.deepEqual(
    ft.selections.map((s) => [s.side, s.price.decimal]),
    [['home', 2.55], ['draw', 3.4], ['away', 2.625]],
  )
  const btts = mkts.find((m) => m.type === 'both_teams_to_score')!
  assert.deepEqual(
    btts.selections.map((s) => [s.name, s.price.decimal]),
    [['Yes', 1.615], ['No', 2.2]],
  )
  const scorer = mkts.find((m) => m.type === 'player_prop' && m.player?.name === 'Cole Palmer')!
  assert.equal(scorer.stat, 'Anytime Goalscorer')
  assert.equal(scorer.selections[0].name, 'Anytime')
})

test('OddsApiIoOdds batches concurrent getMarkets into /v3/odds/multi and resolves selections cold-start', async () => {
  const urls: string[] = []
  const fetcher: typeof fetch = async (input) => {
    const u = String(input)
    urls.push(u)
    if (u.includes('/v3/odds/multi')) return Response.json([nbaEvent, eplEvent])
    if (u.includes('/v3/odds?')) return Response.json(nbaEvent)
    if (u.includes('/v3/events')) return Response.json([nbaEvent, eplEvent])
    return new Response('not found', { status: 404 })
  }

  const p = new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher)
  const [m1, m2] = await Promise.all([p.getMarkets('73697026'), p.getMarkets('72221428')])
  assert.ok(m1.some((m) => m.type === 'moneyline'))
  assert.ok(m2.some((m) => m.type === 'result_1x2'))
  assert.equal(urls.filter((u) => u.includes('/v3/odds/multi')).length, 1, 'coalesced into one multi request')

  // Fresh provider resolves selections cold-start in one call
  const cold = new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher)
  const resolved = await cold.resolveSelections(['73697026|ml|home', '73697026|prop:Tyrese Maxey:Points:24.5|over'])
  assert.equal(resolved.get('73697026|ml|home')?.selection.price.decimal, 1.84)
  assert.equal(resolved.get('73697026|prop:Tyrese Maxey:Points:24.5|over')?.selection.name, '25+')

  // Repeated searchEvents within the cache TTL hits the in-memory cache (no second HTTP fetch)
  const beforeCalls = urls.length
  await p.searchEvents({ sport: 'basketball', status: 'pre_match', limit: 5 })
  const afterFirst = urls.length
  assert.ok(afterFirst > beforeCalls)
  await p.searchEvents({ sport: 'basketball', status: 'pre_match', limit: 5 })
  assert.equal(urls.length, afterFirst, 'second searchEvents call hits cache')
})

test('stale pending events from hours ago are treated as finished rather than stuck LIVE', () => {
  const stale = toCanonicalEvent({
    id: 71492556,
    home: 'Los Angeles Rams',
    away: 'Green Bay Packers',
    date: new Date(Date.now() - 12 * 3600_000).toISOString(),
    status: 'pending',
    sport: { name: 'American Football', slug: 'american-football' },
    league: { name: 'USA - NFL', slug: 'usa-nfl' },
  })
  assert.equal(stale.status, 'finished')
})

test('config auto-selects odds-api-io when ODDS_API_KEY is set and reports missing key when forced', () => {
  const saved = {
    prov: process.env.BET365_ODDS_PROVIDER,
    k1: process.env.ODDS_API_KEY,
    k2: process.env.ODDS_API_IO_KEY,
    k3: process.env.UPDATED_ODDS_KEY,
  }
  try {
    delete process.env.BET365_ODDS_PROVIDER
    delete process.env.ODDS_API_IO_KEY
    delete process.env.UPDATED_ODDS_KEY
    process.env.ODDS_API_KEY = 'demo-key'
    setProviders(null)
    assert.equal(config.oddsProvider, 'odds-api-io')
    assert.ok(getProviders().odds instanceof OddsApiIoOdds)

    process.env.BET365_ODDS_PROVIDER = 'odds-api-io'
    delete process.env.ODDS_API_KEY
    setProviders(null)
    assert.ok(configProblems().some((p) => p.includes('ODDS_API_KEY')))
  } finally {
    for (const [k, v] of [
      ['BET365_ODDS_PROVIDER', saved.prov],
      ['ODDS_API_KEY', saved.k1],
      ['ODDS_API_IO_KEY', saved.k2],
      ['UPDATED_ODDS_KEY', saved.k3],
    ] as const) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    setProviders(null)
  }
})

test('OddsApiIoOdds: playerPropsAvailable is true when props exist, game-wide get_player_props works without player, and live scores rank major leagues first', async () => {
  const noPropsEvent = {
    id: 79999999,
    home: 'Boston Celtics',
    away: 'New York Knicks',
    date: future,
    status: 'pending',
    sport: { name: 'Basketball', slug: 'basketball' },
    league: { name: 'USA - NBA', slug: 'usa-nba' },
    bookmakers: { 'bet365 NJ': [{ name: 'ML', odds: [{ home: '1.70', away: '2.20' }] }] },
  }
  const minorLive = {
    id: 90000001,
    home: 'Soweto Super United',
    away: 'Free Agents',
    date: new Date(Date.now() - 60 * 60_000).toISOString(),
    status: 'live',
    sport: { name: 'Football', slug: 'football' },
    league: { name: 'South Africa - 2nd Division', slug: 'south-africa-2nd-division' },
    scores: { home: 0, away: 0 },
  }
  const majorLive = {
    id: 90000002,
    home: 'Los Angeles Lakers',
    away: 'Denver Nuggets',
    date: new Date(Date.now() - 15 * 60_000).toISOString(),
    status: 'live',
    sport: { name: 'Basketball', slug: 'basketball' },
    league: { name: 'USA - NBA', slug: 'usa-nba' },
    scores: { home: 42, away: 45 },
  }
  const fetcher: typeof fetch = async (input) => {
    const u = String(input)
    if (u.includes('/v3/odds/multi')) return Response.json([nbaEvent, noPropsEvent])
    if (u.includes('eventId=73697026')) return Response.json(nbaEvent)
    if (u.includes('eventId=79999999')) return Response.json(noPropsEvent)
    if (u.includes('status=live')) return Response.json([minorLive, majorLive])
    if (u.includes('/v3/events')) return Response.json([nbaEvent, noPropsEvent])
    return new Response('not found', { status: 404 })
  }

  reset()
  const liveOdds = new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher)
  install({ odds: liveOdds })
  const c = await connect()

  // 1. get_event_markets accurately reports playerPropsAvailable on OddsApiIoOdds
  const withProps = await call(c, 'get_event_markets', { team: '76ers' })
  assert.equal(withProps.structuredContent!.playerPropsAvailable, true)
  assert.equal(withProps._meta?.['com.bet365/priceHistory'], false)
  const withoutProps = await call(c, 'get_event_markets', { eventId: '79999999' })
  assert.equal(withoutProps.structuredContent!.playerPropsAvailable, false)

  // 2. get_player_props works by eventId or team without requiring a player name
  const byEvent = await call(c, 'get_player_props', { eventId: '73697026' })
  assert.equal(byEvent.isError, undefined, byEvent.content[0].text)
  assert.equal(byEvent.structuredContent!.player, 'Miami Heat @ Philadelphia 76ers')
  assert.equal(byEvent.structuredContent!.markets.length, 3)
  assert.match(byEvent.content[0].text, /Tyrese Maxey Points/)
  assert.match(byEvent.content[0].text, /Joel Embiid Rebounds/)

  const byTeamStat = await call(c, 'get_player_props', { team: '76ers', stat: 'rebounds' })
  assert.equal(byTeamStat.structuredContent!.markets.length, 1)
  assert.equal(byTeamStat.structuredContent!.markets[0].player.name, 'Joel Embiid')

  // 3. Unfiltered get_live_scores ranks major pro leagues and NCAA ahead of minor divisions
  const scores = await call(c, 'get_live_scores', {})
  assert.equal(scores.structuredContent!.events[0].id, '90000002', 'NBA ranks ahead of South Africa 2nd Division')
  assert.equal(scores.structuredContent!.events[1].id, '90000001')

  // 4. statMatches maps common abbreviations like "touchdown" -> "Anytime TD"
  const tdEvent = {
    ...noPropsEvent,
    id: 78888888,
    bookmakers: {
      'bet365 NJ': [
        { name: 'ML', odds: [{ home: '1.70', away: '2.20' }] },
        {
          name: 'Player Props',
          odds: [
            { label: 'Adam Backup (Anytime TD)', hdp: 0.5, over: '15.00' },
            { label: 'Star RB (Anytime TD)', hdp: 0.5, over: '1.85' },
          ],
        },
      ],
    },
  }
  const tdFetcher: typeof fetch = async (input) => {
    const u = String(input)
    if (u.includes('eventId=78888888')) return Response.json(tdEvent)
    return Response.json([tdEvent])
  }
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', tdFetcher) })
  const tdProps = await call(await connect(), 'get_player_props', { eventId: '78888888', stat: 'touchdown' })
  assert.equal(tdProps.structuredContent!.markets.length, 2, 'touchdown matches Anytime TD')
  assert.equal(tdProps.structuredContent!.markets[0].player.name, 'Star RB', 'shorter-priced starter ranks ahead of alphabetical backup')
  reset()
})

// ── Broncos @ Steelers (Nov 27, 2026): 78 alternate spreads and 81 alternate totals ─────────────
// Shaped on the real Odds-API.io v3 payload for event 71516060: one undifferentiated ladder per
// market, the main line not flagged, and a whole-number Total 37 at 1.84 / 1.81 (9.6% margin) that
// is closer to even money than the real main line, 36.5 at 1.83 / 2.00 (4.6%).
const logistic = (x: number) => 1 / (1 + Math.exp(-x))
// Alternates at about 8% margin, as bet365 prices them (the main lines here are 4.6-5.0%).
const dec = (p: number, margin: number) => Math.max(1.01, Math.round((1 / (p * (1 + margin))) * 100) / 100).toFixed(2)
const nflSpreads = Array.from({ length: 78 }, (_, i) => {
  const hdp = 24.5 - i * 0.5
  if (hdp === 4.5) return { hdp, home: '1.93', away: '1.88' }
  const p = logistic((hdp - 4.5) / 4)
  return { hdp, home: dec(p, 0.08), away: dec(1 - p, 0.08) }
})
const nflTotals = Array.from({ length: 81 }, (_, i) => {
  const hdp = 16.5 + i * 0.5
  if (hdp === 36.5) return { hdp, over: '1.83', under: '2.00' }
  if (hdp === 37) return { hdp, over: '1.84', under: '1.81' }
  const p = logistic((36.8 - hdp) / 5)
  return { hdp, over: dec(p, 0.08), under: dec(1 - p, 0.08) }
})
const nflEvent = {
  id: 71516060,
  home: 'Pittsburgh Steelers',
  away: 'Denver Broncos',
  date: future,
  status: 'pending',
  sport: { name: 'American Football', slug: 'american-football' },
  league: { name: 'USA - NFL', slug: 'usa-nfl' },
  bookmakers: {
    'bet365 NJ': [
      { name: 'ML', updatedAt: '2026-11-27T09:19:38.389Z', odds: [{ home: '2.90', away: '1.42' }] },
      { name: 'Spread', updatedAt: '2026-11-27T14:56:05.702Z', odds: nflSpreads },
      { name: 'Totals', updatedAt: '2026-11-27T10:28:50.688Z', odds: nflTotals },
      {
        name: 'Player Props',
        updatedAt: '2026-11-27T16:50:19.417Z',
        odds: [
          { label: 'Bo Nix (Passing Yards)', hdp: 201.5, over: '1.86', under: '1.86' },
          { label: 'Bo Nix (Rushing Yards)', hdp: 10.5, over: '1.90', under: '1.83' },
          { label: 'Bo Nix (Passing + Rushing Yards)', hdp: 223.5, over: '1.86', under: '1.86' },
        ],
      },
    ],
  },
}
const nflFetcher: typeof fetch = async (input) => (String(input).includes('/v3/odds') ? Response.json(nflEvent) : Response.json([nflEvent]))

test('the main line is the lowest-margin line near even money, not the line whose prices are closest together', () => {
  const mkts = buildOddsApiMarkets(nflEvent, nflEvent.bookmakers['bet365 NJ'])
  const mainTotal = mkts.filter((m) => m.type === 'total' && m.isMainLine)
  assert.equal(mainTotal.length, 1)
  assert.equal(mainTotal[0].line, 36.5, 'Total 37 at 1.84 / 1.81 (9.6% margin) is an alternate, not the main line')
  assert.deepEqual(mainTotal[0].selections.map((s) => s.price.decimal), [1.83, 2])
  const mainSpread = mkts.filter((m) => m.type === 'spread' && m.isMainLine)
  assert.equal(mainSpread.length, 1)
  assert.equal(mainSpread[0].line, 4.5)
  assert.deepEqual(mainSpread[0].selections.map((s) => [s.name, s.price.decimal]), [['Steelers +4.5', 1.93], ['Broncos -4.5', 1.88]])
  assert.equal(mkts.filter((m) => m.type === 'spread').length, 78)
  assert.equal(mkts.filter((m) => m.type === 'total').length, 81)

  const pick = (rows: (number | null)[][]) => pickMainLine(rows, (c) => [c[0], c[1]])
  // Overrounds within 0.5% tie (1.0482 v 1.0526), and then the better balanced line wins...
  assert.deepEqual(pick([[1.85, 1.97], [1.9, 1.9]]), [1.9, 1.9])
  // ...but a clearly lower margin wins over balance (1.0434 v 1.0526).
  assert.deepEqual(pick([[1.8, 2.05], [1.9, 1.9]]), [1.8, 2.05])
  // The same answer whichever way round the prices come, right at the 57.5% edge.
  assert.deepEqual(pick([[1.7, 2.3], [1.95, 1.8]]), [1.7, 2.3])
  assert.deepEqual(pick([[2.3, 1.7], [1.8, 1.95]]), [2.3, 1.7])
  // A stale or crossed pair priced under 100% is never the main line while a real one exists...
  assert.deepEqual(pick([[2.1, 2.1], [1.91, 1.91]]), [1.91, 1.91])
  // ...but exactly 100% is priced, though 1/1.08 + 1/13.5 is 0.9999999999999999 in floating point.
  assert.deepEqual(pick([[1.08, 13.5], [1.02, 25]]), [1.08, 13.5])
  // With every row under 100%, the best balanced of them.
  assert.deepEqual(pick([[2.2, 2.0], [2.1, 2.1]]), [2.1, 2.1])
  assert.deepEqual(pick([[2, 2.4], [2.1, 2.1]]), [2.1, 2.1], 'not the lowest overround of rows that are all under 100%')
  // With nothing near even, the best balanced line; with nothing priced, none.
  assert.deepEqual(pick([[1.2, 4.5], [1.4, 2.9]]), [1.4, 2.9])
  assert.equal(pick([[null, 1.9]]), null)
})

test('markets carry when the odds service last saw them change, and get_event_markets says so', async () => {
  const mkts = buildOddsApiMarkets(nflEvent, nflEvent.bookmakers['bet365 NJ'])
  assert.equal(mkts.find((m) => m.type === 'moneyline')!.updatedAt, '2026-11-27T09:19:38.389Z')
  assert.equal(mkts.find((m) => m.type === 'total')!.updatedAt, '2026-11-27T10:28:50.688Z')
  assert.equal(buildOddsApiMarkets(nbaEvent, nbaEvent.bookmakers['bet365 NJ'])[0].updatedAt, undefined, 'absent upstream, absent here')

  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', nflFetcher) })
  const r = await call(await connect(), 'get_event_markets', { eventId: '71516060' })
  assert.equal(r.isError, undefined, r.content[0].text)
  assert.match(r.content[0].text, /Total Points: Over 36\.5 1\.83 .*Under 36\.5 2\.00/)
  assert.match(r.content[0].text, /Odds last changed upstream: Money Line 2026-11-27 09:19 UTC, Spread 2026-11-27 14:56 UTC, Total Points 2026-11-27 10:28 UTC\./)
  // Sent once per kind of market, not repeated on every line of every ladder.
  assert.deepEqual(r.structuredContent!.oddsUpdatedAt, [
    { market: 'Money Line', at: '2026-11-27T09:19:38.389Z' },
    { market: 'Spread', at: '2026-11-27T14:56:05.702Z' },
    { market: 'Total Points', at: '2026-11-27T10:28:50.688Z' },
  ])
  assert.ok(r.structuredContent!.markets.every((m: { updatedAt?: string }) => m.updatedAt === undefined))
  reset()
})

test('combined player props pass through as bet365 prices them, not as the sum of the single-stat lines', () => {
  const props = buildOddsApiMarkets(nflEvent, nflEvent.bookmakers['bet365 NJ']).filter((m) => m.type === 'player_prop')
  const line = (stat: string) => props.find((m) => m.stat === stat)!
  assert.equal(line('Passing Yards').line, 201.5)
  assert.equal(line('Rushing Yards').line, 10.5)
  const combined = line('Passing + Rushing Yards')
  assert.equal(combined.player?.name, 'Bo Nix')
  assert.equal(combined.line, 223.5, 'its own line upstream (201.5 + 10.5 = 212 is not how bet365 sets it)')
  assert.deepEqual(combined.selections.map((s) => [s.name, s.price.decimal]), [['Over 223.5', 1.86], ['Under 223.5', 1.86]])
})

test('get_event_markets with includeAlternates fits an NFL game with 150+ alternate lines on every host instead of RESULT_TOO_LARGE', async () => {
  reset()
  for (const p of Object.values(PLATFORMS)) {
    install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', nflFetcher) })
    await customer(`alts-${p.id}`)
    const c = await connect({ platform: p as never, token: tokenFor(`alts-${p.id}`, p.id) })
    const r = await call(c, 'get_event_markets', { team: 'Broncos', includeAlternates: true })
    assert.equal(r.isError, undefined, `${p.id}: ${r.content[0].text}`)
    assert.ok(JSON.stringify(r).length < p.limits.maxResultChars, `${p.id}: ${JSON.stringify(r).length} characters`)
    const markets = r.structuredContent!.markets as { type: string; line?: number; isMainLine?: boolean }[]
    const spreads = markets.filter((m) => m.type === 'spread')
    const totals = markets.filter((m) => m.type === 'total')
    assert.equal(spreads.find((m) => m.isMainLine)?.line, 4.5)
    assert.equal(totals.find((m) => m.isMainLine)?.line, 36.5)
    // The lines nearest the main line are kept (both sides of it), the extremes left out and counted.
    assert.ok(spreads.length > 10 && spreads.length < 78, `${p.id}: ${spreads.length} spreads`)
    assert.ok(spreads.some((m) => m.line === 3) && spreads.some((m) => m.line === 7))
    assert.ok(totals.some((m) => m.line === 34.5) && totals.some((m) => m.line === 40.5))
    assert.ok(!spreads.some((m) => m.line === 24.5) && !totals.some((m) => m.line === 16.5))
    assert.equal(r.structuredContent!.alternatesOmitted, 78 + 81 - spreads.length - totals.length)
    assert.match(r.content[0].text, /alternate lines further from the main lines are left out\. For more of the spread or total ladder, call get_alternate_lines/)
    // The text leads with the main lines, then the alternates nearest them.
    const text = r.content[0].text.split('\n')
    assert.match(text[1], /^Money Line:/)
    assert.match(text[2], /^Spread: Steelers \+4\.5 /)
    assert.match(text[3], /^Total Points: Over 36\.5 /)
    assert.match(text[4], /^(Spread|Total Points) \(alternate\):/)

    // The card's Alt Lines ladder still gets every line where it fits.
    const alts = await call(c, 'get_alternate_lines', { eventId: '71516060', type: 'total' })
    assert.equal(alts.isError, undefined, alts.content[0].text)
    assert.equal(alts.structuredContent!.markets.length, 81, p.id)
  }
  reset()
})

test('windowAlternates keeps each ladder centred on its main line and leaves other markets alone', () => {
  const mkts = buildOddsApiMarkets(nflEvent, nflEvent.bookmakers['bet365 NJ'])
  const { markets, omitted, distance } = windowAlternates(mkts, 2)
  assert.deepEqual(markets.filter((m) => m.type === 'spread').map((m) => m.line), [3.5, 4, 4.5, 5, 5.5])
  assert.deepEqual(markets.filter((m) => m.type === 'total').map((m) => m.line), [35.5, 36, 36.5, 37, 37.5])
  assert.equal(markets.filter((m) => m.type === 'player_prop').length, 3)
  assert.ok(markets.some((m) => m.type === 'moneyline'))
  assert.equal(omitted, 78 + 81 - 10)
  assert.equal(distance.get('71516060:total:37'), 1)
  assert.equal(distance.get('71516060:total:36.5'), undefined)
  assert.equal(windowAlternates(mkts, 0).markets.filter((m) => m.type === 'total').length, 1)
})

test('freshness is one entry per kind of market, read as UTC, however many props carry it', async () => {
  const at = (type: string, name: string, updatedAt: string) => ({ type, name, updatedAt }) as never
  assert.equal(freshnessLine([at('total', 'Total Points', '2026-11-27T12:28:50+02:00')]), '\nOdds last changed upstream: Total Points 2026-11-27 10:28 UTC.')
  assert.equal(
    freshnessLine([at('player_prop', 'Bo Nix Passing Yards', '2026-11-27T16:00:00Z'), at('player_prop', 'Bo Nix Rushing Yards', '2026-11-27T16:50:00Z'), at('team_total', 'Broncos Team Total', '2026-11-27T15:00:00Z')]),
    '\nOdds last changed upstream: Player Props 2026-11-27 16:50 UTC, Team Totals 2026-11-27 15:00 UTC.',
  )
  assert.equal(freshnessLine([at('total', 'Total Points', 'not a time')]), '')

  // 80 prop markets with a timestamp still give one short line on a 100,000-character host, and
  // add nothing to each market: the time is sent once (oddsUpdatedAt), not on every line.
  const manyProps = {
    ...nflEvent,
    id: 71516061,
    bookmakers: { 'bet365 NJ': [{ name: 'Player Props', updatedAt: '2026-11-27T16:50:19.417Z', odds: Array.from({ length: 80 }, (_, i) => ({ label: `Player ${i} (Receiving Yards)`, hdp: 30.5 + i, over: '1.87', under: '1.87' })) }] },
  }
  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', async (input) => (String(input).includes('/v3/odds') ? Response.json(manyProps) : Response.json([manyProps]))) })
  await customer('fresh-props')
  const r = await call(await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('fresh-props', 'chatgpt') }), 'get_event_markets', { eventId: '71516061', marketTypes: ['player_prop'] })
  assert.equal(r.isError, undefined, r.content[0].text)
  assert.match(r.content[0].text, /\nOdds last changed upstream: Player Props 2026-11-27 16:50 UTC\.\n/)
  assert.deepEqual(r.structuredContent!.oddsUpdatedAt, [{ market: 'Player Props', at: '2026-11-27T16:50:19.417Z' }])
  assert.equal(r.structuredContent!.markets.length, 80)
  assert.ok(r.structuredContent!.markets.every((m: { updatedAt?: string }) => m.updatedAt === undefined))
  reset()
})

test('teams sharing a short name get team totals named in full, and no main line is ever windowed out', () => {
  const tigers = {
    ...nflEvent,
    id: 71516062,
    home: 'LSU Tigers',
    away: 'Auburn Tigers',
    league: { name: 'USA - NCAA', slug: 'usa-ncaa' },
    bookmakers: {
      'bet365 NJ': [
        { name: 'Team Total Home', odds: [24.5, 25.5, 26.5, 27.5, 28.5].map((hdp) => ({ hdp, over: hdp === 26.5 ? '1.90' : hdp < 26.5 ? '1.60' : '2.30', under: hdp === 26.5 ? '1.90' : hdp < 26.5 ? '2.30' : '1.60' })) },
        { name: 'Team Total Away', odds: [20.5, 21.5, 22.5].map((hdp) => ({ hdp, over: hdp === 21.5 ? '1.90' : hdp < 21.5 ? '1.60' : '2.30', under: hdp === 21.5 ? '1.90' : hdp < 21.5 ? '2.30' : '1.60' })) },
      ],
    },
  }
  const tts = buildOddsApiMarkets(tigers, tigers.bookmakers['bet365 NJ']).filter((m) => m.type === 'team_total')
  assert.deepEqual([...new Set(tts.map((m) => m.name))].sort(), ['Auburn Tigers Team Total', 'LSU Tigers Team Total'])
  // Even if two ladders do share a name (another provider), each keeps its main line.
  const merged = tts.map((m) => ({ ...m, name: 'Tigers Team Total' }))
  const kept = windowAlternates(merged, 0).markets
  assert.deepEqual(kept.map((m) => m.line).sort((a, b) => a! - b!), [21.5, 26.5])
  assert.ok(kept.every((m) => m.isMainLine))
})

test('windowing alternates never makes player props look available', async () => {
  // A provider that infers props from the event's market count (no hasPlayerProps): 100 markets
  // listed, 160 fetched with alternates, 67 after windowing. 100 > 67 must not read as props.
  class CountOnly extends OddsApiIoOdds {
    hasPlayerProps = undefined as never
    async getEvent(id: string) {
      const e = await super.getEvent(id)
      return e && { ...e, marketCount: 100 }
    }
  }
  const noProps = { ...nflEvent, bookmakers: { 'bet365 NJ': nflEvent.bookmakers['bet365 NJ'].filter((m) => m.name !== 'Player Props') } }
  reset()
  install({ odds: new CountOnly('test-key', 'bet365 NJ', async (input) => (String(input).includes('/v3/odds') ? Response.json(noProps) : Response.json([noProps]))) })
  await customer('count-only')
  const r = await call(await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('count-only', 'chatgpt') }), 'get_event_markets', { eventId: '71516060', includeAlternates: true })
  assert.equal(r.isError, undefined, r.content[0].text)
  assert.ok(r.structuredContent!.alternatesOmitted > 0)
  assert.equal(r.structuredContent!.playerPropsAvailable, false)
  reset()
})

test('get_alternate_lines sends a whole 101-line ladder where it fits, and says what it left out where it does not', async () => {
  const ladder = (id: number, n: number) => ({
    ...nflEvent,
    id,
    bookmakers: {
      'bet365 NJ': [
        {
          name: 'Totals',
          updatedAt: '2026-11-27T12:28:50+02:00',
          odds: Array.from({ length: n }, (_, i) => {
            const hdp = 11.5 + i * 0.5
            if (hdp === 36.5) return { hdp, over: '1.83', under: '2.00' }
            const p = logistic((36.8 - hdp) / 5)
            return { hdp, over: dec(p, 0.08), under: dec(1 - p, 0.08) }
          }),
        },
      ],
    },
  })
  const events = new Map([71516063, 71516064].map((id, i) => [String(id), ladder(id, i ? 160 : 101)]))
  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', async (input) => {
    const id = /eventId=(\d+)/.exec(String(input))?.[1]
    return id ? Response.json(events.get(id)) : Response.json([...events.values()])
  }) })
  await customer('ladders')
  const c = await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('ladders', 'chatgpt') })
  const whole = await call(c, 'get_alternate_lines', { eventId: '71516063', type: 'total' })
  assert.equal(whole.isError, undefined, whole.content[0].text)
  assert.equal(whole.structuredContent!.markets.length, 101)
  assert.equal(whole.structuredContent!.alternatesOmitted, undefined)
  // Its freshness, sent once and read as UTC.
  assert.deepEqual(whole.structuredContent!.oddsUpdatedAt, [{ market: 'Total Points', at: '2026-11-27T10:28:50.000Z' }])
  assert.match(whole.content[0].text, /\nOdds last changed upstream: Total Points 2026-11-27 10:28 UTC\.$/)

  const cut = await call(c, 'get_alternate_lines', { eventId: '71516064', type: 'total' })
  assert.equal(cut.isError, undefined, cut.content[0].text)
  assert.ok(JSON.stringify(cut).length < PLATFORMS.chatgpt.limits.maxResultChars)
  const kept = cut.structuredContent!.markets as { line: number; isMainLine?: boolean }[]
  assert.ok(kept.length >= 81, `${kept.length} lines kept`)
  assert.equal(kept.length + cut.structuredContent!.alternatesOmitted, 160)
  assert.ok(kept.some((m) => m.isMainLine && m.line === 36.5))
  assert.match(cut.content[0].text, /lines furthest from the main line are left out to fit this assistant's limit\.\nOdds last changed upstream: Total Points 2026-11-27 10:28 UTC\.$/)
  // The widest window that fits: one more line either side would not.
  assert.ok(JSON.stringify(cut.structuredContent).length + cut.content[0].text.length + 2 * 1000 > PLATFORMS.chatgpt.limits.maxResultChars, 'within two lines of the limit')
  reset()
})

test('get_event_markets lists fewer markets in its text rather than fail when 100 player props fill the result', async () => {
  // ~98.5k of structuredContent alone on 100k hosts: 20 text lines (or even 4) would trip
  // RESULT_TOO_LARGE, so text trims below 4 lines while keeping all 100 structured props + freshness.
  const props = {
    ...nflEvent,
    id: 71516065,
    bookmakers: { 'bet365 NJ': [{ name: 'Player Props', updatedAt: '2026-11-27T16:50:19.417Z', odds: Array.from({ length: 100 }, (_, i) => ({ label: `Receiver ${String(i).padStart(2, '0')} (Receiving Yards)`, hdp: 30.5 + i, over: '1.87', under: '1.87' })) }] },
  }
  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', async (input) => (String(input).includes('/v3/odds') ? Response.json(props) : Response.json([props]))) })
  for (const p of [PLATFORMS.chatgpt, PLATFORMS.grok, PLATFORMS.gemini]) {
    await customer(`props100-${p.id}`)
    const r = await call(await connect({ platform: p, token: tokenFor(`props100-${p.id}`, p.id) }), 'get_event_markets', { eventId: '71516065', marketTypes: ['player_prop'] })
    assert.equal(r.isError, undefined, `${p.id}: ${r.content[0].text}`)
    assert.equal(r.structuredContent!.markets.length, 100)
    assert.ok(JSON.stringify(r).length < p.limits.maxResultChars)
    // Trimmed below the old 4-line floor so all 100 structured props + freshness still fit.
    assert.match(r.content[0].text, /…and (9[7-9]|100) more markets\. Ask for specific marketTypes/)
    assert.match(r.content[0].text, /Odds last changed upstream: Player Props 2026-11-27 16:50 UTC\./)
  }
  reset()
})

test('get_event_markets caps oversized player_prop slates by headline likelihood instead of RESULT_TOO_LARGE', async () => {
  const manyProps = {
    ...nflEvent,
    id: 71516066,
    bookmakers: {
      'bet365 NJ': [
        {
          name: 'Player Props',
          updatedAt: '2026-11-27T16:50:19.417Z',
          odds: Array.from({ length: 180 }, (_, i) => ({
            label: i === 179 ? 'No Touchdown Scorer' : `Player ${String(i).padStart(3, '0')} (Receiving Yards)`,
            hdp: 20.5 + i,
            over: i === 0 ? '1.35' : '1.90',
            under: '1.90',
          })),
        },
      ],
    },
  }
  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', async (input) => (String(input).includes('/v3/odds') ? Response.json(manyProps) : Response.json([manyProps]))) })
  for (const p of [PLATFORMS.chatgpt, PLATFORMS.grok, PLATFORMS.gemini]) {
    await customer(`props180-${p.id}`)
    const r = await call(await connect({ platform: p, token: tokenFor(`props180-${p.id}`, p.id) }), 'get_event_markets', { eventId: '71516066', marketTypes: ['player_prop'] })
    assert.equal(r.isError, undefined, `${p.id}: ${r.content[0].text}`)
    assert.ok(JSON.stringify(r).length < p.limits.maxResultChars, `${p.id}: ${JSON.stringify(r).length}`)
    assert.ok(r.structuredContent!.markets.length > 50 && r.structuredContent!.markets.length < 180, `${p.id}: ${r.structuredContent!.markets.length}`)
    assert.equal(r.structuredContent!.markets[0].player?.name, 'Player 000', 'headline shortest-price player leads')
  }
  reset()
})

test('OddsApiIoOdds hydrates live in-play markets via /v3/odds/updated, preserves live score/clock, and holds paused markets briefly as suspended', async () => {
  const startedAt = new Date(Date.now() - 25 * 60_000).toISOString()
  const liveEventRow = {
    id: 71516060,
    home: 'Pittsburgh Steelers',
    away: 'Denver Broncos',
    date: startedAt,
    status: 'live',
    sport: { name: 'American Football', slug: 'american-football' },
    league: { name: 'USA - NFL', slug: 'usa-nfl' },
    scores: { home: 3, away: 7 },
    clock: { minute: 14, period: 1, running: false, statusDetail: '1st quarter' },
  }
  const emptyOddsRow = {
    id: 71516060,
    home: 'Pittsburgh Steelers',
    away: 'Denver Broncos',
    date: startedAt,
    status: 'live',
    sport: { name: 'American Football', slug: 'american-football' },
    league: { name: 'USA - NFL', slug: 'usa-nfl' },
    bookmakers: {},
  }
  let tick = 1
  const fetcher: typeof fetch = async (input) => {
    const u = String(input)
    if (u.includes('/v3/events/71516060')) return Response.json(liveEventRow)
    if (u.includes('/v3/events?')) return Response.json([liveEventRow])
    if (u.includes('/v3/odds/updated')) {
      const mkts =
        tick === 1
          ? [
              { name: 'ML', updatedAt: new Date().toISOString(), odds: [{ home: '2.85', away: '1.41' }] },
              { name: 'Spread', updatedAt: new Date().toISOString(), odds: [{ hdp: 3.5, home: '1.87', away: '1.87' }] },
              { name: 'Totals', updatedAt: new Date().toISOString(), odds: [{ hdp: 30.5, over: '1.91', under: '1.83' }] },
            ]
          : [
              // Tick 2: ML paused between plays, Totals still actively updating
              { name: 'Totals', updatedAt: new Date().toISOString(), odds: [{ hdp: 31.5, over: '1.88', under: '1.86' }] },
            ]
      return Response.json([{ ...emptyOddsRow, bookmakers: { 'bet365 NJ': mkts } }])
    }
    if (u.includes('/v3/odds')) return Response.json(emptyOddsRow)
    return new Response('not found', { status: 404 })
  }

  reset()
  const p = new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher)
  assert.equal(p.capabilities.inPlayPrices, true)
  install({ odds: p })
  const c = await connect()

  const r1 = await call(c, 'get_event_markets', { team: 'Broncos' })
  assert.equal(r1.isError, undefined, r1.content[0].text)
  assert.deepEqual(r1.structuredContent!.event.inPlay, { score: { home: 3, away: 7 }, period: 'Q1' })
  assert.equal(r1.structuredContent!.inPlayPrices, true)
  const mkts1 = r1.structuredContent!.markets as any[]
  assert.deepEqual(mkts1.map((m) => [m.type, m.status, m.inPlay]), [
    ['moneyline', 'open', true],
    ['spread', 'open', true],
    ['total', 'open', true],
  ])

  // Score and clock survive direct getEvent lookup after /v3/odds ran
  const ev = await p.getEvent('71516060')
  assert.deepEqual(ev?.inPlay, { score: { home: 3, away: 7 }, period: 'Q1' })

  // Tick 2 on the SAME warm instance after TTL expiry: must NOT freeze stale Tick 1 lines!
  // Totals updates from 30.5 -> 31.5, ML & Spread drop into suspended hold cleanly,
  // and on Tick 3 ML & Spread come back open with updated live prices.
  tick = 2
  ;(p as any).oddsCache.clear()
  ;(p as any).cache.clear()
  const mkts2 = await p.getMarkets('71516060')
  const byType = Object.fromEntries(mkts2.map((m) => [m.type, m]))
  assert.equal(byType.total.status, 'open')
  assert.equal(byType.total.line, 31.5)
  assert.equal(byType.moneyline.status, 'suspended')
  assert.equal(byType.spread.status, 'suspended')

  // Also verify cold instance sharing the same store reads the updated snapshot.
  const p2 = new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher)
  const mkts2Cold = await p2.getMarkets('71516060')
  assert.equal(mkts2Cold.find((m) => m.type === 'total')?.line, 31.5)

  // Soccer live clock + rest_of_match handicap label
  const liveSoccer = toCanonicalEvent({
    id: 72221428,
    home: 'Nottingham Forest',
    away: 'Chelsea FC',
    date: startedAt,
    status: 'live',
    sport: { name: 'Football', slug: 'football' },
    league: { name: 'England - Premier League', slug: 'england-premier-league' },
    scores: { home: 1, away: 1 },
    clock: { minute: 62, period: 2, running: true, statusDetail: '2nd half' },
  })
  assert.deepEqual(liveSoccer.inPlay, { score: { home: 1, away: 1 }, period: '2H', clock: "62'" })
  const soccerMkts = buildOddsApiMarkets(
    {
      id: 72221428,
      home: 'Nottingham Forest',
      away: 'Chelsea FC',
      date: startedAt,
      status: 'live',
      sport: { name: 'Football', slug: 'football' },
      league: { name: 'England - Premier League', slug: 'england-premier-league' },
    },
    [{ name: 'Spread', basis: 'rest_of_match', odds: [{ hdp: 0, home: '2.00', away: '1.85' }] }],
  )
  assert.equal(soccerMkts[0].name, 'Handicap (Rest of Match)')
  assert.equal(soccerMkts[0].status, 'open')
  assert.equal(soccerMkts[0].inPlay, true)
  reset()
})

test('live in-play player props fall back when bet365 NJ omits them, keep bet365 main lines intact, and rank balanced starter lines first', async () => {
  const startedAt = new Date(Date.now() - 35 * 60_000).toISOString()
  const nowIso = new Date().toISOString()
  const liveEv = {
    id: 71516099,
    home: 'Pittsburgh Steelers',
    away: 'Denver Broncos',
    date: startedAt,
    status: 'live',
    sport: { name: 'American Football', slug: 'american-football' },
    league: { name: 'USA - NFL', slug: 'usa-nfl' },
    scores: { home: 7, away: 10 },
    clock: { minute: 6, period: 2, running: true, statusDetail: '2nd quarter' },
  }
  let fallbackCalls = 0
  const fetcher: typeof fetch = async (input) => {
    const u = String(input)
    if (u.includes('/v3/events/71516099')) return Response.json(liveEv)
    if (u.includes('/v3/events?')) return Response.json([liveEv])
    if (u.includes('/v3/odds/updated')) {
      return Response.json([
        {
          ...liveEv,
          bookmakers: {
            'bet365 NJ': [
              { name: 'ML', updatedAt: nowIso, odds: [{ home: '2.60', away: '1.52' }] },
              { name: 'Totals', updatedAt: nowIso, odds: [{ hdp: 34.5, over: '1.90', under: '1.85' }] },
            ],
          },
        },
      ])
    }
    if (u.includes('/v3/odds') && u.includes('bookmakers=Kalshi')) {
      fallbackCalls++
      return Response.json({
        ...liveEv,
        bookmakers: {
          Kalshi: [
            // Must be ignored — main lines stay 100% bet365 NJ
            { name: 'ML', updatedAt: nowIso, odds: [{ home: '3.50', away: '1.25' }] },
            {
              name: 'Player Props',
              updatedAt: nowIso,
              odds: [
                { label: 'Adam Backup (Anytime TD)', hdp: 0.5, over: '25.00', under: '1.03' },
                { label: 'Bo Nix (TD Passes)', hdp: 3.5, over: '50.00', under: '1.01' },
                { label: 'Bo Nix (Passing Yards)', hdp: 174.5, over: '1.32', under: '4.00' },
                { label: 'Bo Nix (Passing Yards)', hdp: 224.5, over: '1.95', under: '1.92' },
                { label: 'Bo Nix (Passing Yards)', hdp: 274.5, over: '5.50', under: '1.15' },
                { label: 'Courtland Sutton (Receiving Yards)', hdp: 24.5, over: '1.98', under: '1.94' },
              ],
            },
          ],
        },
      })
    }
    if (u.includes('/v3/odds')) return Response.json({ ...liveEv, bookmakers: {} })
    return new Response('not found', { status: 404 })
  }

  reset()
  install({ odds: new OddsApiIoOdds('test-key', 'bet365 NJ', fetcher, 'bet365 NJ', 'Kalshi') })
  const c = await connect()

  // 1. Event card has bet365 NJ main lines (2.60/1.52, NOT Kalshi 3.50/1.25) AND playerPropsAvailable: true
  const evRes = await call(c, 'get_event_markets', { team: 'Broncos' })
  assert.equal(evRes.isError, undefined, evRes.content[0].text)
  assert.equal(evRes.structuredContent!.playerPropsAvailable, true)
  const ml = (evRes.structuredContent!.markets as any[]).find((m) => m.type === 'moneyline')
  assert.deepEqual(ml.selections.map((s: any) => s.price.decimal), [1.52, 2.6], 'live main lines stay bet365 NJ')

  // 2. Game-wide props lead with balanced starter lines instead of 1.01/1.03 extreme Under blowouts
  const gameProps = await call(c, 'get_player_props', { team: 'Broncos' })
  assert.equal(gameProps.isError, undefined, gameProps.content[0].text)
  const gm = gameProps.structuredContent!.markets as any[]
  assert.equal(gm[0].player.name, 'Bo Nix')
  assert.equal(gm[0].line, 224.5, 'headline balanced line leads per (player, stat)')
  assert.equal(gm[1].player.name, 'Courtland Sutton')
  assert.equal(gm[1].line, 24.5)
  assert.ok(gameProps.structuredContent!.oddsUpdatedAt?.length === 1)

  // 3. Direct player search finds live players (not just pre-match) and orders their ladder ascending
  const playerProps = await call(c, 'get_player_props', { player: 'Bo Nix' })
  assert.equal(playerProps.isError, undefined, playerProps.content[0].text)
  const passLines = (playerProps.structuredContent!.markets as any[]).filter((m) => m.stat === 'Passing Yards').map((m) => m.line)
  assert.deepEqual(passLines, [174.5, 224.5, 274.5])
  assert.ok(fallbackCalls >= 1)

  // 4. Extra standalone soccer markets (Player Shots ladder with trailing "(1)", Player Cards sub-labels, Player To Assist)
  const soccerProps = buildOddsApiMarkets(
    {
      id: 72221499,
      home: 'Leeds United',
      away: 'Arsenal',
      date: future,
      status: 'pending',
      sport: { name: 'Football', slug: 'football' },
      league: { name: 'England - Premier League', slug: 'england-premier-league' },
    },
    [
      { name: 'Player Shots', updatedAt: nowIso, odds: [{ label: 'Bukayo Saka (2)', hdp: 0.5, over: '1.20' }, { label: 'Bukayo Saka (2)', hdp: 1.5, over: '1.80' }] },
      { name: 'Player Cards', updatedAt: nowIso, odds: [{ label: 'Declan Rice (1st Card)', hdp: 0.5, over: '11.00' }, { label: 'Declan Rice (Sent Off)', hdp: 0.5, over: '34.00' }] },
      { name: 'Player To Assist', updatedAt: nowIso, odds: [{ label: 'Bukayo Saka', hdp: 0.5, over: '3.25' }] },
    ],
  )
  const shots = soccerProps.find((m) => m.stat === 'Player Shots')
  assert.equal(shots?.player?.name, 'Bukayo Saka', 'strips trailing team-index suffix')
  assert.deepEqual(shots?.selections.map((s) => s.name), ['1+', '2+'])
  assert.ok(soccerProps.some((m) => m.player?.name === 'Declan Rice' && m.stat === '1st Card'))
  assert.ok(soccerProps.some((m) => m.player?.name === 'Declan Rice' && m.stat === 'Sent Off'))
  assert.ok(soccerProps.some((m) => m.player?.name === 'Bukayo Saka' && m.stat === 'Player To Assist'))
  reset()
})
