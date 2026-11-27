// What the server owes the protocol and the hosts, apart from betting: browser origins, what the
// customer is asked to agree to and when, the odds format prices are shown in, and the order of
// the server instructions.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { PLATFORMS, approveOnPage, call, config, configProblems, confirmGet, connect, customer, handleMcp, link, reset, sign, signDevBrowserId, tokenFor, type Profile } from './helpers'
import { protectedResourceMetadata } from '../src/auth/devServer'
import { FIRST_CONSENT_SCOPES } from '../src/auth/scopes'

beforeEach(() => {
  reset()
  delete process.env.MCP_ALLOWED_ORIGINS
  delete process.env.CHATGPT_UI_DOMAIN
})

const rpc = (platform: Profile, name: string, headers: Record<string, string> = {}) =>
  handleMcp(
    new Request(`https://mcp.test/mcp${platform.id === 'generic' ? '' : `/${platform.id}`}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: {} } }),
    }),
    platform,
  )

test('browser origins: only this site and listed origins may call the MCP endpoints', async () => {
  // A host's servers send no Origin; a page on another site does, and is refused before anything runs.
  assert.notEqual((await rpc(PLATFORMS.generic, 'list_sports')).status, 403)
  assert.equal((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://evil.example' })).status, 403)
  assert.equal((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'null' })).status, 403)
  assert.notEqual((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://mcp.test' })).status, 403)
  process.env.MCP_ALLOWED_ORIGINS = 'inspector.example, other.example'
  assert.notEqual((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://inspector.example' })).status, 403)
  assert.equal((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://evil.example' })).status, 403)
})

test('step-up consent: the first sign-in asks only to look, and a bet asks for that one thing more', async () => {
  const stepUp = { ...PLATFORMS.claude, consent: 'step-up' } as Profile
  await customer('s1')

  // Logged out, an account tool: 401 naming the scopes to ask for. No write scope among them.
  const first = await rpc(stepUp, 'get_account')
  assert.equal(first.status, 401)
  const asked = /scope="([^"]+)"/.exec(first.headers.get('www-authenticate')!)![1].split(' ')
  assert.deepEqual(asked.sort(), [...FIRST_CONSENT_SCOPES].sort())
  assert.ok(!asked.some((s) => /place|cashout|optin|restrict/.test(s)))
  // A tool anyone can use never asks for sign-in.
  assert.equal((await rpc(stepUp, 'list_sports')).status, 200)

  // Signed in to look only, asking to place a bet: 403 naming everything held plus the one thing needed.
  const looking = tokenFor('s1', 'claude', FIRST_CONSENT_SCOPES.join(' '))
  const more = await rpc(stepUp, 'place_bet', { authorization: `Bearer ${looking}` })
  assert.equal(more.status, 403)
  const challenge = more.headers.get('www-authenticate')!
  assert.match(challenge, /error="insufficient_scope"/)
  assert.match(challenge, /resource_metadata="https:\/\/mcp\.test\/\.well-known\/oauth-protected-resource\/mcp\/claude"/)
  const wanted = /scope="([^"]+)"/.exec(challenge)![1].split(' ')
  assert.ok(wanted.includes('bets:place') && FIRST_CONSENT_SCOPES.every((s) => wanted.includes(s)), 'never narrower than the token it replaces')
  assert.ok(!wanted.includes('bets:cashout'), 'and nothing that was not needed')
  // With the scope, the call runs.
  assert.equal((await rpc(stepUp, 'get_account', { authorization: `Bearer ${looking}` })).status, 200)

  // The metadata a host reads before sign-in lists only the first-consent scopes on such an endpoint.
  const claude = PLATFORMS.claude as { consent: string }
  claude.consent = 'step-up'
  try {
    assert.deepEqual((await protectedResourceMetadata('/mcp/claude').json()).scopes_supported, FIRST_CONSENT_SCOPES)
    assert.ok((await protectedResourceMetadata('/mcp/grok').json()).scopes_supported.includes('bets:place'))
  } finally {
    claude.consent = 'all-at-sign-in'
  }
})

test('by default nothing about sign-in changes: no scope in the 401, and a missing scope is a tool error', async () => {
  await customer('s2')
  const first = await rpc(PLATFORMS.claude, 'get_account')
  assert.equal(first.status, 401)
  assert.doesNotMatch(first.headers.get('www-authenticate')!, /scope=/)
  const looking = tokenFor('s2', 'claude', FIRST_CONSENT_SCOPES.join(' '))
  assert.equal((await rpc(PLATFORMS.claude, 'place_bet', { authorization: `Bearer ${looking}` })).status, 200)
})

test('prices are shown in the odds format of the account, everywhere the customer reads them', async () => {
  const FRACTION = /\d+\/\d+/
  const AMERICAN = /[+-]\d{3,}/
  const DECIMAL = /\b\d+\.\d{2,}\b/
  const pricesIn = (text: string) => text.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '')

  // Not signed in: decimal, which reads the same in every country.
  const anon = await connect()
  const open = pricesIn((await call(anon, 'get_event_markets', { eventId: 'E1' })).content[0].text)
  assert.match(open, DECIMAL)
  assert.doesNotMatch(open, AMERICAN)

  // A British account reads fractional odds; an American one, American odds.
  await customer('gb1', 'GB')
  await customer('us1', 'US-CO')
  const gb = await connect({ token: tokenFor('gb1') })
  const us = await connect({ token: tokenFor('us1') })
  const gbMarkets = await call(gb, 'get_event_markets', { eventId: 'E1' })
  assert.match(pricesIn(gbMarkets.content[0].text), FRACTION)
  assert.doesNotMatch(pricesIn(gbMarkets.content[0].text), AMERICAN)
  assert.match(pricesIn((await call(us, 'get_event_markets', { eventId: 'E1' })).content[0].text), AMERICAN)
  // The card is told the same thing, outside the structured result.
  assert.equal(gbMarkets._meta?.['com.bet365/oddsFormat'], 'fractional')
  assert.equal((await call(us, 'search_events', {}))._meta?.['com.bet365/oddsFormat'], 'american')

  // The slip is read back, and then approved, in that same format.
  const quoted = await call(gb, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5 })
  const fraction = quoted.structuredContent!.quote.legs[0].price.fractional
  assert.ok(quoted.structuredContent!.readBack.includes(` ${fraction}`), quoted.structuredContent!.readBack)
  const placed = await call(gb, 'place_bet', { quoteId: quoted.structuredContent!.quote.quoteId })
  const url = placed.structuredContent!.approveUrl
  const page = await confirmGet(link(url).id, link(url).token, new Request(url, { headers: { cookie: `dev_sub=${signDevBrowserId('gb1', config.signingSecret)}` } }))
  assert.ok((await page.text()).includes(fraction), 'the approval page shows the price the assistant read out')
  await approveOnPage('gb1', placed.structuredContent!.approveUrl)
  assert.match((await call(gb, 'list_bets')).content[0].text, new RegExp(` at ${fraction.replace('/', '\\/')},`))

  // Changing the setting changes what is shown from then on.
  const prefs = await connect({ token: tokenFor('gb1', 'generic', 'account:read account:preferences bets:read') })
  await call(prefs, 'set_odds_format', { format: 'decimal' })
  assert.doesNotMatch(pricesIn((await call(gb, 'get_event_markets', { eventId: 'E1' })).content[0].text), FRACTION)
})

test('server instructions: on ChatGPT, what protects the customer comes inside the first 512 characters', () => {
  // OpenAI's "first 512 characters" (every endpoint sends the same text: test/descriptions.test.ts).
  const lead = PLATFORMS.chatgpt.instructions.slice(0, 512)
  for (const must of ['Never suggest a bet or a stake', 'promotions only if asked', 'gambling_harm_support', 'Place a bet only when the customer asks', 'never in chat']) assert.ok(lead.includes(must), must)
  assert.ok(PLATFORMS.chatgpt.instructions.length <= 512)
})

test('a failed call is a tool error the model can read, with nothing outside the output schema', async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-CO': { place_pre_match: 'no' } })
  try {
    await customer('p1', 'US-CO')
    const c = await connect({ token: tokenFor('p1') })
    const quoted = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5 })
    const refused = await call(c, 'place_bet', { quoteId: quoted.structuredContent!.quote.quoteId })
    assert.equal(refused.isError, true)
    // A client that checks structured content against the tool's output schema must not have to
    // throw an error result away: there is none on an error. The reason is in the text, with the link.
    assert.equal(refused.structuredContent, undefined)
    assert.match(refused.content[0].text, /^JURISDICTION_BLOCKED: .+ In bet365: https:\/\//)
    // Cards read the same thing from `_meta`.
    const meta = refused._meta!['com.bet365/error'] as { code: string; message: string; appLink: string }
    assert.equal(meta.code, 'JURISDICTION_BLOCKED')
    assert.match(meta.appLink, /^https:\/\//)
    // ChatGPT's sign-in challenge still rides on the result, next to it.
    const gpt = await call(await connect({ platform: PLATFORMS.chatgpt }), 'get_account')
    assert.ok(gpt._meta!['mcp/www_authenticate'] && gpt._meta!['com.bet365/error'])
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('sign-in details: a bare challenge when no token was sent, no scope asked means no more than the endpoint lists', async () => {
  // Nothing was wrong with a token (none was sent), so the challenge carries no error code.
  const first = await rpc(PLATFORMS.claude, 'get_account')
  assert.equal(first.headers.get('www-authenticate'), 'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource/mcp/claude"')
  // Gemini uses the same pre-SDK HTTP 401 discovery pointed at `/mcp/gemini`.
  const geminiFirst = await rpc(PLATFORMS.gemini, 'get_account')
  assert.equal(geminiFirst.status, 401)
  assert.equal(geminiFirst.headers.get('www-authenticate'), 'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource/mcp/gemini"')
  assert.equal((await rpc(PLATFORMS.gemini, 'list_sports')).status, 200)

  // Under step-up consent, a client that names no scope is asked for the first-consent set only.
  const dev = await import('../src/auth/devServer')
  const { createHash, randomBytes } = await import('node:crypto')
  const consentFor = async (scope?: string) => {
    const redirect = 'https://claude.ai/api/mcp/auth_callback'
    const reg = await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Client' }) }))).json()
    const challenge = createHash('sha256').update(randomBytes(32).toString('base64url')).digest('base64url')
    const url = `https://mcp.test/oauth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=S256&state=s&resource=${encodeURIComponent('https://mcp.test/mcp/claude')}${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`
    return (await dev.authorizePage(new Request(url))).text()
  }
  assert.match(await consentFor(), /Place bets you confirm/, 'today: everything')
  const claude = PLATFORMS.claude as { consent: string }
  claude.consent = 'step-up'
  try {
    const page = await consentFor()
    assert.match(page, /See your account, balance/)
    assert.doesNotMatch(page, /Place bets you confirm|Cash out bets/)
    assert.match(await consentFor('bets:place'), /Place bets you confirm/, 'asked for by name, it is offered')
  } finally {
    claude.consent = 'all-at-sign-in'
  }
})

