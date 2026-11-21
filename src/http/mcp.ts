// Streamable HTTP transport entry point for all MCP endpoints (`/mcp`, `/mcp/claude`,
// `/mcp/chatgpt`, `/mcp/grok`). Handles what the SDK's `createMcpHandler` intentionally leaves
// to the application: `Origin` validation, CORS, bearer token verification, and pre-SDK HTTP
// 401/403 OAuth challenges. Each POST carries one JSON-RPC message and is served by a fresh
// stateless `McpServer`; GET and DELETE return `405 Method Not Allowed` with no sessions.
// - Streamable HTTP: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
// - Stateless handler (SDK v2): https://ts.sdk.modelcontextprotocol.io/v2/serving/http#create-a-handler
// - 2025-era clients (no sessions): https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients#choose-a-legacy-posture
// - Pre-SDK 401/403 challenges:
//   https://claude.com/docs/connectors/building/lazy-authentication#answer-a-protected-call-with-401-before-the-mcp-sdk-runs
import { createMcpHandler, localhostAllowedOrigins, originValidationResponse } from '@modelcontextprotocol/server'
import { config } from '../config'
import { authenticate, scopeChallenge, signInChallenge } from '../auth/verify'
import { scopesToAskFor } from '../auth/scopes'
import { buildServer } from '../server'
import { toolByName } from '../tools'
import type { PlatformProfile } from '../platforms/types'
import type { Scope } from '../auth/scopes'

const handlers = new Map<string, ReturnType<typeof createMcpHandler>>()

// One stateless SDK handler per platform profile. Under the SDK's default `legacy: 'stateless'`
// posture, each HTTP request invokes the factory for a fresh `McpServer`, serving both 2026-07-28
// clients and 2025-era (`initialize`) clients without sessions, answering GET/DELETE with 405, and
// ignoring `Mcp-Session-Id`.
const handlerFor = (platform: PlatformProfile) => {
  let h = handlers.get(platform.id)
  if (!h) {
    h = createMcpHandler((ctx) => buildServer(platform, ctx.authInfo))
    handlers.set(platform.id, h)
  }
  return h
}

// Canonical MCP endpoint URL for RFC 8707 audience binding (`src/auth/verify.ts`) and RFC 9728
// `resource_metadata` discovery. An access token is valid for one endpoint URL only.
export const resourceUrlFor = (platform: PlatformProfile) => (platform.id === 'generic' ? config.mcpUrl : `${config.mcpUrl}/${platform.id}`)

// Allows standard Streamable HTTP headers (`mcp-protocol-version`, `mcp-method`, `mcp-name`, plus
// legacy `mcp-session-id` and `last-event-id` from 2025-era clients) and exposes `www-authenticate`
// so browser-based MCP clients can read OAuth discovery challenges.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id, last-event-id',
  'access-control-expose-headers': 'www-authenticate, mcp-session-id, mcp-protocol-version',
}

const withCors = (r: Response) => {
  const headers = new Headers(r.headers)
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v)
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers })
}

/**
 * Inspects the JSON-RPC POST body for `tools/call` scopes before the SDK runs. Once the SDK invokes
 * a tool handler every outcome is HTTP 200 (even `isError: true`), and hosts such as Claude only
 * start OAuth on HTTP 401 `WWW-Authenticate` or step up on HTTP 403 `insufficient_scope`.
 */
async function scopesCalledFor(request: Request, platform: PlatformProfile): Promise<Scope[]> {
  if (request.method !== 'POST') return []
  const body = await request.clone().json().catch(() => null)
  const msgs = Array.isArray(body) ? body : [body]
  const scopes = msgs.flatMap((m) => {
    const tool = m?.method === 'tools/call' ? toolByName(String(m.params?.name)) : undefined
    return tool?.scope && platform.tools.includes(tool.name) ? [tool.scope] : []
  })
  return [...new Set(scopes)]
}

/**
 * Browser origins allowed to call the MCP endpoints: this site, `MCP_ALLOWED_ORIGINS` (hostnames,
 * comma-separated, for browser-based MCP clients), and localhost outside production. Streamable
 * HTTP requires validating `Origin` to prevent DNS rebinding, and `createMcpHandler` validates no
 * `Origin` itself (https://ts.sdk.modelcontextprotocol.io/v2/serving/http#validate-host-and-origin-in-front-of-it).
 * Server-to-server AI hosts send no `Origin` header and pass.
 */
function allowedOrigins(): string[] {
  // The SDK's check wants bare lowercase hostnames; people reasonably write `https://Claude.ai` too.
  const hostnameOf = (entry: string) => {
    try {
      return new URL(entry.includes('://') ? entry : `https://${entry}`).hostname
    } catch {
      return ''
    }
  }
  const extra = (process.env.MCP_ALLOWED_ORIGINS ?? '').split(',').map((h) => hostnameOf(h.trim())).filter(Boolean)
  return [new URL(config.baseUrl).hostname, ...extra, ...(process.env.NODE_ENV === 'production' ? [] : localhostAllowedOrigins())]
}

export async function handleMcp(request: Request, platform: PlatformProfile): Promise<Response> {
  const badOrigin = originValidationResponse(request, allowedOrigins())
  if (badOrigin) return badOrigin
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (platform.disabled)
    return withCors(new Response(JSON.stringify({ error: 'platform_disabled', error_description: platform.disabled }), { status: 403, headers: { 'content-type': 'application/json' } }))
  const resourceUrl = resourceUrlFor(platform)
  // Verifies any presented bearer token against `resourceUrl`; missing token stays anonymous here.
  const auth = await authenticate(request, resourceUrl)
  if (!auth.ok) return withCors(auth.response)
  // Step-up consent (`PlatformProfile.consent === 'step-up'`) is off on every profile by default
  // until tested in a signed-in host. When enabled, unauthenticated calls get a scoped 401 and
  // tokens missing a tool's scope get HTTP 403 `insufficient_scope`
  // (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#runtime-insufficient-scope-errors).
  // `result-challenge` hosts (ChatGPT) skip pre-SDK challenges and trigger sign-in from tool results.
  const stepUp = platform.consent === 'step-up'
  if (!auth.auth) {
    if (platform.auth === 'required') return withCors(signInChallenge(resourceUrl, stepUp ? scopesToAskFor([]) : undefined))
    if (platform.auth === 'http-401-per-tool') {
      const needed = await scopesCalledFor(request, platform)
      if (needed.length) return withCors(signInChallenge(resourceUrl, stepUp ? scopesToAskFor(needed) : undefined))
    }
  } else if (stepUp && platform.auth !== 'result-challenge') {
    const missing = (await scopesCalledFor(request, platform)).filter((s) => !auth.auth!.scopes.includes(s))
    if (missing.length) return withCors(scopeChallenge(resourceUrl, scopesToAskFor(missing, auth.auth.scopes)))
  }
  // `authInfo` is pass-through: `createMcpHandler` never reads Authorization headers or verifies tokens.
  return withCors(await handlerFor(platform).fetch(request, { authInfo: auth.auth }))
}
