// Development-only OAuth 2.1 authorization server, plus the RFC 9728 Protected Resource Metadata
// builder shared with production. Implements MCP authorization end to end (PKCE `S256`, RFC 8414
// metadata, Client ID Metadata Documents, deprecated RFC 7591 Dynamic Client Registration for
// backwards compatibility, RFC 8707 resource indicators, RFC 9207 `iss`, and rotating refresh
// tokens) so AI hosts can connect before bet365's own login is wired. Creates synthetic accounts
// and never asks for a password. With `AUTH_ISSUER` set, every authorization-server route returns
// 404 (only `protectedResourceMetadata` stays active, pointing at `AUTH_ISSUER`). So does each
// route with real accounts (`BET365_ACCOUNT_PROVIDER=internal`) and no `AUTH_ISSUER`: a synthetic
// sign-in must never reach a real account (`config.devSignIn`).
// - MCP authorization (OAuth 2.1 + PKCE): https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#overview
// - AS metadata (RFC 8414):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#authorization-server-metadata-discovery
// - Client ID Metadata Documents (CIMD):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#client-id-metadata-documents
// - Issuer parameter (RFC 9207): https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#authorization-response-validation
import dns from 'node:dns'
import { isIP } from 'node:net'
import { config } from '../config'
import { JURISDICTIONS, currencyFor } from '../jurisdiction'
import { moneyFromMajor } from '../canonical/price'
import { PLATFORMS } from '../platforms'
import { createSandboxAccount, setSandboxAllowance } from '../providers/sandbox'
import { getStore } from '../store'
import { ACCESS_TOKEN_TTL, ALL_SCOPES, FIRST_CONSENT_SCOPES, SCOPES, WRITE_SCOPES, type Scope } from './scopes'
import { readDevBrowserId, signDevBrowserId } from './devBrowser'
import { pkceMatches, randomId, sign, verify } from './tokens'
import { isPublicAddress } from './publicAddress'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*', ...headers } })
const oauthError = (error: string, description: string, status = 400) => json({ error, error_description: description }, status)
const notFound = () => new Response('Not found', { status: 404 })

export const MCP_PATHS = (Object.keys(PLATFORMS) as (keyof typeof PLATFORMS)[]).map((id) => (id === 'generic' ? '/mcp' : `/mcp/${id}`))
const resources = () => MCP_PATHS.map((p) => config.baseUrl + p)
/** The platform profile served at a resource URL (https://host/mcp/claude → claude). */
const platformForResource = (resource: string) => Object.values(PLATFORMS).find((pf) => resource === (pf.id === 'generic' ? config.mcpUrl : `${config.mcpUrl}/${pf.id}`))

/**
 * Google Connected Apps Platform OAuth redirect patterns (https://developers.google.com/connected-apps/mcp/oauth):
 * `https://oauth-redirect{,-sandbox,-test}.googleusercontent.com/{r,a}/*`. These hosts and paths
 * belong exclusively to Google Account Linking / Connected Apps, so matching them when `resource`
 * is omitted routes consumer Gemini and Gemini Developer Mode tokens to `/mcp/gemini`.
 */
const GOOGLE_CONNECTED_APPS_REDIRECT = /^https:\/\/oauth-redirect(?:-(?:sandbox|test))?\.googleusercontent\.com\/[ra]\/.+$/

/**
 * Stopgap endpoint selection when a client omits the RFC 8707 `resource` parameter
 * (https://www.rfc-editor.org/rfc/rfc8707.html; MCP clients MUST send `resource=`, see
 * docs/research/mcp-protocol.md, B4). Tokens stay bound to one endpoint, so a redirect URI that a
 * platform lists, exactly as listed (or one of Google Connected Apps' six dedicated redirect
 * patterns), selects that platform's endpoint, and anything else gets `/mcp`.
 * The whole URI is compared for static entries, not its origin: Grok's profile lists Grok Bot's
 * callback on Cursor's origin, and Cursor's other clients there must not be sent to /mcp/grok.
 * ChatGPT's per-connector `/connector/oauth/{callback_id}` callbacks, used only without RFC 9207
 * `iss`, which this server advertises, therefore get `/mcp` too.
 */