test('an error names what the model needs to act on, and an allowed origin may be written as a URL', async () => {
  const c = await connect()
  const r = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E9|ml|home' }], stake: 5 })
  assert.match(r.content[0].text, /^SELECTION_NOT_FOUND: .*Not found: E9\|ml\|home\./)
  process.env.MCP_ALLOWED_ORIGINS = 'https://Inspector.Example:6274, other.example'
  assert.notEqual((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://inspector.example:6274' })).status, 403)
  assert.equal((await rpc(PLATFORMS.generic, 'list_sports', { origin: 'https://evil.example' })).status, 403)
})

const APPS = { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } }

/** A 2026-07-28 client that sends `capabilities` with every request (or a 2025-era one, with `legacy`). */
async function client(platform: Profile, capabilities: Record<string, unknown>, opts: { token?: string; legacy?: boolean } = {}) {
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (opts.token) req.headers.set('authorization', `Bearer ${opts.token}`)
    return handleMcp(req, platform)
  }
  const c = new Client({ name: 'test', version: '1.0.0' }, { capabilities, ...(opts.legacy ? {} : { versionNegotiation: { mode: 'auto' } }) } as never)
  await c.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return c
}

test('MCP Apps: the server declares the extension, and the generic endpoint follows what the client declares', async () => {
  const cardMeta = async (c: Client) => (await c.listTools()).tools.find((t) => t.name === 'get_event_markets')!._meta as Record<string, any> | undefined

  // A client that shows cards: the extension and resources are declared, and tools carry only the standard key.
  const apps = await client(PLATFORMS.generic, { extensions: APPS })
  assert.deepEqual(apps.getServerCapabilities()?.extensions, { 'io.modelcontextprotocol/ui': {} })
  assert.ok(apps.getServerCapabilities()?.resources)
  const meta = (await cardMeta(apps))!
  assert.equal(meta.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(!('ui/resourceUri' in meta), 'the deprecated flat key is not sent')
  assert.equal((await apps.listResources()).resources.length, 9)

  // A 2026-07-28 client that declares no MCP Apps: no card metadata, no resources, no extension, same tools.
  const plain = await client(PLATFORMS.generic, { elicitation: { url: {} } })
  assert.equal(plain.getServerCapabilities()?.extensions, undefined)
  assert.equal(plain.getServerCapabilities()?.resources, undefined)
  assert.equal((await cardMeta(plain))?.ui, undefined)
  // Served no cards, it also lists the text-host tool that stops offers.
  assert.equal((await plain.listTools()).tools.length, 42)
  assert.equal((await call(plain, 'get_event_markets', { eventId: 'E1' })).isError, undefined, 'the tool still answers in text')
  // Declaring the extension without the MCP Apps MIME type is not declaring MCP Apps.
  assert.equal((await cardMeta(await client(PLATFORMS.generic, { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html'] } } })))?.ui, undefined)

  // A 2025-era client sends no capabilities with each request: cards as before.
  const old = await client(PLATFORMS.generic, {}, { legacy: true })
  assert.equal((await cardMeta(old))!.ui.resourceUri, 'ui://bet365/event.html')
  assert.deepEqual(old.getServerCapabilities()?.extensions, { 'io.modelcontextprotocol/ui': {} })

  // ChatGPT's endpoint attaches cards whatever the client declares (Claude's now negotiates: test/descriptions.test.ts).
  for (const platform of [PLATFORMS.chatgpt]) {
    const c = await client(platform, { elicitation: { url: {} } })
    assert.equal((await cardMeta(c))!.ui.resourceUri, 'ui://bet365/event.html', platform.id)
    assert.ok(c.getServerCapabilities()?.resources, platform.id)
  }
  // ChatGPT keeps OpenAI's own alias.
  assert.equal((await cardMeta(await client(PLATFORMS.chatgpt, {})))!['openai/outputTemplate'], 'ui://bet365/event.html')

  // Grok's and Gemini's endpoints negotiate: a client that declares MCP Apps gets the resources and the extension.
  await customer('g1')
  const grok = await client(PLATFORMS.grok, { extensions: APPS }, { token: tokenFor('g1', 'grok') })
  assert.ok(grok.getServerCapabilities()?.resources)
  assert.deepEqual(grok.getServerCapabilities()?.extensions, { 'io.modelcontextprotocol/ui': {} })
  const geminiApps = await client(PLATFORMS.gemini, { extensions: APPS })
  assert.ok(geminiApps.getServerCapabilities()?.resources)
  assert.deepEqual(geminiApps.getServerCapabilities()?.extensions, { 'io.modelcontextprotocol/ui': {} })
  assert.equal((await cardMeta(await client(PLATFORMS.gemini, { elicitation: { url: {} } })))?.ui, undefined)
})

test("ChatGPT cards carry bet365's dedicated origin when one is configured, and only a bare HTTPS origin", async () => {
  const read = async () => (await (await client(PLATFORMS.chatgpt, {})).readResource({ uri: 'ui://bet365/event.html' })).contents[0]._meta as Record<string, any>
  assert.equal((await read()).ui.domain, undefined, 'unset: nothing is sent')
  process.env.CHATGPT_UI_DOMAIN = 'https://cards.example.com'
  assert.equal((await read()).ui.domain, 'https://cards.example.com')
  // Only ChatGPT is sent `ui.domain` and `openai/*` resource metadata; Gemini includes `data:` in
  // `csp.resourceDomains` for the embedded bet365 logo per Google Connected Apps CSP guidelines.
  for (const platform of [PLATFORMS.claude, PLATFORMS.gemini]) {
    const res = (await (await client(platform, { extensions: APPS })).readResource({ uri: 'ui://bet365/event.html' })).contents[0]._meta as Record<string, any>
    assert.equal(res.ui.domain, undefined, platform.id)
    assert.equal(res['openai/widgetCSP'], undefined, platform.id)
    assert.equal(res['openai/widgetDescription'], undefined, platform.id)
    assert.equal(res['openai/widgetPrefersBorder'], undefined, platform.id)
    assert.deepEqual(res.ui.csp.resourceDomains, platform.id === 'gemini' ? ['data:'] : [], platform.id)
  }
  for (const bad of ['http://cards.example.com', 'https://cards.example.com/app', 'cards.example.com']) {
    process.env.CHATGPT_UI_DOMAIN = bad
    await assert.rejects(read(), bad)
    assert.ok(configProblems().some((p) => p.includes('CHATGPT_UI_DOMAIN')), bad)
  }
})

test('ChatGPT sign-in challenge in a result names the metadata URL and the scope, as well as the error', async () => {
  const anon = await call(await client(PLATFORMS.chatgpt, {}), 'get_account')
  assert.deepEqual(anon._meta!['mcp/www_authenticate'], [
    'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource/mcp/chatgpt", error="invalid_token", error_description="Sign in to bet365", scope="account:read"',
  ])
  // A token without the scope: asked for what it needs, and never less than it already holds.
  await customer('c1')
  const narrow = await call(await client(PLATFORMS.chatgpt, {}, { token: tokenFor('c1', 'chatgpt', 'promotions:read') }), 'get_account')
  const challenge = (narrow._meta!['mcp/www_authenticate'] as string[])[0]
  assert.match(challenge, /^Bearer resource_metadata="https:\/\/mcp\.test\/\.well-known\/oauth-protected-resource\/mcp\/chatgpt", error="insufficient_scope", /)
  assert.match(challenge, /scope="account:read promotions:read"$/)
})

const callWith = (platform: Profile, params: unknown, token?: string) =>
  handleMcp(
    new Request(`https://mcp.test/mcp${platform.id === 'generic' ? '' : `/${platform.id}`}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
    }),
    platform,
  )

test('step-up consent: an alert about a bet asks for the scope that shows bets, before the tool runs', async () => {
  const stepUp = { ...PLATFORMS.claude, consent: 'step-up' } as Profile
  await customer('a1')
  const prefsOnly = tokenFor('a1', 'claude', 'account:read account:preferences')
  const blocked = await callWith(stepUp, { name: 'create_alert', arguments: { kind: 'bet_settled', betId: 'B1' } }, prefsOnly)
  assert.equal(blocked.status, 403)
  const wanted = /scope="([^"]+)"/.exec(blocked.headers.get('www-authenticate')!)![1].split(' ')
  assert.ok(wanted.includes('bets:read') && wanted.includes('account:preferences'))
  assert.equal((await callWith(stepUp, { name: 'create_alert', arguments: { kind: 'cash_out_value', betId: 'B1', amount: 5 } }, prefsOnly)).status, 403)
  // Other kinds need nothing more.
  assert.equal((await callWith(stepUp, { name: 'create_alert', arguments: { kind: 'event_start', eventId: 'E1' } }, prefsOnly)).status, 200)
  // Arguments that are missing, malformed or odd never break the check; the SDK and the tool deal with them.
  for (const params of [{ name: 'create_alert' }, { name: 'create_alert', arguments: null }, { name: 'create_alert', arguments: 'bet_settled' }, { name: 'create_alert', arguments: [1] }, { name: 'create_alert', arguments: { kind: { toString: 1 } } }, 'create_alert', null])
    assert.ok((await callWith(stepUp, params, prefsOnly)).status < 500, JSON.stringify(params))

  // By default nothing changes: the same call reaches the tool, which refuses it as a tool error.
  const r = await callWith(PLATFORMS.claude, { name: 'create_alert', arguments: { kind: 'bet_settled', betId: 'B1' } }, prefsOnly)
  assert.equal(r.status, 200)
  assert.match(await r.text(), /INSUFFICIENT_SCOPE/)
})

test('development sign-in: errors go back to a trusted client with its state and the issuer; untrusted ones are shown', async () => {
  const dev = await import('../src/auth/devServer')
  const redirect = 'https://claude.ai/api/mcp/auth_callback'
  const reg = await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Client' }) }))).json()
  const authorize = (q: Record<string, string>) =>
    dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: redirect, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', state: 'st8', resource: 'https://mcp.test/mcp/claude', ...q })}`))

  for (const [q, error] of [[{ response_type: 'token' }, 'unsupported_response_type'], [{ code_challenge_method: 'plain' }, 'invalid_request'], [{ resource: 'https://elsewhere.example/mcp' }, 'invalid_target']] as const) {
    const res = await authorize(q)
    assert.equal(res.status, 302, error)
    const back = new URL(res.headers.get('location')!)
    assert.equal(back.origin + back.pathname, redirect)
    assert.equal(back.searchParams.get('error'), error)
    assert.ok(back.searchParams.get('error_description'))
    assert.equal(back.searchParams.get('state'), 'st8')
    assert.equal(back.searchParams.get('iss'), config.issuer)
  }
  // An unknown client, or a redirect URI the client never registered: shown, never followed.
  assert.equal((await authorize({ redirect_uri: 'https://evil.example/cb', response_type: 'token' })).status, 400)
  assert.equal((await authorize({ client_id: 'nobody', response_type: 'token' })).status, 400)
  // A good request still shows the consent page.
  assert.equal((await authorize({})).status, 200)
})

test('development sign-in: a refresh token works only for the resource it was granted for', async () => {
  const dev = await import('../src/auth/devServer')
  const refresh = sign({ typ: 'refresh', jti: 'r1', sub: 'x1', c: 'client', s: 'account:read', aud: 'https://mcp.test/mcp/claude', g: Math.floor(Date.now() / 1000) }, 600)
  const exchange = (resource?: string) =>
    dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: 'client', ...(resource ? { resource } : {}) }) }))
  const wrong = await exchange('https://mcp.test/mcp/chatgpt')
  assert.equal(wrong.status, 400)
  assert.equal((await wrong.json()).error, 'invalid_target')
  // Refused before the token was spent: the right resource (here with a trailing slash) still works.
  const right = await exchange('https://mcp.test/mcp/claude/')
  assert.equal(right.status, 200)
  assert.equal((await right.json()).scope, 'account:read')
})

