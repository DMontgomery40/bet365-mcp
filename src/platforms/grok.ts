// /mcp/grok: Grok (grok.com and mobile "Bring Your Own MCP"; the xAI API `mcp` tool).
// Source: docs/research/xai.md (checked 2026-11-20).
import type { PlatformProfile } from './types.js'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools.js'

export const grok: PlatformProfile = {
  id: 'grok',
  name: 'Grok',

  // xAI's policies don't mention gambling; the AUP bars "operating in a regulated industry without
  // complying with those regulations", and Grok Bot terms require human review before financial
  // transactions: bets are confirmed by the customer on bet365.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,

  // Mixed auth isn't documented for Grok, so the whole endpoint sits behind sign-in.
  auth: 'required',
  // auth: 'http-401-per-tool',     // once grok.com is confirmed to handle per-tool 401s

  // Grok renders no tool UI: text and markdown only.
  widgets: 'none',

  // The xAI API has no approval step for MCP calls; approval happens on bet365 (src/betting/confirm.ts).

  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/'],
  listing: {
    directory: 'grok.com Connectors (custom); Grok Bot marketplace (Grok listing "coming soon")',
    status: 'Customers add it as a custom connector today; marketplace listing runs under Cursor Marketplace Publisher Terms.',
    policy: 'AUP: regulated industries must comply with their regulations; no gambling-specific terms found.',
    sources: ['https://x.ai/legal/acceptable-use-policy', 'https://docs.x.ai/docs/guides/tools/remote-mcp-tools'],
  },
}
