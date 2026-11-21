// What each lab's endpoint is served: tool descriptions rendered from each tool's guide in the form
// that lab documents, server instructions ordered and sized for that lab, wording no lab refuses,
// cards that follow what the client declares, and the per-lab metadata items. Through the real MCP
// client and HTTP handler, as the other tests are.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import * as z from 'zod'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { PLATFORMS, call, customer, handleMcp, reset, tokenFor, type Profile } from './helpers'
import { TOOLS, toolByName } from '../src/tools'
import { describeTool } from '../src/tools/define'
import { RULES, SPORTS_SEQUENCE, CATEGORIES } from '../src/platforms/text'
import { PROMOTION_TOOLS } from '../src/platforms/tools'
import { ALL_SCOPES } from '../src/auth/scopes'
import { defaultResourceFor } from '../src/auth/devServer'

beforeEach(() => {
  reset()
  delete process.env.ASSISTANT_SUGGESTIONS
})

const LABS = ['generic', 'claude', 'chatgpt', 'grok'] as const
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

const guided = TOOLS.filter((t) => t.guide)

// ── Descriptions: each endpoint serves its lab's form ───────────────────────────────────────────

/**
 * Tools each endpoint lists to a client that sends no capabilities: all 47, less stop_suggestions
 * where cards are served (generic, Claude and ChatGPT by default); Grok serves no cards by default.
 */
const LISTED = { generic: 46, claude: 46, chatgpt: 46, grok: 47 } as const

test("every endpoint serves each tool's guide in its own lab's form", async () => {
  for (const id of LABS) {
    const listed = (await (await onLab(id)).listTools()).tools
    assert.equal(listed.length, LISTED[id], id)
    for (const t of listed) {
      const def = toolByName(t.name)!
      assert.equal(t.description, describeTool(PLATFORMS[id], def), `${id} ${t.name}`)
      if (!def.guide) continue
      const g = def.guide
      const text = t.description!
      if (id === 'chatgpt') {
        // OpenAI: "start with 'Use this when…' and call out disallowed cases ('Do not use for reminders')".
        assert.ok(text.startsWith(`Use this when ${g.when}`), `${t.name} starts "Use this when"`)
        assert.ok(text.includes(`Do not use for ${g.notFor}`), t.name)
      } else {
        // Claude, Grok and /mcp lead with what the tool returns.
        assert.ok(text.startsWith(g.returns), `${id} ${t.name} leads with what it returns`)
      }
      if (id === 'grok') {
        // The compact form: every tool's text is always in context, so no example phrasings.
        for (const e of g.examples) assert.ok(!text.includes(`"${e}"`), `${t.name} on Grok has no examples`)
      } else for (const e of g.examples) assert.ok(text.includes(`"${e}"`), `${id} ${t.name} carries "${e}"`)
      if (id === 'claude') assert.ok(text.includes(`It does not cover ${g.notFor}`), t.name)
      if (id === 'generic' || id === 'grok') assert.ok(text.includes(`Not for ${g.notFor}`), `${id} ${t.name}`)
    }
  }
})

test('a tool written the old way, with a plain description, is served that description everywhere', () => {
  const plain = { title: 'Old tool', description: 'Says what it does in one go.' }
  for (const id of LABS) assert.equal(describeTool(PLATFORMS[id], plain), plain.description)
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
      else if (!(PROMOTION_TOOLS as readonly string[]).includes(name) && name !== 'get_bet_boosts') assert.doesNotMatch(text, PROMOTIONAL, `${id} ${name}: promotional terms`)
    }
  }
})

// ── Lengths and order, per lab ──────────────────────────────────────────────────────────────────

