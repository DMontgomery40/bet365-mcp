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
import { MCP_FORM_INSTRUCTIONS, join, quoted } from './text'

export const grok: PlatformProfile = {
  id: 'grok',
  name: 'Grok',

  // Server instructions: whether grok.com reads them is not documented (the xAI API has a separate
  // `server_description`, "A description of what the server provides",
  // https://docs.x.ai/developers/tools/remote-mcp). With nothing documented, Grok gets the MCP
  // specification's form, the same text as /mcp.
  instructions: MCP_FORM_INSTRUCTIONS,

  // Descriptions: "When you configure a Remote MCP Tool without specifying `allowed_tools`, all tool
  // definitions exposed by the MCP server are automatically injected into the model's context", and
  // "The model can then choose to call any of these tools based on the user's request and the tool
  // descriptions" (https://docs.x.ai/developers/tools/remote-mcp); a description is "What the tool
  // does ... a clear description helps the model decide when to use it"
  // (https://docs.x.ai/developers/tools/function-calling). Nothing else is documented. Every tool's
  // text sits in the context on every turn, so the compact form: what it returns, when, the caveats,
  // what it is not for, what next, without the example phrasings (removing examples "never made a
  // statistically significant difference", docs/research/tool-selection-evidence.md, 1.1).
  describe: (g) => join(g.returns, `Use when ${g.when}`, g.caveats, `Not for ${g.notFor}`, g.next),
  // describe: (g) => join(g.returns, `Use it when ${g.when}`, `For example: ${quoted(g.examples)}`, g.caveats, `Not for ${g.notFor}`, g.next), // the full form, as /mcp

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

  // Text only by default. Grok is not in the MCP Apps client matrix, and docs.x.ai never mentions
  // `ui://` or MCP Apps as of 21 November 2026. grok.com's 2026-10-03 release note mentions
  // "connector apps" and "interactive app cards" without saying how they are built, and Grok Bot's
  // changelog names MCP App cards ("Apps that a connector returns inside its answer show as
  // interactive cards in the chat", 2026-11-05, https://x.ai/changelog/bot); neither has been tested
  // with this server in a signed-in account. Grok Bot reaches this same endpoint, so the endpoint
  // negotiates: a request whose client capabilities declare MCP Apps is served cards; one that
  // carries none, or declares no MCP Apps, gets text, with text-only offers (`src/suggestions.ts`)
  // and `stop_suggestions` in place of card buttons. Switch the default to `'mcp-apps'` once grok.com
  // is confirmed to render them.
  widgets: 'none',
  // widgets: 'mcp-apps',
  cardMode: 'negotiate',
  // cardMode: 'always',            // text only whatever the client declares

  // On the xAI API, `require_approval` is not supported as of 21 November 2026, so there is no
  // host-side approval gate between the model and a tool; the out-of-band confirmation page is the
  // only approval boundary (the development page models one). grok.com documents no confirmation
  // before write tools; Grok Bot has Auto Review and, since 2026-11-18, per-tool "Always allow,
  // Auto-review, Needs approval, or Blocked" (https://x.ai/changelog/bot).

  // xAI publishes no tool-name/result limits and no OAuth redirect URI or registration method as of
  // 21 November 2026 (docs/research/mcp-protocol.md, Not verified #6). These limits are project
  // choices. The `grok.com` callback below comes from third-party observations of DCR recorded in
  // docs/research/xai.md; Cursor's client metadata document (https://cursor.com/oauth/mcp-client.json,
  // read 2026-11-21) lists the same callback, so grok.com may also arrive as that CIMD client, and
  // lists `https://www.cursor.com/bot/mcp/oauth/callback` for Grok Bot (docs/per-lab.md section 5;
  // docs/research/xai.md). Neither is an xAI statement. Both are listed, so a Grok Bot client that
  // omits `resource` is also sent to /mcp/grok. `defaultResourceFor` matches by origin, so that
  // goes for any `https://www.cursor.com` callback that omits `resource`, Cursor's own agents too.
  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/', 'https://www.cursor.com/bot/mcp/oauth/callback'],
  // oauthRedirectUris: ['https://grok.com/connectors-oauth-exchange-code/'], // grok.com only
  listing: {
    directory: 'grok.com Connectors (custom); Grok Bot marketplace (Grok listing "coming soon")',
    status: 'Prototype endpoint only. Customer and marketplace acceptance are unverified.',
    policy: 'AUP bars "Operating in a regulated industry without complying with those regulations"; no gambling term found. Grok Bot terms require "appropriate human review" before agentic financial transactions. Marketplace listing for Grok is "coming soon".',
    sources: ['https://x.ai/legal/acceptable-use-policy', 'https://docs.x.ai/developers/tools/remote-mcp'],
  },
}