export function defaultResourceFor(redirectUri: string): string {
  const platform = Object.values(PLATFORMS).find((pf) => pf.id !== 'generic' && pf.oauthRedirectUris.includes(redirectUri))
  if (platform) return `${config.mcpUrl}/${platform.id}`
  if (GOOGLE_CONNECTED_APPS_REDIRECT.test(redirectUri)) return `${config.mcpUrl}/gemini`
  return config.mcpUrl
}

/**
 * RFC 8414 Authorization Server Metadata (`/.well-known/oauth-authorization-server`).
 * Fields MCP clients depend on:
 * - `code_challenge_methods_supported: ['S256']`: MCP clients MUST refuse to proceed if absent
 *   (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#authorization-code-protection).
 * - `client_id_metadata_document_supported: true` + `token_endpoint_auth_methods_supported: ['none']`:
 *   Claude normally selects CIMD only when both are advertised, otherwise falling back to DCR
 *   (https://claude.com/docs/connectors/building/authentication#dcr-and-cimd-details).
 * - `registration_endpoint`: RFC 7591 DCR is deprecated in MCP 2026-07-28, kept for backwards compatibility
 *   (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#dynamic-client-registration).
 * - `authorization_response_iss_parameter_supported: true`: MUST be advertised when returning `iss`
 *   (RFC 9207 Section 2.3), and causes ChatGPT to use its static redirect URI (docs/research/mcp-protocol.md, B9, F-O3).
 */
