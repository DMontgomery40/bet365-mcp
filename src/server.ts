// Constructs the MCP server (`McpServer` from `@modelcontextprotocol/server` v2) for one host
// profile. MCP 2026-07-28 is stateless -- no `initialize` handshake and no session ID -- so
// `src/http/mcp.ts` runs `buildServer` once per HTTP request, with the caller coming from that
// request's verified bearer token. Registers tools (`tools/list`, `tools/call`), MCP Apps UI
// resources (`ui://`), server `instructions`, and result post-processing.
// - Statelessness: https://modelcontextprotocol.io/specification/2026-07-28/basic#statelessness
// - Tool registration (SDK v2): https://ts.sdk.modelcontextprotocol.io/v2/servers/tools#add-a-tool
// - MCP Apps overview: https://modelcontextprotocol.io/extensions/apps/overview
import { CLIENT_CAPABILITIES_META_KEY, McpServer, getOAuthProtectedResourceMetadataUrl, inputRequired, type AuthInfo } from '@modelcontextprotocol/server'
import { EXTENSION_ID } from '@modelcontextprotocol/ext-apps/server'
import type { SkillsExtension } from '@modelcontextprotocol/server/ext/skills'
import { ALL_SCOPES } from './auth/scopes'
import { Bet365Error } from './canonical/errors'
import { bet365Links, config, getProviders } from './config'
import { getStore } from './store'
import { TOOLS } from './tools'
import { describeTool, fail, oddsFormatFor, type InputRequired, type ToolContext, type ToolResult } from './tools/define'
import { ODDS_FORMAT_META_KEY } from './oddsFormat'
import type { PlatformProfile } from './platforms/types'
import { cardsFor } from './platforms'
import { WIDGETS, widgetUri } from './widgets'
import pkg from '../package.json'

// Server `instructions` travel in `server/discover` on 2026-07-28 (and `initialize` for 2025-era
// clients); hosts may inject them into the model's prompt or ignore them. Every profile sends the
// same short text (`src/platforms/text.ts`), inside each lab's documented limits
// (test/descriptions.test.ts holds them). Tool descriptions are the same on every endpoint too.
// Longer workflow skills ship in per-host plugin packages rather than over MCP: the SDK implements
// the Beta Skills extension (`io.modelcontextprotocol/skills`, SEP-2640), but none of Claude,
// ChatGPT, Grok or Gemini documents loading skills from a remote connector as of November 2026 (docs/research/mcp-protocol.md, H6-H7).
// - Discover `instructions`: https://modelcontextprotocol.io/specification/2026-07-28/server/discover#discoverresult
// - Skills extension: https://modelcontextprotocol.io/extensions/skills/overview
// - SDK skills support: https://ts.sdk.modelcontextprotocol.io/v2/servers/skills

/**
 * Keeps a result within the platform's size, measured as a whole: the text plus the structured
 * content and the result `_meta` (the sports card's markets travel there) as they are sent. Text
 * can be trimmed. Structured content and card data can't: part of a typed object would not match
 * `outputSchema`, and cards would show it as if it were everything. So when either is part of
 * what is over, a look-up answers with a tool error asking for less.
 * A tool that changes something has already acted by now, and an error would read as if it hadn't,
 * so its result is sent with only the text trimmed.
 */
function truncate(r: ToolResult, max: number, platform: PlatformProfile, readOnly: boolean): ToolResult {
  const text = r.content.map((c) => c.text).join('\n')
  const structured = (r.structuredContent ? JSON.stringify(r.structuredContent).length : 0) + (r._meta ? JSON.stringify(r._meta).length : 0)
  if (text.length + structured <= max) return r
  if (structured && readOnly) return fail(new Bet365Error('RESULT_TOO_LARGE'), platform)
  if (text.length <= max) return r
  return { ...r, content: [{ type: 'text', text: text.slice(0, max - 40) + '\n…(trimmed; ask for less)' }] }
}

const MINUTE = 60_000

/**
 * Tools that protect the customer: limits, time-outs, reality checks, self-exclusion and harm
 * support. They are never counted or refused by the rate limit, and so never read its budget: a
 * customer who has just made twenty changes, or a budget setting that doesn't read (a fault
 * /api/health reports), must still be able to take a break or get help.
 */
