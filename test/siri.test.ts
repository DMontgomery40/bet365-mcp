import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test, { beforeEach } from 'node:test'
import { customer, reset } from './helpers'
import { GET as getCardPng } from '../app/api/siri/card.png/route'
import { GET as getSiriOdds, POST as postSiriOdds } from '../app/api/siri/odds/route'
import { GET as getShortcut } from '../app/api/siri/shortcuts/[slug]/route'
import { isOpenPath } from '../src/http/invites'
import { defaultOddsFormat, parseSiriQuery, resolveSiriQuery } from '../src/siri/resolve'

beforeEach(() => {
  reset()
})

test('parseSiriQuery strips Siri lead-ins, detects matchups, markets, intents, and stake previews', () => {
  const m = parseSiriQuery('Hey Siri, show me the odds on Brentford vs Everton')
  assert.equal(m.intent, 'odds')
  assert.deepEqual(m.teams, ['Brentford', 'Everton'])

  const stake = parseSiriQuery('What does $25 on Broncos to win pay?')
  assert.equal(stake.stake, 25)
  assert.equal(stake.currency, 'USD')
  assert.ok(stake.cleaned.toLowerCase().includes('broncos'))

  const ukStake = parseSiriQuery('£10 on Manchester City over 2.5')
  assert.equal(ukStake.stake, 10)
  assert.equal(ukStake.currency, 'GBP')
  assert.equal(ukStake.sideHint, 'over 2.5')

  const live = parseSiriQuery('Hey Siri, show me live scores')
  assert.equal(live.intent, 'live')

  const boosts = parseSiriQuery('Check bet boosts on bet365')
  assert.equal(boosts.intent, 'boosts')

  const spread = parseSiriQuery('NFL point spread for Broncos')
  assert.deepEqual(spread.marketTypes, ['spread'])
})

test('defaultOddsFormat picks fractional for UK and american for US by default', () => {
  assert.equal(defaultOddsFormat(undefined, 'en-GB'), 'fractional')
  assert.equal(defaultOddsFormat(undefined, 'en-US'), 'american')
  assert.equal(defaultOddsFormat('decimal', 'en-US'), 'decimal')
  assert.equal(defaultOddsFormat('uk', 'en-US'), 'fractional')
})

test('resolveSiriQuery returns spoken summary without bracketed IDs, markets, and stake preview', async () => {
  const res = await resolveSiriQuery({
    query: 'Hey Siri, show me the odds on $25 on Broncos vs Raiders',
    origin: 'https://bet365-mcp.vercel.app',
  })
  assert.equal(res.ok, true)
  assert.equal(res.kind, 'event')
  assert.equal(res.event?.eventId, 'E1')
  assert.ok(res.markets.length >= 3)
  assert.doesNotMatch(res.spoken, /\[[^\]]+\]/)
  assert.ok(res.stakePreview)
  assert.equal(res.stakePreview.stakeDisplay, '$25.00')
  assert.equal(res.stakePreview.selectionName, 'Broncos')
  assert.match(res.stakePreview.note, /nothing is placed/i)
  assert.ok(res.cardImageUrl.startsWith('https://bet365-mcp.vercel.app/api/siri/card.png?'))
  assert.ok(res.cardWebUrl.startsWith('https://bet365-mcp.vercel.app/siri/card?'))
})

test('resolveSiriQuery resolves player props, live scores, and sport slates cleanly', async () => {
  const prop = await resolveSiriQuery({ query: 'Bo Nix', origin: 'https://bet365-mcp.vercel.app' })
  assert.equal(prop.ok, true)
  assert.equal(prop.kind, 'props')
  assert.equal(prop.title, 'Bo Nix')
  assert.ok(prop.markets.length > 0)

  const live = await resolveSiriQuery({ intent: 'live', origin: 'https://bet365-mcp.vercel.app' })
  assert.equal(live.ok, true)
  assert.equal(live.kind, 'events')
  assert.ok(live.events.length > 0)

  const nfl = await resolveSiriQuery({ query: 'NFL', origin: 'https://bet365-mcp.vercel.app' })
  assert.equal(nfl.ok, true)
  assert.equal(nfl.kind, 'events')
  assert.equal(nfl.events.length, 2)
})

