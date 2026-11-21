// `/mcp`: the reference profile for any standards-compliant MCP 2026-07-28 host (including MCP
// Inspector: `npx @modelcontextprotocol/inspector`). Uses standard pre-SDK HTTP 401 discovery
// (RFC 9728) per protected tool, standard MCP Apps `ui://` resources with no vendor-specific
// `_meta`, and no pre-allowlisted redirect URIs (clients register via CIMD or DCR). It follows the
// client's word on cards (`cardMode: 'negotiate'`, as `/mcp/claude` and `/mcp/grok` do): a
// 2026-07-28 request whose capabilities leave out `io.modelcontextprotocol/ui` gets no card
// metadata (`src/server.ts`, `buildServer`). The limits copy Claude's documented numbers; MCP itself
// only says tool names SHOULD be 1 to 128 characters. What each lab does differently: docs/per-lab.md.
// - MCP specification (2026-07-28): https://modelcontextprotocol.io/specification/2026-07-28
// - MCP Apps overview: https://modelcontextprotocol.io/extensions/apps/overview
// - MCP Inspector: https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector
import type { PlatformProfile } from './types'
import { ALL_TOOLS } from './tools'
import { MCP_FORM_INSTRUCTIONS, join, quoted } from './text'

export const generic: PlatformProfile = {
  id: 'generic',
  name: 'Any MCP host',
  tools: ALL_TOOLS,

  // The MCP specification's form (`MCP_FORM_INSTRUCTIONS`): what the server provides, the sequence
  // for a sports question, then the rules. MCP sets no length.
  instructions: MCP_FORM_INSTRUCTIONS,

  // The specification says a description is a "Human-readable description of functionality"
  // (https://modelcontextprotocol.io/specification/2026-07-28/server/tools) that "can be thought of
  // like a 'hint' to the model" (https://modelcontextprotocol.io/specification/2026-07-28/schema),
  // and gives no order or length. So: what the tool returns first, then every part in full, the
  // customer's example phrasings included.
  describe: (g) => join(g.returns, `Use it when ${g.when}`, `For example: ${quoted(g.examples)}`, g.caveats, `Not for ${g.notFor}`, g.next),

  auth: 'http-401-per-tool',
  consent: 'all-at-sign-in',
  // consent: 'step-up',           // first sign-in asks only to look; write scopes are asked for when first needed
  widgets: 'mcp-apps',
  cardMode: 'negotiate',
  // cardMode: 'always',            // cards whatever the client declares
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  oauthRedirectUris: [],
  listing: { directory: 'None', status: 'Standard MCP server', policy: 'Host-specific', sources: ['https://modelcontextprotocol.io/specification/2026-07-28'] },
}
