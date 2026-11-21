// Per-host MCP configuration profiles (`./claude.ts`, `./chatgpt.ts`, `./grok.ts`, `./generic.ts`).
// Each host is served at its own MCP endpoint (`/mcp/claude`, `/mcp/chatgpt`, `/mcp/grok`, `/mcp`)
// so one deployment can follow each host's auth challenge style, vendor `_meta` keys, widget
// support, and limits while RFC 8707 audience binding pins each access token to one endpoint URL.
// - RFC 8707 resource indicators: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#resource-parameter-implementation
// - Extension client support matrix: https://modelcontextprotocol.io/extensions/client-matrix
//
// Where a platform's rules leave a real choice, its profile file keeps every option as working,
// type-checked code and comments out all but the chosen line.
export interface PlatformProfile {
  id: 'generic' | 'claude' | 'chatgpt' | 'grok'
  name: string
  /** Tools this platform's endpoint exposes (`tools/list` may vary per endpoint). */
  tools: readonly string[]
  /**
   * How sign-in starts when an unauthenticated caller invokes a protected tool:
   *  - 'http-401-per-tool': public tools work anonymously; calling an account tool logged out gets
   *    HTTP 401 with `WWW-Authenticate: Bearer resource_metadata=...` before the SDK runs (RFC 9728 / Claude lazy auth).
   *  - 'result-challenge': public tools work anonymously; account tools return an HTTP 200 `isError: true`
   *    tool result carrying the host's auth-challenge metadata (ChatGPT `securitySchemes` + `_meta["mcp/www_authenticate"]`).
   *  - 'required': every request to the endpoint needs a bearer token (HTTP 401 otherwise).
   */
  auth: 'http-401-per-tool' | 'result-challenge' | 'required'
  /**
   * What the customer is asked to agree to, and when:
   *  - 'all-at-sign-in': active on every profile by default; one consent screen listing every scope,
   *    including placing bets.
   *  - 'step-up': first sign-in asks only for read scopes and display preferences (`FIRST_CONSENT_SCOPES`).
   *    The first call needing more gets HTTP 403 `insufficient_scope` naming the required scopes
   *    (https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#runtime-insufficient-scope-errors).
   *    Off until tested in a signed-in host.
   */
  consent: 'all-at-sign-in' | 'step-up'
  /** Widgets: `'mcp-apps'` exposes `ui://` HTML cards (`text/html;profile=mcp-app`); `'none'` is text only. */
  widgets: 'mcp-apps' | 'none'
  /** Set when the platform's own rules don't allow this connector; the endpoint then refuses with this reason. */
  disabled?: string
  /**
   * Vendor-prefixed `_meta` added to each tool definition in `tools/list` (e.g. OpenAI's status
   * strings and `securitySchemes`). Must not invent keys under MCP's reserved prefixes
   * (https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta).
   */
  toolMeta?: (tool: { name: string; title: string; scope: string | null; widget?: string; appOnly?: boolean; optionalAuth?: boolean }) => Record<string, unknown>
  /**
   * Auth challenge attached to an `isError: true` tool result's `_meta` (used with `'result-challenge'`).
   * `resourceMetadataUrl` is this endpoint's RFC 9728 metadata URL, so the host can find the
   * authorization server from the challenge; `scopes` is what the call needs plus anything the
   * caller's token already holds, so a replacement token is never narrower.
   */
  authChallengeInResult?: (error: 'invalid_token' | 'insufficient_scope', at: { resourceMetadataUrl: string; scopes: readonly string[] }) => Record<string, unknown>
  /** `maxToolNameLength` (MCP allows 128; Claude's directory caps at 64) and text truncation ceiling `maxResultChars`. */
  limits: { maxToolNameLength: number; maxResultChars: number }
  /** OAuth redirect URIs this platform uses; also used by `defaultResourceFor` when a client omits `resource`. */
  oauthRedirectUris: readonly string[]
  /** Directory / store listing facts, for the submission and the website. */
  listing: { directory: string; status: string; policy: string; sources: readonly string[] }
}
