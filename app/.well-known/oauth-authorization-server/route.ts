// RFC 8414 OAuth 2.0 Authorization Server Metadata (`/.well-known/oauth-authorization-server`) for
// the development authorization server. MCP clients fetch this after discovering `authorization_servers`
// in Protected Resource Metadata; answers 404 once `AUTH_ISSUER` points to bet365's issuer.
// - MCP AS metadata discovery:
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#authorization-server-metadata-discovery
// - RFC 8414 Section 3: https://www.rfc-editor.org/rfc/rfc8414.html#section-3
import { authorizationServerMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = () => authorizationServerMetadata()
