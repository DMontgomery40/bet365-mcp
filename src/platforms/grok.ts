// `/mcp/grok` profile for Grok (grok.com and mobile custom MCP connectors, Grok Bot, plus the xAI
// API remote `mcp` tool). As of 21 November 2026, xAI documents public-internet Streamable HTTP/SSE
// connectors (private and localhost addresses are rejected) that Grok uses "automatically whenever
// your questions relate to that service", and the API `mcp` tool. It does not publish OAuth details,
// mixed auth, step-up 403s, MCP Apps (`ui://`) for grok.com, elicitation, tool limits, or whether
// server `instructions` are read. Grok against Claude and ChatGPT, row by row: docs/per-lab.md.
// Sources: docs/research/mcp-protocol.md (F-X1 to F-X4) and docs/research/xai.md.
// - Custom connectors (grok.com): https://docs.x.ai/grok/connectors#custom-mcp-connectors
// - Remote MCP tool (xAI API): https://docs.x.ai/developers/tools/remote-mcp
// - Connector apps release note: https://grok.com/release-notes#oct-03-2026
// - Extension client support matrix: https://modelcontextprotocol.io/extensions/client-matrix
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'
import { INSTRUCTIONS } from './text'

export const grok: PlatformProfile = {
  id: 'grok',
  name: 'Grok',

  // Server instructions: whether grok.com reads them is not documented (the xAI API has a separate
  // `server_description`, "A description of what the server provides",
  // https://docs.x.ai/developers/tools/remote-mcp). The shared text, as every endpoint. On the API,
  // "all tool definitions exposed by the MCP server are automatically injected into the model's
  // context" (same page), so short descriptions matter most here.
  instructions: INSTRUCTIONS,

  // xAI's policies don't mention gambling; the AUP bars "operating in a regulated industry without
  // complying with those regulations", and Grok Bot terms require human review before financial
  // transactions. This prototype has no bet365 customer approval integration.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,

  // Mixed auth is not documented for Grok as of 21 November 2026, so the whole endpoint sits behind
  // sign-in (and the xAI API remote MCP tool takes a caller-supplied bearer token with no OAuth flow).
  // grok.com's release notes describe an in-chat card "When Grok needs a connector you haven't
  // linked" (2026-09-12) and Reconnect when "a connected app's sign-in has expired" (2026-10-03,
  // https://grok.com/release-notes#oct-03-2026), but not what response from the server triggers them.
  auth: 'required',
  // auth: 'http-401-per-tool',     // once grok.com is confirmed to handle per-tool 401s

  // Nothing documents grok.com acting on a 403 `insufficient_scope` as of 21 November 2026, so
  // everything is asked for once.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // MCP Apps cards by default, with capability negotiation (`cardMode: 'negotiate'`). Grok Bot's
  // changelog documents MCP App cards ("Apps that a connector returns inside its answer show as
  // interactive cards in the chat", 2026-11-05; "Clicking a message button in an MCP App puts its
  // text in the chat box", 2026-11-18, https://x.ai/changelog/bot) and grok.com's 2026-10-03
  // release note mentions "connector apps" and "interactive app cards". Grok Bot speaks 2025-era
  // MCP and sends no per-request `2026-07-28` client capabilities, so defaulting to `'none'` hid
  // all `ui://` cards from Grok Bot desktop. With `'mcp-apps'` + `'negotiate'`, 2025-era Grok Bot
  // desktop receives interactive cards (`cardsByDefault: true`, so `sports_lookup` also includes
  // main lines in text for text-only surfaces like mobile or xAI API), while a 2026-07-28 client
  // that sends capabilities without `io.modelcontextprotocol/ui` still gets plain text with
  // text-only offers (`src/suggestions.ts`) and `stop_suggestions`.
  widgets: 'mcp-apps',
  // widgets: 'none',
  cardMode: 'negotiate',
  // cardMode: 'always',            // cards whatever the client declares

  // On the xAI API, `require_approval` is not supported as of 21 November 2026, so there is no
  // host-side approval gate between the model and a tool; the out-of-band confirmation page is the
  // only approval boundary (the development page models one). grok.com documents no confirmation
  // before write tools; Grok Bot has Auto Review and, since 2026-11-18, per-tool "Always allow,
  // Auto-review, Needs approval, or Blocked" (https://x.ai/changelog/bot).

  // xAI publishes no tool-name/result limits and no OAuth redirect URI or registration method as of
  // 21 November 2026 (docs/research/mcp-protocol.md, Not verified #6). This limit is a project
  // choice. The `grok.com` callback below comes from third-party observations of DCR recorded in
  // docs/research/xai.md; Cursor's client metadata document (https://cursor.com/oauth/mcp-client.json,
  // read 2026-11-21) lists the same callback, so grok.com may also arrive as that CIMD client, and
  // lists `https://www.cursor.com/bot/mcp/oauth/callback` for Grok Bot (docs/per-lab.md section 5;
  // docs/research/xai.md). Neither is an xAI statement. Both are listed, so a Grok Bot client that
  // omits `resource` is also sent to /mcp/grok. `defaultResourceFor` matches the full redirect URI,
  // so Cursor's other callbacks on the same origin still get the generic /mcp.
  limits: { maxResultChars: 100_000 },
  oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/', 'https://www.cursor.com/bot/mcp/oauth/callback'],
  // oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/'], // grok.com only
  listing: {
    directory: 'grok.com Connectors (custom); Grok Bot marketplace (Grok listing "coming soon")',
    status: 'Prototype endpoint only. Customer and marketplace acceptance are unverified.',
    policy: 'AUP bars "Operating in a regulated industry without complying with those regulations"; no gambling term found. Grok Bot terms require "appropriate human review" before agentic financial transactions. Marketplace listing for Grok is "coming soon".',
    sources: ['https://x.ai/legal/acceptable-use-policy', 'https://docs.x.ai/developers/tools/remote-mcp'],
  },
}
