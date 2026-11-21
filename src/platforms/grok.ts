// /mcp/grok: Grok (grok.com and mobile "Bring Your Own MCP"; the xAI API `mcp` tool).
// Source: docs/research/xai.md (checked 2026-11-20).
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'

export const grok: PlatformProfile = {
  id: 'grok',
  name: 'Grok',

  // xAI's policies don't mention gambling; the AUP bars "operating in a regulated industry without
  // complying with those regulations", and Grok Bot terms require human review before financial
  // transactions. This prototype has no bet365 customer approval integration.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,

  // Mixed auth isn't documented for Grok, so the whole endpoint sits behind sign-in.
  auth: 'required',
  // auth: 'http-401-per-tool',     // once grok.com is confirmed to handle per-tool 401s

  // Nothing documents grok.com acting on a 403 `insufficient_scope`, so everything is asked for once.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // Text only for now. grok.com's release notes (2026-10-03) say connector apps now render in
  // answers, which has not been tested with this server in a signed-in account: switch to
  // 'mcp-apps' once it has. While this is 'none', Grok gets the occasional text offer of a betting
  // review (src/suggestions.ts) in place of the button on the bets card.
  widgets: 'none',
  // widgets: 'mcp-apps',

  // The xAI API has no approval step for MCP calls; the development page models one.

  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/'],
  listing: {
    directory: 'grok.com Connectors (custom); Grok Bot marketplace (Grok listing "coming soon")',
    status: 'Prototype endpoint only. Customer and marketplace acceptance are unverified.',
    policy: 'AUP: regulated industries must comply with their regulations; no gambling-specific terms found.',
    sources: ['https://x.ai/legal/acceptable-use-policy', 'https://docs.x.ai/developers/tools/remote-mcp'],
  },
}