/** Sentences, roughly: a full stop, question or exclamation mark (maybe before a quote or bracket), then a space. */
const sentences = (t: string) => t.replace(/(\d)\.(\d)/g, '$1$2').split(/(?<=[.!?]["')]?)\s+(?=\S)/).length

test("each lab's length limits hold", async () => {
  for (const id of LABS) {
    const c = await onLab(id)
    const instructions = c.getInstructions() ?? ''
    const tools = (await c.listTools()).tools
    if (id === 'claude') {
      // Claude Code cuts server instructions and up-front descriptions at 4,096 characters, and tool
      // search reads only that much of any description; "Aim for at least 3–4 sentences".
      assert.ok(instructions.length <= 4096, `claude instructions ${instructions.length}`)
      for (const t of tools) {
        assert.ok(t.description!.length <= 4096, `${t.name} ${t.description!.length}`)
        const n = sentences(t.description!)
        assert.ok(n >= 3 && n <= 5, `${t.name}: ${n} sentences`)
      }
    }
    if (id === 'chatgpt') {
      // One line: no control characters or line separators in text OpenAI stores.
      for (const [name, text] of [['instructions', instructions], ...tools.map((t) => [t.name, t.description!])]) assert.doesNotMatch(text, /[\u0000-\u001F\u007F\u2028\u2029]/, `${name} is one line`)
      // Status strings: "≤ 64 chars".
      for (const t of tools) for (const k of ['openai/toolInvocation/invoking', 'openai/toolInvocation/invoked']) assert.ok(String((t._meta as Record<string, unknown>)[k]).length <= 64, `${t.name} ${k}`)
    }
    if (id === 'grok') {
      // The compact form is never longer than the full one /mcp serves.
      for (const t of tools) {
        const def = toolByName(t.name)!
        if (def.guide) assert.ok(t.description!.length < describeTool(PLATFORMS.generic, def).length, `${t.name} is compact on Grok`)
      }
    }
    for (const t of tools) assert.ok(t.name.length <= 64, t.name)
  }
})

test("ChatGPT's instructions carry the rules that protect the customer and the sports sequence inside 512 characters", async () => {
  const instructions = (await onLab('chatgpt')).getInstructions()!
  const lead = instructions.slice(0, 512)
  assert.ok(lead.includes(SPORTS_SEQUENCE.short), 'the sports sequence')
  for (const rule of RULES) assert.ok(lead.includes(rule), rule)
  for (const must of ['call sports_lookup', 'in your own words', 'in text only if asked', 'Never suggest a bet or a stake', 'promotions only if asked', 'never in chat', "bet365's own app", 'gambling_harm_support']) assert.ok(lead.includes(must), must)
  // What the connector covers follows, outside the lead.
  assert.ok(instructions.includes(CATEGORIES))
})

test('every lab is told the same rules, the sports sequence and what the connector covers, in its own order', async () => {
  const served = Object.fromEntries(await Promise.all(LABS.map(async (id) => [id, (await onLab(id)).getInstructions()!] as const)))
  for (const id of LABS) {
    for (const rule of RULES) assert.ok(served[id].includes(rule), `${id}: ${rule}`)
    assert.ok(served[id].includes(CATEGORIES), `${id} names the categories`)
    assert.ok(served[id].includes('call sports_lookup'), `${id} has the sports sequence`)
    assert.doesNotMatch(served[id], /never push betting/i, `${id}: the old line is gone`)
  }
  // Claude: the categories, and when to search for these tools, lead (Claude Code's tool search).
  assert.ok(served.claude.split('\n')[0].includes(CATEGORIES))
  assert.match(served.claude.split('\n')[1], /^Search them when the customer asks about a sport, team, player, fixture or score/)
  // Grok and /mcp, where nothing is documented: the MCP specification's form, the same text.
  assert.equal(served.grok, served.generic)
  assert.ok(served.generic.startsWith(`This server provides bet365 ${CATEGORIES}.`))
  // ChatGPT: the sequence and the rules lead.
  assert.ok(served.chatgpt.startsWith(SPORTS_SEQUENCE.short))
})

// ── Guides and parameters ───────────────────────────────────────────────────────────────────────

test('every tool has a guide with all its required parts, and every parameter has a description', () => {
  for (const t of TOOLS) {
    assert.ok(t.guide, `${t.name} has a guide`)
    const g = t.guide!
    for (const part of ['returns', 'when', 'notFor'] as const) assert.ok(typeof g[part] === 'string' && g[part].trim().length > 10, `${t.name}.${part}`)
    assert.ok(g.examples.length >= 2 && g.examples.length <= 3, `${t.name}: two or three examples`)
    for (const e of g.examples) assert.ok(e.length > 3 && !e.includes('"'), `${t.name}: "${e}"`)
    for (const part of ['caveats', 'next'] as const) if (g[part] !== undefined) assert.ok(g[part]!.trim().length > 10, `${t.name}.${part}`)
    const json = z.toJSONSchema(t.input as never, { io: 'input', unrepresentable: 'any' }) as { properties?: Record<string, { description?: string }> }
    for (const [name, s] of Object.entries(json.properties ?? {})) assert.ok(s.description && s.description.length > 5, `${t.name}.${name} has a description`)
  }
  assert.equal(guided.length, TOOLS.length)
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

  // ChatGPT attaches cards whatever the client declares; /mcp negotiates.
  const gpt = await cardsOn(await client(PLATFORMS.chatgpt, { capabilities: CLAUDE_CODE }))
  assert.equal(gpt.ui.resourceUri, 'ui://bet365/event.html')
  assert.ok(!gpt.names.includes('stop_suggestions'))
  assert.equal((await cardsOn(await client(PLATFORMS.generic, { capabilities: CLAUDE_CODE }))).ui, undefined)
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
  // Grok with MCP Apps declared gets cards, so no offer either; Grok without, as before, does.
  await withHistory('gb1')
  assert.equal(await offer(await client(PLATFORMS.grok, { capabilities: { extensions: APPS }, token: tokenFor('gb1', 'grok') })), undefined)
  await withHistory('gb2')
  assert.equal((await offer(await client(PLATFORMS.grok, { legacy: true, token: tokenFor('gb2', 'grok') })))?.kind, 'betting_review')
})

test('a client that sends no capabilities gets what it got before, on every endpoint', async () => {
  for (const id of LABS) {
    const c = await onLab(id, { legacy: true })
    const seen = await cardsOn(c)
    assert.equal(seen.names.length, LISTED[id], id)
    if (id === 'grok') {
      assert.equal(seen.ui, undefined, 'grok: text only')
      assert.ok(!seen.resources && !seen.extension)
      assert.ok(seen.names.includes('stop_suggestions'))
    } else {
      assert.equal(seen.ui.resourceUri, 'ui://bet365/event.html', id)
      assert.ok(seen.resources && seen.extension, id)
      // One card per widget, the sports card included.
      assert.equal((await c.listResources()).resources.length, 9, id)
    }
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
  assert.deepEqual((tools.find((t) => t.name === 'get_balance')!._meta as any).securitySchemes, [{ type: 'oauth2', scopes: ['account:read'] }])
  assert.deepEqual((tools.find((t) => t.name === 'list_sports')!._meta as any).securitySchemes, [{ type: 'noauth' }])
})

test("Grok: Grok Bot's OAuth callback is allowed and selects /mcp/grok", () => {
  assert.ok(PLATFORMS.grok.oauthRedirectUris.includes('https://www.cursor.com/bot/mcp/oauth/callback'))
  assert.ok(PLATFORMS.grok.oauthRedirectUris.includes('https://grok.com/connectors-oauth-exchange-code/'))
  assert.equal(defaultResourceFor('https://www.cursor.com/bot/mcp/oauth/callback'), 'https://mcp.test/mcp/grok')
})

test('a client that omits resource is sent to the endpoint whose profile lists its exact redirect URI, and anything else to /mcp', () => {
  // Every listed callback selects its own lab's endpoint.
  for (const id of ['claude', 'chatgpt', 'grok'] as const) for (const uri of PLATFORMS[id].oauthRedirectUris) assert.equal(defaultResourceFor(uri), `https://mcp.test/mcp/${id}`, uri)
  // Cursor's other clients share Grok Bot's origin and are not Grok.
  assert.equal(defaultResourceFor('https://www.cursor.com/agents/mcp/oauth/callback'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://www.cursor.com/bot/mcp/oauth/callback/other'), 'https://mcp.test/mcp')
  // Same origin, different path: no longer enough for any lab.
  assert.equal(defaultResourceFor('https://claude.ai/some/other/callback'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://chatgpt.com/connector/oauth/abc123'), 'https://mcp.test/mcp')
  assert.equal(defaultResourceFor('https://grok.com/connectors-oauth-exchange-code'), 'https://mcp.test/mcp', 'without the listed trailing slash')
  // Loopback (Claude Code), unknown hosts and junk get the generic endpoint.
  for (const uri of ['http://127.0.0.1:53682/callback', 'https://example.com/cb', 'not a url', '']) assert.equal(defaultResourceFor(uri), 'https://mcp.test/mcp', uri)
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
  for (const id of ['generic', 'chatgpt', 'grok'] as const)
    for (const t of (await (await onLab(id)).listTools()).tools) assert.ok(!Object.keys(t._meta ?? {}).some((k) => k.startsWith('anthropic/')), `${id} ${t.name}`)
})
