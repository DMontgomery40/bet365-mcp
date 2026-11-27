import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OddsApiIoOdds, buildOddsApiMarkets, pickMainLine, toCanonicalEvent } from '../src/providers/odds-api-io/odds'
import { windowAlternates } from '../src/tools/odds'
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

  // Ties on margin go to the better balanced line; with nothing near even, the best balanced line.
  assert.deepEqual(pickMainLine([[1.9, 1.92], [1.91, 1.91]], (c) => [c[0], c[1]]), [1.91, 1.91])
  assert.deepEqual(pickMainLine([[1.2, 4.5], [1.4, 2.9]], (c) => [c[0], c[1]]), [1.4, 2.9])
  assert.equal(pickMainLine([[null, 1.9]], (c) => [c[0], c[1]]), null)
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
    assert.match(r.content[0].text, /alternate lines further from the main lines are left out\. For a whole ladder, call get_alternate_lines/)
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
