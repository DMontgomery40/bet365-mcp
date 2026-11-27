// Streamable HTTP transport entry point for all MCP endpoints (`/mcp`, `/mcp/claude`,
// `/mcp/chatgpt`, `/mcp/grok`, `/mcp/gemini`). Handles what the SDK's `createMcpHandler` intentionally leaves
// to the application: `Origin` validation, CORS, bearer token verification, and pre-SDK HTTP
// 401/403 OAuth challenges. Each POST carries one JSON-RPC message and is served by a fresh
// stateless `McpServer`; GET and DELETE return `405 Method Not Allowed` with no sessions.
// - Streamable HTTP: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http
// - Stateless handler (SDK v2): https://ts.sdk.modelcontextprotocol.io/v2/serving/http#create-a-handler
// - 2025-era clients (no sessions): https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients#choose-a-legacy-posture
// - Pre-SDK 401/403 challenges:
//   https://claude.com/docs/connectors/building/lazy-authentication#answer-a-protected-call-with-401-before-the-mcp-sdk-runs
import { AsyncLocalStorage } from 'node:async_hooks'
import { CLIENT_CAPABILITIES_META_KEY, createMcpHandler, localhostAllowedOrigins, originValidationResponse, type ClientCapabilities } from '@modelcontextprotocol/server'
import { RESOURCE_MIME_TYPE, getUiCapability } from '@modelcontextprotocol/ext-apps/server'
import { SKILLS_EXTENSION_ID, type SkillsExtension } from '@modelcontextprotocol/server/ext/skills'
import { config } from '../config'
import { authenticate, scopeChallenge, signInChallenge } from '../auth/verify'
import { scopesToAskFor } from '../auth/scopes'
import { buildServer } from '../server'
import { getSkillsExtension } from '../skills'
import { toolByName } from '../tools'
import type { ToolDef } from '../tools/define'
import type { PlatformProfile } from '../platforms/types'
import type { Scope } from '../auth/scopes'

const handlers = new Map<string, ReturnType<typeof createMcpHandler>>()

// Whether the client of a request to an endpoint that negotiates cards (`cardMode: 'negotiate'`)
// shows MCP Apps cards, read below from the capabilities it sent. The SDK's factory context (`McpRequestContext`) has `era`, `authInfo` and
// `requestInfo` (the very `Request` passed to `fetch` on the 2026-07-28 path) but not the client's
// capabilities, which the SDK reads from the body only after the factory has built the server. So
// the answer is kept here against that `Request` object and looked up in the factory. 2025-era
// requests reach the factory as a copy, find nothing, and get the profile's default.
const showsAppsByRequest = new WeakMap<Request, boolean>()
const skillsStore = new AsyncLocalStorage<SkillsExtension>()