const NEVER_RATE_LIMITED = new Set(['get_safer_gambling_status', 'set_safer_gambling_limit', 'set_reality_check', 'get_self_exclusion_options', 'gambling_harm_support'])

/**
 * Counts this call against the signed-in customer in a fixed one-minute window, with one budget
 * for read-only tools and a smaller one for the rest. Over budget: a tool error, not HTTP 429, so
 * the model can read it and tell the customer how long to wait. Only signed-in calls are counted:
 * every call arrives from the AI host's servers, so without a customer there is nothing to tell
 * one person from another. A store that fails while counting lets the call through: the limiter
 * must never be what stops a customer. A budget that doesn't parse throws (see `src/config.ts`),
 * except for the tools in `NEVER_RATE_LIMITED`, which are not counted at all.
 */
async function overRateLimit(userId: string, readOnly: boolean): Promise<Bet365Error | null> {
  const budget = readOnly ? config.readsPerMinute : config.writesPerMinute
  const now = Date.now()
  const window = Math.floor(now / MINUTE)
  let count: number
  try {
    count = await getStore().incr(`rate:${readOnly ? 'read' : 'write'}:${userId}:${window}`, MINUTE / 1000)
  } catch (e) {
    console.error('[bet365-mcp] rate limit not counted: the store failed', e)
    return null
  }
  if (count <= budget) return null
  const wait = Math.ceil(((window + 1) * MINUTE - now) / 1000)
  return new Bet365Error('RATE_LIMITED', `Too many ${readOnly ? 'requests' : 'changes'} from this account through the assistant this minute. Nothing was done. Try again in ${wait} second${wait === 1 ? '' : 's'}.`, { retryAfterSeconds: wait })
}

const isInputRequired = (r: unknown): r is InputRequired => !!r && typeof r === 'object' && 'inputRequired' in r

// Translates a tool's internal `InputRequired` into the SDK's `InputRequiredResult`
// (`resultType: "input_required"`, MCP 2026-07-28 Multi Round-Trip Requests / MRTR). Because
// stateless servers cannot push requests to the client, a tool returns `inputRequired(...)` and
// the client retries the same `tools/call` as a new request carrying `inputResponses` and the
// echoed `requestState`. The SDK rejects any embedded request whose capability the client did not
// declare (-32021) before anything reaches the wire.
// - MRTR workflow: https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
// - SDK `inputRequired`: https://ts.sdk.modelcontextprotocol.io/v2/servers/input-required#return-input-required-instead-of-pushing-a-request
function toSdkInputRequired(r: InputRequired) {
  const inputRequests: Record<string, unknown> = {}
  for (const [key, req] of Object.entries(r.inputRequired.inputRequests)) {
    const p = (req as { params: { mode?: string; url?: string; message: string; requestedSchema?: Record<string, unknown> } }).params
    inputRequests[key] = p.mode === 'url' ? inputRequired.elicitUrl({ url: p.url!, message: p.message }) : inputRequired.elicit({ message: p.message, requestedSchema: p.requestedSchema as never })
  }
  return inputRequired({ inputRequests: inputRequests as never, requestState: r.inputRequired.requestState })
}

/**
 * What `src/http/mcp.ts` knows about the request being served: this endpoint's URL (for sign-in
 * challenges in tool results) and, on a profile that negotiates cards, whether a 2026-07-28 client
 * declared MCP Apps in the capabilities it sent with the request (undefined when it sent none).
 */
export interface ServedRequest {
  resourceUrl: string
  clientShowsApps?: boolean
  skills?: SkillsExtension
}

