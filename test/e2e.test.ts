// End to end through the real MCP client and HTTP handler: discovery, logged-out odds, sign-in
// challenges per platform, the assistant allowance, approval on bet365 (link and URL elicitation),
// once-only placement, price moves, jurisdiction blocks, safer gambling and cash out, plus the
// negative cases: replayed or tampered links, someone else's quote, prefetching, self-exclusion,
// an exhausted allowance, cancelling.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

process.env.PUBLIC_BASE_URL = 'https://mcp.test'
// Customers default to Great Britain, where the legal matrix grades assistant betting "likely".
// California (bet365 not licensed) and a counsel override exercise the blocks.

const { config, setProviders } = await import('../src/config')
const { useMemoryStore, getStore } = await import('../src/store')
const sandbox = await import('../src/providers/sandbox')
const { handleMcp } = await import('../src/http/mcp')
const { PLATFORMS } = await import('../src/platforms')
const { sign } = await import('../src/auth/tokens')
const { signDevBrowserId } = await import('../src/auth/devBrowser')
const { approve, decline } = await import('../src/betting/confirm')
const { confirmGet, confirmPost } = await import('../src/betting/confirmPage')
const { FixtureOdds } = await import('./fixtures')
const { SandboxAlerts } = await import('../src/providers/sandbox/alerts')
type Profile = (typeof PLATFORMS)['generic']

const odds = new FixtureOdds()
before(() => {
  useMemoryStore()
  setProviders({ odds, account: new sandbox.SandboxAccounts(), betting: new sandbox.SandboxBetting(odds), promotions: new sandbox.SandboxPromotions(), saferGambling: new sandbox.SandboxSaferGambling(), location: new sandbox.SandboxLocation(), alerts: new SandboxAlerts(odds) })
})

const ALL = 'account:read bets:read promotions:read safer_gambling:read bets:place bets:cashout promotions:optin safer_gambling:restrict'
const tokenFor = (sub: string, platform = 'generic', scope = ALL) =>
  sign({ typ: 'access', sub, scope, aud: platform === 'generic' ? 'https://mcp.test/mcp' : `https://mcp.test/mcp/${platform}`, iss: 'https://mcp.test', client_id: 'test' }, 600)

async function customer(id: string, jurisdiction = 'GB', allowance: Parameters<typeof sandbox.setSandboxAllowance>[1] = { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }) {
  await sandbox.createSandboxAccount(id, jurisdiction)
  await sandbox.setSandboxAllowance(id, allowance)
}

async function connect(opts: { platform?: Profile; token?: string; elicitation?: 'url' | 'form'; onElicit?: (p: { mode?: string; url?: string; message: string }) => Promise<{ action: string; content?: Record<string, unknown> }> } = {}) {
  const platform = opts.platform ?? PLATFORMS.generic
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (opts.token) req.headers.set('authorization', `Bearer ${opts.token}`)
    return handleMcp(req, platform)
  }
  // Clients that can open URLs speak 2026-07-28, where capabilities travel with each request;
  // 2025-era clients get the approval link in the result instead.
  const client = new Client({ name: 'test', version: '1.0.0' }, { capabilities: opts.elicitation ? { elicitation: { [opts.elicitation]: {} } } : {}, ...(opts.elicitation ? { versionNegotiation: { mode: 'auto' } } : {}) } as never)
  if (opts.onElicit) client.setRequestHandler('elicitation/create', async (r: { params: { mode?: string; url?: string; message: string } }) => opts.onElicit!(r.params) as never)
  await client.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return client
}

type Result = { structuredContent?: Record<string, any>; isError?: boolean; content: { text: string }[]; _meta?: Record<string, unknown> }
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => (await c.callTool({ name, arguments: args })) as unknown as Result
const link = (url: string) => {
  const u = new URL(url)
  return { id: decodeURIComponent(u.pathname.split('/').at(-1)!), token: u.searchParams.get('t')! }
}
const approveLink = (url: string) => approve(link(url).id, link(url).token)

async function quoteAndRequest(c: Client, legs: string[], stake: number, betType = legs.length > 1 ? 'parlay' : 'single') {
  const q = (await call(c, 'quote_bet_slip', { betType, legs: legs.map((selectionId) => ({ selectionId })), stake })).structuredContent!.quote
  const p = await call(c, 'place_bet', { quoteId: q.quoteId })
  return { q, p }
}

