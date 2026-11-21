// Hand-written MCP Apps (`io.modelcontextprotocol/ui`, spec 2026-01-26) bridge: JSON-RPC 2.0 over
// `window.parent.postMessage` between the sandboxed card iframe ("View") and the host. Kept to a
// few KB instead of bundling `@modelcontextprotocol/ext-apps` into every self-contained HTML card.
// Target origin is `'*'` because web hosts mount the view inside a sandbox proxy on a host origin.
// - postMessage JSON-RPC transport:
//   https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L411-L413
// - Handshake (`ui/initialize` -> `ui/notifications/initialized`):
//   https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L507-L512
// - JSON-RPC 2.0 notifications (no `id`): https://www.jsonrpc.org/specification#notification
type Json = Record<string, any>
const PROTOCOL = '2026-01-26'
let nextId = 1
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()
const handlers = new Map<string, (params: any) => any>()

const send = (msg: Json) => window.parent.postMessage({ jsonrpc: '2.0', ...msg }, '*')

export function request<T = Json>(method: string, params: Json = {}): Promise<T> {
  const id = nextId++
  send({ id, method, params })
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    setTimeout(() => pending.delete(id) && reject(new Error(`${method} timed out`)), 30_000)
  })
}
export const notify = (method: string, params: Json = {}) => send({ method, params })
export const on = (method: string, fn: (params: any) => any) => handlers.set(method, fn)

window.addEventListener('message', async (e) => {
  if (e.source !== window.parent) return
  const m = e.data as Json
  if (!m || m.jsonrpc !== '2.0') return
  if (m.id != null && !m.method) {
    const p = pending.get(m.id)
    pending.delete(m.id)
    if (m.error) p?.reject(new Error(m.error.message))
    else p?.resolve(m.result)
    return
  }
  const fn = handlers.get(m.method)
  if (m.id != null) {
    // Host-to-view requests (such as `ui/resource-teardown`) carry an `id` and expect a response;
    // the host SHOULD wait for it before tearing down the iframe
    // (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1171-L1202).
    try {
      send({ id: m.id, result: (await fn?.(m.params)) ?? {} })
    } catch (err) {
      send({ id: m.id, error: { code: -32603, message: String(err) } })
    }
  } else fn?.(m.params)
})

// Merges partial `hostContext` updates from `ui/initialize` and `ui/notifications/host-context-changed`
// without clearing omitted fields
// (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1219-L1229).
export function applyTheme(ctx?: Json) {
  if (!ctx) return
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme
  for (const [k, v] of Object.entries((ctx.styles?.variables ?? {}) as Record<string, string>)) if (v) document.documentElement.style.setProperty(k, v)
}

/**
 * Runs the MCP Apps handshake: sends `ui/initialize` (with required `appCapabilities`), applies
 * initial theme/style variables, then sends `ui/notifications/initialized`. The host MUST NOT
 * send `ui/notifications/tool-result` or other messages before `initialized` arrives, so callers
 * register handlers before calling `connect()`.
 */
export async function connect(appInfo: { name: string; version: string }) {
  on('ui/notifications/host-context-changed', applyTheme)
  on('ui/resource-teardown', () => ({}))
  const result = await request<Json>('ui/initialize', { appInfo, appCapabilities: {}, protocolVersion: PROTOCOL })
  applyTheme(result?.hostContext)
  notify('ui/notifications/initialized')
  // Reports rendered height so the host resizes the iframe
  // (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L1204-L1217).
  // Sends `{ height }` only (omitting `width`), matching the `ext-apps` SDK type
  // `McpUiSizeChangedNotification` (https://apps.extensions.modelcontextprotocol.io/api/interfaces/app.McpUiSizeChangedNotification.html)
  // rather than the spec's example text.
  new ResizeObserver(() => notify('ui/notifications/size-changed', { height: Math.ceil(document.documentElement.getBoundingClientRect().height) })).observe(document.body)
  return result
}

// Proxies a standard MCP `tools/call` through the host to this same MCP server using the user's
// token (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L489-L495).
export const callTool = (name: string, args: Json) => request<Json>('tools/call', { name, arguments: args })
// Asks the host to open an external URL in the browser; sandboxed views cannot navigate directly,
// and hosts may prompt for user confirmation
// (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L965-L996).
export const openLink = (url: string) => request('ui/open-link', { url })
// Asks the host to append a user message to the chat; the host MAY ask for user consent
// (https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L998-L1034).
// Sends `content` as an array `[{ type: 'text', text }]`, matching the `ext-apps` SDK type
// `McpUiMessageRequest` (https://apps.extensions.modelcontextprotocol.io/api/interfaces/app.McpUiMessageRequest.html)
// rather than the spec's example text.
export const sendMessage = (text: string) => request('ui/message', { role: 'user', content: [{ type: 'text', text }] })