// One stateless SDK handler per platform profile. Under the SDK's default `legacy: 'stateless'`
// posture, each HTTP request invokes the factory for a fresh `McpServer`, serving both 2026-07-28
// clients and 2025-era (`initialize`) clients without sessions, answering GET/DELETE with 405, and
// ignoring `Mcp-Session-Id`.
const handlerFor = (platform: PlatformProfile) => {
  let h = handlers.get(platform.id)
  if (!h) {
    h = createMcpHandler((ctx) =>
      buildServer(platform, ctx.authInfo, {
        resourceUrl: resourceUrlFor(platform),
        clientShowsApps: ctx.requestInfo ? showsAppsByRequest.get(ctx.requestInfo) : undefined,
        skills: skillsStore.getStore(),
      }),
    )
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

/** The JSON-RPC POST body, read from a copy so the SDK can still read the original; null when there is none or it is not JSON. */
const bodyOf = async (request: Request): Promise<unknown> => (request.method === 'POST' ? request.clone().json().catch(() => null) : null)

/** A tool's `extraScopes` for these raw arguments. Anything but a plain object, or a rule that throws, adds nothing here; the tool checks again on validated arguments. */
function extraScopesFor(tool: ToolDef, args: unknown): Scope[] {
  if (!tool.extraScopes || !args || typeof args !== 'object' || Array.isArray(args)) return []
  try {
    const scopes = tool.extraScopes(args as never)
    return Array.isArray(scopes) ? scopes : []
  } catch {
    return []
  }
}

/**
 * Inspects the JSON-RPC POST body for the scopes a `tools/call` needs before the SDK runs: the
 * tool's `scope` plus any `extraScopes` its arguments call for. Once the SDK invokes a tool handler
 * every outcome is HTTP 200 (even `isError: true`), and hosts such as Claude only start OAuth on
 * HTTP 401 `WWW-Authenticate` or step up on HTTP 403 `insufficient_scope`.
 */
function scopesCalledFor(body: unknown, platform: PlatformProfile): Scope[] {
  const msgs: unknown[] = Array.isArray(body) ? body : [body]
  const scopes = msgs.flatMap((m) => {
    const msg = m && typeof m === 'object' ? (m as { method?: unknown; params?: { name?: unknown; arguments?: unknown } }) : undefined
    const tool = msg?.method === 'tools/call' ? toolByName(String(msg.params?.name)) : undefined
    if (!tool || !platform.tools.includes(tool.name)) return []
    return [...(tool.scope ? [tool.scope] : []), ...extraScopesFor(tool, msg?.params?.arguments)]
  })
  return [...new Set(scopes)]
}

/**
 * Whether the client says it shows MCP Apps cards: `extensions["io.modelcontextprotocol/ui"]` with
 * `mimeTypes` including `text/html;profile=mcp-app` (C12 in docs/research/mcp-protocol.md), read
 * from the client capabilities a 2026-07-28 request carries in
 * `_meta["io.modelcontextprotocol/clientCapabilities"]`
 * (https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta). Undefined when the request
 * carries none, as 2025-era requests do.
 */
function requestCaps(body: unknown): Record<string, unknown> | undefined {
  const params = body && typeof body === 'object' && !Array.isArray(body) ? (body as { params?: unknown }).params : undefined
  if (!params || typeof params !== 'object') return undefined
  const meta = (params as { _meta?: unknown })._meta
  const fromMeta = meta && typeof meta === 'object' ? (meta as Record<string, unknown>)[CLIENT_CAPABILITIES_META_KEY] : undefined
  if (fromMeta && typeof fromMeta === 'object' && !Array.isArray(fromMeta)) return fromMeta as Record<string, unknown>
  // Also recognize `initialize` params.capabilities for 2025-era clients declaring skills.
  const initCaps = (params as { capabilities?: unknown }).capabilities
  return initCaps && typeof initCaps === 'object' && !Array.isArray(initCaps) ? (initCaps as Record<string, unknown>) : undefined
}

function clientShowsApps(body: unknown): boolean | undefined {
  const params = body && typeof body === 'object' && !Array.isArray(body) ? (body as { params?: unknown }).params : undefined
  const meta = params && typeof params === 'object' ? (params as { _meta?: unknown })._meta : undefined
  const caps = meta && typeof meta === 'object' ? (meta as Record<string, unknown>)[CLIENT_CAPABILITIES_META_KEY] : undefined
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) return undefined
  const mimeTypes = getUiCapability(caps as ClientCapabilities)?.mimeTypes
  return Array.isArray(mimeTypes) && mimeTypes.includes(RESOURCE_MIME_TYPE)
}

function clientSupportsSkills(body: unknown): boolean {
  const msgs: unknown[] = Array.isArray(body) ? body : [body]
  if (
    msgs.some((m) => {
      if (!m || typeof m !== 'object') return false
      const method = (m as { method?: unknown }).method
      const uri = (m as { params?: { uri?: unknown } }).params?.uri
      return (
        typeof method === 'string' &&
        (method.startsWith('skills/') || method === 'resources/directory/read' || (method === 'resources/read' && typeof uri === 'string' && uri.startsWith('skill://')))
      )
    })
  ) {
    return true
  }
  const caps = requestCaps(body)
  const ext = caps?.extensions
  return !!ext && typeof ext === 'object' && !Array.isArray(ext) && SKILLS_EXTENSION_ID in ext
}

/**
 * Browser origins allowed to call the MCP endpoints: this site, `MCP_ALLOWED_ORIGINS` (hostnames or
 * full origins, comma-separated, for browser-based MCP clients), and localhost outside production. Streamable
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
  const body = await bodyOf(request)
  if (!auth.auth) {
    if (platform.auth === 'required') return withCors(signInChallenge(resourceUrl, stepUp ? scopesToAskFor([]) : undefined))
    if (platform.auth === 'http-401-per-tool') {
      const needed = scopesCalledFor(body, platform)
      if (needed.length) return withCors(signInChallenge(resourceUrl, stepUp ? scopesToAskFor(needed) : undefined))
    }
  } else if (stepUp && platform.auth !== 'result-challenge') {
    const missing = scopesCalledFor(body, platform).filter((s) => !auth.auth!.scopes.includes(s))
    if (missing.length) return withCors(scopeChallenge(resourceUrl, scopesToAskFor(missing, auth.auth.scopes)))
  }
  // Endpoints that negotiate cards follow the client's word on them (see `buildServer`).
  if (platform.cardMode === 'negotiate') {
    const shows = clientShowsApps(body)
    if (shows !== undefined) showsAppsByRequest.set(request, shows)
  }
  // Attach MCP Beta Skills (`io.modelcontextprotocol/skills`, SEP-2640) when the client declares it
  // or invokes a skills/* method (works across both 2026-07-28 and 2025-era stateless requests).
  const skills = clientSupportsSkills(body) ? await getSkillsExtension() : null
  // `authInfo` is pass-through: `createMcpHandler` never reads Authorization headers or verifies tokens.
  const run = () => handlerFor(platform).fetch(request, { authInfo: auth.auth })
  return withCors(await (skills ? skillsStore.run(skills, run) : run()))
}