test('platforms: each endpoint lists its own tools, with each platform\'s metadata', async () => {
  const tools = (await (await connect()).listTools()).tools
  assert.equal(tools.length, 41)
  for (const t of tools) {
    assert.ok(t.annotations?.title && typeof t.annotations.readOnlyHint === 'boolean' && typeof t.annotations.destructiveHint === 'boolean', `${t.name} has annotations`)
    assert.ok(t.name.length <= 64)
  }
  const gpt = (await (await connect({ platform: PLATFORMS.chatgpt })).listTools()).tools
  assert.equal(gpt.length, 41)
  assert.deepEqual((gpt.find((t) => t.name === 'get_account')!._meta as any).securitySchemes, [{ type: 'oauth2', scopes: ['account:read'] }])
  assert.equal((gpt.find((t) => t.name === 'get_event_markets')!._meta as any)['openai/outputTemplate'], 'ui://bet365/event.html')
  const gem = (await (await connect({ platform: PLATFORMS.gemini })).listTools()).tools
  assert.equal(gem.length, 41)
  assert.equal((gem.find((t) => t.name === 'get_event_markets')!._meta as any)['openai/outputTemplate'], undefined)
  await assert.rejects(call(await connect({ platform: PLATFORMS.gemini }), 'get_account'), 'Gemini prompts sign-in per protected tool with HTTP 401')
  await assert.rejects(connect({ platform: PLATFORMS.grok }).then((c) => c.listTools()), 'Grok needs sign-in for everything')
})

test('odds work logged out, with nothing implied about betting', async () => {
  const c = await connect()
  const r = await call(c, 'search_events', { query: 'broncos' })
  assert.equal(r.structuredContent!.events[0].id, 'E1')
  assert.equal(r.structuredContent!.availability.can.view_odds, true)
  assert.equal(r.structuredContent!.availability.can.place_pre_match, false)
  assert.ok((await call(c, 'get_event_markets', { team: 'broncos' })).structuredContent!.markets.some((x: any) => x.type === 'spread'))
  assert.equal((await call(c, 'get_player_props', { player: 'bow nicks' })).structuredContent!.player, 'Bo Nix')
})

test('sign-in challenges: HTTP 401 per tool, or a challenge in the result where a platform wants that', async () => {
  await assert.rejects(call(await connect(), 'get_account'))
  const r = await call(await connect({ platform: PLATFORMS.chatgpt }), 'get_account')
  assert.equal(r.isError, true)
  assert.ok((r._meta as any)['mcp/www_authenticate'])
})

