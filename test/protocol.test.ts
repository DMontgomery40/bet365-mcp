// What the server owes the protocol and the hosts, apart from betting: browser origins, what the
// customer is asked to agree to and when, the odds format prices are shown in, and the order of
// the server instructions.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { PLATFORMS, approveOnPage, call, config, confirmGet, connect, customer, handleMcp, link, reset, signDevBrowserId, tokenFor, type Profile } from './helpers'
import { SERVER_INSTRUCTIONS } from '../src/server'
import { protectedResourceMetadata } from '../src/auth/devServer'
import { FIRST_CONSENT_SCOPES } from '../src/auth/scopes'

beforeEach(() => {
  reset()
  delete process.env.MCP_ALLOWED_ORIGINS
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
  const first = await rpc(stepUp, 'get_balance')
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
  assert.equal((await rpc(stepUp, 'get_balance', { authorization: `Bearer ${looking}` })).status, 200)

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
  const first = await rpc(PLATFORMS.claude, 'get_balance')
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

test('server instructions: what protects the customer comes inside the first 512 characters', () => {
  const lead = SERVER_INSTRUCTIONS.slice(0, 512)
  for (const must of ['never push betting', 'gambling_harm_support', 'place_bet only when the customer asks', 'never in chat', "bet365's own app"]) assert.ok(lead.includes(must), must)
  assert.ok(SERVER_INSTRUCTIONS.length < 900)
})

test('a failed call is a tool error the model can read, with nothing outside the output schema', async () => {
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
  const gpt = await call(await connect({ platform: PLATFORMS.chatgpt }), 'get_balance')
  assert.ok(gpt._meta!['mcp/www_authenticate'] && gpt._meta!['com.bet365/error'])
})

test('sign-in details: a bare challenge when no token was sent, no scope asked means no more than the endpoint lists', async () => {
  // Nothing was wrong with a token (none was sent), so the challenge carries no error code.
  const first = await rpc(PLATFORMS.claude, 'get_balance')
  assert.equal(first.headers.get('www-authenticate'), 'Bearer resource_metadata="https://mcp.test/.well-known/oauth-protected-resource/mcp/claude"')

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
