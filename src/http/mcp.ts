// HTTP face of the MCP endpoints: auth gate, per-tool sign-in challenges, CORS, then the SDK.
import { createMcpHandler } from '@modelcontextprotocol/server'
import { config } from '../config.js'
import { authenticate, signInChallenge } from '../auth/verify.js'
import { buildServer } from '../server.js'
import { toolByName } from '../tools/index.js'
import type { PlatformProfile } from '../platforms/types.js'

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

/** Does this JSON-RPC request call a tool that needs a signed-in customer? */
async function callsProtectedTool(request: Request): Promise<boolean> {
  if (request.method !== 'POST') return false
  const body = await request.clone().json().catch(() => null)
  const msgs = Array.isArray(body) ? body : [body]
  return msgs.some((m) => m?.method === 'tools/call' && toolByName(String(m.params?.name))?.scope)
}

export async function handleMcp(request: Request, platform: PlatformProfile): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (platform.disabled)
    return withCors(new Response(JSON.stringify({ error: 'platform_disabled', error_description: platform.disabled }), { status: 403, headers: { 'content-type': 'application/json' } }))
  const resourceUrl = resourceUrlFor(platform)
  const auth = await authenticate(request, resourceUrl)
  if (!auth.ok) return withCors(auth.response)
  if (!auth.auth) {
    if (platform.auth === 'required') return withCors(signInChallenge(resourceUrl))
    if (platform.auth === 'http-401-per-tool' && (await callsProtectedTool(request))) return withCors(signInChallenge(resourceUrl))
  }
  return withCors(await handlerFor(platform).fetch(request, { authInfo: auth.auth }))
}
