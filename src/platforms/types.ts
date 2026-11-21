// Per-host MCP configuration profiles (`./claude.ts`, `./chatgpt.ts`, `./grok.ts`, `./generic.ts`).
// Each host is served at its own MCP endpoint (`/mcp/claude`, `/mcp/chatgpt`, `/mcp/grok`, `/mcp`)
// so one deployment can follow each host's auth challenge style, vendor `_meta` keys, widget
// support, and limits while RFC 8707 audience binding pins each access token to one endpoint URL.
// - RFC 8707 resource indicators: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#resource-parameter-implementation
// - Extension client support matrix: https://modelcontextprotocol.io/extensions/client-matrix
//
// Where a platform's rules leave a real choice, its profile file keeps every option as working,
// type-checked code and comments out all but the chosen line.
import type { ToolGuide } from '../tools/define'

export interface PlatformProfile {
  id: 'generic' | 'claude' | 'chatgpt' | 'grok'
  name: string
  /** Tools this platform's endpoint exposes. */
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
  /**
   * Widgets: `'mcp-apps'` exposes `ui://` HTML cards (`text/html;profile=mcp-app`); `'none'` is text
   * only. Under `cardMode: 'negotiate'` this is the default for a request that says nothing about
   * cards; `cardsFor` (`./index.ts`) gives the answer for a request.
   */
  widgets: 'mcp-apps' | 'none'
  /**
   * Whose word decides whether a request is served cards:
   *  - 'negotiate': a request that carries the client's capabilities (2026-07-28 sends them with
   *    every request) gets cards only when the client declares MCP Apps
   *    (`extensions["io.modelcontextprotocol/ui"]` listing `text/html;profile=mcp-app`); a request
   *    that carries none (2025-era clients) gets `widgets`. The MCP Apps spec: "Servers SHOULD check
   *    client capabilities before registering UI-enabled tools" (docs/research/mcp-protocol.md, C12).
   *  - 'always': `widgets` applies whatever the client declares.
   * Everything that depends on cards follows the answer: card metadata and resources, the declared
   * capabilities, which `textHostsOnly` tools are listed, and the offers in `src/suggestions.ts`.
   */
  cardMode: 'negotiate' | 'always'
  /**
   * Server `instructions` for this endpoint, sent in `server/discover` (and `initialize` for
   * 2025-era clients): what the connector covers, the sequence for a sports question, and the rules
   * that protect the customer, in the order and within the limits this lab documents. The rules
   * themselves are the same on every endpoint (`./text.ts`).
   */
  instructions: string
  /**
   * Assembles a tool's `guide` into the description this lab is served, in the form it documents
   * (each renderer cites its rule). A tool without a guide is served its plain `description`.
   */
  describe: (guide: ToolGuide) => string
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
