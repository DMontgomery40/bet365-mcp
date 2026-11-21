// What differs between AI platforms. One profile per platform (./claude.ts, ./chatgpt.ts,
// ./grok.ts, ./generic.ts); each is served at its own endpoint (/mcp/claude, /mcp/chatgpt,
// /mcp/grok, /mcp), so one deployment satisfies every platform's rules at once.
//
// Where a platform's rules leave a real choice, its profile file keeps every option as working,
// type-checked code and comments out all but the chosen line.
export interface PlatformProfile {
  id: 'generic' | 'claude' | 'chatgpt' | 'grok'
  name: string
  /** Tools this platform's endpoint exposes. */
  tools: readonly string[]
  /**
   * How sign-in starts:
   *  - 'http-401-per-tool': anonymous tools work; calling an account tool logged out gets HTTP 401
   *    with WWW-Authenticate, and the host shows its connect prompt.
   *  - 'result-challenge': anonymous tools work; account tools return an error carrying the
   *    platform's auth-challenge metadata.
   *  - 'required': every request needs a token.
   */
  auth: 'http-401-per-tool' | 'result-challenge' | 'required'
  /**
   * What the customer is asked to agree to, and when:
   *  - 'all-at-sign-in': one consent screen listing every scope, including placing bets.
   *  - 'step-up': the first sign-in asks only to look (read scopes and display preferences). The
   *    first call that needs more gets HTTP 403 `insufficient_scope` naming the scope, and the host
   *    sends the customer back to agree to that one thing. Needs a host that acts on the 403.
   */
  consent: 'all-at-sign-in' | 'step-up'
  /** Widgets: MCP Apps UI resources, optionally with legacy aliases, or none (text only). */
  widgets: 'mcp-apps' | 'none'
  /** Set when the platform's own rules don't allow this connector; the endpoint then refuses with this reason. */
  disabled?: string
  /** Extra `_meta` for each tool definition (e.g. OpenAI's invocation status strings). */
  toolMeta?: (tool: { name: string; title: string; scope: string | null; widget?: string; appOnly?: boolean; optionalAuth?: boolean }) => Record<string, unknown>
  /** Auth challenge carried in a tool result's `_meta` (for 'result-challenge'). */
  authChallengeInResult?: (error: 'invalid_token' | 'insufficient_scope') => Record<string, unknown>
  limits: { maxToolNameLength: number; maxResultChars: number }
  /** OAuth redirect URIs this platform uses; the authorization server allowlists them. */
  oauthRedirectUris: readonly string[]
  /** Directory / store listing facts, for the submission and the website. */
  listing: { directory: string; status: string; policy: string; sources: readonly string[] }
}
