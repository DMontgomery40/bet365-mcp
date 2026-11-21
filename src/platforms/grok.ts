// `/mcp/grok` profile for Grok (grok.com and mobile custom MCP connectors, plus the xAI API remote
// `mcp` tool). As of November 2026, xAI documents public-internet Streamable HTTP/SSE connectors
// and the API `mcp` tool, and does not publish OAuth details, mixed auth, step-up 403s, MCP Apps
// (`ui://`), or elicitation (see docs/research/mcp-protocol.md, F-X1 to F-X4, and docs/research/xai.md).
// - Custom connectors (grok.com): https://docs.x.ai/grok/connectors#custom-mcp-connectors
// - Remote MCP tool (xAI API): https://docs.x.ai/developers/tools/remote-mcp
// - Connector apps release note: https://grok.com/release-notes#oct-03-2026
// - Extension client support matrix: https://modelcontextprotocol.io/extensions/client-matrix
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

  // Mixed auth is not documented for Grok as of November 2026, so the whole endpoint sits behind
  // sign-in (and the xAI API remote MCP tool takes a caller-supplied bearer token with no OAuth flow).
  auth: 'required',
  // auth: 'http-401-per-tool',     // once grok.com is confirmed to handle per-tool 401s

  // Nothing documents grok.com acting on a 403 `insufficient_scope` as of November 2026, so
  // everything is asked for once.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // Text only for now. Grok is not in the MCP Apps client matrix, and xAI docs never mention `ui://`
  // or MCP Apps as of November 2026. grok.com's 2026-10-03 release note mentions "connector apps"
  // and "interactive app cards" without saying how they are built, and Grok Bot's changelog names
  // MCP App cards (https://x.ai/changelog/bot); neither has been tested with this server in a
  // signed-in account. Switch to `'mcp-apps'` once confirmed. While `'none'`, Grok gets text-only
  // offers (`src/suggestions.ts`) and `stop_suggestions` in place of card buttons.
  widgets: 'none',
  // widgets: 'mcp-apps',

  // On the xAI API, `require_approval` is not supported as of November 2026, so there is no
  // host-side approval gate between the model and a tool; the out-of-band confirmation page is the
  // only approval boundary (the development page models one).

  // xAI publishes no tool-name/result limits and no OAuth redirect URI or registration method as of
  // November 2026 (docs/research/mcp-protocol.md, Not verified #6). These limits are project choices,
  // and the `grok.com` callback below comes from third-party observations recorded in docs/research/xai.md.
  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/'],
  listing: {
    directory: 'grok.com Connectors (custom); Grok Bot marketplace (Grok listing "coming soon")',
    status: 'Prototype endpoint only. Customer and marketplace acceptance are unverified.',
    policy: 'AUP: regulated industries must comply with their regulations; no gambling-specific terms found.',
    sources: ['https://x.ai/legal/acceptable-use-policy', 'https://docs.x.ai/developers/tools/remote-mcp'],
  },
}
