// /mcp/claude: Claude (claude.ai web, Desktop, iOS, Android, Cowork; Claude Code text only).
// Source: docs/research/anthropic.md (checked 2026-11-20).
import type { PlatformProfile } from './types.js'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools.js'

export const claude: PlatformProfile = {
  id: 'claude',
  name: 'Claude',

  // No Anthropic policy names gambling. The Software Directory Policy §4.A (2026-10-27) excludes
  // software that "executes financial transactions autonomously on behalf of users, without
  // human-in-the-loop safeguards": every bet here is confirmed by the customer on bet365.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,      // if directory review holds to the older "transfer money" checklist line

  // Claude supports mixed auth: public tools work before sign-in, and an HTTP 401 on a protected
  // tool shows a Connect card.
  auth: 'http-401-per-tool',
  // auth: 'required',              // sign-in before any tool, if per-tool 401s misbehave on a surface

  // MCP Apps render on web, Desktop, Cowork, iOS and Android. Claude Code shows text.
  widgets: 'mcp-apps',

  // Purchases in in-chat views aren't supported, so cards never place bets: approval happens on
  // bet365 (URL elicitation where the client has it, otherwise a link). See src/betting/confirm.ts.

  // Every tool needs a title and readOnlyHint or destructiveHint (set on all tools already).
  toolMeta: () => ({}),
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  oauthRedirectUris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'],
  listing: {
    directory: 'Claude Connectors Directory',
    status: 'Designed to §4.A (every bet approved by the customer on bet365). A written exception is still needed: the review checklist says connectors that transfer money aren\'t accepted.',
    policy: 'Usage Policy has no industry ban; Software Directory Policy §4.A (human in the loop for financial transactions), §4.C (no ads or promotional vehicles), §1.B (high-risk use disclosure).',
    sources: ['https://www.anthropic.com/legal/aup', 'https://support.claude.com/en/articles/11697096-anthropic-mcp-directory-policy'],
  },
}