test('the assistant allowance starts off: quoting works, requesting a bet does not', async () => {
  await customer('off', 'GB', { enabled: false })
  const c = await connect({ token: tokenFor('off') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  assert.ok(q.warnings.some((w: string) => /off/.test(w)))
  assert.match(p.content[0].text, /ASSISTANT_STAKE_CAP.*off/)
  const bal = (await call(c, 'get_account')).structuredContent!
  assert.equal(bal.assistantAllowance.enabled, false)
})

test('request, approve on bet365, placed exactly once; the page never acts on GET', async () => {
  await customer('u1')
  const c = await connect({ token: tokenFor('u1') })
  const bal0 = (await call(c, 'get_account')).structuredContent!.balance.total.minor
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home', 'E2|ml|away'], 10)
  assert.equal(q.combinedPrice.decimal, 1.71) // 1.16 × 1.47 = 1.7052, shown rounded
  assert.equal(q.potentialReturn.minor, 1705) // paid on the true product, not on the rounded price
  assert.equal(p.structuredContent!.status, 'pending_approval')
  const url = p.structuredContent!.approveUrl
  // A host or link scanner prefetching the link must not place anything, and a browser that
  // isn't the customer's (or the model, which has only seen the link) can't even see it.
  const ownerCookie = `dev_sub=${signDevBrowserId('u1', config.signingSecret)}`
  const asOwner = new Request('https://mcp.test/confirm/x', { headers: { cookie: ownerCookie } })
  const asStranger = new Request('https://mcp.test/confirm/x')
  assert.equal((await confirmGet(link(url).id, link(url).token, asStranger)).status, 403)
  const forged = new Request('https://mcp.test/confirm/x', { headers: { cookie: 'dev_sub=u1' } })
  assert.equal((await confirmGet(link(url).id, link(url).token, forged)).status, 403)
  assert.equal((await confirmGet(link(url).id, link(url).token, asOwner)).status, 200)
  const crossSite = new Request(`https://mcp.test/confirm/${link(url).id}`, { method: 'POST', headers: { cookie: ownerCookie, origin: 'https://evil.example' }, body: new URLSearchParams({ t: link(url).token, decision: 'approve' }) })
  assert.equal((await confirmPost(link(url).id, crossSite)).status, 403)
  const strangerPost = new Request(`https://mcp.test/confirm/${link(url).id}`, { method: 'POST', body: new URLSearchParams({ t: link(url).token, decision: 'approve' }) })
  assert.equal((await confirmPost(link(url).id, strangerPost)).status, 403)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'pending_approval')
  const first = await approveLink(url)
  const again = await approveLink(url) // a double click returns the same bet, not a second one
  assert.equal(first.bet.betId, again.bet.betId)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
  assert.equal((await call(c, 'place_bet', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
  assert.equal(bal0 - (await call(c, 'get_account')).structuredContent!.balance.total.minor, 1000)
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 1)
})

test('URL elicitation: the host opens bet365 inside the call and gets the receipt back', async () => {
  await customer('u2')
  const c = await connect({
    token: tokenFor('u2'),
    elicitation: 'url',
    onElicit: async (p) => {
      await approveLink(p.url!)
      return { action: 'accept' }
    },
  })
  const { p } = await quoteAndRequest(c, ['E3|ml|home'], 20)
  assert.equal(p.structuredContent!.status, 'placed', JSON.stringify(p))
  assert.equal(p.structuredContent!.bet.potentialReturn.minor, 2600)
})

test('negative: tampered and declined links, someone else\'s quote, cancelling', async () => {
  await customer('u3')
  await customer('intruder')
  const c = await connect({ token: tokenFor('u3') })
  const { q, p } = await quoteAndRequest(c, ['E1|total|over'], 10)
  const { id, token } = link(p.structuredContent!.approveUrl)
  await assert.rejects(approve(id, token.slice(0, -2) + 'xx'), /invalid or has expired/)
  const other = await connect({ token: tokenFor('intruder') })
  assert.match((await call(other, 'place_bet', { quoteId: q.quoteId })).content[0].text, /QUOTE_NOT_FOUND/)
  assert.match((await call(other, 'get_bet_status', { quoteId: q.quoteId })).content[0].text, /No quote/)
  await decline(id, token)
  await assert.rejects(approve(id, token), /already used|declined/i)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'declined')
  const second = await quoteAndRequest(c, ['E1|total|under'], 10)
  assert.equal((await call(c, 'cancel_pending_bet', { quoteId: second.q.quoteId })).structuredContent!.status, 'cancelled')
  await assert.rejects(approveLink(second.p.structuredContent!.approveUrl), /cancelled|CONFIRMATION_DECLINED/i)
})

test('a price move stops the bet by default', async () => {
  await customer('u4')
  const c = await connect({ token: tokenFor('u4') })
  const { p } = await quoteAndRequest(c, ['E1|total|over'], 10)
  odds.prices['E1|total|over'] = 1.8
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /Prices moved/)
  odds.prices['E1|total|over'] = 1.87
})

test('where betting through an assistant is not allowed, odds still work and betting says why', async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-CA': { place_pre_match: 'no', place_in_play: 'no', cash_out: 'no', promotions: 'no' } })
  try {
    await customer('u5', 'US-CA')
    const c = await connect({ token: tokenFor('u5') })
    assert.equal((await call(c, 'get_event_markets', { eventId: 'E1' })).isError, undefined)
    const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
    assert.ok(q)
    assert.match(p.content[0].text, /JURISDICTION_BLOCKED/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('safer gambling: tighten only; a time-out or self-exclusion stops betting', async () => {
  await customer('u6')
  const c = await connect({ token: tokenFor('u6') })
  assert.equal((await call(c, 'set_safer_gambling_limit', { action: 'set_limit', limitType: 'wager', period: 'day', amount: 50 })).isError, undefined)
  assert.match((await call(c, 'set_safer_gambling_limit', { action: 'set_limit', limitType: 'wager', period: 'day', amount: 500 })).content[0].text, /TIGHTEN_ONLY/)
  assert.match((await call(c, 'set_safer_gambling_limit', { action: 'lower_assistant_allowance', perBet: 500 })).content[0].text, /TIGHTEN_ONLY/)
  await call(c, 'set_safer_gambling_limit', { action: 'time_out', days: 1 })
  assert.match((await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })).content[0].text, /TIMED_OUT/)
  assert.equal((await call(c, 'get_event_markets', { eventId: 'E1' })).isError, undefined, 'odds still work on a time-out')
  await customer('u7')
  await getStore().set('safer:u7', { limits: [], selfExcluded: true, realityCheckMinutes: 60 })
  const se = await connect({ token: tokenFor('u7') })
  assert.match((await call(se, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })).content[0].text, /SELF_EXCLUDED/)
})

test('allowance: per-slip cap at quote time, daily budget at approval time, pause', async () => {
  await customer('u8', 'GB', { enabled: true, perBetMinor: 2_500, perDayMinor: 4_000 })
  const c = await connect({ token: tokenFor('u8') })
  assert.match((await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 30 })).content[0].text, /ASSISTANT_STAKE_CAP/)
  await approveLink((await quoteAndRequest(c, ['E1|ml|home'], 25)).p.structuredContent!.approveUrl)
  const over = await quoteAndRequest(c, ['E2|ml|away'], 20)
  await assert.rejects(approveLink(over.p.structuredContent!.approveUrl), /allowance for today/)
  await call(c, 'set_safer_gambling_limit', { action: 'pause_assistant_betting' })
  assert.match((await quoteAndRequest(c, ['E3|ml|home'], 5)).p.content[0].text, /paused/)
})

