// HTTP face of the MCP endpoints: auth gate, per-tool sign-in challenges, CORS, then the SDK.
import { createMcpHandler, localhostAllowedOrigins, originValidationResponse } from '@modelcontextprotocol/server'
import { config } from '../config'
import { authenticate, scopeChallenge, signInChallenge } from '../auth/verify'
import { scopesToAskFor } from '../auth/scopes'
import { buildServer } from '../server'
import { toolByName } from '../tools'
import type { PlatformProfile } from '../platforms/types'
import type { Scope } from '../auth/scopes'

const handlers = new Map<string, ReturnType<typeof createMcpHandler>>()

const handlerFor = (platform: PlatformProfile) => {
  let h = handlers.get(platform.id)
  if (!h) {
    h = createMcpHandler((ctx) => buildServer(platform, ctx.authInfo))
    handlers.set(platform.id, h)
  }
  return h
}

export const resourceUrlFor = (platform: PlatformProfile) => (platform.id === 'generic' ? config.mcpUrl : `${config.mcpUrl}/${platform.id}`)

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

/** The scopes of the account tools this JSON-RPC request calls; empty when it calls none. */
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
 * Browser origins allowed to call the MCP endpoints: this site, MCP_ALLOWED_ORIGINS (hostnames,
 * comma-separated, for browser-based MCP clients), and localhost outside production. A request
 * with no Origin header is not from a browser page and passes.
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
  const auth = await authenticate(request, resourceUrl)
  if (!auth.ok) return withCors(auth.response)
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
  return withCors(await handlerFor(platform).fetch(request, { authInfo: auth.auth }))
}
