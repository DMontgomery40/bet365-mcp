// Shared set-up for tests that drive the server through the real MCP client and HTTP handler,
// with the fixture odds and the development sandbox on an in-memory store.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

process.env.PUBLIC_BASE_URL = 'https://mcp.test'
process.env.BET365_WEATHER = 'off'

export const { config, setProviders, configProblems } = await import('../src/config')
export const { useMemoryStore, getStore } = await import('../src/store')
export const sandbox = await import('../src/providers/sandbox')
export const { SandboxAlerts } = await import('../src/providers/sandbox/alerts')
export const { handleMcp } = await import('../src/http/mcp')
export const { PLATFORMS } = await import('../src/platforms')
export const { sign } = await import('../src/auth/tokens')
export const { signDevBrowserId } = await import('../src/auth/devBrowser')
export const { approve, decline } = await import('../src/betting/confirm')
export const { confirmGet, confirmPost } = await import('../src/betting/confirmPage')
export const { FixtureOdds } = await import('./fixtures')
import type { Providers } from '../src/providers/types'

export type Profile = (typeof PLATFORMS)['generic']
export type Result = { structuredContent?: Record<string, any>; isError?: boolean; content: { text: string }[]; _meta?: Record<string, unknown> }

export const odds = new FixtureOdds()
export let providers: Providers

/** A fresh store and fresh providers; `overrides` swaps any of them (a failing betting service, say). */
export function install(overrides: Partial<Providers> = {}) {
  providers = { odds, account: new sandbox.SandboxAccounts(), betting: new sandbox.SandboxBetting(odds), promotions: new sandbox.SandboxPromotions(), saferGambling: new sandbox.SandboxSaferGambling(), location: new sandbox.SandboxLocation(), alerts: new SandboxAlerts(odds), ...overrides }
  setProviders(providers)
  return providers
}
export function reset() {
  useMemoryStore()
  install()
}

export const ALL = 'account:read bets:read promotions:read safer_gambling:read bets:place bets:cashout promotions:optin safer_gambling:restrict'
/** Everything, display preferences and alerts included. */
export const EVERYTHING = `${ALL} account:preferences`
export const tokenFor = (sub: string, platform = 'generic', scope = ALL) =>
  sign({ typ: 'access', sub, scope, aud: platform === 'generic' ? 'https://mcp.test/mcp' : `https://mcp.test/mcp/${platform}`, iss: 'https://mcp.test', client_id: 'test' }, 600)

export async function customer(id: string, jurisdiction = 'GB', allowance: Parameters<typeof sandbox.setSandboxAllowance>[1] = { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, options: { history?: boolean } = {}) {
  await sandbox.createSandboxAccount(id, jurisdiction, undefined, options)
  await sandbox.setSandboxAllowance(id, allowance)
}

type Elicit = (p: { mode?: string; url?: string; message: string }) => Promise<{ action: string; content?: Record<string, unknown> }>

export async function connect(opts: { platform?: Profile; token?: string; elicitation?: 'url' | 'form'; onElicit?: Elicit; textOnly?: boolean } = {}) {
  const platform = opts.platform ?? PLATFORMS.generic
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (opts.token) req.headers.set('authorization', `Bearer ${opts.token}`)
    return handleMcp(req, platform)
  }
  // Clients that can open URLs or negotiate text-only speak 2026-07-28, where capabilities travel with each request.
  const negotiated = !!opts.elicitation || !!opts.textOnly
  const client = new Client({ name: 'test', version: '1.0.0' }, { capabilities: opts.elicitation ? { elicitation: { [opts.elicitation]: {} } } : {}, ...(negotiated ? { versionNegotiation: { mode: 'auto' } } : {}) } as never)
  if (opts.onElicit) client.setRequestHandler('elicitation/create', async (r: { params: { mode?: string; url?: string; message: string } }) => opts.onElicit!(r.params) as never)
  await client.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return client
}

export const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => (await c.callTool({ name, arguments: args })) as unknown as Result
export const link = (url: string) => {
  const u = new URL(url)
  return { id: decodeURIComponent(u.pathname.split('/').at(-1)!), token: u.searchParams.get('t')! }
}
export const approveLink = (url: string) => approve(link(url).id, link(url).token)

/**
 * The customer pressing Approve on the development page, in the browser they signed in with: the
 * page is opened first and its form's hidden fields are posted (a bet's carries the price-change
 * policy it showed, which `approve` holds the placement to). A page with no form (a used link, say)
 * is posted the token alone, as a page left open from before would be. `posted` is what was sent.
 */
export async function approveOnPage(userId: string, url: string) {
  const { id, token } = link(url)
  const cookie = `dev_sub=${signDevBrowserId(userId, config.signingSecret)}`
  const html = await (await confirmGet(id, token, new Request(url, { headers: { cookie } }))).text()
  const form = /<form method="post">(.*?)<\/form>/s.exec(html)?.[1]
  const posted: Record<string, string> = form ? Object.fromEntries([...form.matchAll(/<input type="hidden" name="(\w+)" value="([^"]*)">/g)].map((m) => [m[1], m[2]])) : { t: token }
  const res = await confirmPost(id, new Request(`https://mcp.test/confirm/${id}`, { method: 'POST', headers: { cookie, 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams({ ...posted, decision: 'approve' }) }))
  const text = (await res.text()).replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return { status: res.status, text, posted }
}

export async function quoteAndRequest(c: Client, legs: string[], stake: number, betType = legs.length > 1 ? 'parlay' : 'single') {
  const quoted = await call(c, 'quote_bet_slip', { betType, legs: legs.map((selectionId) => ({ selectionId })), stake })
  const q = quoted.structuredContent!.quote
  const p = await call(c, 'place_bet', { quoteId: q.quoteId })
  return { q, p }
}

/** Place a bet and approve it: an open bet to work with. */
export async function placed(c: Client, legs: string[], stake: number) {
  const { p } = await quoteAndRequest(c, legs, stake)
  return (await approveLink(p.structuredContent!.approveUrl)).bet
}
