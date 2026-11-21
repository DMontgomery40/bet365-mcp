// `/mcp`: the reference profile for any standards-compliant MCP 2026-07-28 host (including MCP
// Inspector: `npx @modelcontextprotocol/inspector`). Uses standard pre-SDK HTTP 401 discovery
// (RFC 9728) per protected tool, standard MCP Apps `ui://` resources with no vendor-specific
// `_meta`, and no pre-allowlisted redirect URIs (clients register via CIMD or DCR). Unlike the
// three lab endpoints, it follows the client's word on cards: a 2026-07-28 request whose
// capabilities leave out `io.modelcontextprotocol/ui` gets no card metadata (`src/server.ts`,
// `buildServer`). The limits copy Claude's documented numbers; MCP itself only says tool names
// SHOULD be 1 to 128 characters. What each lab does differently: docs/per-lab.md.
// - MCP specification (2026-07-28): https://modelcontextprotocol.io/specification/2026-07-28
// - MCP Apps overview: https://modelcontextprotocol.io/extensions/apps/overview
// - MCP Inspector: https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector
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
