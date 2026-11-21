// Development OAuth 2.0 Dynamic Client Registration endpoint (RFC 7591). Deprecated in MCP
// 2026-07-28 in favor of Client ID Metadata Documents (CIMD), kept for hosts that still fall back
// to DCR (such as Claude when CIMD is not selected). Returns 404 when `AUTH_ISSUER` is set.
// - MCP DCR (deprecated):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration#dynamic-client-registration
// - RFC 7591: https://www.rfc-editor.org/rfc/rfc7591.html
import { register } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => register(req)
export const OPTIONS = () => new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' } })
