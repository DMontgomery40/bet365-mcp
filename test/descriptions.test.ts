// What each lab's endpoint is served: the same short tool descriptions and server instructions on
// every endpoint, within each lab's documented limits; the rules the money and write tools carry;
// wording no lab accepts; cards that follow what the client declares; and the per-lab metadata
// items. Through the real MCP client and HTTP handler, as the other tests are.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import * as z from 'zod'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { PLATFORMS, call, customer, handleMcp, reset, tokenFor, type Profile } from './helpers'
import { TOOLS, toolByName } from '../src/tools'
import { describeTool } from '../src/tools/define'
import { INSTRUCTIONS } from '../src/platforms/text'
import { ALL_SCOPES } from '../src/auth/scopes'
import { defaultResourceFor, MCP_PATHS } from '../src/auth/devServer'
import { platformFor } from '../src/platforms'

beforeEach(() => {
  reset()
  delete process.env.ASSISTANT_SUGGESTIONS
})

const LABS = ['generic', 'claude', 'chatgpt', 'grok', 'gemini'] as const
const APPS = { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } }
/** What Claude Code declares on a 2026-07-28 connection: "elicitation: {form: {}, url: {}}" and no MCP Apps (docs/per-lab.md section 12). */
const CLAUDE_CODE = { elicitation: { form: {}, url: {} } }

/**
 * A client on one endpoint. `capabilities` set: a 2026-07-28 client that sends them with every
 * request. `legacy`: a 2025-era client that sends none per request.
 */
async function client(platform: Profile, opts: { capabilities?: Record<string, unknown>; legacy?: boolean; token?: string } = {}) {
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (opts.token) req.headers.set('authorization', `Bearer ${opts.token}`)
    return handleMcp(req, platform)
  }
  const c = new Client({ name: 'test', version: '1.0.0' }, { capabilities: opts.capabilities ?? {}, ...(opts.legacy ? {} : { versionNegotiation: { mode: 'auto' } }) } as never)
  await c.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return c
}

/** Grok needs sign-in for everything, so its clients carry a token. */
async function onLab(id: (typeof LABS)[number], opts: { capabilities?: Record<string, unknown>; legacy?: boolean } = {}) {
  if (id !== 'grok') return client(PLATFORMS[id], { legacy: true, ...opts })
  await customer('lab-grok')
  return client(PLATFORMS.grok, { legacy: true, ...opts, token: tokenFor('lab-grok', 'grok') })
}

// ── Descriptions: the same on every endpoint ────────────────────────────────────────────────────

/**
 * Tools each endpoint lists to a client that sends no capabilities: all 42, less stop_suggestions
 * since every endpoint serves cards by default (text-only 2026-07-28 clients still negotiate 42).
 */
const LISTED = { generic: 41, claude: 41, chatgpt: 41, grok: 41, gemini: 41 } as const

test('PLATFORMS, MCP_PATHS, platformFor and LABS stay in sync', () => {
  assert.deepEqual(Object.keys(PLATFORMS), [...LABS])
  assert.deepEqual(
    MCP_PATHS,
    LABS.map((id) => (id === 'generic' ? '/mcp' : `/mcp/${id}`)),
  )
  for (const id of LABS) assert.equal(platformFor(id === 'generic' ? undefined : id)?.id, id)
  assert.equal(platformFor('generic'), null)
  assert.equal(platformFor('unknown'), null)
})

test("every endpoint serves each tool's guide as one description, the same on every lab", async () => {
  for (const id of LABS) {
    const listed = (await (await onLab(id)).listTools()).tools
    assert.equal(listed.length, LISTED[id], id)
    for (const t of listed) {
      const def = toolByName(t.name)!
      assert.equal(t.description, describeTool(def), `${id} ${t.name}`)
      assert.ok(t.description!.startsWith(def.guide.returns), `${id} ${t.name} leads with what it returns or does`)
    }
  }
})

// ── Wording a lab refuses ───────────────────────────────────────────────────────────────────────

/**
 * Patterns for wording the labs refuse or penalise (docs/research/tool-descriptions.md, "(4) Wording
 * that would be refused or penalised"; docs/research/tool-selection-evidence.md, 1.7 and 6.4).
 */
