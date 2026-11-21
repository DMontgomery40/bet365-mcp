// OAuth scopes advertised in RFC 9728 Protected Resource Metadata (`scopes_supported`) and checked
// per tool (`src/http/mcp.ts` before the SDK runs; `requireCaller` inside tool handlers). Read and
// write scopes are separate so a customer can connect an assistant that only looks, and so step-up
// authorization (`PlatformProfile.consent === 'step-up'`, off by default) can request read scopes
// first and write scopes only on first use. Deliberately absent: deposits, withdrawals, raising
// limits, and changing personal details -- those stay in bet365's own app.
// - Scope selection & minimization: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#scope-selection-strategy
// - Runtime `insufficient_scope` (HTTP 403):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#runtime-insufficient-scope-errors
export const SCOPES = {
  'account:read': 'See your account, balance, statement and activity',
  'account:preferences': 'Change display preferences, like how odds are shown, and set alerts you ask for',
  'bets:read': 'See your open and settled bets and cash out values',
  'promotions:read': 'See your promotions and bonus bets',
  'safer_gambling:read': 'See your safer gambling limits',
  'bets:place': 'Place bets you confirm',
  'bets:cashout': 'Cash out bets you confirm',
  'promotions:optin': 'Opt in to promotions you choose',
  'safer_gambling:restrict': 'Lower your limits or start a time-out (never raise them)',
} as const

export type Scope = keyof typeof SCOPES

export const READ_SCOPES: Scope[] = ['account:read', 'bets:read', 'promotions:read', 'safer_gambling:read']
export const WRITE_SCOPES: Scope[] = ['bets:place', 'bets:cashout', 'promotions:optin', 'safer_gambling:restrict']
/** Preferences change nothing about money, so they're neither read nor betting scopes. */
export const PREFERENCE_SCOPES: Scope[] = ['account:preferences']
export const ALL_SCOPES = Object.keys(SCOPES) as Scope[]

/** What a customer agrees to first under step-up consent: looking, and display preferences. Nothing that moves money. */
export const FIRST_CONSENT_SCOPES: Scope[] = [...READ_SCOPES, ...PREFERENCE_SCOPES]

/**
 * The scopes to name in a sign-in or step-up challenge (`PlatformProfile.consent === 'step-up'`):
 * the first-consent set, whatever the customer has already granted, and what this call needs. MCP
 * says servers SHOULD include all scopes required in one challenge. It also names what the token
 * already holds, in case a host requests exactly this list and replaces the token with it: that is
 * our caution, not documented host behaviour.
 */
export const scopesToAskFor = (needed: readonly string[], held: readonly string[] = []): string[] =>
  ALL_SCOPES.filter((s) => FIRST_CONSENT_SCOPES.includes(s) || held.includes(s) || needed.includes(s))

/**
 * Short-lived access tokens limit leaked-token exposure (MCP SHOULD:
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations#token-theft).
 * Write scopes expire after 15 minutes and lapse from refreshes 12 hours after grant (`src/auth/devServer.ts`).
 */
export const ACCESS_TOKEN_TTL = { read: 3600, write: 900 }
