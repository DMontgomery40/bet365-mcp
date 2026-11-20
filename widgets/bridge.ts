// A minimal MCP Apps bridge (spec 2026-01-26): JSON-RPC 2.0 over postMessage with the host.
// It does what these cards need (initialize, tool results, theme, size, tools/call, open link,
// message) in a few KB, instead of bundling the full SDK into every card.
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
    // Host → app requests (e.g. ui/resource-teardown) need an answer.
    try {
      send({ id: m.id, result: (await fn?.(m.params)) ?? {} })
    } catch (err) {
      send({ id: m.id, error: { code: -32603, message: String(err) } })
    }
  } else fn?.(m.params)
})

export function applyTheme(ctx?: Json) {
  if (!ctx) return
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme
  for (const [k, v] of Object.entries((ctx.styles?.variables ?? {}) as Record<string, string>)) if (v) document.documentElement.style.setProperty(k, v)
}

export async function connect(appInfo: { name: string; version: string }) {
  on('ui/notifications/host-context-changed', applyTheme)
  on('ui/resource-teardown', () => ({}))
  const result = await request<Json>('ui/initialize', { appInfo, appCapabilities: {}, protocolVersion: PROTOCOL })
  applyTheme(result?.hostContext)
  notify('ui/notifications/initialized')
  new ResizeObserver(() => notify('ui/notifications/size-changed', { height: Math.ceil(document.documentElement.getBoundingClientRect().height) })).observe(document.body)
  return result
}

export const callTool = (name: string, args: Json) => request<Json>('tools/call', { name, arguments: args })
export const openLink = (url: string) => request('ui/open-link', { url })
export const sendMessage = (text: string) => request('ui/message', { role: 'user', content: [{ type: 'text', text }] })
