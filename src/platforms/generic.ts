// /mcp: any MCP host that follows the standard (2026-07-28, MCP Apps). The reference profile.
import type { PlatformProfile } from './types.js'
import { ALL_TOOLS } from './tools.js'

export const generic: PlatformProfile = {
  id: 'generic',
  name: 'Any MCP host',
  tools: ALL_TOOLS,
  auth: 'http-401-per-tool',
  widgets: 'mcp-apps',
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  oauthRedirectUris: [],
  listing: { directory: 'None', status: 'Standard MCP server', policy: 'Host-specific', sources: ['https://modelcontextprotocol.io/specification/2026-07-28'] },
}
