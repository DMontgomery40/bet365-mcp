// `/mcp/claude` profile for Claude (claude.ai web, Desktop, iOS, Android, Cowork, and Claude Code,
// which inherits the connectors added in claude.ai and shows text only). As of 21 November 2026,
// Claude documents Streamable HTTP (legacy SSE still accepted), 2025-era authorization specs (Claude
// Code's v2 runtime adds 2026-07-28), lazy HTTP 401 auth, and MCP Apps. Not documented for the
// hosted apps: elicitation, 2026-07-28, and whether server `instructions` reach the model (Claude
// Code loads them and cuts them at 4,096 characters). The model finds tools through the
// conversation's Tool access mode (Auto, Always available, or On demand, which searches). Claude
// against ChatGPT and Grok, row by row: docs/per-lab.md. Sources: docs/research/mcp-protocol.md
// (F-A1 to F-A9) and docs/research/anthropic.md.
// - Remote connectors & limits: https://claude.com/docs/connectors/building
// - OAuth callbacks & discovery: https://claude.com/docs/connectors/building/authentication#callback-urls
// - Lazy auth (pre-SDK 401): https://claude.com/docs/connectors/building/lazy-authentication#answer-a-protected-call-with-401-before-the-mcp-sdk-runs
// - Review criteria (annotations & names): https://claude.com/docs/connectors/building/review-criteria#provide-tool-annotations
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'
import { CATEGORIES, HOUSEKEEPING, MCP_FORM_INSTRUCTIONS, RULES, SPORTS_SEQUENCE, join, quoted } from './text'

