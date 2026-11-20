// OAuth scopes. Read and write are separate so a customer can connect an assistant that only
// looks. Deliberately absent: deposits, withdrawals, raising limits and changing personal details.
// Those stay in bet365's own app.
export const SCOPES = {
  'account:read': 'See your account, balance, statement and activity',
  'account:preferences': 'Change display preferences, like how odds are shown',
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

/** Write scopes get short-lived access tokens, and lapse from refreshes 12 hours after the grant (src/auth/devServer.ts). */
export const ACCESS_TOKEN_TTL = { read: 3600, write: 900 }
