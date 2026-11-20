// Builds the MCP server for one platform profile. Stateless (MCP 2026-07-28): a fresh server per
// request, with the caller taken from the verified access token.
import { CLIENT_CAPABILITIES_META_KEY, McpServer, inputRequired, type AuthInfo } from '@modelcontextprotocol/server'
import { getProviders } from './config.js'
import { TOOLS } from './tools/index.js'
import { fail, type InputRequired, type ToolContext, type ToolResult } from './tools/define.js'
import type { PlatformProfile } from './platforms/types.js'
import { WIDGETS, widgetUri } from './widgets/index.js'
import { VERSION } from './version.js'

export const SERVER_INSTRUCTIONS = `bet365 odds, bet slips, bets, cash out, promotions, account balance and safer gambling tools.
Answer what the customer asks; don't push betting or promotions. Quote prices exactly as returned.
Betting: quote_bet_slip prices a slip; place_bet only when the customer asks to place that exact quote, and they confirm it themselves on bet365.
Results include an availability block: when something isn't available where the customer is, say so plainly and point to bet365's own app.
If the customer says gambling is causing them harm (not just asking for help with the app), use gambling_harm_support.`

function truncate(r: ToolResult, max: number): ToolResult {
  const text = r.content.map((c) => c.text).join('\n')
  if (text.length <= max) return r
  return { ...r, content: [{ type: 'text', text: text.slice(0, max - 40) + '\n…(trimmed; ask for less)' }] }
}

const isInputRequired = (r: unknown): r is InputRequired => !!r && typeof r === 'object' && 'inputRequired' in r

function toSdkInputRequired(r: InputRequired) {
  const inputRequests: Record<string, unknown> = {}
  for (const [key, req] of Object.entries(r.inputRequired.inputRequests)) {
    const p = (req as { params: { mode?: string; url?: string; message: string; requestedSchema?: Record<string, unknown> } }).params
    inputRequests[key] = p.mode === 'url' ? inputRequired.elicitUrl({ url: p.url!, message: p.message }) : inputRequired.elicit({ message: p.message, requestedSchema: p.requestedSchema as never })
  }
  return inputRequired({ inputRequests: inputRequests as never, requestState: r.inputRequired.requestState })
}

export function buildServer(platform: PlatformProfile, auth?: AuthInfo): McpServer {
  const server = new McpServer(
    { name: 'bet365', title: 'bet365', version: VERSION, websiteUrl: 'https://www.bet365.com' },
    { capabilities: { tools: {}, resources: {} }, instructions: SERVER_INSTRUCTIONS },
  )
  const sub = auth?.extra?.sub
  const caller = auth && typeof sub === 'string' && sub ? { userId: sub, scopes: auth.scopes, clientId: auth.clientId, host: platform.id } : null
  const widgets = platform.widgets === 'mcp-apps'

  for (const def of TOOLS) {
    if (!platform.tools.includes(def.name)) continue
    const uri = widgets && def.widget ? widgetUri(def.widget) : undefined
    const meta: Record<string, unknown> = {
      ...(uri ? { ui: { resourceUri: uri, ...(def.appOnly ? { visibility: ['app'] } : {}) }, 'ui/resourceUri': uri } : {}),
      ...(platform.toolMeta?.({ name: def.name, title: def.title, scope: def.scope, widget: uri ? def.widget : undefined, appOnly: def.appOnly, optionalAuth: def.optionalAuth }) ?? {}),
    }
    server.registerTool(
      def.name,
      {
        title: def.title,
        description: def.description,
        inputSchema: def.input,
        outputSchema: def.output,
        annotations: { title: def.title, ...def.annotations },
        _meta: meta,
      },
      (async (args: Record<string, unknown>, sdkCtx: { mcpReq: { envelope?: Record<string, unknown>; inputResponses?: Record<string, unknown>; requestState?: string | (() => string | undefined) } }) => {
        const ctx: ToolContext = {
          caller,
          platform,
          providers: getProviders(),
          clientCapabilities: sdkCtx?.mcpReq?.envelope?.[CLIENT_CAPABILITIES_META_KEY] as ToolContext['clientCapabilities'],
          inputResponses: sdkCtx?.mcpReq?.inputResponses,
          // The SDK exposes the echoed state as a function (or a plain string on older paths).
          requestState: typeof sdkCtx?.mcpReq?.requestState === 'function' ? sdkCtx.mcpReq.requestState() : sdkCtx?.mcpReq?.requestState,
        }
        try {
          const r = await def.run(args as never, ctx)
          if (isInputRequired(r)) return toSdkInputRequired(r)
          return truncate(r as ToolResult, platform.limits.maxResultChars)
        } catch (e) {
          return fail(e, platform)
        }
      }) as never,
    )
  }

  if (widgets)
    for (const w of WIDGETS) {
      const uri = widgetUri(w.name)
      const ui = { csp: { connectDomains: [], resourceDomains: [] }, prefersBorder: true }
      const openai = platform.id === 'chatgpt' ? { 'openai/widgetDescription': w.description, 'openai/widgetPrefersBorder': true, 'openai/widgetCSP': { connect_domains: [], resource_domains: [], redirect_domains: w.redirectDomains() } } : {}
      server.registerResource(w.title, uri, { mimeType: 'text/html;profile=mcp-app', description: w.description, _meta: { ui, ...openai } }, async () => ({
        contents: [{ uri, mimeType: 'text/html;profile=mcp-app', text: w.html(), _meta: { ui, ...openai } }],
      }))
    }
  return server
}
