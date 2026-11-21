// /mcp: any MCP host that follows the standard (2026-07-28, MCP Apps). The reference profile.
import type { PlatformProfile } from './types'
import { ALL_TOOLS } from './tools'

export const generic: PlatformProfile = {
  id: 'generic',
  name: 'Any MCP host',
  tools: ALL_TOOLS,
  auth: 'http-401-per-tool',
  consent: 'all-at-sign-in',
  // consent: 'step-up',           // first sign-in asks only to look; write scopes are asked for when first needed
  widgets: 'mcp-apps',
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  oauthRedirectUris: [],
  listing: { directory: 'None', status: 'Standard MCP server', policy: 'Host-specific', sources: ['https://modelcontextprotocol.io/specification/2026-07-28'] },
}
