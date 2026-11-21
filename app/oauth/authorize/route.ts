// Development OAuth 2.1 authorization endpoint (PKCE `S256`, RFC 8707 `resource`, RFC 9207 `iss`).
// GET renders the synthetic consent page; POST issues a one-time authorization code. Returns 404
// when `AUTH_ISSUER` is set; replaced by bet365's own login in production.
// - MCP authorization (OAuth 2.1): https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#overview
// - RFC 9207 `iss` in authorization responses:
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#authorization-response-validation
import { authorizeDecision, authorizePage } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => authorizePage(req)
export const POST = (req: Request) => authorizeDecision(req)
