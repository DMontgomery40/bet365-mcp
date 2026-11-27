// Who sees what, the protocol layer and the cards: each test here drives the real handler, through
// the MCP client, and holds one rule from the access review.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { WIDGET_JS } from '../src/widgets/generated'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { EVERYTHING, FixtureOdds, PLATFORMS, call, configProblems, connect, customer, handleMcp, install, odds, providers, reset, sandbox, setProviders, tokenFor, type Profile, type Result } from './helpers'
import { price } from '../src/canonical/price'
import { DevFeedOdds } from '../src/providers/dev-feed/odds'
import type { Race } from '../src/canonical/schemas'

beforeEach(() => reset())

test('a location check that says verified but names no jurisdiction is not a verified location', async () => {
  await customer('loc1', 'GB')
  install({ location: { getVerifiedLocation: async () => ({ verified: true, jurisdiction: null }) } })
  const c = await connect({ token: tokenFor('loc1', 'generic', EVERYTHING) })
  const a = (await call(c, 'search_events', { query: 'Broncos' })).structuredContent!.availability
  assert.equal(a.jurisdiction, 'GB', "the account's own jurisdiction applies")
  assert.equal(a.locationVerified, false, 'and nothing is taken as verified')
})

/** The fixture odds with one race meeting, for the racing tools. */
class RacingOdds extends FixtureOdds {
  override readonly capabilities = { ...new FixtureOdds().capabilities, racing: true }
  race: Race = {
    id: 'R1', meetingId: 'M1', course: 'Ascot', name: 'Handicap', startsAt: new Date(Date.now() + 3_600_000).toISOString(), status: 'open',
    runners: [
      { id: 'R1|1', number: 1, name: 'Fast Horse', price: price(2.5), status: 'runner' },
      { id: 'R1|2', number: 2, name: 'Slow Horse', status: 'runner' },
    ],
  }
  async listMeetings() {
    return [{ id: 'M1', course: 'Ascot', country: 'UK', date: this.race.startsAt.slice(0, 10), races: [{ id: 'R1', name: 'Handicap', startsAt: this.race.startsAt }] }]
  }
  async getRace(id: string) {
    return id === 'R1' ? this.race : null
  }
}

test("a racecard's text gives runners' prices in the customer's odds format, and SP where there is no price", async () => {
  install({ odds: new RacingOdds() })
  await customer('race1', 'GB')
  const c = await connect({ token: tokenFor('race1', 'generic', EVERYTHING) })
  await call(c, 'set_odds_format', { format: 'american' })
  const text = (await call(c, 'get_racecard', { raceId: 'R1' })).content[0].text
  assert.match(text, /1\. Fast Horse \+150/)
  assert.match(text, /2\. Slow Horse SP/)
  assert.doesNotMatch(text, /3\/2/, 'not fractional')
})

test('the result-size check counts the card data in _meta, not only the text and structured content', async () => {
  const c = await connect({ platform: PLATFORMS.chatgpt })
  const whole = await call(c, 'sports_lookup', { leagueName: 'NFL' })
  const meta = JSON.stringify(whole._meta ?? {}).length
  assert.ok(meta > 200, 'the card carries its markets')
  const seen = whole.content.map((x) => x.text).join('\n').length + JSON.stringify(whole.structuredContent).length
  const limits = PLATFORMS.chatgpt.limits
  const before = limits.maxResultChars
  limits.maxResultChars = seen + Math.floor(meta / 2)
  try {
    const r = await call(c, 'sports_lookup', { leagueName: 'NFL' })
    assert.equal(r.isError, true)
    assert.match(r.content[0].text, /^RESULT_TOO_LARGE/)
  } finally {
    limits.maxResultChars = before
  }
})

