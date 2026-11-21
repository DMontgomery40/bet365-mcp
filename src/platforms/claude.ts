// `/mcp/claude` profile for Claude (claude.ai web, Desktop, iOS, Android, Cowork; Claude Code
// shows text only). As of November 2026, Claude documents Streamable HTTP, 2025-era authorization
// specs (Claude Code's v2 runtime adds 2026-07-28), lazy HTTP 401 auth, and MCP Apps; elicitation
// is not documented for hosted Claude apps (see docs/research/mcp-protocol.md, F-A1 to F-A8, and
// docs/research/anthropic.md).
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

  // No Anthropic policy names gambling. The Software Directory Policy Section 4.A (as of November 2026:
  // https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) excludes
  // software that "executes financial transactions autonomously on behalf of users, without
  // human-in-the-loop safeguards". This prototype uses development approval only.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,      // if directory review holds to the older "transfer money" checklist line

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

  // MCP Apps ("interactive connectors") render on web, Desktop, Cowork, iOS, and Android; Claude
  // Code shows text only. Purchases through in-chat views are not supported
  // (https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude).
  widgets: 'mcp-apps',

  // Cards never place bets. The development confirmation page is not a bet365 customer approval.

  // Directory policy and review criteria require a `title` and the applicable hint (`readOnlyHint`
  // or `destructiveHint`) on every tool; this server sets all three on every tool (in `src/tools/`).
  // They drive Claude's default per-call confirmation prompts.
  toolMeta: () => ({}),
  // Directory policy caps tool names at 64 chars (Claude Code also drops full `mcp__<server>__<tool>`
  // names over 128 chars). Above ~150,000 chars with code execution active, Claude writes results
  // to the sandbox filesystem instead of passing them inline, so MCP Apps never receive their data
  // (https://claude.com/docs/connectors/building/mcp-apps/troubleshooting).
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  // Anthropic documents `https://claude.ai/api/mcp/auth_callback` for hosted apps (plus loopback on
  // any port for Claude Code). `https://claude.com/api/mcp/auth_callback` is also allowed here
  // although only the `claude.ai` callback is documented as of November 2026 (docs/research/mcp-protocol.md, F-A2).
  oauthRedirectUris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'],
  listing: {
    directory: 'Claude Connectors Directory',
    status: 'Prototype only. Directory acceptance and any exception are unverified.',
    policy: 'Usage Policy has no industry ban; Software Directory Policy §4.A (human in the loop for financial transactions), §4.C (no ads or promotional vehicles), §1.B (high-risk use disclosure).',
    sources: ['https://www.anthropic.com/legal/aup', 'https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy'],
  },
}
