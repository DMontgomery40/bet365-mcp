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

export const claude: PlatformProfile = {
  id: 'claude',
  name: 'Claude',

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
  // endpoint, so there it gets card metadata it ignores and none of the text-only offers or
  // `stop_suggestions` (not handled yet; docs/per-lab.md section 9). A card's `ui/open-link` always
  // shows Claude's confirmation modal for a custom connector; only a directory listing's allowlisted
  // destinations skip it (https://claude.com/docs/connectors/building/mcp-apps/external-links).
  widgets: 'mcp-apps',

  // Cards never place bets. The development confirmation page is not a bet365 customer approval.

  // Directory policy and review criteria require a `title` and the applicable hint (`readOnlyHint`
  // or `destructiveHint`) on every tool; this server sets all five hints on every tool (in
  // `src/tools/`). They drive Claude's default per-call confirmation prompts, but the customer can
  // choose "Always allow" for a tool (https://claude.com/docs/connectors/getting-started), so a
  // prompt is never this server's approval step. Claude Code alone reads two vendor keys:
  // `anthropic/requiresUserInteraction` (prompt on every call, no "don't ask again") and
  // `anthropic/alwaysLoad` (load the tool up front instead of through tool search)
  // (https://code.claude.com/docs/en/mcp). Neither is documented for the hosted apps.
  toolMeta: () => ({}),
  // toolMeta: (t) => (['place_bet', 'cash_out', 'edit_bet', 'set_auto_cash_out'].includes(t.name) ? { 'anthropic/requiresUserInteraction': true } : {}), // Claude Code only: always prompt before a money action
  // Directory policy caps tool names at 64 chars (Claude Code also drops full `mcp__<server>__<tool>`
  // names over 128 chars). claude.ai and Desktop take results up to "~150,000 characters" and wait
  // "240 seconds per tool call"; Claude Code takes 25,000 tokens by default
  // (https://claude.com/docs/connectors/building). Above ~150,000 chars with code execution active,
  // Claude writes results to the sandbox filesystem instead of passing them inline, so MCP Apps
  // never receive their data (https://claude.com/docs/connectors/building/mcp-apps/troubleshooting).
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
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
