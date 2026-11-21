// /mcp/claude: Claude (claude.ai web, Desktop, iOS, Android, Cowork; Claude Code text only).
// Source: docs/research/anthropic.md (checked 2026-11-20).
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'

export const claude: PlatformProfile = {
  id: 'claude',
  name: 'Claude',

  // No Anthropic policy names gambling. The Software Directory Policy §4.A (2026-10-27) excludes
  // software that "executes financial transactions autonomously on behalf of users, without
  // human-in-the-loop safeguards". This prototype uses development approval only.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,      // if directory review holds to the older "transfer money" checklist line

  // Claude supports mixed auth: public tools work before sign-in, and an HTTP 401 on a protected
  // tool shows a Connect card.
  auth: 'http-401-per-tool',
  // auth: 'required',              // sign-in before any tool, if per-tool 401s misbehave on a surface

  // Claude documents both halves of step-up consent (a `scope` on the 401, then a 403 for more),
  // but it has not been tried with this server in a signed-in account, so the first sign-in still
  // asks for everything. Switch once it has: asking for "place bets" up front is the weaker design.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // MCP Apps render on web, Desktop, Cowork, iOS and Android. Claude Code shows text.
  widgets: 'mcp-apps',

  // Cards never place bets. The development confirmation page is not a bet365 customer approval.

  // Every tool needs a title and readOnlyHint or destructiveHint (set on all tools already).
  toolMeta: () => ({}),
  limits: { maxToolNameLength: 64, maxResultChars: 150_000 },
  oauthRedirectUris: ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback'],
  listing: {
    directory: 'Claude Connectors Directory',
    status: 'Prototype only. Directory acceptance and any exception are unverified.',
    policy: 'Usage Policy has no industry ban; Software Directory Policy §4.A (human in the loop for financial transactions), §4.C (no ads or promotional vehicles), §1.B (high-risk use disclosure).',
    sources: ['https://www.anthropic.com/legal/aup', 'https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy'],
  },
}
