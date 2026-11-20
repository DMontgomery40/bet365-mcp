// Every HTTP route, as one web-standard handler: Request in, Response out. Runs on Vercel
// Functions (api/index.js), plain Node (scripts/serve.ts), or any fetch-based runtime.
// The server is the MCP endpoints plus what OAuth and approvals need; nothing else.
import { handleMcp } from './mcp.js'
import { platformFor } from '../platforms/index.js'
import { authorizationServerMetadata, authorizeDecision, authorizePage, protectedResourceMetadata, register, token } from '../auth/devServer.js'
import { confirmGet, confirmPost } from '../betting/confirmPage.js'
import { config } from '../config.js'
import { storeKind } from '../store/index.js'

const CORS_PREFLIGHT = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization' }

export async function route(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const m = req.method

  // MCP endpoints: /mcp and /mcp/{claude,chatgpt,grok}
  if (path === '/mcp' || path.startsWith('/mcp/')) {
    const platform = platformFor(path === '/mcp' ? undefined : path.slice(5))
    if (!platform) return new Response('Unknown platform. Use /mcp, /mcp/claude, /mcp/chatgpt or /mcp/grok.', { status: 404 })
    return handleMcp(req, platform)
  }

  // OAuth discovery and the development authorization server
  if (path === '/.well-known/oauth-authorization-server') return authorizationServerMetadata()
  if (path.startsWith('/.well-known/oauth-protected-resource')) return protectedResourceMetadata(path.slice('/.well-known/oauth-protected-resource'.length) || '/mcp')
  if (path === '/oauth/register') return m === 'OPTIONS' ? new Response(null, { status: 204, headers: CORS_PREFLIGHT }) : register(req)
  if (path === '/oauth/authorize') return m === 'POST' ? authorizeDecision(req) : authorizePage(req)
  if (path === '/oauth/token') return m === 'OPTIONS' ? new Response(null, { status: 204, headers: CORS_PREFLIGHT }) : token(req)

  // Approvals (development stand-in for bet365's own page)
  if (path.startsWith('/confirm/')) {
    const id = decodeURIComponent(path.slice('/confirm/'.length))
    return m === 'POST' ? confirmPost(id, req) : confirmGet(id, url.searchParams.get('t') ?? '', req)
  }

  if (path === '/api/health') return Response.json({ ok: true, odds: config.oddsProvider, account: config.accountProvider, auth: config.usingDevAuth ? 'development' : 'bet365', store: storeKind() })
  if (path === '/') return Response.json({ name: 'bet365 MCP server', endpoints: ['/mcp', '/mcp/claude', '/mcp/chatgpt', '/mcp/grok'] })

  return new Response('Not found', { status: 404 })
}
