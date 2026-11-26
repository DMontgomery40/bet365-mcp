// Hand-written MCP Apps (`io.modelcontextprotocol/ui`, spec 2026-01-26 + draft) bridge:
// JSON-RPC 2.0 over `window.parent.postMessage` between the sandboxed card iframe ("View") and
// the host. Supports theme/variable sync, display modes (`inline`/`fullscreen`), model-context
// updates (`ui/update-model-context`), file downloads (`ui/download-file`), host-proxied tool
// calls (`tools/call`), external links (`ui/open-link`), and chat messages (`ui/message`).
type Json = Record<string, any>
const PROTOCOL = '2026-01-26'
let nextId = 1
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()
const handlers = new Map<string, (params: any) => any>()

export interface HostState {
  theme?: string
  displayMode: 'inline' | 'fullscreen' | 'pip'
  availableDisplayModes: string[]
  capabilities: {
    updateModelContext: boolean
    downloadFile: boolean
    openLinks: boolean
    message: boolean
    serverTools: boolean
  }
}

export const hostState: HostState = {
  displayMode: 'inline',
  availableDisplayModes: ['inline'],
  capabilities: {
    updateModelContext: false,
    downloadFile: false,
    openLinks: true,
    message: true,
    serverTools: true,
  },
}

const contextListeners = new Set<(s: HostState) => void>()
export const onHostChange = (fn: (s: HostState) => void) => {
  contextListeners.add(fn)
  return () => contextListeners.delete(fn)
}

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
    try {
      send({ id: m.id, result: (await fn?.(m.params)) ?? {} })
    } catch (err) {
      send({ id: m.id, error: { code: -32603, message: String(err) } })
    }
  } else fn?.(m.params)
})

// Merges partial `hostContext` updates from `ui/initialize` and `ui/notifications/host-context-changed`
// without clearing omitted fields.
export function applyHostContext(ctx?: Json) {
  if (!ctx) return
  if (ctx.theme) {
    hostState.theme = ctx.theme
    document.documentElement.dataset.theme = ctx.theme
  }
  if (ctx.displayMode) {
    hostState.displayMode = ctx.displayMode
    document.documentElement.dataset.mode = ctx.displayMode
  }
  if (Array.isArray(ctx.availableDisplayModes)) hostState.availableDisplayModes = ctx.availableDisplayModes
  if (ctx.safeAreaInsets && document.documentElement.style?.setProperty) {
    const s = ctx.safeAreaInsets
    if (s.top != null) document.documentElement.style.setProperty('--safe-top', `${s.top}px`)
    if (s.bottom != null) document.documentElement.style.setProperty('--safe-bottom', `${s.bottom}px`)
  }
  for (const [k, v] of Object.entries((ctx.styles?.variables ?? {}) as Record<string, string>)) if (v) document.documentElement.style.setProperty(k, v)
  for (const fn of contextListeners) fn(hostState)
}

export const applyTheme = applyHostContext

/**
 * Runs the MCP Apps handshake: declares `inline` + `fullscreen` display mode support, reads host
 * capabilities and context, applies theme/CSS vars, sends `ui/notifications/initialized`, and
 * starts ResizeObserver height notifications.
 */
export async function connect(appInfo: { name: string; version: string }) {
  on('ui/notifications/host-context-changed', applyHostContext)
  on('ui/resource-teardown', () => ({}))
  const result = await request<Json>('ui/initialize', {
    appInfo,
    appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
    protocolVersion: PROTOCOL,
  })
  const hc = result?.hostCapabilities as Json | undefined
  if (hc) {
    hostState.capabilities.updateModelContext = !!hc.updateModelContext
    hostState.capabilities.downloadFile = !!hc.downloadFile
    if (hc.openLinks === false) hostState.capabilities.openLinks = false
    if (hc.message === false) hostState.capabilities.message = false
    if (hc.serverTools === false) hostState.capabilities.serverTools = false
  }
  applyHostContext(result?.hostContext)
  notify('ui/notifications/initialized')
  new ResizeObserver(() => notify('ui/notifications/size-changed', { height: Math.ceil(document.documentElement.getBoundingClientRect().height) })).observe(document.body)
  return result
}

export const callTool = (name: string, args: Json) => request<Json>('tools/call', { name, arguments: args })
export const openLink = (url: string) => request('ui/open-link', { url })
export const sendMessage = (text: string) => request('ui/message', { role: 'user', content: [{ type: 'text', text }] })

export async function requestDisplayMode(mode: 'inline' | 'fullscreen'): Promise<'inline' | 'fullscreen' | 'pip'> {
  if (window.parent === window) {
    hostState.displayMode = mode
    document.documentElement.dataset.mode = mode
    for (const fn of contextListeners) fn(hostState)
    return mode
  }
  try {
    const res = await request<Json>('ui/request-display-mode', { mode })
    const actual = (res?.mode as HostState['displayMode']) ?? mode
    hostState.displayMode = actual
    document.documentElement.dataset.mode = actual
    for (const fn of contextListeners) fn(hostState)
    return actual
  } catch {
    return hostState.displayMode
  }
}

let ctxTimer: ReturnType<typeof setTimeout> | undefined
/** Silently syncs active widget state to the host's model context for the next user turn. */
export function updateModelContext(text: string, structuredContent?: Json) {
  if (window.parent === window || !hostState.capabilities.updateModelContext) return
  clearTimeout(ctxTimer)
  ctxTimer = setTimeout(() => {
    void request('ui/update-model-context', {
      content: [{ type: 'text', text }],
      ...(structuredContent ? { structuredContent } : {}),
    }).catch(() => {})
  }, 250)
}

/** Host-mediated file export via `ui/download-file`, with clipboard fallback. */
export async function downloadTextFile(filename: string, mimeType: string, text: string): Promise<'downloaded' | 'copied' | 'failed'> {
  if (window.parent !== window && hostState.capabilities.downloadFile) {
    try {
      await request('ui/download-file', {
        contents: [{ uri: `file:///${filename}`, mimeType, text }],
      })
      return 'downloaded'
    } catch {
      // Fall through to clipboard/blob fallback
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return 'copied'
    }
  } catch {
    // Ignore clipboard rejection in sandboxed iframes
  }
  return 'failed'
}