export const claude: PlatformProfile = {
  id: 'claude',
  name: 'Claude',

  // Server instructions: the hosted apps document nothing about them. Claude Code: "Only tool names
  // and server instructions load at session start", and they "help Claude understand when to search
  // for your tools"; write "What category of tasks your tools handle; When Claude should search for
  // your tools; Key capabilities your server provides", "put critical details near the start", cut
  // at 4,096 characters (https://code.claude.com/docs/en/mcp; docs/research/tool-descriptions.md,
  // A2). The tool search docs say the same: "Add a system prompt section describing available tool
  // categories" (https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool).
  // So the categories and when to search for them lead, then the sports sequence, then the rules.
  instructions: [
    `bet365 tools for ${CATEGORIES}.`,
    'Search them when the customer asks about a sport, team, player, fixture or score, or about their bets, bet365 account, alerts or gambling limits.',
    SPORTS_SEQUENCE.full,
    RULES.join(' '),
    HOUSEKEEPING,
  ].join('\n'),
  // instructions: MCP_FORM_INSTRUCTIONS, // the MCP specification's form, as /mcp and /mcp/grok

  // Descriptions: "state precisely what the tool does and when to invoke it"
  // (https://claude.com/docs/connectors/building/review-criteria); "put the words Claude would
  // search for near the start", since tool search "reads only the part within the shorter limit"
  // of 4,096 characters (https://code.claude.com/docs/en/mcp); tool search matches "tool names,
  // descriptions, argument names, and argument descriptions", so "Use keywords in descriptions that
  // match how users describe tasks"
  // (https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool); and "Aim for
  // at least 3–4 sentences", covering "When it should be used (and when it shouldn't)" and "what
  // information the tool does not return"
  // (https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools). So: what it
  // returns first, with the search words, then when, with the customer's phrasings, then caveats,
  // what it does not cover and what to call next: three to five sentences for most tools.
  describe: (g) => join(g.returns, `Use it when ${g.when}, for example ${quoted(g.examples)}`, g.caveats, `It does not cover ${g.notFor}`, g.next),

  // No Anthropic policy names gambling. The Software Directory Policy Section 4 (modified 2026-10-27:
  // https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) says "Unless
  // otherwise expressly permitted by us in writing", and item A covers software that "executes
  // financial transactions autonomously on behalf of users, without human-in-the-loop safeguards".
  // Anthropic's connector checklist, still current on 21 November 2026, is stricter: connectors that
  // "Transfer money, cryptocurrency, or other financial assets" "aren't accepted"
  // (https://claude.com/docs/connectors/building/review-criteria). This prototype uses development
  // approval only.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,      // if review applies the checklist's "Transfer money" line

  // Claude supports mixed ("lazy") auth: public tools work without a token, and a pre-SDK HTTP 401
  // with `WWW-Authenticate` on a protected tool shows a Connect card. Claude ignores
  // `WWW-Authenticate` on HTTP 200 and treats HTTP 200 `isError: true` as a plain tool failure.
  auth: 'http-401-per-tool',
  // auth: 'required',              // sign-in before any tool, if per-tool 401s misbehave on a surface

  // Claude documents both halves of step-up consent (a `scope` on 401, then HTTP 403
  // `insufficient_scope`: https://claude.com/docs/connectors/building/lazy-authentication#ask-for-more-scope-with-403),
  // but it has not been tried with this server in a signed-in account, so the first sign-in still
  // asks for everything. Switch once it has: asking for "place bets" up front is the weaker design.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // MCP Apps ("interactive connectors") render on web, Desktop, Cowork, iOS, and Android; the side
  // panel and full-site views are not on mobile yet. Purchases through in-chat views are not
  // supported (https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude).
  // Claude Code "calls the tool as text and doesn't render the UI"
  // (https://claude.com/docs/connectors/building/mcp-apps/quickstart), and it reaches this same
  // endpoint. So the endpoint negotiates: a request that carries client capabilities without MCP
  // Apps (Claude Code on 2026-07-28 declares elicitation and no `io.modelcontextprotocol/ui`) is
  // served as a text host, with the text-only offers and `stop_suggestions`; a request that carries
  // none keeps the cards, as the hosted apps get today. A card's `ui/open-link` always shows
  // Claude's confirmation modal for a custom connector; only a directory listing's allowlisted
  // destinations skip it (https://claude.com/docs/connectors/building/mcp-apps/external-links).
  widgets: 'mcp-apps',
  cardMode: 'negotiate',
  // cardMode: 'always',            // cards whatever the client declares (Claude Code then gets card metadata it ignores)

  // Cards never place bets. The development confirmation page is not a bet365 customer approval.

  // Directory policy and review criteria require a `title` and the applicable hint (`readOnlyHint`
  // or `destructiveHint`) on every tool; this server sets all five hints on every tool (in
  // `src/tools/`). They drive Claude's default per-call confirmation prompts, but the customer can
  // choose "Always allow" for a tool (https://claude.com/docs/connectors/getting-started), so a
  // prompt is never this server's approval step. Claude Code alone reads two vendor keys
  // (https://code.claude.com/docs/en/mcp), and neither is documented for the hosted apps (claude.ai,
  // Desktop, mobile, Cowork), which ignore keys they don't read:
  // - `anthropic/requiresUserInteraction: true` on the tools that request a money action: Claude
  //   Code then prompts on every call "even in `acceptEdits`, `auto`, and `bypassPermissions`" and
  //   offers no "don't ask again" (docs/research/anthropic.md §5.3). The customer still approves
  //   each one on bet365; this only stops Claude Code calling them without asking.
  // - `anthropic/alwaysLoad` on the core sports tools: "set `"anthropic/alwaysLoad"` in that tool's
  //   `_meta` object" and the tool loads up front instead of through tool search, where "Only tool
  //   names and server instructions load at session start" (docs/research/tool-descriptions.md, A2).
  //   The notes give the key, not a printed value; `true` is what setting it means. Its description
  //   is then cut at 4,096 characters, which every Claude description here stays well inside.
  toolMeta: (t) => ({
    ...(CORE_SPORTS_TOOLS.has(t.name) ? { 'anthropic/alwaysLoad': true } : {}),
    ...(MONEY_ACTIONS.has(t.name) ? { 'anthropic/requiresUserInteraction': true } : {}),
  }),
  // toolMeta: () => ({}),          // no Claude Code keys: money actions follow Claude Code's own permission settings, sports tools load through search
  // Directory policy caps tool names at 64 chars, as test/descriptions.test.ts holds every name here
  // (Claude Code also drops full `mcp__<server>__<tool>` names over 128). claude.ai and Desktop take
  // results up to "~150,000 characters" and wait "240 seconds per tool call"; Claude Code takes 25,000 tokens by default
  // (https://claude.com/docs/connectors/building). Above ~150,000 chars with code execution active,
  // Claude writes results to the sandbox filesystem instead of passing them inline, so MCP Apps
  // never receive their data (https://claude.com/docs/connectors/building/mcp-apps/troubleshooting).
  limits: { maxResultChars: 150_000 },
  // Anthropic documents `https://claude.ai/api/mcp/auth_callback` for hosted apps (plus loopback on
  // any port for Claude Code). `https://claude.com/api/mcp/auth_callback` is also allowed here
  // although only the `claude.ai` callback is documented as of 21 November 2026 (docs/research/mcp-protocol.md, F-A2).
  // Claude picks CIMD when the authorization server advertises it with `none` token auth, and DCR
  // otherwise; it refreshes on a 401 and up to five minutes before expiry
  // (https://claude.com/docs/connectors/building/authentication#token-refresh).
  oauthRedirectUris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'],
  listing: {
    directory: 'Claude Connectors Directory',
    status: 'Prototype only. Directory acceptance and any exception are unverified.',
    policy: 'Usage Policy names no gambling term. Software Directory Policy §4, "Unless otherwise expressly permitted by us in writing": §4.A software that executes financial transactions "autonomously on behalf of users, without human-in-the-loop safeguards"; §4.C ads or promotional vehicles; §1.B high-risk use disclosure. The connector review checklist still lists "Transfer money" among connectors that "aren\'t accepted".',
    sources: ['https://www.anthropic.com/legal/aup', 'https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy', 'https://claude.com/docs/connectors/building/review-criteria'],
  },
}

/** The tools Claude Code loads up front (`anthropic/alwaysLoad`): the ones that answer a sports question. */
const CORE_SPORTS_TOOLS = new Set(['sports_lookup', 'search_events', 'get_live_scores', 'get_event_markets', 'get_player_props'])
/** The tools that request a money action (`anthropic/requiresUserInteraction`). */
const MONEY_ACTIONS = new Set(['place_bet', 'cash_out', 'edit_bet', 'set_auto_cash_out'])