test('resolveSiriQuery respects jurisdiction priceAccess withholding', async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-WA': { view_odds: 'no' } })
  try {
    await customer('siri-wa', 'US-WA')
    const res = await resolveSiriQuery({
      query: 'Manchester City vs Fulham',
      origin: 'https://bet365-mcp.vercel.app',
      caller: { userId: 'siri-wa', scopes: ['account:read'], clientId: 'test' },
    })
    assert.equal(res.kind, 'event')
    assert.equal(res.markets.length, 0)
    assert.ok(res.pricesWithheld)
    assert.match(res.pricesWithheld.message, /Washington/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('POST /api/siri/odds accepts raw query and fenced Apple Intelligence Use Model JSON', async () => {
  const req = new Request('https://bet365-mcp.vercel.app/api/siri/odds', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'Manchester City vs Fulham',
      ai: '```json\n{"intent":"odds","team":"Manchester City","stake":50,"currency":"GBP"}\n```',
      format: 'fractional',
    }),
  })
  const res = await postSiriOdds(req)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  assert.equal(body.format, 'fractional')
  assert.equal(body.event?.eventId, 'E3')
  assert.equal(body.stakePreview?.stakeDisplay, '£50.00')

  // Malformed LLM prose still succeeds by falling back to raw query
  const fallbackReq = new Request('https://bet365-mcp.vercel.app/api/siri/odds', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: 'Broncos vs Raiders',
      ai: 'Sure! Here are the odds you asked for.',
    }),
  })
  const fallbackRes = await postSiriOdds(fallbackReq)
  assert.equal(fallbackRes.status, 200)
  const fallbackBody = await fallbackRes.json()
  assert.equal(fallbackBody.ok, true)
  assert.equal(fallbackBody.kind, 'event')
  assert.equal(fallbackBody.event?.eventId, 'E1')
})

test('GET /api/siri/odds and GET /api/siri/card.png return live odds JSON and valid PNG image', async () => {
  const jsonRes = await getSiriOdds(new Request('https://bet365-mcp.vercel.app/api/siri/odds?q=Broncos+vs+Raiders'))
  assert.equal(jsonRes.status, 200)
  const json = await jsonRes.json()
  assert.equal(json.ok, true)
  assert.equal(json.event?.eventId, 'E1')

  const pngRes = await getCardPng(new Request('https://bet365-mcp.vercel.app/api/siri/card.png?q=Broncos+vs+Raiders&stake=25'))
  assert.equal(pngRes.status, 200)
  assert.match(pngRes.headers.get('content-type') ?? '', /image\/png/)
  const buf = Buffer.from(await pngRes.arrayBuffer())
  // PNG magic header: 89 50 4E 47 0D 0A 1A 0A
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.ok(buf.length > 5000, `expected substantial PNG image, got ${buf.length} bytes`)
})

test('Siri invite gate exceptions keep /api/siri/* and /siri/card open while gating /siri', () => {
  assert.equal(isOpenPath('/api/siri/odds'), true)
  assert.equal(isOpenPath('/api/siri/card.png'), true)
  assert.equal(isOpenPath('/api/siri/shortcuts/show-me-the-odds'), true)
  assert.equal(isOpenPath('/siri/card'), true)
  assert.equal(isOpenPath('/siri'), false)
})

test('Signed .shortcut binaries exist, have Apple AEA1 signature header, and serve via route', async () => {
  const dir = path.join(process.cwd(), 'platform-packages/siri-shortcuts')
  const cases = [
    ['show-me-the-odds', 'Show me the odds.shortcut'],
    ['ask-bet365-ai', 'Ask bet365 (Apple Intelligence).shortcut'],
    ['live-scores', 'bet365 Live Scores.shortcut'],
    ['interactive-odds', 'bet365 Interactive Odds.shortcut'],
  ] as const

  for (const [slug, filename] of cases) {
    const filePath = path.join(dir, filename)
    assert.equal(existsSync(filePath), true, `missing ${filePath}`)
    const bytes = readFileSync(filePath)
    // Apple signed shortcut archive starts with ASCII 'AEA1'
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'AEA1', `${filename} is not Apple-signed (missing AEA1 header)`)

    const res = await getShortcut(new Request(`https://bet365-mcp.vercel.app/api/siri/shortcuts/${slug}`), {
      params: Promise.resolve({ slug }),
    })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'application/x-apple-shortcut')
    const served = Buffer.from(await res.arrayBuffer())
    assert.equal(served.length, bytes.length)
  }

  const missing = await getShortcut(new Request('https://bet365-mcp.vercel.app/api/siri/shortcuts/nope'), {
    params: Promise.resolve({ slug: 'nope' }),
  })
  assert.equal(missing.status, 404)
})