export function buildServer(platform: PlatformProfile, auth: AuthInfo | undefined, served: ServedRequest): McpServer {
  // Whether this request is served cards: the profile's `cardMode` and `widgets` applied to what
  // the client declared (`cardsFor`). The MCP Apps spec says servers SHOULD check the client's
  // capabilities before registering UI-enabled tools
  // (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1529-L1559).
  // Under 'negotiate' (`/mcp`, `/mcp/claude`, `/mcp/grok`, `/mcp/gemini`) a client that sent its capabilities
  // gets cards only if it declared `io.modelcontextprotocol/ui`, and a 2025-era client that sent
  // none gets the profile's default; under 'always' (`/mcp/chatgpt`) the profile decides alone.
  const widgets = cardsFor(platform, served.clientShowsApps)
  // Declares `tools`, plus `resources` and the MCP Apps extension only when cards are served
  // (extensions are opt-in on both sides: "a client only uses an extension if both client and
  // server declare support in the `extensions` field of their capabilities",
  // https://modelcontextprotocol.io/extensions/client-matrix). Travels in `server/discover` (and
  // legacy `initialize`). No `cacheHints` are configured, so the SDK emits `ttlMs: 0` on cacheable
  // list/read results (https://ts.sdk.modelcontextprotocol.io/v2/clients/caching).
  const server = new McpServer(
    { name: 'bet365-mcp-dev', title: 'bet365 MCP prototype', version: pkg.version, websiteUrl: config.baseUrl },
    { capabilities: { tools: {}, ...(widgets ? { resources: {}, extensions: { [EXTENSION_ID]: {} } } : {}) }, instructions: platform.instructions },
  )
  // Attach SEP-2640 MCP Skills (`io.modelcontextprotocol/skills`) when negotiated by the client.
  if (served.skills) served.skills.attach(server)
  const sub = auth?.extra?.sub
  const caller = auth && typeof sub === 'string' && sub ? { userId: sub, scopes: auth.scopes, clientId: auth.clientId, host: platform.id } : null
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(served.resourceUrl))

  // Registers tools in `TOOLS`'s fixed order (see `src/tools/index.ts`).
  // MCP Apps metadata (`_meta.ui.resourceUri`) is attached when cards are served (above); every
  // tool still returns text. Only `_meta.ui.resourceUri` is sent:
  // the flat `_meta["ui/resourceUri"]` key is deprecated and "will be removed before GA"
  // (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L319-L347).
  // Tools only for hosts without cards are listed when this request is served none, the same
  // answer `src/suggestions.ts` reads from `ToolContext.cards`.
  for (const def of TOOLS) {
    if (!platform.tools.includes(def.name) || (def.textHostsOnly && widgets)) continue
    const uri = widgets && def.widget ? widgetUri(def.widget) : undefined
    const meta: Record<string, unknown> = {
      ...(uri ? { ui: { resourceUri: uri } } : {}),
      ...(platform.toolMeta?.({ name: def.name, title: def.title, scope: def.scope, widget: uri ? def.widget : undefined, optionalAuth: def.optionalAuth }) ?? {}),
    }
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: describeTool(def),
        inputSchema: def.input,
        outputSchema: def.output,
        annotations: { title: def.title, ...def.annotations },
        _meta: meta,
      },
      (async (args: Record<string, unknown>, sdkCtx: { mcpReq: { envelope?: Record<string, unknown>; inputResponses?: Record<string, unknown>; requestState?: string | (() => string | undefined) } }) => {
        const ctx: ToolContext = {
          caller,
          platform,
          cards: widgets,
          cardsByDefault: widgets && platform.cardMode === 'negotiate' && served.clientShowsApps === undefined,
          providers: getProviders(),
          // MCP 2026-07-28 sends client capabilities per request in `_meta["io.modelcontextprotocol/clientCapabilities"]`,
          // exposed by the SDK on `mcpReq.envelope` (https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta).
          clientCapabilities: sdkCtx?.mcpReq?.envelope?.[CLIENT_CAPABILITIES_META_KEY] as ToolContext['clientCapabilities'],
          inputResponses: sdkCtx?.mcpReq?.inputResponses,
          // Echoed state from an earlier `input_required` result (untrusted; each tool verifies its signature).
          // The SDK exposes it as a function (or a plain string on older paths).
          requestState: typeof sdkCtx?.mcpReq?.requestState === 'function' ? sdkCtx.mcpReq.requestState() : sdkCtx?.mcpReq?.requestState,
        }
        try {
          const limited = caller && !NEVER_RATE_LIMITED.has(def.name) ? await overRateLimit(caller.userId, def.annotations.readOnlyHint) : null
          if (limited) return fail(limited, platform)
          const r = await def.run(args as never, ctx)
          if (isInputRequired(r)) return toSdkInputRequired(r)
          const result = truncate(r as ToolResult, platform.limits.maxResultChars, platform, def.annotations.readOnlyHint)
          // A card reads prices from `structuredContent`, which holds all three formats; tell it
          // which format this customer uses via vendor-prefixed `_meta` (see `src/oddsFormat.ts`).
          // Also pass bet365's site URL for subtle deep links, except when a sports card is held back
          // (no `com.bet365/card`) or prices are withheld.
          const withheld = !!(result.structuredContent as Record<string, unknown> | undefined)?.pricesWithheld
          const heldSports = def.widget === 'sports' && !(result._meta as Record<string, unknown> | undefined)?.['com.bet365/card']
          const siteMeta = !withheld && !heldSports ? { 'com.bet365/siteUrl': bet365Links().account } : {}
          const eventMeta = def.widget === 'event' ? { 'com.bet365/priceHistory': ctx.providers.odds.capabilities.priceHistory } : {}
          return uri ? { ...result, _meta: { ...result._meta, [ODDS_FORMAT_META_KEY]: await oddsFormatFor(ctx), ...siteMeta, ...eventMeta } } : result
        } catch (e) {
          // A tool handler can only produce HTTP 200 results; thrown exceptions become `isError: true`
          // tool results (https://ts.sdk.modelcontextprotocol.io/v2/servers/errors#choose-between-tool-error-and-protocol-error).
          // HTTP 401/403 OAuth challenges therefore run in `src/http/mcp.ts` before the SDK. A
          // challenge in the result names what this call needs plus what the token already holds.
          const needed = [def.scope, ...(def.extraScopes?.(args as never) ?? []), ...(caller?.scopes ?? [])]
          return fail(e, platform, { resourceMetadataUrl, scopes: ALL_SCOPES.filter((s) => needed.includes(s)) })
        }
      }) as never,
    )
  }

  // MCP Apps UI resources (`ui://` scheme, `mimeType: "text/html;profile=mcp-app"`, valid HTML5):
  // https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L265-L270
  // `mimeType` is set on both the registration metadata (`resources/list`) and the read item
  // (`resources/read`) per SDK v2 (https://ts.sdk.modelcontextprotocol.io/v2/servers/resources#return-the-contents-from-the-read-callback).
  // Empty `csp` arrays block all external fetches and asset loads in the host's sandboxed iframe
  // (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L272-L287).
  // Google's Connected Apps Platform requires explicitly listing `data:` in `resourceDomains` when
  // a widget embeds `data:` URIs (our cards inline the bet365 logo as `data:image/png;base64,...`):
  // https://developers.google.com/connected-apps/mcp/server-optimization#csp_guidelines.
  // For ChatGPT, `openai/widgetCSP.redirect_domains` is still needed for trusted external link
  // targets because `_meta.ui.csp` has no redirect allowlist (as of November 2026).
  if (widgets)
    for (const w of WIDGETS) {
      const uri = widgetUri(w.name)
      const ui = { csp: { connectDomains: [], resourceDomains: platform.id === 'gemini' ? ['data:'] : [] }, prefersBorder: true }
      const openai =
        platform.id === 'chatgpt'
          ? {
              'openai/widgetDescription': w.description,
              'openai/widgetPrefersBorder': true,
              'openai/ui': { availableDisplayModes: ['inline', 'fullscreen'] },
              'openai/widgetCSP': { connect_domains: [], resource_domains: [], redirect_domains: w.redirectDomains() },
            }
          : {}
      // ChatGPT also reads `_meta.ui.domain` on the resource contents: the "Dedicated origin for
      // hosted components (required when submitting a plugin with UI; must be unique per plugin)"
      // (https://developers.openai.com/plugins/reference). bet365 chooses it (`CHATGPT_UI_DOMAIN`);
      // unset, none is sent, and a malformed value fails the read rather than being sent.
      server.registerResource(w.title, uri, { mimeType: 'text/html;profile=mcp-app', description: w.description, _meta: { ui, ...openai } }, async () => {
        const domain = platform.id === 'chatgpt' ? config.chatgptUiDomain : undefined
        return { contents: [{ uri, mimeType: 'text/html;profile=mcp-app', text: w.html(), _meta: { ui: { ...ui, ...(domain ? { domain } : {}) }, ...openai } }] }
      })
    }
  return server
}
