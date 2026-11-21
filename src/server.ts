// Builds the MCP server for one platform profile. Stateless (MCP 2026-07-28): a fresh server per
// request, with the caller taken from the verified access token.
import { CLIENT_CAPABILITIES_META_KEY, McpServer, inputRequired, type AuthInfo } from '@modelcontextprotocol/server'
import { config, getProviders } from './config'
import { TOOLS } from './tools'
import { fail, oddsFormatFor, type InputRequired, type ToolContext, type ToolResult } from './tools/define'
import { ODDS_FORMAT_META_KEY } from './oddsFormat'
import type { PlatformProfile } from './platforms/types'
import { WIDGETS, widgetUri } from './widgets'
import pkg from '../package.json'

// Hosts differ in how much of this they use. ChatGPT's guidance is to keep the most important
// details in the first 512 characters, so the rules that protect the customer come first and the
// description of what the tools cover comes last (test/protocol.test.ts holds that order).
export const SERVER_INSTRUCTIONS = `Internal bet365 MCP prototype with synthetic accounts; customer services are not connected.
Answer what the customer asks; never push betting or promotions. Quote prices exactly as returned.
If the customer says gambling is harming them, use gambling_harm_support.
place_bet only when the customer asks to place that exact quote; they approve it on this prototype's development page, never in chat.
If availability says something isn't offered where the customer is, say so and point to bet365's own app.
Tools cover odds, bet slips, bets, Cash Out, a betting review, alerts, offers, the account and Responsible Gambling.
Prices in tool text are already in the customer's odds format. Set an alert only when the customer asks for one.`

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
    { name: 'bet365-mcp-dev', title: 'bet365 MCP prototype', version: pkg.version, websiteUrl: config.baseUrl },
    { capabilities: { tools: {}, resources: {} }, instructions: SERVER_INSTRUCTIONS },
  )
  const sub = auth?.extra?.sub
  const caller = auth && typeof sub === 'string' && sub ? { userId: sub, scopes: auth.scopes, clientId: auth.clientId, host: platform.id } : null
  const widgets = platform.widgets === 'mcp-apps'

  for (const def of TOOLS) {
    if (!platform.tools.includes(def.name) || (def.textHostsOnly && widgets)) continue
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
          const result = truncate(r as ToolResult, platform.limits.maxResultChars)
          // A card draws prices from the structured result, which carries all three formats: tell it
          // which one this customer reads. `_meta` goes to the card and is not part of the output schema.
          return uri ? { ...result, _meta: { ...result._meta, [ODDS_FORMAT_META_KEY]: await oddsFormatFor(ctx) } } : result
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
