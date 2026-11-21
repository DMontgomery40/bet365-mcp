// RFC 9728 OAuth 2.0 Protected Resource Metadata for each MCP endpoint (`/mcp`, `/mcp/claude`,
// `/mcp/chatgpt`, `/mcp/grok`). Referenced by the `resource_metadata` parameter in HTTP 401/403
// `WWW-Authenticate` challenges so MCP hosts discover `authorization_servers` and `scopes_supported`.
// Remains active in production with `AUTH_ISSUER` set.
// - MCP PRM discovery:
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#protected-resource-metadata-discovery-requirements
// - RFC 9728 Section 5.1: https://www.rfc-editor.org/rfc/rfc9728.html#section-5.1
import { protectedResourceMetadata } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export async function GET(_req: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  return protectedResourceMetadata('/' + ((await params).path ?? ['mcp']).join('/'))
}
