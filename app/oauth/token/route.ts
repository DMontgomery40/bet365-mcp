// Development OAuth 2.1 token endpoint: exchanges PKCE `S256` authorization codes for
// audience-bound (RFC 8707 `resource`) access tokens and rotates refresh tokens for public clients.
// Returns 404 when `AUTH_ISSUER` is set.
// - RFC 8707 resource indicators: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#resource-parameter-implementation
// - Refresh token rotation (OAuth 2.1):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#token-theft
import { token } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => token(req)
export const OPTIONS = () => new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization' } })
