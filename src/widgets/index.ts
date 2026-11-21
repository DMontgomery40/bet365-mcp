// MCP Apps (`io.modelcontextprotocol/ui`, spec 2026-01-26) card registry. Each card is served as a
// `ui://` resource with MIME type `text/html;profile=mcp-app` (`src/server.ts`) and rendered by
// the host in a sandboxed iframe with an empty CSP allowlist, so it cannot fetch external scripts,
// styles, or images. `scripts/build-widgets.mjs` bundles `widgets/main.ts`, CSS, and an embedded
// logo into `src/widgets/generated.ts`; each card is that single HTML5 document with a different
// `data-widget`. Cards only display and link out; confirmation is synthetic development only.
// - How MCP Apps work: https://modelcontextprotocol.io/extensions/apps/overview#how-mcp-apps-work
// - `ui://` resources & MIME type:
//   https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L265-L270
// - Sandbox CSP rules:
//   https://github.com/modelcontextprotocol/ext-apps/blob/298e884ec3f02daba085acdb02042d73bd00b355/specification/2026-01-26/apps.mdx#L272-L287
import { config, bet365Links } from '../config'
import { WIDGET_CSS, WIDGET_JS } from './generated'

export interface Widget {
  name: string
  title: string
  description: string
  html: () => string
  /** Origins allowed for ChatGPT's `_meta["openai/widgetCSP"].redirect_domains` (`_meta.ui.csp` has no redirect allowlist). */
  redirectDomains: () => string[]
}

const origin = (u: string) => {
  try {
    return new URL(u).origin
  } catch {
    return u
  }
}

const page = (name: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>bet365</title><style>${WIDGET_CSS}</style></head><body data-widget="${name}"><main id="root" aria-live="polite"></main><script>${WIDGET_JS}</script></body></html>`

const def = (name: string, title: string, description: string): Widget => ({
  name,
  title,
  description,
  html: () => page(name),
  redirectDomains: () => [...new Set([origin(config.baseUrl), origin(bet365Links().account)])],
})

export const WIDGETS: Widget[] = [
  def('events', 'bet365 events', 'A list of bet365 events with headline prices.'),
  def('event', 'bet365 event odds', 'One event with its bet365 markets and prices.'),
  def('props', 'bet365 player props', "A player's prop markets and prices."),
  def('slip', 'bet365 bet slip', 'A priced bet slip: legs, stake and potential return.'),
  def('receipt', 'bet365 bet', 'A prototype bet receipt or development approval link.'),
  def('bets', 'bet365 my bets', 'Open and settled bets with cash out values.'),
  def('balance', 'bet365 balance', 'Balance, bonus bets, account status and safer gambling.'),
  def('promos', 'bet365 promotions', 'Promotions and bonus bets with key terms.'),
  def('sports', 'bet365 sports', "A sports answer (fixture, start time or live score) with bet365's markets for that game or player."),
]

// MCP Apps requires the `ui://` scheme. Hosts such as ChatGPT may cache widget HTML for up to one
// hour (https://developers.openai.com/plugins/deploy/app-review), so bump the URI on breaking card changes.
export const widgetUri = (name: string) => `ui://bet365/${name}.html`