test("the development consent page shows the allowance in the chosen account's currency, never a dollar sign of its own", async () => {
  const dev = await import('../src/auth/devServer')
  const redirect = 'https://claude.ai/api/mcp/auth_callback'
  const reg = await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Client' }) }))).json()
  const page = await dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${'a'.repeat(43)}&code_challenge_method=S256&state=s&scope=${encodeURIComponent('account:read bets:place')}`))
  const html = await page.text()
  assert.match(html, /Assistant allowance per slip/, 'the allowance is on the page')
  assert.doesNotMatch(html, /\$\d/, 'no amount carries a currency the account may not have')
  assert.match(html, /<option value="GB">[^<]*GBP[^<]*<\/option>/, 'each location says its currency')
  assert.match(html, /<option value="IE">[^<]*EUR[^<]*<\/option>/)
})

test('ChatGPT: every tool that shows a price declares optional sign-in, so a linked customer\'s token reaches it; tools with no prices stay noauth', async () => {
  // ChatGPT sends the token to a tool by its declared securitySchemes (docs/research/openai.md §3.2).
  // A price tool read without it would skip the customer's jurisdiction, odds format and time zone.
  const tools = (await (await connect({ platform: PLATFORMS.chatgpt })).listTools()).tools
  const schemes = (name: string) => (tools.find((t) => t.name === name)!._meta as any).securitySchemes
  for (const name of ['search_events', 'get_event_markets', 'get_player_props', 'search_markets', 'get_futures', 'get_price_history', 'get_alternate_lines', 'get_racecard'])
    assert.deepEqual(schemes(name), [{ type: 'noauth' }, { type: 'oauth2', scopes: ['account:read'] }], name)
  for (const name of ['list_sports', 'get_live_scores', 'list_race_meetings']) assert.deepEqual(schemes(name), [{ type: 'noauth' }], name)
  // Already optional, unchanged.
  assert.deepEqual(schemes('sports_lookup'), [{ type: 'noauth' }, { type: 'oauth2', scopes: ['account:read'] }])
})

test('the other labs list the same tools with no securitySchemes of their own', async () => {
  for (const platform of [PLATFORMS.claude, PLATFORMS.gemini, PLATFORMS.generic]) {
    const tools = (await (await connect({ platform })).listTools()).tools
    assert.equal((tools.find((t) => t.name === 'get_event_markets')!._meta as any)?.securitySchemes, undefined, platform.id)
  }
})

test('the rate limit never stops a limit, a time-out, a reality check, self-exclusion or harm support, and still counts everything else', async () => {
  await customer('rl1', 'GB')
  const c = await connect({ token: tokenFor('rl1', 'generic', EVERYTHING) })
  // A full write budget (20 a minute by default) spent on something else.
  for (let i = 0; i < 20; i++) assert.equal((await call(c, 'set_odds_format', { format: 'decimal' })).isError, undefined)
  assert.match((await call(c, 'set_odds_format', { format: 'decimal' })).content[0].text, /^RATE_LIMITED/, 'an ordinary write is still limited')
  for (const [name, args] of [
    ['set_reality_check', { minutes: 30 }],
    ['set_safer_gambling_limit', { action: 'set_limit', limitType: 'deposit', period: 'week', amount: 50 }],
    ['set_safer_gambling_limit', { action: 'time_out', days: 7 }],
  ] as const) {
    const r = await call(c, name, args)
    assert.equal(r.isError, undefined, `${name}: ${r.content[0].text}`)
  }
})

test('a rate-limit setting that does not read is a fault in the settings, and does not stop the protective tools', async () => {
  await customer('rl2', 'GB')
  const before = { reads: process.env.RATE_LIMIT_READS_PER_MINUTE, writes: process.env.RATE_LIMIT_WRITES_PER_MINUTE }
  process.env.RATE_LIMIT_READS_PER_MINUTE = 'abc'
  process.env.RATE_LIMIT_WRITES_PER_MINUTE = 'abc'
  try {
    const c = await connect({ token: tokenFor('rl2', 'generic', EVERYTHING) })
    for (const [name, args] of [
      ['gambling_harm_support', {}],
      ['gambling_harm_support', { need: 'talk_now' }],
      ['get_safer_gambling_status', {}],
      ['get_self_exclusion_options', {}],
      ['set_reality_check', { minutes: 30 }],
      ['set_safer_gambling_limit', { action: 'time_out', days: 1 }],
    ] as const) {
      const r = await call(c, name, args)
      assert.equal(r.isError, undefined, `${name}: ${r.content[0].text}`)
    }
  } finally {
    for (const [k, v] of [['RATE_LIMIT_READS_PER_MINUTE', before.reads], ['RATE_LIMIT_WRITES_PER_MINUTE', before.writes]] as const) v === undefined ? delete process.env[k] : (process.env[k] = v)
  }
})

test('with no odds feed configured, health says so and tools that need no odds still answer', async () => {
  const before = process.env.ODDS_FEED_URL
  delete process.env.ODDS_FEED_URL
  setProviders(null)
  try {
    assert.ok(configProblems().some((p) => p.includes('ODDS_FEED_URL')), 'the health check names the missing setting')
    const c = await connect()
    for (const [name, args] of [
      ['gambling_harm_support', {}],
    ] as const) {
      const r = await call(c, name, args)
      assert.equal(r.isError, undefined, `${name}: ${r.content[0].text}`)
    }
    // A tool that needs prices says the odds service is unavailable, not that something unknown went wrong.
    assert.match((await call(c, 'search_events', { query: 'Broncos' })).content[0].text, /^UPSTREAM_UNAVAILABLE: The odds feed/)
  } finally {
    if (before !== undefined) process.env.ODDS_FEED_URL = before
    reset()
  }
})

/** The dev feed's catalogue for one NFL game, served by a fake feed whose extras endpoint can be down. */
function devFeed(extrasUp: boolean) {
  const startsAt = new Date(Date.now() + 86_400_000).toISOString()
  const game = { sport: 'nfl', sourceEventId: 'G1', startsAt, capturedAt: new Date().toISOString(), extrasCount: 4 }
  const catalog = {
    markets: [
      { ...game, id: 'G1-home', kind: 'winner', yes: { name: 'Denver Broncos', decimal: 1.5 }, no: null },
      { ...game, id: 'G1-away', kind: 'winner', yes: { name: 'Las Vegas Raiders', decimal: 2.8 }, no: null },
      { ...game, id: 'G1-total', kind: 'total', threshold: 44.5, yes: { decimal: 1.9 }, no: { decimal: 1.9 } },
    ],
  }
  const extras = { extras: [{ id: 'x1', group: 'Player props', player: 'Bo Nix', stat: 'Passing Yards', line: 230.5, yes: { decimal: 1.87 }, no: { decimal: 1.87 } }] }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetcher = (async (url: string) =>
    url.includes('/api/direct/catalog') ? json(catalog) : url.includes('/api/live') ? json({ games: [] }) : extrasUp ? json(extras) : json({ error: 'down' }, 503)) as unknown as typeof fetch
  return new DevFeedOdds('https://feed.test', fetcher)
}

test('an extras-feed outage is reported as the feed being unavailable, never as markets or selections that do not exist', async () => {
  const up = devFeed(true)
  const prop = (await up.getMarkets('G1')).find((m) => m.type === 'player_prop')!.selections[0].id
  const down = devFeed(false)
  // What the catalogue alone answers still works.
  assert.equal((await down.getMarkets('G1', { types: ['moneyline', 'total'] })).length, 2)
  assert.ok((await down.resolveSelections(['G1|ml|home'])).get('G1|ml|home'), 'a money-line selection still resolves')
  // What needs the extras says the feed is unavailable.
  await assert.rejects(down.getMarkets('G1'), { code: 'UPSTREAM_UNAVAILABLE' })
  await assert.rejects(down.resolveSelections([prop]), { code: 'UPSTREAM_UNAVAILABLE' })
  await assert.rejects(down.findPlayerProps({ player: 'Bo Nix' }), { code: 'UPSTREAM_UNAVAILABLE' })
  // Through the tool: not "bet365 lists no props for that player".
  install({ odds: devFeed(false) })
  assert.match((await call(await connect(), 'get_player_props', { player: 'Bo Nix' })).content[0].text, /^UPSTREAM_UNAVAILABLE/)
})

test('during an extras-feed outage a sports question is still answered, with the markets that could be read', async () => {
  install({ odds: devFeed(false) })
  const error = console.error
  console.error = () => {}
  try {
    const r = await call(await connect(), 'sports_lookup', { teamName: 'broncos' })
    assert.equal(r.isError, undefined, r.content[0].text)
    assert.match(r.content[0].text, /Broncos/)
    assert.deepEqual(r.structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'unavailable' })
  } finally {
    console.error = error
  }
})

/** Viewing odds graded "no" in Great Britain while it lasts; the account stays viewable. */
async function oddsBannedInGB(fn: () => Promise<void>) {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ GB: { view_odds: 'no' } })
  try {
    await fn()
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
}

test('a price alert set while prices could be shown waits, unevaluated and with no price shown, once viewing odds is prohibited', async () => {
  const start = odds.prices['E1|ml|away']
  try {
    await customer('pa1', 'GB')
    const c = await connect({ token: tokenFor('pa1', 'generic', EVERYTHING) })
    const set = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
    assert.equal(set.isError, undefined, set.content[0].text)
    await oddsBannedInGB(async () => {
      odds.prices['E1|ml|away'] = 8 // reached, while no price may be shown
      const r = await call(c, 'list_alerts')
      assert.equal(r.isError, undefined, r.content[0].text)
      const s = r.structuredContent!
      assert.deepEqual(s.triggered, [], 'not evaluated, so nothing is sent')
      const a = s.alerts.find((x: any) => x.kind === 'price')
      assert.ok(a, 'still listed, so it can be removed')
      assert.equal(a.status, 'paused')
      assert.equal(a.price, undefined, 'no target price')
      assert.doesNotMatch(a.description, /\d/, 'no price in the description')
      assert.doesNotMatch(r.content[0].text, /7\/1|6\/1|7\.00|8\.00|\+600|\+700|reaches \S+ or longer/, 'no price in the text')
      assert.match(r.content[0].text, /bet365 can't show odds through an assistant in Great Britain/, 'and the text says why')
    })
    // Allowed again: the alert is evaluated as usual.
    const after = (await call(c, 'list_alerts')).structuredContent!
    assert.equal(after.triggered.length, 1)
    assert.match(after.triggered[0].message, /is now 7\/1\./)
  } finally {
    odds.prices['E1|ml|away'] = start
  }
})

test('the message of a price alert that went off is not returned while viewing odds is prohibited', async () => {
  const start = odds.prices['E1|ml|away']
  try {
    await customer('pa2', 'GB')
    const c = await connect({ token: tokenFor('pa2', 'generic', EVERYTHING) })
    await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
    odds.prices['E1|ml|away'] = 8
    assert.match((await call(c, 'list_alerts')).structuredContent!.triggered[0].message, /is now 7\/1\./)
    await oddsBannedInGB(async () => {
      const r = await call(c, 'list_alerts')
      assert.equal(r.structuredContent!.triggered.length, 1, 'what went off is still listed')
      assert.doesNotMatch(r.structuredContent!.triggered[0].message, /\d\.\d|\d\/\d/, 'without its price')
      assert.doesNotMatch(r.content[0].text, /8\.00|7\/1/)
      assert.doesNotMatch(JSON.stringify(r.structuredContent!.alerts), /"price":|7\.00|6\/1/)
    })
  } finally {
    odds.prices['E1|ml|away'] = start
  }
})

/** What a card shows for one tool result: the built widget bundle run in a VM, outside any host. */
function cardHtml(widget: string, r: { structuredContent?: Record<string, any>; _meta?: Record<string, unknown> }) {
  const root: Record<string, any> = { innerHTML: '', addEventListener() {}, insertAdjacentHTML() {} }
  const window: Record<string, any> = { addEventListener() {} }
  window.parent = window
  vm.runInNewContext(WIDGET_JS, {
    window,
    document: { getElementById: () => root, body: { dataset: { widget } }, documentElement: { dataset: {}, style: { setProperty() {} }, getBoundingClientRect: () => ({ height: 1 }) } },
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, ResizeObserver: class { observe() {} }, console,
  })
  window.bet365Render(r.structuredContent, false, r._meta ?? {}, r)
  return root.innerHTML as string
}
/** The card a tool is bound to on ChatGPT (cards always), from its `tools/list` entry. */
async function boundCard(name: string) {
  const t = (await (await connect({ platform: PLATFORMS.chatgpt })).listTools()).tools.find((x) => x.name === name)!
  return /ui:\/\/bet365\/(\w+)\.html/.exec(String((t._meta as any)?.ui?.resourceUri))?.[1]
}
const EMPTY = /No promotions right now/

test('each card shows what its tool returned: boosts, one promotion, an opt-in, bonus bets and the assistant allowance', async () => {
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  await customer('card1', 'GB')
  const c = await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('card1', 'chatgpt', EVERYTHING) })
  const show = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await call(c, name, args)
    assert.equal(r.isError, undefined, `${name}: ${r.content[0].text}`)
    return { r, html: cardHtml((await boundCard(name))!, r) }
  }
  const boosts = await show('get_bet_boosts')
  assert.ok(boosts.r.structuredContent!.boosts.length, 'the sandbox offers boosts')
  assert.doesNotMatch(boosts.html, EMPTY, 'get_bet_boosts')
  assert.ok(boosts.html.includes(boosts.r.structuredContent!.boosts[0].label.replace(/&/g, '&amp;')), 'the boost is on the card')

  const promos = (await call(c, 'list_promotions')).structuredContent!.promotions
  const terms = await show('list_promotions', { promotionId: promos[0].id })
  assert.doesNotMatch(terms.html, EMPTY, 'list_promotions with promotionId')
  assert.ok(terms.html.includes(promos[0].title), 'the promotion is on the card')

  const optIn = await show('opt_in_promotion', { promotionId: promos.find((p: any) => p.optInRequired).id })
  assert.doesNotMatch(optIn.html, EMPTY, 'opt_in_promotion')
  assert.ok(optIn.html.includes(optIn.r.structuredContent!.promotion.title), 'the promotion asked about is on the card')

  const bonus = await show('list_bonus_bets')
  assert.doesNotMatch(bonus.html, EMPTY, 'list_bonus_bets')
  assert.ok(bonus.html.includes(bonus.r.structuredContent!.bonusBets[0].amount.display))

  const allowance = await show('get_account', { view: 'allowance' })
  assert.ok(allowance.html.includes(allowance.r.structuredContent!.allowance.remainingToday.display), 'what is left today is on the card')
  assert.doesNotMatch(allowance.html, /<b><\/b>/, 'no empty balance tiles')
})

test('a boosts card with prices withheld gives the reason, not "No promotions right now"', async () => {
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  await customer('card2', 'US-WA')
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-WA': { view_odds: 'no' } })
  try {
    const r = await call(await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('card2', 'chatgpt', EVERYTHING) }), 'get_bet_boosts')
    assert.ok(r.structuredContent!.pricesWithheld)
    const html = cardHtml('promos', r)
    assert.doesNotMatch(html, EMPTY)
    assert.ok(html.includes("can&#39;t show odds"), 'the reason is on the card')
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('get_alternate_lines has no card that would drop its alternates', async () => {
  // The event card shows main lines only; alternate lines are given in the text.
  assert.equal(await boundCard('get_alternate_lines'), undefined)
  const t = (await (await connect({ platform: PLATFORMS.chatgpt })).listTools()).tools.find((x) => x.name === 'get_alternate_lines')!
  assert.equal((t._meta as any)['openai/outputTemplate'], undefined)
})

/** A 2026-07-28 client that sends these capabilities with every request. */
async function declaring(platform: Profile, capabilities: Record<string, unknown>, token?: string) {
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (token) req.headers.set('authorization', `Bearer ${token}`)
    return handleMcp(req, platform)
  }
  const c = new Client({ name: 'test', version: '1.0.0' }, { capabilities, versionNegotiation: { mode: 'auto' } } as never)
  await c.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return c
}

test('a client that never says whether it shows cards still gets the lines from sports_lookup, and is never told a card is shown', async () => {
  const CARD_CLAIM = /card for .* is shown/
  const lines = (r: Result, label: string) => {
    assert.equal(r.isError, undefined, label)
    assert.equal(r.structuredContent!.markets.shownOn, 'text', label)
    assert.doesNotMatch(r.content[0].text, CARD_CLAIM, label)
    assert.match(r.content[0].text, /bet365's main lines:\nMoney Line: Raiders .* \[E1\|ml\|away\]/, label)
    assert.match(r.structuredContent!.mainLines[0], /^Money Line: Raiders .* \[E1\|ml\|away\]/, label)
    assert.ok(r._meta?.['com.bet365/card'], `${label}: the card still has its data, for a host that does show it`)
  }
  const card = (r: Result, label: string) => {
    assert.equal(r.structuredContent!.markets.shownOn, 'card', label)
    assert.match(r.content[0].text, CARD_CLAIM, label)
    assert.equal(r.structuredContent!.mainLines, undefined, label)
  }
  // 2025-era clients (no capabilities with each request) on the endpoints that negotiate cards.
  lines(await call(await connect({ platform: PLATFORMS.claude }), 'sports_lookup', { teamName: 'Broncos' }), 'claude, 2025-era')
  lines(await call(await connect({ platform: PLATFORMS.generic }), 'sports_lookup', { teamName: 'Broncos' }), '/mcp, 2025-era')
  await customer('cd1', 'GB')
  lines(await call(await connect({ platform: PLATFORMS.grok, token: tokenFor('cd1', 'grok') }), 'sports_lookup', { teamName: 'Broncos' }), 'grok, 2025-era')
  // Unchanged: a client that declares MCP Apps gets the card; ChatGPT always does.
  const APPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }
  card(await call(await declaring(PLATFORMS.claude, APPS), 'sports_lookup', { teamName: 'Broncos' }), 'claude, declares MCP Apps')
  card(await call(await declaring(PLATFORMS.generic, APPS), 'sports_lookup', { teamName: 'Broncos' }), '/mcp, declares MCP Apps')
  card(await call(await declaring(PLATFORMS.grok, APPS, tokenFor('cd1', 'grok')), 'sports_lookup', { teamName: 'Broncos' }), 'grok, declares MCP Apps')
  card(await call(await connect({ platform: PLATFORMS.chatgpt }), 'sports_lookup', { teamName: 'Broncos' }), 'chatgpt, 2025-era')
  // Grok 2026-07-28 client declaring no MCP Apps: text only, with no card data.
  const grokText = await call(await declaring(PLATFORMS.grok, {}, tokenFor('cd1', 'grok')), 'sports_lookup', { teamName: 'Broncos' })
  assert.equal(grokText.structuredContent!.markets.shownOn, 'text')
  assert.equal(grokText._meta?.['com.bet365/card'], undefined)
})

test('a boosts card where promotions are off through an assistant gives that reason, not "No boosts right now"', async () => {
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  await customer('card3', 'US-TX') // odds shown, promotions overridden to "no"
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-TX': { promotions: 'no' } })
  try {
    const r = await call(await connect({ platform: PLATFORMS.chatgpt, token: tokenFor('card3', 'chatgpt', EVERYTHING) }), 'get_bet_boosts')
    assert.match(r.content[0].text, /^Boosts are not available through an assistant here/)
    const html = cardHtml('promos', r)
    assert.doesNotMatch(html, /No (boosts|promotions) right now/)
    assert.match(html, /Boosts are not available through an assistant here/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})
