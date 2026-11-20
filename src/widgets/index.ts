// MCP Apps widgets (ui:// resources). One small bundle renders every card; each resource is that
// bundle with a different `data-widget`. Source: widgets/main.ts, built by scripts/build-widgets.mjs.
// Widgets only display and link out: money moves only through confirmation on bet365.
import { config, bet365Links } from '../config.js'
import { WIDGET_CSS, WIDGET_JS } from './generated.js'

export interface Widget {
  name: string
  title: string
  description: string
  html: () => string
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
  def('receipt', 'bet365 bet', 'A bet: placed receipt, or the link to confirm it on bet365.'),
  def('bets', 'bet365 my bets', 'Open and settled bets with cash out values.'),
  def('balance', 'bet365 balance', 'Balance, bonus bets, account status and safer gambling.'),
  def('promos', 'bet365 promotions', 'Promotions and bonus bets with key terms.'),
]

export const widgetUri = (name: string) => `ui://bet365/${name}.html`