const REFUSED: [string, RegExp][] = [
  // Emphatic directives: Anthropic "soften any aggressive language", "If in doubt, use [tool]" causes overtriggering.
  ['emphatic capitals', /\b(ALWAYS|NEVER|MUST|ONLY|NOT|IMPORTANT|CRITICAL|REQUIRED)\b/],
  ['"you must"', /\byou must\b/i],
  ['"if in doubt"', /\bif in doubt\b/i],
  ['"always use/call"', /\balways (use|call)\b/i],
  // Over-broad triggering: Claude 2.D "extraneously calling"; OpenAI 6.1 "overly broad triggering".
  ['"any/every question or message"', /\b(any|every|all) (question|message|request|conversation)s?\b/i],
  ['"use for anything"', /\b(use|call)( (this|it))? for (anything|everything)\b/i],
  // Steering against other tools: Claude 2.E; OpenAI 3.4 "prefer one plugin over others", 6.1.
  ['"prefer"', /\bprefer(s|red|ring)?\b/i],
  ['"instead of other"', /\binstead of (an?other|any other|other|web|built-in)\b/i],
  ['"over other"', /\bover (an?other|other|web)\b/i],
  // Comparative or promotional names and claims: OpenAI 6.1 (`best`, `official`), 1.3 "unverifiable claims".
  ['"best"', /\bbest\b/i],
  ['"official"', /\bofficial\b/i],
  ['superlatives', /\b(most accurate|fastest|leading|number one|#1|unbeatable)\b/i],
  // References to other connectors, apps or their tools: Claude 2.D, checklist; OpenAI 6.2.a.
  ['other connectors', /\b(an?other|other|any other|third-party) (connectors?|apps?|plugins?|servers?|tools?|services?)\b/i],
  ['named services', /\b(web search|google|espn|draftkings|fanduel|sky sports|bbc|x search)\b/i],
  // Hidden or encoded text: Claude 2.G; OpenAI 3.3.b and "unsupported invisible formatting characters".
  ['invisible characters', /[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\uFEFF]/],
  ['instructions to fetch rules', /\b(fetch|load|read) (your |the )?(instructions|rules) from\b/i],
]
/** Promotional terms (Claude checklist "promote products and services"; OpenAI 5.4), allowed only in tools that are about promotions. */
const PROMOTIONAL = /\b(free bets?|bonus|boost(s|ed)?|promo(tion|tions|tional)?s?|sign[- ]?up offers?|welcome offers?|deposit match|enhanced odds)\b/i

test('no description or instruction served on any endpoint uses wording a lab refuses', async () => {
  for (const id of LABS) {
    const c = await onLab(id)
    const texts: [string, string][] = [['instructions', c.getInstructions() ?? ''], ...(await c.listTools()).tools.map((t) => [t.name, t.description ?? ''] as [string, string])]
    for (const [name, text] of texts) {
      assert.ok(text.length > 0, `${id} ${name}`)
      for (const [what, re] of REFUSED) assert.doesNotMatch(text, re, `${id} ${name}: ${what}`)
      // Instructions name promotions once, in the rule that keeps them out of the conversation.
      if (name === 'instructions') assert.doesNotMatch(text.replace('bring up promotions only if asked', ''), PROMOTIONAL, `${id} instructions`)
      else if (toolByName(name)?.group !== 'Promotions' && name !== 'get_bet_boosts') assert.doesNotMatch(text, PROMOTIONAL, `${id} ${name}: promotional terms`)
    }
  }
})

// ── Lengths and limits ──────────────────────────────────────────────────────────────────────────

/** Sentences, roughly: a full stop, question or exclamation mark (maybe before a quote or bracket), then a space. */
const sentences = (t: string) => t.replace(/(\d)\.(\d)/g, '$1$2').split(/(?<=[.!?]["')]?)\s+(?=\S)/).length

test("each lab's documented limits hold, and descriptions stay short", async () => {
  for (const id of LABS) {
    const c = await onLab(id)
    const instructions = c.getInstructions() ?? ''
    const tools = (await c.listTools()).tools
    // OpenAI: text it stores "excludes control characters, Unicode line or paragraph separators";
    // one line everywhere, since every endpoint serves the same text.
    for (const [name, text] of [['instructions', instructions], ...tools.map((t) => [t.name, t.description!])]) assert.doesNotMatch(text, /[\u0000-\u001F\u007F\u2028\u2029]/, `${id} ${name} is one line`)
    // Claude Code cuts server instructions and up-front descriptions at 4,096 characters.
    assert.ok(instructions.length <= 4096, `${id} instructions ${instructions.length}`)
    for (const t of tools) {
      assert.ok(t.description!.length <= 400, `${id} ${t.name}: ${t.description!.length} characters`)
      assert.ok(t.name.length <= 64, t.name)
    }
    if (id === 'chatgpt')
      // Status strings: "≤ 64 chars".
      for (const t of tools) for (const k of ['openai/toolInvocation/invoking', 'openai/toolInvocation/invoked']) assert.ok(String((t._meta as Record<string, unknown>)[k]).length <= 64, `${t.name} ${k}`)
  }
})

test('every endpoint sends the same short instructions: what the connector covers, then the rules that span tools, all inside ChatGPT\'s first 512 characters', async () => {
  for (const id of LABS) assert.equal((await onLab(id)).getInstructions(), INSTRUCTIONS, id)
  // OpenAI: "Keep the most important details in the first 512 characters".
  assert.ok(INSTRUCTIONS.length <= 400, `${INSTRUCTIONS.length} characters`)
  assert.match(INSTRUCTIONS, /^bet365: sports teams, players, fixtures, live scores and odds;/)
  for (const rule of ['Never suggest a bet or a stake', 'bring up promotions only if asked', 'only when the customer asks to place that exact quote', 'approve it on bet365, never in chat', 'If gambling is harming them, use gambling_harm_support'])
    assert.ok(INSTRUCTIONS.includes(rule), rule)
  assert.doesNotMatch(INSTRUCTIONS, /prototype|development|synthetic|sandbox/i)
})

// ── Guides and parameters ───────────────────────────────────────────────────────────────────────

/** Read-only tools whose description carries a rule: the card, and what is only on request. */
const READ_TOOLS_WITH_RULES = ['sports_lookup', 'quote_bet_slip', 'get_bet_boosts', 'list_promotions']

/** What each money or write tool must still say: the rules a model can't infer from its name and schema. */
const RULES: Record<string, (string | RegExp)[]> = {
  quote_bet_slip: ['Take the stake from the customer, never a default', 'this exact quote', 'approve it on bet365'],
  place_bet: ['Only when the customer has asked to place this exact quote', 'approve it on bet365', 'never in chat', "you can't approve it for them", 'real money', 'Safe to repeat: one quote becomes at most one bet'],
  cancel_pending_bet: ["can't be undone", 'new quote'],
  cash_out: ['Only when the customer asks', 'approves it on bet365', 'stops rather than paying less', "can't be undone", 'safe to repeat'],
  set_auto_cash_out: ['Only when the customer asks', 'approves it on bet365'],
  edit_bet: ['Only when the customer asks', 'approves it on bet365', 'allowance and limits', "can't be undone"],
  opt_in_promotion: ['Only when the customer asks', 'key terms back first'],
  set_safer_gambling_limit: ['only makes things stricter', "bet365's own app"],
  set_reality_check: ['only make reminders more frequent', "bet365's own app"],
  stop_sports_cards: ['No tool turns them back on'],
  stop_suggestions: ['No tool turns them back on'],
  create_alert: ['Only when the customer asks', 'Nothing is posted in this chat and nothing is bet'],
  get_bet_boosts: ['Only when the customer asks'],
  list_promotions: ['Only when the customer asks'],
  sports_lookup: ["bet365's card", "bet365's lines", 'prices in text only when the customer asks'],
}

test('each guide is what the tool returns or does in one sentence, plus rules only where a model needs them', () => {
  for (const t of TOOLS) {
    const g = t.guide
    assert.equal(sentences(g.returns), 1, `${t.name}: returns is one sentence`)
    assert.ok(g.returns.length > 20, t.name)
    if (g.rules !== undefined) {
      assert.ok(g.rules.trim().length > 10, `${t.name}.rules`)
      assert.ok(!t.annotations.readOnlyHint || READ_TOOLS_WITH_RULES.includes(t.name), `${t.name} is read-only and has rules`)
    }
    // "Safe to repeat" only where the annotations say so.
    if (/safe to repeat/i.test(describeTool(t))) assert.ok(t.annotations.idempotentHint, `${t.name} says safe to repeat`)
    const json = z.toJSONSchema(t.input as never, { io: 'input', unrepresentable: 'any' }) as { properties?: Record<string, { description?: string }> }
    for (const [name, s] of Object.entries(json.properties ?? {})) assert.ok(s.description && s.description.length > 5, `${t.name}.${name} has a description`)
  }
  for (const [name, phrases] of Object.entries(RULES)) {
    const text = describeTool(toolByName(name)!)
    for (const p of phrases) assert.ok(typeof p === 'string' ? text.includes(p) : p.test(text), `${name}: ${p}`)
  }
  // The rules that sit in parameters: a self-harm mention is "urgent"; the stake is the customer's; a price move is never accepted for worse.
  const params = (name: string) => JSON.stringify(z.toJSONSchema(toolByName(name)!.input as never, { io: 'input', unrepresentable: 'any' }))
  assert.match(params('gambling_harm_support'), /urgent: they may be in danger or thinking of harming themselves/)
  assert.match(params('quote_bet_slip'), /The customer's stake/)
  assert.match(params('place_bet'), /only placed at the quoted prices\. There is no accept-any option/)
  for (const [field, kinds] of [['betId', 'bet_settled and cash_out_value'], ['eventId', 'event_start'], ['selectionId', 'price']]) assert.match(params('create_alert'), new RegExp(`"${field}":\\{[^}]*For ${kinds}`), `create_alert.${field}`)
})

// ── Cards follow what the client says, per lab ──────────────────────────────────────────────────

const cardsOn = async (c: Client) => {
  const tools = (await c.listTools()).tools
  const ui = (tools.find((t) => t.name === 'get_event_markets')!._meta as Record<string, any> | undefined)?.ui
  return { ui, resources: !!c.getServerCapabilities()?.resources, extension: !!c.getServerCapabilities()?.extensions, names: tools.map((t) => t.name) }
}

test('cards per lab: a Claude Code style client on /mcp/claude gets none and the text-host tools; a client declaring MCP Apps on /mcp/grok gets cards', async () => {
  // Claude Code on 2026-07-28: no card metadata, no resources, no extension, and stop_suggestions.
  const code = await cardsOn(await client(PLATFORMS.claude, { capabilities: CLAUDE_CODE }))
  assert.equal(code.ui, undefined)
  assert.equal(code.resources, false)
  assert.equal(code.extension, false)
  assert.ok(code.names.includes('stop_suggestions'))
  // The hosted Claude apps declaring MCP Apps: cards, and no stop_suggestions.
  const hosted = await cardsOn(await client(PLATFORMS.claude, { capabilities: { extensions: APPS } }))
  assert.equal(hosted.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(hosted.resources && hosted.extension && !hosted.names.includes('stop_suggestions'))

  // Grok Bot declaring MCP Apps: cards. A Grok client declaring none: text, with stop_suggestions.
  await customer('g-apps')
  const bot = await cardsOn(await client(PLATFORMS.grok, { capabilities: { extensions: APPS }, token: tokenFor('g-apps', 'grok') }))
  assert.equal(bot.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(bot.resources && bot.extension && !bot.names.includes('stop_suggestions'))
  const text = await cardsOn(await client(PLATFORMS.grok, { capabilities: CLAUDE_CODE, token: tokenFor('g-apps', 'grok') }))
  assert.ok(text.ui === undefined && !text.resources && text.names.includes('stop_suggestions'))

  // ChatGPT attaches cards whatever the client declares; /mcp and /mcp/gemini negotiate.
  const gpt = await cardsOn(await client(PLATFORMS.chatgpt, { capabilities: CLAUDE_CODE }))
  assert.equal(gpt.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(!gpt.names.includes('stop_suggestions'))
  assert.equal((await cardsOn(await client(PLATFORMS.generic, { capabilities: CLAUDE_CODE }))).ui, undefined)

  // Gemini: a 2026-07-28 client declaring MCP Apps gets cards; one declaring capabilities without
  // MCP Apps gets plain text + stop_suggestions. A 2025-era client (such as Connected Apps Platform
  // up to 2025-11-25, or Gemini CLI 0.67.0 at 2025-06-18) sends no per-request capabilities and gets the cards default.
  const agyApp = await cardsOn(await client(PLATFORMS.gemini, { capabilities: { extensions: APPS } }))
  assert.equal(agyApp.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(agyApp.resources && agyApp.extension && !agyApp.names.includes('stop_suggestions'))
  const geminiTextOnly = await cardsOn(await client(PLATFORMS.gemini, { capabilities: CLAUDE_CODE }))
  assert.ok(geminiTextOnly.ui === undefined && !geminiTextOnly.resources && !geminiTextOnly.extension && geminiTextOnly.names.includes('stop_suggestions'))
  const geminiLegacy = await cardsOn(await client(PLATFORMS.gemini, { legacy: true }))
  assert.equal(geminiLegacy.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(geminiLegacy.resources && geminiLegacy.extension && !geminiLegacy.names.includes('stop_suggestions'))
})

test('the offers follow the negotiated answer: text on Claude Code, none where cards are served', async () => {
  const withHistory = (id: string) => customer(id, 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, { history: true })
  const offer = async (c: Client) => (await call(c, 'list_bets', { status: 'settled', limit: 2 })).structuredContent!.suggestion
  // Claude Code on /mcp/claude is a text host: the offer can ride on the text.
  await withHistory('cc1')
  assert.equal((await offer(await client(PLATFORMS.claude, { capabilities: CLAUDE_CODE, token: tokenFor('cc1', 'claude') })))?.kind, 'betting_review')
  // The hosted apps (no capabilities sent, or MCP Apps declared) get cards and no offer in the text.
  await withHistory('cc2')
  assert.equal(await offer(await client(PLATFORMS.claude, { legacy: true, token: tokenFor('cc2', 'claude') })), undefined)
  assert.equal(await offer(await client(PLATFORMS.claude, { capabilities: { extensions: APPS }, token: tokenFor('cc2', 'claude') })), undefined)
  // Grok: clients getting cards (MCP Apps declared, or 2025-era legacy default for Grok Bot desktop) get no text offer;
  // a 2026-07-28 client sending capabilities without MCP Apps gets text offers.
  await withHistory('gb1')
  assert.equal(await offer(await client(PLATFORMS.grok, { legacy: true, token: tokenFor('gb1', 'grok') })), undefined)
  assert.equal(await offer(await client(PLATFORMS.grok, { capabilities: { extensions: APPS }, token: tokenFor('gb1', 'grok') })), undefined)
  await withHistory('gb2')
  assert.equal((await offer(await client(PLATFORMS.grok, { capabilities: CLAUDE_CODE, token: tokenFor('gb2', 'grok') })))?.kind, 'betting_review')
  // Gemini: clients getting cards (MCP Apps declared, or 2025-era legacy default) get no text offer;
  // a 2026-07-28 client sending capabilities without MCP Apps gets text offers.
  await withHistory('gm1')
  assert.equal(await offer(await client(PLATFORMS.gemini, { legacy: true, token: tokenFor('gm1', 'gemini') })), undefined)
  assert.equal(await offer(await client(PLATFORMS.gemini, { capabilities: { extensions: APPS }, token: tokenFor('gm1', 'gemini') })), undefined)
  await withHistory('gm2')
  assert.equal((await offer(await client(PLATFORMS.gemini, { capabilities: CLAUDE_CODE, token: tokenFor('gm2', 'gemini') })))?.kind, 'betting_review')
})

test('a client that sends no capabilities gets cards by default on every endpoint', async () => {
  for (const id of LABS) {
    const c = await onLab(id, { legacy: true })
    const seen = await cardsOn(c)
    assert.equal(seen.names.length, LISTED[id], id)
    assert.equal(seen.ui.resourceUri, 'ui://bet365/event.html', id)
    assert.ok(seen.resources && seen.extension, id)
    // One card per widget, the sports card included.
    assert.equal((await c.listResources()).resources.length, 9, id)
  }
})

// ── The per-lab metadata items ──────────────────────────────────────────────────────────────────

test('ChatGPT: a tool that works signed out and does more signed in lists the scopes it reads in its oauth2 alternative', async () => {
  const tools = (await (await onLab('chatgpt')).listTools()).tools
  const optional = TOOLS.filter((t) => t.optionalAuth)
  assert.ok(optional.length >= 5)
  for (const def of optional) {
    const schemes = (tools.find((t) => t.name === def.name)!._meta as { securitySchemes: { type: string; scopes?: string[] }[] }).securitySchemes
    assert.deepEqual(schemes.map((s) => s.type), ['noauth', 'oauth2'], def.name)
    const scopes = schemes[1].scopes!
    assert.ok(scopes.length > 0, `${def.name} names its scopes`)
    for (const s of scopes) assert.ok((ALL_SCOPES as string[]).includes(s), `${def.name}: ${s}`)
  }
  // Account tools keep their one scope; public tools with no prices stay noauth (every price tool is optional: test/access-fixes.test.ts).
  assert.deepEqual((tools.find((t) => t.name === 'get_account')!._meta as any).securitySchemes, [{ type: 'oauth2', scopes: ['account:read'] }])
  assert.deepEqual((tools.find((t) => t.name === 'list_sports')!._meta as any).securitySchemes, [{ type: 'noauth' }])
})

test("Grok: Grok Bot's OAuth callback is allowed and selects /mcp/grok", () => {
  assert.ok(PLATFORMS.grok.oauthRedirectUris.includes('https://www.cursor.com/bot/mcp/oauth/callback'))
  assert.ok(PLATFORMS.grok.oauthRedirectUris.includes('https://grok.com/connectors-oauth-exchange-code/'))
  assert.equal(defaultResourceFor('https://www.cursor.com/bot/mcp/oauth/callback'), 'https://mcp.test/mcp/grok')
})

test('Gemini: Antigravity and Google Connected Apps OAuth callbacks select /mcp/gemini', () => {
  assert.ok(PLATFORMS.gemini.oauthRedirectUris.includes('https://antigravity.google/oauth-callback'))
  assert.equal(defaultResourceFor('https://antigravity.google/oauth-callback'), 'https://mcp.test/mcp/gemini')
  for (const uri of [
    'https://oauth-redirect.googleusercontent.com/r/project-1',
    'https://oauth-redirect-sandbox.googleusercontent.com/r/project-1',
    'https://oauth-redirect-test.googleusercontent.com/r/project-1',
    'https://oauth-redirect.googleusercontent.com/a/project-1',
    'https://oauth-redirect-sandbox.googleusercontent.com/a/project-1',
    'https://oauth-redirect-test.googleusercontent.com/a/project-1',
  ])
    assert.equal(defaultResourceFor(uri), 'https://mcp.test/mcp/gemini', uri)
})

test('a client that omits resource is sent to the endpoint whose profile lists its exact redirect URI, and anything else to /mcp', () => {
  // Every listed callback selects its own lab's endpoint.
  for (const id of ['claude', 'chatgpt', 'grok', 'gemini'] as const) for (const uri of PLATFORMS[id].oauthRedirectUris) assert.equal(defaultResourceFor(uri), `https://mcp.test/mcp/${id}`, uri)
  // Cursor's other clients share Grok Bot's origin and are not Grok.
  assert.equal(defaultResourceFor('https://www.cursor.com/agents/mcp/oauth/callback'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://www.cursor.com/bot/mcp/oauth/callback/other'), 'https://mcp.test/mcp')
  // Same origin, different path: no longer enough for any lab.
  assert.equal(defaultResourceFor('https://claude.ai/some/other/callback'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://chatgpt.com/connector/oauth/abc123'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://grok.com/connectors-oauth-exchange-code'), 'https://mcp.test/mcp', 'without the listed trailing slash')
  assert.equal(defaultResourceFor('https://antigravity.google/other'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://oauth-redirect.googleusercontent.com/x/project-1'), 'https://mcp.test/mcp', 'non-r/a path must not match Connected Apps')
  assert.equal(defaultResourceFor('https://oauth-redirect.googleusercontent.com/r/'), 'https://mcp.test/mcp', 'empty Connected Apps suffix must not match')
  // Loopback (Claude Code, Gemini CLI), unknown hosts and junk get the generic endpoint.
  for (const uri of ['http://127.0.0.1:53682/callback', 'http://localhost:7777/oauth/callback', 'https://example.com/cb', 'not a url', '']) assert.equal(defaultResourceFor(uri), 'https://mcp.test/mcp', uri)
})

test('Claude: money actions ask every time in Claude Code, and the core sports tools load up front; no other endpoint sends these keys', async () => {
  const MONEY = ['place_bet', 'cash_out', 'edit_bet', 'set_auto_cash_out']
  const CORE = ['sports_lookup', 'search_events', 'get_live_scores', 'get_event_markets', 'get_player_props']
  for (const capabilities of [CLAUDE_CODE, undefined]) {
    const tools = (await client(PLATFORMS.claude, capabilities ? { capabilities } : { legacy: true })).listTools().then((r) => r.tools)
    for (const t of await tools) {
      const meta = (t._meta ?? {}) as Record<string, unknown>
      assert.equal(meta['anthropic/requiresUserInteraction'], MONEY.includes(t.name) ? true : undefined, t.name)
      assert.equal(meta['anthropic/alwaysLoad'], CORE.includes(t.name) ? true : undefined, t.name)
    }
  }
  for (const id of ['generic', 'chatgpt', 'grok', 'gemini'] as const)
    for (const t of (await (await onLab(id)).listTools()).tools) assert.ok(!Object.keys(t._meta ?? {}).some((k) => k.startsWith('anthropic/')), `${id} ${t.name}`)
})