test('MCP Beta Skills (io.modelcontextprotocol/skills): negotiated only when client declares it, serves all 6 bet365 skills', async () => {
  const SKILLS = { 'io.modelcontextprotocol/skills': {} }
  const c = await client(PLATFORMS.chatgpt, { extensions: { ...APPS, ...SKILLS } })
  const ext = c.getServerCapabilities()?.extensions as Record<string, unknown> | undefined
  assert.ok(ext?.['io.modelcontextprotocol/skills'], 'server advertises skills capability when negotiated')
  assert.ok(ext?.['io.modelcontextprotocol/ui'], 'server keeps MCP Apps capability alongside skills')

  // List and read skills directly over Streamable HTTP (2025-era stateless & 2026-07-28)
  const post = (body: unknown) =>
    handleMcp(
      new Request('https://mcp.test/mcp/chatgpt', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify(body),
      }),
      PLATFORMS.chatgpt,
    )
  const parseSse = async (res: Response) => {
    const txt = await res.text()
    const line = txt.split(/\r?\n/).filter((l) => l.startsWith('data: ')).pop()?.slice(6) ?? txt
    return JSON.parse(line)
  }

  const listRes = await post({ jsonrpc: '2.0', id: 1, method: 'skills/list', params: {} })
  assert.equal(listRes.status, 200)
  const listed = (await parseSse(listRes)).result?.skills as { uri: string; frontmatter: { name: string } }[]
  assert.equal(listed.length, 6)
  assert.ok(listed.some((s) => s.frontmatter.name === 'bet365-sports-questions'))

  const getRes = await post({ jsonrpc: '2.0', id: 2, method: 'skills/get', params: { uri: 'skill://bet365-sports-questions/SKILL.md' } })
  assert.equal(getRes.status, 200)
  assert.equal((await parseSse(getRes)).result?.skill?.frontmatter?.name, 'bet365-sports-questions')

  const readRes = await post({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'skill://bet365-sports-questions/SKILL.md' } })
  assert.equal(readRes.status, 200)
  assert.match((await parseSse(readRes)).result?.contents?.[0]?.text ?? '', /Call one lookup tool per turn/)
})