test('limits and pricing: refused, never guessed', async () => {
  await customer('u9')
  const c = await connect({ token: tokenFor('u9') })
  assert.match((await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5000 })).content[0].text, /ASSISTANT_STAKE_CAP/)
  assert.match((await call(c, 'quote_bet_slip', { betType: 'parlay', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E1|total|over' }], stake: 10 })).content[0].text, /INVALID_COMBINATION/)
  assert.match((await call(c, 'quote_bet_slip', { betType: 'same_game_parlay', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E1|total|over' }], stake: 10 })).content[0].text, /NOT_PRICED_BY_PROVIDER|BET_TYPE_NOT_SUPPORTED/)
  const rr = (await call(c, 'quote_bet_slip', { betType: 'round_robin', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E2|ml|away' }, { selectionId: 'E3|ml|home' }], stake: 5, roundRobinSizes: [2] })).structuredContent!.quote
  assert.equal(rr.betCount, 3)
  assert.equal(rr.totalStake.minor, 1500)
  const yankee = (await call(c, 'quote_bet_slip', { betType: 'system', systemName: 'Trixie', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E2|ml|away' }, { selectionId: 'E3|ml|home' }], stake: 1 })).structuredContent!.quote
  assert.equal(yankee.betCount, 4)
})

test('cash out: approved on bet365, re-priced at approval, never for less than approved', async () => {
  await customer('u10')
  const c = await connect({ token: tokenFor('u10') })
  const placed = await approveLink((await quoteAndRequest(c, ['E1|ml|away'], 10)).p.structuredContent!.approveUrl)
  odds.prices['E1|ml|away'] = 3.0 // the Raiders shorten: the bet is worth more
  const offer = (await call(c, 'get_cash_out_offer', { betId: placed.bet.betId })).structuredContent!.offer
  assert.ok(offer.available && offer.amount.minor > 1000)
  const req = await call(c, 'cash_out', { betId: placed.bet.betId, offerId: offer.offerId })
  assert.equal(req.structuredContent!.status, 'pending_approval')
  assert.equal((await call(c, 'cash_out', { betId: placed.bet.betId, offerId: offer.offerId })).structuredContent!.approveUrl.split('?')[0], req.structuredContent!.approveUrl.split('?')[0], 'a retry reuses the request')
  odds.prices['E1|ml|away'] = 4.0 // value drops before approval
  await assert.rejects(approveLink(req.structuredContent!.approveUrl), /dropped/)
  odds.prices['E1|ml|away'] = 3.0
  const offer2 = (await call(c, 'get_cash_out_offer', { betId: placed.bet.betId })).structuredContent!.offer
  const req2 = await call(c, 'cash_out', { betId: placed.bet.betId, offerId: offer2.offerId })
  const done = await approveLink(req2.structuredContent!.approveUrl)
  assert.equal(done.bet.status, 'cashed_out')
  assert.ok(done.bet.returned!.minor >= offer2.amount.minor)
  odds.prices['E1|ml|away'] = 5.5
})

test('races: two approvals inside one daily allowance, and cancel racing approve', async () => {
  await customer('r1', 'GB', { enabled: true, perBetMinor: 2_500, perDayMinor: 4_000 })
  const c = await connect({ token: tokenFor('r1') })
  const a = await quoteAndRequest(c, ['E1|ml|home'], 25)
  const b = await quoteAndRequest(c, ['E2|ml|away'], 25)
  const results = await Promise.allSettled([approveLink(a.p.structuredContent!.approveUrl), approveLink(b.p.structuredContent!.approveUrl)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, 'only one fits under the $40 daily allowance')
  const bal = (await call(c, 'get_account')).structuredContent!
  assert.equal(bal.balance.total.minor, 50_000 - 2_500)
  const q = await quoteAndRequest(c, ['E3|ml|home'], 10)
  const [cancel, approval] = await Promise.allSettled([call(c, 'cancel_pending_bet', { quoteId: q.q.quoteId }), approveLink(q.p.structuredContent!.approveUrl)])
  const status = (await call(c, 'get_bet_status', { quoteId: q.q.quoteId })).structuredContent!.status
  const placed = approval.status === 'fulfilled'
  assert.equal(status, placed ? 'placed' : 'cancelled', `cancel=${cancel.status} approve=${approval.status}`)
})

test('tokens: an expired token is refused with 401, so the host refreshes', async () => {
  await customer('t1')
  const expired = sign({ typ: 'access', sub: 't1', scope: ALL, aud: 'https://mcp.test/mcp', iss: 'https://mcp.test', client_id: 'test' }, -10)
  const res = await handleMcp(new Request('https://mcp.test/mcp', { method: 'POST', headers: { authorization: `Bearer ${expired}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), PLATFORMS.generic)
  assert.equal(res.status, 401)
  assert.match(res.headers.get('www-authenticate') ?? '', /invalid_token|resource_metadata/)
})

test('promotion opt-in: the customer answers an in-chat form bound to this request', async () => {
  await customer('p1')
  const c = await connect({ token: tokenFor('p1'), elicitation: 'form' as never, onElicit: async () => ({ action: 'accept', content: { confirm: true } }) })
  const r = await call(c, 'opt_in_promotion', { promotionId: 'PROMO-NBA-OPTIN' })
  assert.equal(r.structuredContent!.status, 'opted_in', JSON.stringify(r))
})

test('US states: in sandbox mode location is not load-bearing; internal mode still enforces regulator approval', async () => {
  await customer('us1', 'US-PA')
  const c = await connect({ token: tokenFor('us1') })
  assert.equal((await call(c, 'get_event_markets', { eventId: 'E1' })).isError, undefined)
  const bal = (await call(c, 'get_account')).structuredContent!
  assert.equal(bal.availability.can.view_account, true)
  assert.equal(bal.availability.can.place_pre_match, true)
  const { p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  assert.equal(p.isError, undefined, p.content[0].text)
  const placed = await approveLink(p.structuredContent!.approveUrl)
  assert.equal(placed.bet.status, 'open')

  const was = process.env.BET365_ACCOUNT_PROVIDER
  process.env.BET365_ACCOUNT_PROVIDER = 'internal'
  try {
    const { availability } = await import('../src/jurisdiction')
    const internal = availability({ jurisdiction: 'US-PA', locationVerified: true })
    assert.equal(internal.can.view_account, true)
    assert.equal(internal.can.place_pre_match, false)
    assert.match(internal.reasons.join(' '), /regulator approval/)
  } finally {
    if (was === undefined) delete process.env.BET365_ACCOUNT_PROVIDER
    else process.env.BET365_ACCOUNT_PROVIDER = was
  }
})

test("counsel overrides change the gate without a code change", async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ GB: { place_pre_match: 'no' } })
  try {
    await customer('ov1')
    const c = await connect({ token: tokenFor('ov1') })
    assert.match((await quoteAndRequest(c, ['E1|ml|home'], 10)).p.content[0].text, /JURISDICTION_BLOCKED/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('sports directory, market search; racing says where it comes from', async () => {
  const c = await connect()
  const sports = (await call(c, 'list_sports')).structuredContent!.sports
  assert.ok(sports.length > 30, 'every bet365 sport is listed')
  assert.equal(sports.find((s: any) => s.sport === 'american_football').eventCount, 2)
  assert.equal(sports.find((s: any) => s.sport === 'horse_racing').eventCount, 0)
  assert.equal((await call(c, 'search_events', { sport: 'NFL' })).structuredContent!.events.length, 2, 'sport by everyday name')
  assert.ok((await call(c, 'search_markets', { query: 'td passes' })).structuredContent!.results.length >= 1)
  assert.match((await call(c, 'get_racecard', { raceId: 'R1' })).content[0].text, /NOT_PRICED_BY_PROVIDER/)
})

test('statement, activity, profile, allowance, odds format', async () => {
  await customer('a1')
  const c = await connect({ token: tokenFor('a1', 'generic', ALL + ' account:preferences') })
  await approveLink((await quoteAndRequest(c, ['E1|ml|home'], 10)).p.structuredContent!.approveUrl)
  const tx = (await call(c, 'get_transactions')).structuredContent!.transactions
  assert.deepEqual(tx.map((t: any) => t.type), ['bet', 'deposit'])
  const act = (await call(c, 'get_transactions', { period: 'week' })).structuredContent!.summary
  assert.equal(act.staked.minor, 1000)
  assert.equal(act.betCount, 1)
  assert.equal((await call(c, 'get_account', { view: 'allowance' })).structuredContent!.allowance.enabled, true)
  assert.equal((await call(c, 'set_odds_format', { format: 'decimal' })).structuredContent!.account.oddsFormat, 'decimal')
  assert.match((await call(c, 'set_reality_check', { minutes: 30 })).content[0].text, /30 minutes/)
  assert.match((await call(c, 'set_reality_check', { minutes: 90 })).content[0].text, /TIGHTEN_ONLY/)
})

test('pending approvals, Edit Bet and Auto Cash Out all go through bet365 approval', async () => {
  await customer('e1')
  const c = await connect({ token: tokenFor('e1') })
  const placed = await approveLink((await quoteAndRequest(c, ['E1|ml|away', 'E2|ml|away', 'E3|ml|home'], 10)).p.structuredContent!.approveUrl)
  const waiting = await quoteAndRequest(c, ['E2|total|over'], 5)
  const pending = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.deepEqual(pending.map((p: any) => p.id), [waiting.q.quoteId])
  // Edit: drop the Manchester City leg; the bet's cash-out value is re-staked on the other two.
  const edit = await call(c, 'edit_bet', { betId: placed.bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', JSON.stringify(edit))
  const edited = await approveLink(edit.structuredContent!.approveUrl)
  assert.equal(edited.kind, 'edit')
  assert.equal(edited.bet.legs.length, 2)
  assert.equal((await call(c, 'get_bet_status', { betId: placed.bet.betId })).structuredContent!.bet.status, 'cashed_out')
  // Auto cash out on the new bet.
  const auto = await call(c, 'set_auto_cash_out', { betId: edited.bet.betId, amount: 20 })
  assert.equal(auto.structuredContent!.status, 'pending_approval')
  const set = await approveLink(auto.structuredContent!.approveUrl)
  assert.equal(set.bet.autoCashOutAt!.minor, 2000)
})

test('gambling harm support: tells the assistant what to ask, then what to do', async () => {
  const anon = await connect()
  const menu = await call(anon, 'gambling_harm_support')
  assert.ok(menu.structuredContent!.ask.length >= 7)
  const meetings = await call(anon, 'gambling_harm_support', { need: 'meetings', jurisdiction: 'GB' })
  assert.match(meetings.structuredContent!.steps.join(' '), /Ask which town/)
  const desc = (await anon.listTools()).tools.find((t) => t.name === 'gambling_harm_support')!.description!
  assert.match(desc, /worried about their own or someone else's gambling/)
})