export function authorizationServerMetadata() {
  if (!config.devSignIn) return notFound()
  const b = config.baseUrl
  return json({
    issuer: config.issuer,
    authorization_endpoint: `${b}/oauth/authorize`,
    token_endpoint: `${b}/oauth/token`,
    registration_endpoint: `${b}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: ALL_SCOPES,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    service_documentation: b,
  })
}

/**
 * RFC 9728 Protected Resource Metadata (`/.well-known/oauth-protected-resource/<mcp-path>`),
 * pointed to by `WWW-Authenticate: Bearer resource_metadata="..."`
 * (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#authorization-server-location).
 * `authorization_servers` has one entry (Claude uses only the first). Stays active when `AUTH_ISSUER` is set.
 */
export function protectedResourceMetadata(path: string) {
  const resource = config.baseUrl + (path.startsWith('/') ? path : `/${path}`)
  if (!resources().includes(resource)) return notFound()
  return json({
    resource,
    authorization_servers: [config.issuer],
    // Hosts ask for everything listed here when a challenge names no scopes, so under step-up
    // consent this is the minimal first-consent set and write scopes are asked for when first needed.
    scopes_supported: platformForResource(resource)?.consent === 'step-up' ? FIRST_CONSENT_SCOPES : ALL_SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'bet365',
    resource_documentation: config.baseUrl,
  })
}

// ── Clients: dynamic registration (stateless, signed) or a client ID metadata document ──────────

interface ClientInfo {
  clientId: string
  name: string
  redirectUris: string[]
}

// MCP requires all redirect URIs to be `localhost` or HTTPS
// (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#communication-security).
const okRedirect = (u: string) => {
  try {
    const url = new URL(u)
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch {
    return false
  }
}

export async function register(request: Request) {
  if (!config.devSignIn) return notFound()
  const body = (await request.json().catch(() => null)) as { redirect_uris?: string[]; client_name?: string } | null
  const uris = body?.redirect_uris
  if (!Array.isArray(uris) || !uris.length || !uris.every((u) => typeof u === 'string' && okRedirect(u)))
    return oauthError('invalid_redirect_uri', 'redirect_uris must be https (or http on localhost)')
  const name = String(body?.client_name ?? 'AI assistant').slice(0, 80)
  const clientId = sign({ typ: 'client', r: uris, n: name }, 10 * 365 * 86400)
  return json(
    { client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
    201,
  )
}

const cimdCache = new Map<string, { at: number; info: ClientInfo }>()

/**
 * SSRF guard for Client ID Metadata Document fetches: blocks loopback, link-local, RFC 1918, and
 * internal hostnames (coupled with `redirect: 'error'` below;
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#client-id-metadata-document-security).
 */
const publicHost = (h: string) =>
  !/^(localhost|.*\.local|.*\.internal)$/i.test(h) &&
  !/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd][0-9a-f]{2}:)/i.test(h)

/**
 * Whether a client-supplied metadata URL may be fetched from inside the corporate network: HTTPS,
 * no credentials in it, a host name rather than an IP literal, not a local-only name, and every
 * address the name resolves to (IPv4 and IPv6) public (`isPublicAddress`).
 *
 * Resolving here and fetching after leaves a DNS-rebinding window: the name can answer with a public
 * address now and a private one when `fetch` looks it up again. Closing it means connecting to the
 * address checked here (pinning it). Node's built-in `fetch` does its own lookup; pinning it takes an
 * undici `Agent`, passed as its `dispatcher`, that connects only to checked addresses. undici is not
 * a dependency of this server, so the window is left open for the development sign-in.
 */
async function fetchableClientUrl(clientId: string): Promise<boolean> {
  let url: URL
  try {
    url = new URL(clientId)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password || isIP(url.hostname.replace(/^\[|\]$/g, '')) || !publicHost(url.hostname)) return false
  const addresses = await dns.promises.lookup(url.hostname, { all: true, verbatim: true }).catch(() => [])
  return addresses.length > 0 && addresses.every((a) => isPublicAddress(a.address))
}

/** The body as text, or null as soon as it passes `max` bytes: the rest is never read. */
async function readUpTo(res: Response, max: number): Promise<string | null> {
  const reader = res.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return new TextDecoder().decode(Buffer.concat(chunks))
    size += value.byteLength
    if (size > max) {
      reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
}

/**
 * Resolves either a Client ID Metadata Document (`client_id` is an HTTPS URL; IETF draft
 * https://datatracker.ietf.org/doc/html/draft-ietf-oauth-client-id-metadata-document-00) or a
 * stateless signed DCR `client_id`. Per MCP CIMD requirements, the fetched document's `client_id`
 * MUST match the URL exactly:
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#implementation-requirements
 */
async function resolveClient(clientId: string): Promise<ClientInfo | null> {
  if (/^https:\/\//.test(clientId)) {
    // Only a URL that passed every check below when it was fetched is ever cached.
    const hit = cimdCache.get(clientId)
    if (hit && Date.now() - hit.at < 3600e3) return hit.info
    try {
      if (!(await fetchableClientUrl(clientId))) return null
      const res = await fetch(clientId, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000), redirect: 'error' })
      if (!/^application\/([\w.-]+\+)?json\s*(;|$)/i.test(res.headers.get('content-type') ?? '')) return null
      const text = await readUpTo(res, 16_384)
      if (text === null) return null
      const doc = JSON.parse(text) as { client_id?: string; client_name?: string; redirect_uris?: string[] }
      if (doc.client_id !== clientId || !Array.isArray(doc.redirect_uris)) return null
      const info = { clientId, name: String(doc.client_name ?? new URL(clientId).hostname), redirectUris: doc.redirect_uris.filter(okRedirect) }
      cimdCache.set(clientId, { at: Date.now(), info })
      return info
    } catch {
      return null
    }
  }
  const c = verify<{ typ: string; r: string[]; n: string }>(clientId)
  return c?.typ === 'client' ? { clientId, name: c.n, redirectUris: c.r } : null
}

// ── Authorize: a consent page, then a one-time code ──────────────────────────────────────────

interface AuthzParams {
  clientId: string
  redirectUri: string
  state: string
  codeChallenge: string
  scope: Scope[]
  resource: string
}

/** An authorization error to send back to the client's own registered redirect URI, rather than show. */
interface RedirectableError {
  redirectUri: string
  state: string
  code: string
}

/**
 * The authorization request's parameters, each read once. One given twice could be shown one way
 * and acted on another, so such a request is refused (RFC 6749 section 3.1: "Request and response
 * parameters MUST NOT be included more than once"). That includes `resource`, which RFC 8707 lets
 * repeat: a token here is for exactly one endpoint.
 */
const SINGLE_VALUED = ['client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'code_challenge_method', 'scope', 'resource']

async function readAuthzParams(p: URLSearchParams): Promise<{ params?: AuthzParams; client?: ClientInfo; error?: string; redirect?: RedirectableError }> {
  const repeated = SINGLE_VALUED.filter((name) => p.getAll(name).length > 1)
  if (repeated.includes('client_id') || repeated.includes('redirect_uri')) return { error: `${repeated.join(', ')} given more than once.` }
  const clientId = p.get('client_id') ?? ''
  const client = await resolveClient(clientId)
  if (!client) return { error: 'Unknown client. Register it first.' }
  const redirectUri = p.get('redirect_uri') ?? client.redirectUris[0]
  // Exact redirect URI match is required against open redirection
  // (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#open-redirection).
  // Until both the client and this URI are known, errors are shown and never redirected.
  if (!client.redirectUris.includes(redirectUri)) return { error: 'redirect_uri is not registered for this client.' }
  const back = (code: string, error: string) => ({ error, redirect: { redirectUri, state: p.get('state') ?? '', code } })
  if (repeated.length) return back('invalid_request', `${repeated.join(', ')} given more than once`)
  if (p.get('response_type') !== 'code') return back('unsupported_response_type', 'response_type must be code')
  // OAuth 2.1 requires PKCE; MCP clients MUST use `S256` when capable, and this server accepts only
  // `S256` (https://www.rfc-editor.org/rfc/rfc7636.html#section-4.2).
  if (p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge')) return back('invalid_request', 'PKCE with S256 is required')
  const requested = (p.get('scope') ?? '').split(/\s+/).filter(Boolean)
  const scope = requested.filter((s): s is Scope => (ALL_SCOPES as string[]).includes(s))
  // Scopes asked for by name, none of them this server's: refused, never swapped for the default grant.
  if (p.has('scope') && !scope.length) return back('invalid_scope', 'None of the requested scopes is supported')
  const resource = (p.get('resource') ?? defaultResourceFor(redirectUri)).replace(/\/$/, '')
  // RFC 8707's error for a resource this server does not serve (https://www.rfc-editor.org/rfc/rfc8707.html#section-2).
  if (!resources().includes(resource)) return back('invalid_target', 'Unknown resource')
  // A client that sends no scope parameter gets what the endpoint's metadata lists: everything, or
  // under step-up consent only the first-consent set. Naming none must never be a way to get more.
  const unasked = platformForResource(resource)?.consent === 'step-up' ? FIRST_CONSENT_SCOPES : ALL_SCOPES
  return { client, params: { clientId, redirectUri, state: p.get('state') ?? '', codeChallenge: p.get('code_challenge')!, scope: p.has('scope') ? scope : unasked, resource } }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const html = (body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · bet365</title><style>${PAGE_CSS}</style></head><body><main class="card">${body}</main></body></html>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'" } },
  )

export const PAGE_CSS = `:root{--bg:#0f1a14;--card:#14231b;--ink:#eef4f0;--muted:#9fb3a7;--line:#25392d;--accent:#ffdf1b;--green:#126e51}
@media (prefers-color-scheme: light){:root{--bg:#eef2ef;--card:#fff;--ink:#14231b;--muted:#4b5f53;--line:#d5ded8;--green:#126e51}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:16px}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:24px}
.brand{font-weight:800;font-size:22px;letter-spacing:-.02em}.brand b{color:var(--accent)}
h1{font-size:19px;margin:14px 0 6px}p{margin:8px 0;color:var(--muted)}ul{padding-left:18px;margin:8px 0}li{margin:3px 0}
.note{font-size:13px;border:1px dashed var(--line);border-radius:10px;padding:10px 12px;margin:14px 0}
label{display:block;font-size:14px;margin:14px 0 6px;color:var(--muted)}input[type=checkbox]{margin-right:6px}select{width:100%;padding:10px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit}
.row{display:flex;gap:10px;margin-top:18px}button{flex:1;padding:12px;border-radius:10px;border:1px solid var(--line);font:inherit;font-weight:700;cursor:pointer;background:transparent;color:var(--ink)}
button.go{background:var(--green);border-color:var(--green);color:#fff}.slip{border:1px solid var(--line);border-radius:10px;padding:12px;margin:12px 0}
.slip div{display:flex;justify-content:space-between;gap:12px;padding:3px 0}.slip span:last-child{font-weight:700;text-align:right}.ok{color:#3ecf8e}.bad{color:#ff7a7a}`

/** Allowance choices in major units of the account's currency. */
const PER_BET = [10, 25, 100]
const PER_DAY = [25, 100, 500]

export async function authorizePage(request: Request) {
  if (!config.devSignIn) return notFound()
  const url = new URL(request.url)
  const r = await readAuthzParams(url.searchParams)
  // Once the client and its redirect URI are trusted, an error goes back to the client with its
  // `state` and the RFC 9207 `iss`, as `authorizeDecision` does for `access_denied`
  // (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#authorization-response-validation).
  if (r.redirect) {
    const back = new URL(r.redirect.redirectUri)
    back.searchParams.set('error', r.redirect.code)
    back.searchParams.set('error_description', r.error ?? '')
    if (r.redirect.state) back.searchParams.set('state', r.redirect.state)
    back.searchParams.set('iss', config.issuer)
    return Response.redirect(back.toString(), 302)
  }
  if (!r.params) return html(`<div class="brand">bet<b>365</b></div><h1>Can't connect</h1><p>${esc(r.error ?? 'Invalid request')}</p>`, 400)
  // The consent form only works from the browser that loaded it (nonce cookie), within 10 minutes.
  // It carries the grant exactly as shown here, signed, so what is granted is what was displayed.
  const nonce = randomId(12)
  const csrf = sign({ typ: 'consent', g: r.params, n: nonce }, 600)
  const writes = r.params.scope.filter((s) => (WRITE_SCOPES as string[]).includes(s))
  const options = JURISDICTIONS.filter((j) => j.bet365Live === true)
    .map((j) => `<option value="${esc(j.code)}">${esc(j.name)} (${esc(j.code)}), ${esc(currencyFor(j.code))}</option>`)
    .join('')
  const res = html(`<div class="brand">bet<b>365</b></div>
<h1>${esc(r.client!.name)} wants to connect to bet365</h1>
<p>It will be able to:</p><ul>${r.params.scope.map((s) => `<li>${esc(SCOPES[s])}</li>`).join('')}</ul>
${writes.length ? '<p>Every bet and cash out still needs your own approval on bet365.</p>' : ''}
<div class="note"><strong>Development sign-in.</strong> This server isn't connected to bet365 accounts yet, so it creates a development account instead of asking for your bet365 login. In production, this page is bet365's own login.</div>
<form method="post" action="/oauth/authorize"><input type="hidden" name="csrf" value="${esc(csrf)}">
<label for="j">Development account location (sets which rules apply)</label><p style="font-size:13px">In US states, assistants can show odds and the account, but placing bets waits on each state approving assistant betting. Pick Great Britain or Ireland to try betting end to end.</p><select id="j" name="jurisdiction" required><option value="" disabled selected>Choose where the account is</option>${options}<option value="US-CA">California (US-CA), ${esc(currencyFor('US-CA'))}: bet365 not licensed</option></select>
${writes.includes('bets:place') ? `<label><input type="checkbox" name="allow_bets" value="1"> Let assistants ask to place bets, which I approve on bet365 each time</label>
<label for="pb">Assistant allowance per slip, in the account's currency</label><select id="pb" name="per_bet">${PER_BET.map((v) => `<option value="${v}"${v === 25 ? ' selected' : ''}>${v}</option>`).join('')}</select>
<label for="pd">Assistant allowance per day, in the account's currency</label><select id="pd" name="per_day">${PER_DAY.map((v) => `<option value="${v}"${v === 100 ? ' selected' : ''}>${v}</option>`).join('')}</select>` : ''}
<div class="row"><button name="decision" value="deny">Cancel</button><button class="go" name="decision" value="allow">Allow</button></div></form>`)
  res.headers.append('set-cookie', `consent_nonce=${nonce}; Path=/oauth; HttpOnly; Secure; SameSite=Lax; Max-Age=600`)
  return res
}

export async function authorizeDecision(request: Request) {
  if (!config.devSignIn) return notFound()
  const form = await request.formData()
  const consent = verify<{ typ: string; g?: AuthzParams; n: string }>(String(form.get('csrf') ?? ''))
  const browserNonce = /(?:^|;\s*)consent_nonce=([\w-]+)/.exec(request.headers.get('cookie') ?? '')?.[1]
  if (consent?.typ !== 'consent' || !consent.g || consent.n !== browserNonce) return html('<h1>This sign-in expired</h1><p>Start again from your assistant.</p>', 400)
  // The grant the consent page showed, checked when it was shown and signed by this server.
  const grant = consent.g
  const back = new URL(grant.redirectUri)
  // RFC 9207 `iss` parameter on both success and error redirects (https://www.rfc-editor.org/rfc/rfc9207.html).
  back.searchParams.set('iss', config.issuer)
  if (grant.state) back.searchParams.set('state', grant.state)
  if (form.get('decision') !== 'allow') {
    back.searchParams.set('error', 'access_denied')
    return Response.redirect(back.toString(), 302)
  }
  // One development account per browser: reuse it, moving it if a different location was picked.
  const cookie = readDevBrowserId(request.headers.get('cookie'), config.signingSecret)
  const jurisdiction = String(form.get('jurisdiction') ?? '')
  if (!/^[A-Z]{2}(-[A-Z]+)?$/.test(jurisdiction)) return html('<h1>Choose where the account is</h1><p>Go back and pick a location.</p>', 400)
  // The development account id carries its location (dev.GB.x1y2...), so it can be rebuilt if the
  // store is reset. Picking a different location makes a different account.
  const sub = cookie && cookie.split('.')[1] === jurisdiction ? cookie : `dev.${jurisdiction}.${randomId(9).replace(/[^\w]/g, '')}`
  const existing = await getStore().get<{ jurisdiction: string }>(`acct:${sub}`)
  if (!existing) await createSandboxAccount(sub, jurisdiction, undefined, { history: true })
  // The assistant allowance: off unless the customer ticks it (bet365's app does this in production).
  if (grant.scope.includes('bets:place'))
    await setSandboxAllowance(sub, {
      enabled: form.get('allow_bets') === '1',
      perBetMinor: moneyFromMajor(PER_BET.includes(Number(form.get('per_bet'))) ? Number(form.get('per_bet')) : 25, currencyFor(jurisdiction)).minor,
      perDayMinor: moneyFromMajor(PER_DAY.includes(Number(form.get('per_day'))) ? Number(form.get('per_day')) : 100, currencyFor(jurisdiction)).minor,
    })
  const code = sign({ typ: 'code', jti: randomId(), c: grant.clientId, r: grant.redirectUri, cc: grant.codeChallenge, s: grant.scope.join(' '), sub, aud: grant.resource }, 300)
  back.searchParams.set('code', code)
  // The browser that signed in is the one that can approve (the development stand-in for bet365's login).
  return new Response(null, { status: 302, headers: { location: back.toString(), 'set-cookie': `dev_sub=${signDevBrowserId(sub, config.signingSecret)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000` } })
}

// ── Token endpoint ───────────────────────────────────────────────────────────────────────────

/** Write scopes survive refreshes for 12 hours after the customer granted them, then need a reconnect. */
const WRITE_GRANT_SECONDS = 12 * 3600

function issue(sub: string, clientId: string, scope: string, aud: string, grantedAt: number, reuseRefreshToken?: string) {
  const write = scope.split(' ').some((s) => (WRITE_SCOPES as string[]).includes(s))
  const ttl = write ? ACCESS_TOKEN_TTL.write : ACCESS_TOKEN_TTL.read
  return json({
    access_token: sign({ typ: 'access', sub, scope, aud, iss: config.issuer, client_id: clientId }, ttl),
    token_type: 'Bearer',
    expires_in: ttl,
    refresh_token: reuseRefreshToken ?? sign({ typ: 'refresh', jti: randomId(), sub, c: clientId, s: scope, aud, g: grantedAt }, 30 * 86400),
    scope,
  })
}

/** Reads `client_id` from the form body, falling back to `Authorization: Basic` (RFC 6749 §2.3.1). */
function tokenClientId(request: Request, form: URLSearchParams): string | null {
  const fromForm = form.get('client_id')
  if (fromForm) return fromForm
  const authz = request.headers.get('authorization')
  const m = /^Basic\s+(\S+)$/i.exec(authz?.trim() ?? '')
  if (!m) return null
  const decoded = Buffer.from(m[1], 'base64').toString('utf8')
  const sep = decoded.indexOf(':')
  if (sep < 0) return null
  const raw = decoded.slice(0, sep)
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'))
  } catch {
    return raw
  }
}

export async function token(request: Request) {
  if (!config.devSignIn) return notFound()
  const form = new URLSearchParams(await request.text())
  const clientId = tokenClientId(request, form)
  const grant = form.get('grant_type')
  if (grant === 'authorization_code') {
    const code = verify<{ typ: string; jti: string; c: string; r: string; cc: string; s: string; sub: string; aud: string }>(form.get('code') ?? '')
    if (code?.typ !== 'code') return oauthError('invalid_grant', 'Invalid or expired code')
    if (clientId !== code.c) return oauthError('invalid_grant', 'client_id is required and must match the code')
    if (form.get('redirect_uri') && form.get('redirect_uri') !== code.r) return oauthError('invalid_grant', 'redirect_uri mismatch')
    if (!pkceMatches(form.get('code_verifier') ?? '', code.cc)) return oauthError('invalid_grant', 'PKCE verification failed')
    const resource = form.get('resource')?.replace(/\/$/, '')
    if (resource && resource !== code.aud) return oauthError('invalid_target', 'resource does not match the authorization request')
    if (!(await getStore().setIfAbsent(`oauth-code:${code.jti}`, 1, 600))) return oauthError('invalid_grant', 'Code already used')
    return issue(code.sub, code.c, code.s, code.aud, Math.floor(Date.now() / 1000))
  }
  if (grant === 'refresh_token') {
    const rawRefresh = form.get('refresh_token') ?? ''
    const rt = verify<{ typ: string; jti: string; sub: string; c: string; s: string; aud: string; g: number }>(rawRefresh)
    if (rt?.typ !== 'refresh') return oauthError('invalid_grant', 'Invalid or expired refresh token')
    if (clientId !== rt.c) return oauthError('invalid_grant', 'client_id is required and must match the token')
    // RFC 8707: a refresh token keeps the audience it was granted for. A different `resource` is
    // refused, before the token is spent, as the authorization-code grant does for its own mismatch.
    const resource = form.get('resource')?.replace(/\/$/, '')
    if (resource && resource !== rt.aud) return oauthError('invalid_target', 'resource does not match the one this refresh token was granted for')
    // Google Connected Apps Persistent Linking requires returning the exact same refresh token
    // without rotation (https://developers.google.com/connected-apps/mcp/oauth); other public
    // clients rotate refresh tokens per MCP 2026-07-28 security considerations
    // (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#token-theft).
    const client = await resolveClient(rt.c)
    const persistentRefresh = !!client?.redirectUris.some((u) => GOOGLE_CONNECTED_APPS_REDIRECT.test(u))
    if (!persistentRefresh && !(await getStore().setIfAbsent(`refresh-used:${rt.jti}`, 1, 31 * 86400)))
      return oauthError('invalid_grant', 'Refresh token already used')
    // Narrowing on refresh is allowed; widening is not. Write scopes lapse 12 hours after the grant.
    const asked = form.get('scope')?.split(/\s+/).filter(Boolean)
    let scope = asked?.length ? asked.filter((s) => rt.s.split(' ').includes(s)) : rt.s.split(' ')
    if (Date.now() / 1000 - rt.g > WRITE_GRANT_SECONDS) scope = scope.filter((s) => !(WRITE_SCOPES as string[]).includes(s))
    return issue(rt.sub, rt.c, scope.join(' '), rt.aud, rt.g, persistentRefresh ? rawRefresh : undefined)
  }
  return oauthError('unsupported_grant_type', 'Use authorization_code or refresh_token')
}
