// Interactive MCP Apps view renderer bundled into every `ui://bet365/*.html` card (`data-widget`
// selects the active view). Uses `io.modelcontextprotocol/ui` (`2026-01-26` + draft extensions):
// host-proxied `tools/call` for live drilldowns/alt-lines/line-movement/cash-out/review timeframes,
// `ui/request-display-mode` for fullscreen expansion, `ui/update-model-context` for live assistant
// state sync, `ui/download-file` for CSV exports, `ui/open-link` for subtle bet365 deep links,
// and `ui/message` for customer-sent chat prompts. Cards display, analyze, and link out; they
// never place bets or take payment.
import { callTool, cancelModelContext, connect, downloadTextFile, hostState, on, onHostChange, onTeardown, openLink, registerViewTool, requestDisplayMode, sendMessage, updateModelContext } from './bridge'
import { type Any, type OddsFmt, analyzeMarket, analyzePortfolio, betBeta, decOf, evPct, fmtMinor, fmtPrice, impliedProb, kellyFrac, toCsv, varianceCone } from './quant'
import { equityCurveSvg, evKellyCurveSvg, lineLadderSvg, lineMoveSvg, parlayWaterfallSvg, probSplitBar, riskRewardScatterSvg, varianceConeSvg } from './charts'

const root = document.getElementById('root')!
const kind = document.body.dataset.widget ?? 'event'
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const brandLogo = '__BET365_LOGO_DATA__'

const FORMAT_KEY = 'com.bet365/oddsFormat'
const ERROR_KEY = 'com.bet365/error'
const CARD_KEY = 'com.bet365/card'
const SITE_KEY = 'com.bet365/siteUrl'

let oddsFormat: OddsFmt = 'decimal'
let oddsFormatPinned = false
let siteUrl = ''
let currentView: { kind: string; data: Any | undefined; isError?: boolean; meta?: Any; result?: Any } = { kind, data: undefined }
let slateSnapshot: { data: Any | undefined; meta?: Any; result?: Any } | null = null

// Interactive UI state (preserved across re-renders of the active card)
const ui = {
  // Events slate state
  slateFilter: 'all' as string,
  slateSort: 'time' as 'time' | 'closest' | 'dog' | 'total',
  slateMode: 'cards' as 'cards' | 'compare',
  // Event workbench state
  eventTab: 'markets' as 'markets' | 'compare' | 'alts' | 'ev' | 'move',
  altType: 'spread' as 'spread' | 'total',
  altCache: {} as Record<string, { loading?: boolean; error?: string; markets?: Any[]; omitted?: number }>,
  moveCache: {} as Record<string, { loading?: boolean; error?: string; points?: Any[]; summary?: string }>,
  evSelId: '' as string,
  evProbPct: null as number | null,
  evBankroll: 1000,
  evKellyMult: 0.5,
  moveSelId: '' as string,
  cmpIds: [] as string[],
  livePoll: false,
  liveTickCount: 0,
  livePrevDec: {} as Record<string, number>,
  liveDeltas: {} as Record<string, 'up' | 'dn'>,
  liveTicks: {} as Record<string, { at: string; price: Any }[]>,
  // Props state
  propStat: 'all' as string,
  // Slip simulator state
  slipMult: 1,
  slipProbPct: null as number | null,
  // Betting review state
  reviewDim: 'core' as string,
  reviewSort: 'net' as 'net' | 'roi' | 'bets',
  reviewMonthIdx: undefined as number | undefined,
  reviewPeriod: '1y' as '30d' | '90d' | '1y',
  reviewLoading: false,
  reviewStressZero: false,
  // My bets state
  betsFilter: 'all' as 'all' | 'open' | 'won' | 'lost',
  cashOuts: {} as Record<string, { loading?: boolean; offer?: Any; error?: string }>,
  // Transient status toast
  toast: '' as string,
  streamingHint: '' as string,
  // Weather temperature unit override (null = auto by venue country: US -> °F, INTL -> °C)
  tempUnit: null as 'F' | 'C' | null,
}

const when = (e: Any) => {
  if (e.status !== 'in_play')
    return esc(e.kickoff ?? new Date(e.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))
  const s = e.inPlay?.score
  const score = s ? (/ @ /.test(String(e.name ?? '')) ? ` ${esc(s.away)}-${esc(s.home)}` : ` ${esc(s.home)}-${esc(s.away)}`) : ''
  const meta = [e.inPlay?.period, e.inPlay?.clock].filter(Boolean).map(esc).join(' ')
  return `<span class="live">LIVE${score}${meta ? ` · ${meta}` : ''}</span>`
}

const odds = (p?: Any) => esc(fmtPrice(p, oddsFormat))
const money = (m?: Any) => esc(m?.display ?? '')
const notes = (a?: Any) => (a?.reasons?.length ? `<p class="notice">${a.reasons.map(esc).join(' ')}</p>` : '')

const canFullscreen = () => hostState.availableDisplayModes.includes('fullscreen') || window.parent === window
const fsBtn = () =>
  canFullscreen()
    ? `<button class="chip icon-chip" data-act="toggle-fs" title="${hostState.displayMode === 'fullscreen' ? 'Exit fullscreen' : 'Expand view'}" aria-label="${hostState.displayMode === 'fullscreen' ? 'Exit fullscreen' : 'Expand view'}">${hostState.displayMode === 'fullscreen' ? '⤡' : '⤢'}</button>`
    : ''

const fmtToggle = () =>
  `<div class="seg-group" role="group" aria-label="Odds format">${(['american', 'decimal', 'fractional'] as const)
    .map((f) => `<button class="seg-btn${oddsFormat === f ? ' on' : ''}" data-fmt="${f}">${f === 'american' ? 'US' : f === 'decimal' ? 'DEC' : 'FRAC'}</button>`)
    .join('')}</div>`

const sitePill = (label = 'bet365 ↗', url = siteUrl) =>
  url ? `<button class="site-link" data-open="${esc(url)}">${esc(label)}</button>` : ''

const WX_ICONS: Record<string, string> = {
  clear: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="var(--b-gold)"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" stroke="var(--b-gold)" stroke-width="1.4" stroke-linecap="round"/></svg>',
  partly_cloudy: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="6.2" cy="5.6" r="2.5" fill="var(--b-gold)"/><path d="M5.5 13h6.8a2.3 2.3 0 0 0 .3-4.6A3.4 3.4 0 0 0 6 7.7a2.6 2.6 0 0 0-.5 5.3Z" fill="var(--b-muted)" opacity="0.88"/></svg>',
  cloudy: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.6 12.5h7.2a2.5 2.5 0 0 0 .3-5 3.6 3.6 0 0 0-6.9-.8A2.8 2.8 0 0 0 4.6 12.5Z" fill="var(--b-muted)" opacity="0.85"/></svg>',
  drizzle: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.4 10.3h7.3a2.2 2.2 0 0 0 .3-4.4A3.3 3.3 0 0 0 5.6 5a2.5 2.5 0 0 0-1.2 5.3Z" fill="var(--b-muted)" opacity="0.85"/><path d="M5.6 12.3l-.5 1.4M8.3 12.3l-.5 1.4M11 12.3l-.5 1.4" stroke="var(--b-blue)" stroke-width="1.3" stroke-linecap="round"/></svg>',
  rain: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.4 9.8h7.3a2.2 2.2 0 0 0 .3-4.4A3.3 3.3 0 0 0 5.6 4.5a2.5 2.5 0 0 0-1.2 5.3Z" fill="var(--b-muted)" opacity="0.88"/><path d="M5.5 11.4l-.8 2.4M8.4 11.4l-.8 2.4M11.2 11.4l-.8 2.4" stroke="var(--b-blue)" stroke-width="1.4" stroke-linecap="round"/></svg>',
  storm: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.4 9.6h7.3a2.2 2.2 0 0 0 .3-4.4A3.3 3.3 0 0 0 5.6 4.3a2.5 2.5 0 0 0-1.2 5.3Z" fill="var(--b-muted)" opacity="0.9"/><path d="M8.6 9.6 6.8 12.4h1.7l-.7 2.4 2.7-3.4H8.8l.8-1.8Z" fill="var(--b-gold)"/></svg>',
  snow: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2v12M2.8 5l10.4 6M13.2 5 2.8 11" stroke="var(--b-blue)" stroke-width="1.35" stroke-linecap="round"/><circle cx="8" cy="8" r="1.5" fill="var(--b-blue)"/></svg>',
  fog: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 5.5h11M3.5 8.5h9M2.5 11.5h11" stroke="var(--b-muted)" stroke-width="1.5" stroke-linecap="round"/></svg>',
  indoor: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 11.5a6 6 0 0 1 12 0M1.5 11.5h13M4.2 11.5v2M8 11.5v2M11.8 11.5v2" stroke="var(--b-muted)" stroke-width="1.35" stroke-linecap="round"/></svg>',
}
const DROP_ICON = '<svg width="9" height="10" viewBox="0 0 10 12" fill="none" aria-hidden="true"><path d="M5 1.2C5 1.2 1.8 5.2 1.8 7.6a3.2 3.2 0 0 0 6.4 0C8.2 5.2 5 1.2 5 1.2Z" fill="currentColor"/></svg>'

function weatherPill(w?: Any): string {
  if (!w) return ''
  if (w.indoor || w.condition === 'indoor') {
    const tip = [w.venue, w.city, w.summary || 'Indoor dome'].filter(Boolean).join(' · ')
    return `<span class="wx-pill indoor" title="${esc(tip)}" aria-label="${esc(tip)}">${WX_ICONS.indoor}<span>Dome</span></span>`
  }
  const unit: 'F' | 'C' = ui.tempUnit ?? (w.country === 'INTL' ? 'C' : 'F')
  const tempVal = unit === 'C' ? (w.tempC ?? Math.round(((w.tempF ?? 0) - 32) * 5 / 9)) : (w.tempF ?? Math.round(((w.tempC ?? 0) * 9) / 5 + 32))
  const precip = typeof w.precipChance === 'number' ? w.precipChance : null
  const icon = WX_ICONS[w.condition] ?? WX_ICONS.cloudy
  const tipParts = [
    [w.venue, w.city].filter(Boolean).join(', '),
    w.summary,
    w.tempF != null && w.tempC != null ? `${w.tempF}°F (${w.tempC}°C)` : `${tempVal}°${unit}`,
    precip != null ? `${precip}% precip` : '',
    w.windMph != null ? `Wind ${w.windMph} mph` : '',
    `Click for °${unit === 'F' ? 'C' : 'F'}`,
  ].filter(Boolean)
  const tip = tipParts.join(' · ')
  const rainPart =
    precip != null
      ? `<span class="wx-sep" aria-hidden="true">·</span><span class="wx-rain${precip >= 40 ? ' wet' : ''}">${DROP_ICON}${precip}%</span>`
      : ''
  return `<button type="button" class="wx-pill" data-act="toggle-temp" title="${esc(tip)}" aria-label="${esc(tip)}">${icon}<span>${tempVal}°${unit}</span>${rainPart}</button>`
}

const header = (title: string, sub = '', right = '') =>
  `<header><div class="head-left"><div class="logo"><img src="${brandLogo}" alt="bet365" width="91" height="20"></div><div class="head-meta"><div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></div>${right ? `<div class="head-right">${right}</div>` : ''}</header>`

function relUpdated(items?: Any[]): string {
  if (!Array.isArray(items) || !items.length) return ''
  const times = items.map((x) => Date.parse(x?.at ?? '')).filter(Number.isFinite)
  if (!times.length) return ''
  const sec = Math.max(0, Math.round((Date.now() - Math.max(...times)) / 1000))
  if (sec < 60) return 'Updated just now'
  const min = Math.round(sec / 60)
  if (min < 60) return `Updated ${min}m ago`
  const hr = Math.round(min / 60)
  return hr < 24 ? `Updated ${hr}h ago` : `Updated ${Math.round(hr / 24)}d ago`
}

const regionFoot = (r?: string, allowSite = true, updatedAt?: Any[]) => {
  const upd = relUpdated(updatedAt)
  return r || upd || (allowSite && siteUrl)
    ? `<footer class="foot-row"><span>${r ? `Prices: ${esc(r)}. Odds can change.` : ''}${upd ? `${r ? ' · ' : ''}${esc(upd)}` : ''}</span>${allowSite ? sitePill() : ''}</footer>`
    : ''
}

const pricesFoot = (d: Any, allowSite = true) =>
  d.pricesWithheld?.message ? `<p class="notice">${esc(d.pricesWithheld.message)}</p>` : regionFoot(d.priceRegion, allowSite && !d.pricesWithheld, d.oddsUpdatedAt) + notes(d.availability)

/**
 * Plain selection pill (used on sports_lookup where test regex checks `Raiders +450 Broncos -625`).
 */
const simplePill = (s: Any) =>
  `<button class="pill${s.status !== 'open' ? ' off' : ''}" data-say="${esc(s.label)}" ${s.status !== 'open' ? 'disabled' : ''}><span>${esc(s.name)}</span><b>${odds(s.price)}</b></button>`

/**
 * Quant-enriched selection pill for Event / Props cards: shows price, implied probability %,
 * and single-bet volatility Beta (β).
 */
function quantPill(s: Any, mq: ReturnType<typeof analyzeMarket>): string {
  const d = decOf(s.price)
  const k = s.id ?? s.name
  const p = mq.fairProb[k] ?? impliedProb(d)
  const beta = d > 1 ? betBeta(d, p) : 0
  const metaParts: string[] = []
  if (p > 0) metaParts.push(`${(p * 100).toFixed(1)}%`)
  if (beta > 0) metaParts.push(`β ${beta.toFixed(2)}`)
  const delta = ui.liveDeltas[k]
  const tickBadge = delta === 'up' ? ' <span class="tick-up" title="Shortened since last poll">▲</span>' : delta === 'dn' ? ' <span class="tick-dn" title="Drifted since last poll">▼</span>' : ''
  return `<button class="pill q-pill${s.status !== 'open' ? ' off' : ''}" data-say="${esc(s.label)}" ${s.status !== 'open' ? 'disabled' : ''}><div class="pill-main"><span>${esc(s.name)}</span><b>${odds(s.price)}${tickBadge}</b></div>${metaParts.length ? `<div class="pill-meta">${metaParts.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}</button>`
}

function quantMarket(m: Any, showProbBar = true): string {
  const mq = analyzeMarket(m)
  const bar = showProbBar && mq.complete && m.selections?.length <= 3 ? probSplitBar(m.selections, mq.fairProb) : ''
  return (
    `<section class="market">` +
    `<div class="m-head"><h3>${esc(m.name)}${m.status !== 'open' ? ' <em>suspended</em>' : ''}</h3></div>` +
    bar +
    `<div class="pills">${(m.selections ?? []).map((s: Any) => quantPill(s, mq)).join('')}</div>` +
    `</section>`
  )
}

const simpleMarket = (m: Any) =>
  `<section class="market"><h3>${esc(m.name)}${m.status !== 'open' ? ' <em>suspended</em>' : ''}</h3><div class="pills">${(m.selections ?? []).map(simplePill).join('')}</div></section>`

/**
 * What a bet's status at bet365 means for the customer. Mirrors `betOutcome` in
 * src/betting/quote.ts, which the card can't import: change the two together.
 */
const betOutcome = (b: Any): { status: string; title: string; text: string } =>
  b.status === 'rejected' ? { status: 'failed', title: 'Not placed', text: `bet365 did not accept bet ${b.reference}. Nothing was staked.` }
  : b.status === 'pending' ? { status: 'pending_acceptance', title: 'Not accepted yet', text: `Bet ${b.reference} is with bet365 and not accepted yet. It isn't placed until bet365 accepts it.` }
  : { status: 'placed', title: 'Bet placed', text: `Placed: reference ${b.reference}.` }

const notConfirmed = (d: Any) =>
  header('Not confirmed') + `<p class="notice">${esc(d.message)}</p>` + (d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : '')

const ASKED: Any = {
  cash_out: ['Approve cash out', 'Cashed out', 'Cash out'],
  edit: ['Approve edit', 'Bet edited', 'Edit bet'],
  auto_cash_out: ['Approve Auto Cash Out', 'Auto Cash Out', 'Auto Cash Out'],
}

// ── Sports Card (sports_lookup) — strict compliance-first rendering + full interactive tabs ─────
function sportsView(d: Any, meta?: Any): string {
  const c: Any | undefined = meta?.[CARD_KEY]
  const markets: Any = c?.markets ?? {}
  const top = (title: string, sub = '', right = '') =>
    c ? header(title, sub, right) : `<header><div class="head-left"><div><div class="title">${title}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></div></header>`
  const f: Any | undefined = d.fixture
  const list: Any[] = d.fixtures ?? []
  const asked = d.matched?.name ? esc(d.matched.name) : ''
  if (!f && !list.length)
    return top(asked || 'No game found') + `<p>${d.didYouMean?.length ? `No exact match. Did you mean ${d.didYouMean.map(esc).join(', ')}?` : 'No live or upcoming game found.'}</p>`

  const state = (g: Any) => {
    if (g.status === 'pre_match') return esc(g.localStartTime)
    if (g.status === 'cancelled') return 'Cancelled'
    const sides: [unknown, unknown][] = [[g.home, g.score?.home], [g.away, g.score?.away]]
    if (/ @ /.test(String(g.name))) sides.reverse()
    const score = g.score ? ` ${sides.map(([t, n]) => `${esc(t)} ${esc(n)}`).join(' · ')}` : ''
    const clock = [g.period, g.clock].filter(Boolean).map(esc).join(' ')
    const label = g.status === 'finished' ? 'Final' : g.status === 'suspended' ? 'Suspended' : '<span class="live">LIVE</span>'
    return `${label}${score}${clock ? ` · ${clock}` : ''}`
  }
  const game = (g: Any, pills = '', clickable = false) =>
    `<article class="event"${clickable && g.eventId ? ` data-event="${esc(g.eventId)}"` : ''}><div class="teams">${esc(g.name)}</div><div class="sub">${esc(g.league)} · ${state(g)}</div>${pills}</article>`

  let body: string
  let title: string
  let sub = ''
  let topRight = ''
  if (f) {
    const own: Any[] = markets[f.eventId] ?? []
    const player = d.matched?.kind === 'player'
    title = asked || esc(f.name)
    sub = (f.status === 'pre_match' ? (player || d.matched?.kind === 'team' ? 'Next game' : esc(f.league)) : 'Playing now') + weatherPill(f.weather)
    const ml = !player ? own.find((m) => m.type === 'moneyline' || m.type === 'result_1x2') : null
    const mlBar = c && ml ? probSplitBar(ml.selections, analyzeMarket(ml).fairProb, true) : ''
    if (c && !player && own.length > 0) {
      topRight = fsBtn()
      const allSels = collectEventSelections(own)
      const activeTab = ui.eventTab === 'move' ? 'markets' : ui.eventTab
      const tabContent =
        activeTab === 'markets'
          ? own.map(simpleMarket).join('')
          : renderQuantTabBody(f.eventId, own, allSels)
      body = game(f, mlBar) + eventTabsHtml(false) + tabContent
    } else {
      body =
        game(f, mlBar) +
        (player ? own.map((m: Any) => simpleMarket({ ...m, name: (m.stat ?? m.name) + (m.line != null ? ` ${m.line}` : '') })) : own.map(simpleMarket)).join('')
    }
    if (c && f.status === 'pre_match') body += `<div class="links"><button data-ask="Check the latest team news for ${esc(f.name)}">Check team news</button></div>`
  } else {
    title = asked
    const live = list.filter((g) => g.status !== 'pre_match').length
    sub = [live ? `${live} live` : '', `${list.length - live} coming up`].filter(Boolean).join(' · ')
    body = list.map((g) => game(g, (markets[g.eventId] ?? []).map((m: Any) => `<div class="pills">${m.selections.map(simplePill).join('')}</div>`).join(''), !!c)).join('')
  }
  if (!c) return top(title, sub) + body

  const shown = Object.values(markets).some((ms: any) => ms?.length)
  const h = c.helpline
  const foot = [
    shown && c.priceRegion ? `Prices: ${esc(c.priceRegion)}. Odds can change.` : '',
    h?.name ? `Help: ${esc(h.name)}${h.phone && !String(h.name).includes(h.phone) ? ` ${esc(h.phone)}` : ''}${h.url ? ` ${esc(h.url)}` : ''}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    top(title, sub, topRight) +
    body +
    (foot ? `<footer>${foot}</footer>` : '') +
    (c.notes?.length ? `<p class="notice">${c.notes.map(esc).join(' ')}</p>` : '') +
    `<div class="links"><button data-ask="Please stop showing me bet365 cards when I ask about sports">Don't show these cards</button>${shown ? fmtToggle() : ''}${shown && siteUrl ? sitePill() : ''}</div>`
  )
}

// ── Events Slate Screener & Side-by-Side Comparison (`events`) ──────────────────────────────────
function eventsView(d: Any): string {
  const all: Any[] = d.events ?? []
  const leagues = [...new Set(all.map((e) => e.league?.name).filter(Boolean))] as string[]
  const liveCount = all.filter((e) => e.status === 'in_play').length

  const enriched = all.map((e) => {
    const ml = e.headline?.find((m: Any) => m.type === 'moneyline' || m.type === 'result_1x2')
    const sp = e.headline?.find((m: Any) => m.type === 'spread')
    const tot = e.headline?.find((m: Any) => m.type === 'total')
    const mq = ml ? analyzeMarket(ml) : null
    const sels: Any[] = ml?.selections ?? []
    const decs = sels.map((s) => decOf(s.price)).filter((x) => x > 1)
    const maxDec = decs.length ? Math.max(...decs) : 0
    const minDec = decs.length ? Math.min(...decs) : 0
    const probs = sels.map((s) => mq?.fairProb[s.id ?? s.name] ?? impliedProb(decOf(s.price))).filter((p) => p > 0)
    const favProb = probs.length ? Math.max(...probs) : 0
    const probSpread = probs.length >= 2 ? Math.abs(probs[0] - probs[probs.length - 1]) : 1
    const totNum = tot?.line != null ? Number(tot.line) : -1
    return { e, ml, sp, tot, mq, maxDec, minDec, favProb, probSpread, totNum, dogBeta: maxDec > 1 ? betBeta(maxDec) : 0 }
  })

  const filtered = enriched.filter((x) => {
    if (ui.slateFilter === 'live') return x.e.status === 'in_play'
    if (ui.slateFilter !== 'all') return x.e.league?.name === ui.slateFilter
    return true
  })

  const sorted = [...filtered].sort((a, b) => {
    if (ui.slateSort === 'closest') return a.probSpread - b.probSpread
    if (ui.slateSort === 'dog') return b.maxDec - a.maxDec
    if (ui.slateSort === 'total') return b.totNum - a.totNum
    return Number(b.e.status === 'in_play') - Number(a.e.status === 'in_play') || Date.parse(a.e.startsAt) - Date.parse(b.e.startsAt)
  })

  const toolbar =
    all.length > 0
      ? `<div class="toolbar">` +
        `<div class="chip-row">` +
        `<button class="chip${ui.slateFilter === 'all' ? ' on' : ''}" data-filter="all">All (${all.length})</button>` +
        (liveCount ? `<button class="chip${ui.slateFilter === 'live' ? ' on' : ''}" data-filter="live">Live (${liveCount})</button>` : '') +
        (leagues.length > 1 ? leagues.slice(0, 4).map((l) => `<button class="chip${ui.slateFilter === l ? ' on' : ''}" data-filter="${esc(l)}">${esc(l)}</button>`).join('') : '') +
        `</div>` +
        `<div class="chip-row">` +
        `<div class="seg-group"><button class="seg-btn${ui.slateMode === 'cards' ? ' on' : ''}" data-mode="cards">Cards</button><button class="seg-btn${ui.slateMode === 'compare' ? ' on' : ''}" data-mode="compare">Compare</button></div>` +
        `<div class="seg-group">${([['time', 'Time'], ['closest', 'Close'], ['dog', 'Dog'], ['total', 'Total']] as const)
          .map(([k, lbl]) => `<button class="seg-btn${ui.slateSort === k ? ' on' : ''}" data-sort="${k}">${lbl}</button>`)
          .join('')}</div>` +
        `<button class="chip" data-act="export-slate" title="Export slate comparison CSV">CSV</button>` +
        `</div></div>`
      : ''

  let body = ''
  if (!sorted.length) {
    body = '<p class="sub">No events match that filter.</p>'
  } else if (ui.slateMode === 'compare') {
    body =
      `<div class="tbl-wrap"><table class="q-tbl"><thead><tr><th>Matchup</th><th>Win Split</th><th>Fav</th><th>Total</th><th>Dog β</th></tr></thead><tbody>` +
      sorted
        .map(({ e, ml, sp, tot, mq, minDec, dogBeta }) => {
          const sels: Any[] = ml?.selections ?? []
          const lastSel = sels[sels.length - 1]
          const splitText = sels.length >= 2 && mq ? `${Math.round((mq.fairProb[sels[0].id ?? sels[0].name] ?? 0) * 100)}/${Math.round((mq.fairProb[lastSel.id ?? lastSel.name] ?? 0) * 100)}%` : '—'
          const favText = sp?.line != null ? `${Number(sp.line) > 0 ? '+' : ''}${esc(sp.line)}` : minDec > 1 ? esc(fmtPrice(minDec, oddsFormat)) : '—'
          const totLine = tot?.line != null ? `O/U ${esc(tot.line)}` : '—'
          return `<tr class="q-row" data-event="${esc(e.id)}"><td><div class="teams">${esc(e.name)}</div><div class="sub">${esc(e.league?.name)} · ${when(e)}</div></td><td><div class="mono">${splitText}</div>${ml && mq ? probSplitBar(sels, mq.fairProb, true) : ''}</td><td class="mono">${favText}</td><td class="mono">${totLine}</td><td class="mono">${dogBeta > 0 ? dogBeta.toFixed(2) : '—'}</td></tr>`
        })
        .join('') +
      `</tbody></table></div><p class="sub">Click any matchup row to open full markets, alt lines, and EV/Kelly lab.</p>`
  } else {
    body = sorted
      .map(({ e, ml, tot, mq }) => {
        const metaChips = [tot?.line != null ? `<span class="tag">O/U ${esc(tot.line)}</span>` : ''].filter(Boolean).join('')
        const bar = ml && mq?.complete ? probSplitBar(ml.selections, mq.fairProb, true) : ''
        return (
          `<article class="event" data-event="${esc(e.id)}">` +
          `<div class="row"><div><div class="teams">${esc(e.name)}</div><div class="sub">${esc(e.league?.name)} · ${when(e)}</div></div><div class="tags">${metaChips}</div></div>` +
          bar +
          (ml ? `<div class="pills">${ml.selections.map(simplePill).join('')}</div>` : '') +
          `</article>`
        )
      })
      .join('')
  }

  return (
    header('Events', `${all.length} on bet365`, fmtToggle() + fsBtn()) +
    toolbar +
    (ui.toast ? `<p class="toast">${esc(ui.toast)}</p>` : '') +
    body +
    pricesFoot(d)
  )
}

// ── Event Quant Workbench (`event` — also handles direct `get_price_history` results) ───────────
function priceHistoryCard(d: Any): string {
  const pts: Any[] = d.points ?? []
  const valid = pts.filter((p) => decOf(p.price) > 1)
  const first = valid[0]
  const last = valid[valid.length - 1]
  const openProb = first ? impliedProb(decOf(first.price)) * 100 : 0
  const nowProb = last ? impliedProb(decOf(last.price)) * 100 : 0
  const deltaBps = Math.round((nowProb - openProb) * 100)
  const minD = valid.length ? Math.min(...valid.map((p) => decOf(p.price))) : 0
  const maxD = valid.length ? Math.max(...valid.map((p) => decOf(p.price))) : 0

  return (
    header('Line movement', esc(d.selectionId ?? ''), fmtToggle() + fsBtn()) +
    (d.pricesWithheld?.message
      ? `<p class="notice">${esc(d.pricesWithheld.message)}</p>`
      : (valid.length >= 2 && first && last
          ? `<div class="tiles sub-tiles"><div><span>Open &rarr; Now</span><b>${odds(first.price)} &rarr; ${odds(last.price)}</b></div><div><span>Implied shift</span><b class="${deltaBps >= 0 ? 'pos' : 'neg'}">${deltaBps >= 0 ? '+' : ''}${deltaBps} bps</b></div><div><span>Range (${valid.length} ticks)</span><b>${esc(fmtPrice(minD, oddsFormat))}–${esc(fmtPrice(maxD, oddsFormat))}</b></div></div>` +
            lineMoveSvg(valid, oddsFormat)
          : '') +
        `<p class="notice">${esc(d.summary ?? 'No price history.')}</p>` +
        regionFoot('', true))
  )
}

function collectEventSelections(markets: Any[]): { sel: Any; mkt: Any; mq: ReturnType<typeof analyzeMarket> }[] {
  const out: { sel: Any; mkt: Any; mq: ReturnType<typeof analyzeMarket> }[] = []
  for (const m of (markets ?? []).filter((x: Any) => x.isMainLine !== false)) {
    const mq = analyzeMarket(m)
    for (const s of m.selections ?? []) if (decOf(s.price) > 1) out.push({ sel: s, mkt: m, mq })
  }
  return out
}

const eventTabsHtml = (showMove = true) =>
  `<div class="tabs" role="tablist">` +
  ([
    ['markets', 'Markets'],
    ['compare', 'Compare'],
    ['alts', 'Alt Lines'],
    ['ev', 'EV & Kelly'],
    ...(showMove ? ([['move', 'Line Move']] as const) : []),
  ] as const)
    .map(([k, lbl]) => `<button class="tab${ui.eventTab === k ? ' on' : ''}" role="tab" aria-selected="${ui.eventTab === k}" data-tab="${k}">${lbl}</button>`)
    .join('') +
  `</div>`

function renderQuantTabBody(
  evId: string | undefined,
  markets: Any[],
  allSels: { sel: Any; mkt: Any; mq: ReturnType<typeof analyzeMarket> }[],
): string {
  if (ui.eventTab === 'compare') {
    if (allSels.length < 2) return '<p class="sub">Need at least two priced selections to compare.</p>'
    const pickedIds = ui.cmpIds.filter((id) => allSels.some((x) => x.sel.id === id))
    const pairIds = pickedIds.length >= 2 ? pickedIds.slice(0, 2) : pickedIds.length === 1 ? [pickedIds[0], allSels.find((x) => x.sel.id !== pickedIds[0])!.sel.id] : [allSels[0].sel.id, allSels[1].sel.id]
    const scatterItems = allSels.slice(0, 12).map((x) => {
      const d0 = decOf(x.sel.price)
      const fp = x.mq.fairProb[x.sel.id ?? x.sel.name] ?? impliedProb(d0)
      return {
        id: x.sel.id,
        name: x.sel.name,
        probPct: fp * 100,
        beta: betBeta(d0, fp),
        priceText: fmtPrice(x.sel.price, oddsFormat),
        picked: pairIds.includes(x.sel.id),
      }
    })
    const cmpCards = pairIds
      .map((id) => allSels.find((x) => x.sel.id === id)!)
      .filter(Boolean)
      .map((x) => {
        const d0 = decOf(x.sel.price)
        const fp = x.mq.fairProb[x.sel.id ?? x.sel.name] ?? impliedProb(d0)
        const beta = betBeta(d0, fp)
        const profit100 = Math.round((d0 - 1) * 100)
        const swing100 = Math.round(Math.sqrt(fp * (1 - fp)) * d0 * 100)
        const edge2Kelly = kellyFrac(d0, Math.min(0.98, impliedProb(d0) + 0.02)) * 50 // half-Kelly % at +2% over break-even
        return (
          `<div class="cmp-card picked">` +
          `<h4><span>${esc(x.sel.name)}</span><b class="pos">${odds(x.sel.price)}</b></h4>` +
          `<div class="line"><span>Market</span><b>${esc(x.mkt.name)}</b></div>` +
          `<div class="line"><span>Implied win %</span><b>${(fp * 100).toFixed(1)}%</b></div>` +
          `<div class="line"><span>Profit / $100</span><b class="pos">+$${profit100}</b></div>` +
          `<div class="line"><span>Bet Beta (β)</span><b>${beta.toFixed(2)}×</b></div>` +
          `<div class="line"><span>1σ swing / $100</span><b>±$${swing100}</b></div>` +
          `<div class="line"><span>½-Kelly @ +2% edge</span><b>${edge2Kelly.toFixed(2)}%</b></div>` +
          `<div class="links"><button class="chip" data-say="${esc(x.sel.label)}">Add to slip</button><button class="chip" data-act="open-ev" data-sel="${esc(x.sel.id)}">EV Lab</button></div>` +
          `</div>`
        )
      })
      .join('')
    const chips =
      `<div class="chip-row scroll-x">` +
      allSels
        .slice(0, 10)
        .map((x) => `<button class="chip${pairIds.includes(x.sel.id) ? ' on' : ''}" data-act="cmp-pick" data-sel="${esc(x.sel.id)}">${esc(x.sel.name)} <b>${odds(x.sel.price)}</b></button>`)
        .join('') +
      `</div>`
    return chips + riskRewardScatterSvg(scatterItems) + `<div class="cmp-grid">${cmpCards}</div>`
  }
  if (ui.eventTab === 'alts') {
    const cacheKey = `${evId}:${ui.altType}`
    const cached = ui.altCache[cacheKey]
    const inlineAlts = markets.filter((m) => m.type === ui.altType)
    const altMarkets = cached?.markets ?? (inlineAlts.length > 1 ? inlineAlts : null)
    const switcher =
      `<div class="toolbar"><div class="seg-group">` +
      `<button class="seg-btn${ui.altType === 'spread' ? ' on' : ''}" data-act="alt-spread">Alt Spreads</button>` +
      `<button class="seg-btn${ui.altType === 'total' ? ' on' : ''}" data-act="alt-total">Alt Totals</button>` +
      `</div><button class="chip" data-act="load-alts">Reload ladder</button></div>`
    // Prices withheld for this customer: never fall back to lines loaded before (`forgetPrices`).
    if (currentView.data?.pricesWithheld) return `<p class="notice">${esc(currentView.data.pricesWithheld.message ?? 'Prices are not shown here.')}</p>`
    if (cached?.loading) return switcher + '<p class="sub">Loading alternate line ladder…</p>'
    if (cached?.error) return switcher + `<p class="notice">${esc(cached.error)}</p>`
    if (altMarkets?.length) {
      const pts = altMarkets
        .filter((m) => m.line != null && m.selections?.length)
        .map((m) => {
          const s = ui.altType === 'total' ? m.selections.find((x: Any) => /over/i.test(x.name)) ?? m.selections[0] : m.selections[0]
          const mq = analyzeMarket(m)
          const p = (mq.fairProb[s.id ?? s.name] ?? impliedProb(decOf(s.price))) * 100
          return { line: Number(m.line), label: ui.altType === 'total' ? `${m.line}` : `${Number(m.line) > 0 ? '+' : ''}${m.line}`, probPct: p, priceText: fmtPrice(s.price, oddsFormat), isMain: m.isMainLine === true }
        })
      const curve = pts.length >= 2 ? lineLadderSvg(pts, ui.altType === 'total' ? 'Over implied probability by total line' : 'Implied cover probability by spread line') : ''
      const ladder =
        `<div class="tbl-wrap"><table class="q-tbl"><thead><tr><th>Line</th><th>Side A</th><th>Side B</th><th>Win %</th></tr></thead><tbody>` +
        [...altMarkets]
          .sort((a, b) => Number(a.line ?? 0) - Number(b.line ?? 0))
          .map((m) => {
            const mq = analyzeMarket(m)
            const [s1, s2] = m.selections ?? []
            const p1 = s1 ? (mq.fairProb[s1.id ?? s1.name] ?? impliedProb(decOf(s1.price))) * 100 : 0
            return `<tr${m.isMainLine ? ' class="main-line"' : ''}><td class="mono">${esc(m.line ?? m.name)}${m.isMainLine ? ' <em>main</em>' : ''}</td><td>${s1 ? `<button class="mini-pill" data-say="${esc(s1.label)}">${esc(s1.name)} <b>${odds(s1.price)}</b></button>` : '—'}</td><td>${s2 ? `<button class="mini-pill" data-say="${esc(s2.label)}">${esc(s2.name)} <b>${odds(s2.price)}</b></button>` : '—'}</td><td class="mono">${p1 > 0 ? `${p1.toFixed(0)}%` : '—'}</td></tr>`
          })
          .join('') +
        `</tbody></table></div>`
      const omitted = cached?.omitted ? `<p class="sub">${cached.omitted} lines furthest from the main line are not shown.</p>` : ''
      return switcher + curve + ladder + omitted
    }
    return switcher + `<p class="sub">No alternate ${ui.altType} lines loaded yet. Tap Reload ladder to fetch live alternate markets.</p>`
  }
  if (ui.eventTab === 'ev') {
    const active = allSels.find((x) => x.sel.id === ui.evSelId) ?? allSels[0]
    if (!active) return '<p class="sub">No priced selections available for EV analysis.</p>'
    const dec = decOf(active.sel.price)
    const fairP = active.mq.fairProb[active.sel.id ?? active.sel.name] ?? impliedProb(dec)
    const beP = impliedProb(dec)
    const userP = ui.evProbPct != null ? ui.evProbPct / 100 : Math.min(0.97, Math.max(0.03, beP + 0.025))
    const ev = evPct(dec, userP)
    const edgeBps = Math.round((userP - fairP) * 10000)
    const fullK = kellyFrac(dec, userP)
    const stakePct = fullK * ui.evKellyMult * 100
    const stakeAmt = (ui.evBankroll * stakePct) / 100
    const beta = betBeta(dec, userP)
    const selPicker =
      `<div class="chip-row scroll-x">` +
      allSels
        .slice(0, 10)
        .map((x) => `<button class="chip${x.sel.id === active.sel.id ? ' on' : ''}" data-sel="${esc(x.sel.id)}">${esc(x.sel.name)} <b>${odds(x.sel.price)}</b></button>`)
        .join('') +
      `</div>`
    return (
      selPicker +
      `<div class="lab-controls">` +
      `<div class="slider-row"><label for="ev-prob">Your win probability <b>${(userP * 100).toFixed(1)}%</b></label>` +
      `<div class="chip-row">${([-2, 0, 2, 5] as const)
        .map((dlt) => {
          const target = Math.min(97, Math.max(3, Math.round((fairP * 100 + dlt) * 10) / 10))
          return `<button class="chip" data-act="set-prob" data-val="${target}">${dlt === 0 ? 'Implied' : `${dlt > 0 ? '+' : ''}${dlt}%`}</button>`
        })
        .join('')}</div></div>` +
      `<input id="ev-prob" type="range" min="3" max="97" step="0.5" value="${(userP * 100).toFixed(1)}" data-input="ev-prob">` +
      `<div class="toolbar"><div class="seg-group" aria-label="Kelly fraction">${([0.25, 0.5, 1] as const)
        .map((k) => `<button class="seg-btn${ui.evKellyMult === k ? ' on' : ''}" data-act="set-kelly" data-val="${k}">${k === 1 ? 'Full' : k === 0.5 ? '½×' : '¼×'} Kelly</button>`)
        .join('')}</div>` +
      `<div class="seg-group" aria-label="Reference bankroll">${([500, 1000, 5000] as const)
        .map((b) => `<button class="seg-btn${ui.evBankroll === b ? ' on' : ''}" data-act="set-bankroll" data-val="${b}">$${b >= 1000 ? `${b / 1000}k` : b}</button>`)
        .join('')}</div></div>` +
      `</div>` +
      `<div class="tiles q-tiles">` +
      `<div><span>Expected Value</span><b class="${ev >= 0 ? 'pos' : 'neg'}">${ev >= 0 ? '+' : ''}${ev.toFixed(1)}%</b><small>${edgeBps >= 0 ? '+' : ''}${edgeBps} bps vs implied</small></div>` +
      `<div><span>Kelly Stake</span><b>${stakePct > 0 ? `$${stakeAmt.toFixed(0)}` : '$0'}</b><small>${stakePct.toFixed(2)}% of bankroll</small></div>` +
      `<div><span>Bet Beta (β)</span><b>${beta.toFixed(2)}×</b><small>Break-even ${(beP * 100).toFixed(1)}%</small></div>` +
      `</div>` +
      evKellyCurveSvg(dec, fairP, userP, ui.evKellyMult) +
      `<div class="links"><button data-say="${esc(active.sel.label)}">Add ${esc(active.sel.name)} to slip</button><button data-ask="Analyze ${esc(active.sel.label)} at ${odds(active.sel.price)} (implied ${(fairP * 100).toFixed(1)}%)">Ask assistant to analyze</button></div>`
    )
  }
  if (ui.eventTab === 'move') {
    const active = allSels.find((x) => x.sel.id === ui.moveSelId) ?? allSels[0]
    const cached = active ? ui.moveCache[active.sel.id] : undefined
    const sessionTicks = active ? ui.liveTicks[active.sel.id] ?? [] : []
    const selPicker =
      `<div class="chip-row scroll-x">` +
      allSels
        .slice(0, 10)
        .map((x) => `<button class="chip${active && x.sel.id === active.sel.id ? ' on' : ''}" data-act="pick-move" data-sel="${esc(x.sel.id)}">${esc(x.sel.name)} <b>${odds(x.sel.price)}</b></button>`)
        .join('') +
      `</div>`
    if (!active) return '<p class="sub">No priced selections available.</p>'
    if (cached?.loading) return selPicker + '<p class="sub">Loading price history…</p>'
    if (cached?.points?.length && cached.points.length >= 2) return selPicker + lineMoveSvg(cached.points, oddsFormat) + `<p class="sub">${esc(cached.summary ?? '')}</p>`
    if (sessionTicks.length >= 2) return selPicker + lineMoveSvg(sessionTicks, oddsFormat) + `<p class="sub">Live in-session tape (${sessionTicks.length} readings captured via 15s polling).</p>`
    const canPoll = currentView.kind === 'event' && window.parent !== window
    const pollCta = canPoll ? `<div class="links"><button class="chip${ui.livePoll ? ' on' : ''}" data-act="toggle-poll">${ui.livePoll ? 'Stop Live 15s polling' : 'Start Live 15s polling'}</button></div>` : ''
    if (!hasPriceHistory()) {
      const msg = ui.livePoll
        ? `Live 15s polling is active (${sessionTicks.length} reading${sessionTicks.length === 1 ? '' : 's'} captured). A movement chart appears automatically on the next price tick.`
        : 'Historical line ticks are not supplied by this live feed. Start Live 15s polling to capture real-time bet365 price movement in this card.'
      return selPicker + `<p class="notice">${msg}</p>` + pollCta
    }
    if (cached?.error) return selPicker + `<p class="notice">${esc(cached.error)}</p>` + pollCta
    return selPicker + `<p class="notice">${esc(cached?.summary || 'No tick history recorded yet.')}</p>` + pollCta
  }
  return ''
}

function eventWorkbench(d: Any): string {
  // Direct get_price_history tool result bound to the 'event' widget
  if (d.points && !d.event) return priceHistoryCard(d)

  const ev = d.event ?? {}
  const markets: Any[] = d.markets ?? []
  const mainMarkets = markets.filter((m) => m.isMainLine !== false)
  const allSels = collectEventSelections(markets)
  const backBtn = slateSnapshot ? `<button class="chip" data-act="back-slate">&larr; Slate</button>` : ''
  const pollBtn =
    ev.id && window.parent !== window
      ? `<button class="chip${ui.livePoll ? ' on' : ''}" data-act="toggle-poll" title="Auto-refresh odds every 15s and record live ticks">${ui.livePoll ? '<i class="live-dot"></i>Live 15s' : 'Live 15s'}</button>`
      : ''
  const rightControls =
    backBtn +
    fmtToggle() +
    pollBtn +
    (ev.id && window.parent !== window ? `<button class="chip icon-chip" data-act="refresh-event" title="Refresh live odds" aria-label="Refresh live odds">↻</button>` : '') +
    fsBtn()

  const tabBody =
    ui.eventTab === 'markets'
      ? (mainMarkets.length
          ? `<div class="q-strip"><span><b>${mainMarkets.length}</b> main markets${d.playerPropsAvailable ? ' · Props live' : ''}${ui.liveTickCount ? ` · ${ui.liveTickCount} live polls` : ''}</span><span>Implied win % &amp; volatility β</span></div>`
          : '') + `<div class="grid-fs">${mainMarkets.map((m) => quantMarket(m, true)).join('') || `<p class="sub">${ev.status === 'in_play' ? 'Live markets are momentarily suspended — tap ↻ or Live 15s to check again.' : 'No main markets open.'}</p>`}</div>`
      : renderQuantTabBody(ev.id, markets, allSels)

  return (
    header(esc(ev.name), `${esc(ev.league?.name)} · ${when(ev)}${weatherPill(d.weather)}`, rightControls) +
    eventTabsHtml() +
    (ui.toast ? `<p class="toast">${esc(ui.toast)}</p>` : '') +
    tabBody +
    (d.event?.name && (d.event?.status === 'pre_match' || d.event?.status === 'in_play' || d.playerPropsAvailable)
      ? `<div class="links">${d.playerPropsAvailable ? `<button data-ask="Show player props for ${esc(d.event.name)}">Player props</button>` : ''}${d.event?.status === 'pre_match' || d.event?.status === 'in_play' ? `<button data-ask="Check the latest team news for ${esc(d.event.name)}">Check team news</button>` : ''}</div>`
      : '') +
    pricesFoot(d)
  )
}

// ── Player Props Explorer & Milestone Distribution (`props`) ────────────────────────────────────
function propsView(d: Any): string {
  if (!d.player)
    return (
      header('Player props', '', fsBtn()) +
      `<p>${d.didYouMean?.length ? `Did you mean ${d.didYouMean.map(esc).join(', ')}?` : esc(d.note ?? 'No props found.')}</p>` +
      pricesFoot({ pricesWithheld: d.pricesWithheld })
    )

  const allMarkets: Any[] = d.markets ?? []
  const multiPlayer = new Set(allMarkets.map((m) => m.player?.name).filter(Boolean)).size > 1
  const stats = [...new Set(allMarkets.map((m) => m.stat ?? m.name).filter(Boolean))] as string[]
  const shown = ui.propStat === 'all' ? allMarkets : allMarkets.filter((m) => (m.stat ?? m.name) === ui.propStat)

  // Build milestone tail probability curve for a single player's threshold ladder
  let curveHtml = ''
  const targetMarket = !multiPlayer
    ? (ui.propStat !== 'all' ? shown : allMarkets).find((m) => (m.selections?.length ?? 0) >= 3 && m.selections.every((s: Any) => /\d/.test(s.name))) ?? null
    : null
  if (targetMarket) {
    const pts = targetMarket.selections
      .map((s: Any) => {
        const num = Number(/(\d+(?:\.\d+)?)/.exec(String(s.name))?.[1])
        const dec = decOf(s.price)
        return Number.isFinite(num) && dec > 1 ? { line: num, label: String(s.name), probPct: impliedProb(dec) * 100, priceText: fmtPrice(s.price, oddsFormat) } : null
      })
      .filter(Boolean) as { line: number; label: string; probPct: number; priceText: string }[]
    if (pts.length >= 2) curveHtml = lineLadderSvg(pts, `${targetMarket.stat ?? targetMarket.name}: milestone implied probability`)
  } else if (!multiPlayer && shown.length >= 2) {
    // Check if multiple markets share one stat with distinct numeric lines (Over/Under ladders)
    const byStat = new Map<string, Any[]>()
    for (const m of shown) {
      if (m.line != null && m.stat) byStat.set(m.stat, [...(byStat.get(m.stat) ?? []), m])
    }
    const ladder = [...byStat.entries()].find(([, ms]) => ms.length >= 2)
    if (ladder) {
      const pts = ladder[1]
        .map((m) => {
          const ov = m.selections?.find((s: Any) => /over/i.test(s.name)) ?? m.selections?.[0]
          const dec = decOf(ov?.price)
          return dec > 1 ? { line: Number(m.line), label: `${m.line}`, probPct: impliedProb(dec) * 100, priceText: fmtPrice(ov.price, oddsFormat) } : null
        })
        .filter(Boolean) as { line: number; label: string; probPct: number; priceText: string }[]
      pts.sort((a, b) => a.line - b.line)
      if (pts.length >= 2) curveHtml = lineLadderSvg(pts, `${ladder[0]}: Over implied probability by line`)
    }
  }

  const statFilter =
    stats.length > 1
      ? `<div class="chip-row scroll-x"><button class="chip${ui.propStat === 'all' ? ' on' : ''}" data-filter="all">All (${allMarkets.length})</button>${stats
          .map((st) => `<button class="chip${ui.propStat === st ? ' on' : ''}" data-filter="${esc(st)}">${esc(st)}</button>`)
          .join('')}</div>`
      : ''

  return (
    header(
      esc(d.player),
      `${esc(d.event?.name)} · ${when(d.event ?? {})}${weatherPill(d.weather)}`,
      fmtToggle() + fsBtn(),
    ) +
    statFilter +
    curveHtml +
    `<div class="grid-fs">${shown.map((m: Any) => quantMarket({ ...m, name: multiPlayer ? m.name : (m.stat ?? m.name) + (m.line != null ? ` ${m.line}` : '') }, true)).join('')}</div>` +
    pricesFoot({ pricesWithheld: d.pricesWithheld, priceRegion: d.priceRegion, oddsUpdatedAt: d.oddsUpdatedAt })
  )
}

// ── Bet Slip Analyzer & What-If Simulator (`slip`) ──────────────────────────────────────────────
function slipView(d: Any): string {
  const q = d.quote ?? {}
  const legs: Any[] = q.legs ?? []
  const combDec = decOf(q.combinedPrice) || (legs.length === 1 ? decOf(legs[0].price) : legs.reduce((a, l) => a * Math.max(1, decOf(l.price)), 1))
  const combProb = impliedProb(combDec)
  const beta = betBeta(combDec, combProb)
  const baseStake = q.totalStake?.minor ?? 0
  const baseRet = q.potentialReturn?.minor ?? 0
  const sampleDisp = q.totalStake?.display ?? '$0.00'
  const simStake = Math.round(baseStake * ui.slipMult)
  const simRet = Math.round(baseRet * ui.slipMult)
  const simProfit = simRet - (q.bonusBet ? 0 : simStake)
  const boostLift = q.boost?.extraReturn?.minor && baseRet > q.boost.extraReturn.minor ? (q.boost.extraReturn.minor / (baseRet - q.boost.extraReturn.minor)) * 100 : 0

  return (
    header(
      'Bet slip',
      esc(q.betType === 'single' && q.betCount > 1 ? `${q.betCount} singles` : String(q.betType ?? '').replace(/_/g, ' ')),
      fmtToggle() + fsBtn(),
    ) +
    (combDec > 1
      ? `<div class="tiles q-tiles">` +
        `<div><span>Implied Win %</span><b>${(combProb * 100).toFixed(1)}%</b><small>Break-even rate</small></div>` +
        `<div><span>Slip Beta (β)</span><b>${beta.toFixed(2)}×</b><small>${beta >= 1.5 ? 'High variance' : beta <= 0.85 ? 'Low variance' : 'Standard'}</small></div>` +
        `<div><span>${boostLift > 0 ? 'Boost Lift' : 'Payout Multiple'}</span><b class="${boostLift > 0 ? 'pos' : ''}">${boostLift > 0 ? `+${boostLift.toFixed(1)}%` : `${combDec.toFixed(2)}×`}</b><small>${legs.length} leg${legs.length === 1 ? '' : 's'}</small></div>` +
        `</div>`
      : '') +
    `<div class="slip">${legs
      .map((l: Any) => {
        const ld = decOf(l.price)
        const lp = ld > 1 ? ` · ${(impliedProb(ld) * 100).toFixed(0)}%` : ''
        return `<div class="leg"><div><div class="teams">${esc(l.label)}</div><div class="sub">${esc(l.eventName)}${lp}</div></div><b>${odds(l.price)}</b></div>`
      })
      .join('')}
      ${q.combinedPrice ? `<div class="line"><span>Odds</span><b>${odds(q.combinedPrice)}</b></div>` : ''}
      <div class="line"><span>Stake${q.bonusBet ? ' (bonus bet)' : ''}</span><b>${money(q.totalStake)}</b></div>
      ${q.boost ? `<div class="line"><span>${esc(q.boost.description)}</span><b class="pos">+${money(q.boost.extraReturn)}</b></div>` : ''}
      <div class="line big"><span>Potential return</span><b>${money(q.potentialReturn)}</b></div></div>` +
    parlayWaterfallSvg(legs) +
    (baseStake > 0
      ? `<div class="sim-box"><div class="m-head"><h3>What-if stake simulator</h3><div class="seg-group">${([0.5, 1, 2, 5] as const)
          .map((m) => `<button class="seg-btn${ui.slipMult === m ? ' on' : ''}" data-act="slip-mult" data-val="${m}">${m}×</button>`)
          .join('')}</div></div>` +
        `<div class="line"><span>Simulated stake ${esc(fmtMinor(simStake, sampleDisp))}</span><span>Returns <b class="pos">${esc(fmtMinor(simRet, sampleDisp))}</b> (profit +${esc(fmtMinor(simProfit, sampleDisp))})</span></div>` +
        (ui.slipMult !== 1 ? `<div class="links"><button data-ask="Re-quote this slip with a ${esc(fmtMinor(simStake, sampleDisp))} stake">Re-quote at ${esc(fmtMinor(simStake, sampleDisp))}</button></div>` : '') +
        `</div>`
      : '') +
    (q.warnings ?? []).map((w: string) => `<p class="sub">${esc(w)}</p>`).join('') +
    `<p class="sub">Not placed. Development approval is on this prototype's confirmation page.</p>` +
    notes(d.availability) +
    regionFoot('', true)
  )
}

// ── Betting Review Quant Terminal & My Bets (`bets`) ────────────────────────────────────────────
const REVIEW_DIMS: [string, string][] = [
  ['core', 'Overview'],
  ['risk', 'Sim / Risk'],
  ['sport', 'Sport'],
  ['market', 'Market'],
  ['bet_type', 'Bet Type'],
  ['odds', 'Odds'],
  ['stake', 'Stake'],
  ['month', 'Month'],
  ['timing', 'Timing'],
]

function bettingReviewView(r: Any): string {
  const date = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
  const signed = (m?: Any) => (!m ? '' : m.minor > 0 ? `+${money(m)}` : money(m))
  const tone = (minor?: number) => (typeof minor !== 'number' || minor === 0 ? '' : minor > 0 ? ' pos' : ' neg')
  const sampleDisp = r.staked?.display ?? '$0.00'

  const right =
    (window.parent !== window
      ? `<div class="seg-group">${(['30d', '90d', '1y'] as const)
          .map((p) => `<button class="seg-btn${ui.reviewPeriod === p ? ' on' : ''}" data-period="${p}">${p.toUpperCase()}</button>`)
          .join('')}</div>`
      : '') +
    `<button class="chip" data-act="export-review" title="Export betting review CSV">CSV</button>` +
    fsBtn()

  if (!r.bets)
    return (
      header('Betting review', `${esc(date(r.from))} to ${esc(date(r.to))}`, right) +
      (ui.reviewLoading ? '<p class="sub">Loading review period…</p>' : '<p>No settled bets in this period.</p>')
    )

  const pq = analyzePortfolio(r)
  const roi = pq.roiPct == null ? '—' : `${pq.roiPct > 0 ? '+' : ''}${pq.roiPct.toFixed(1)}%`
  const winRate = pq.winRatePct == null ? '—' : `${Math.round(pq.winRatePct)}%`
  const clv = pq.clvPct != null ? `${Math.round(pq.clvPct)}%` : null
  const thirdTile = clv
    ? `<div><span>Beat close (CLV)</span><b>${esc(clv)}</b><small>${esc(r.closingPrice.better)}/${esc(r.closingPrice.legs)} legs</small></div>`
    : r.averageStake
      ? `<div><span>Avg stake</span><b>${money(r.averageStake)}</b></div>`
      : `<div><span>Settled</span><b>${esc(r.bets)}</b></div>`

  const quantStrip =
    `<div class="tiles q-tiles four">` +
    `<div><span>Portfolio β</span><b>${pq.beta.toFixed(2)}×</b><small>${esc(pq.betaLabel)}</small></div>` +
    `<div><span>Sharpe</span><b>${pq.sharpe != null ? pq.sharpe.toFixed(2) : '—'}</b><small>${pq.equity.length >= 2 ? `${pq.equity.length} mo` : 'Need 2+ mo'}</small></div>` +
    `<div><span>Max Drawdown</span><b class="${pq.maxDrawdownMinor > 0 ? 'neg' : ''}">${pq.maxDrawdownMinor > 0 ? `-${esc(fmtMinor(pq.maxDrawdownMinor, sampleDisp))}` : '—'}</b><small>Peak to trough</small></div>` +
    `<div><span>Skill Z-Score</span><b class="${pq.zScore != null && pq.zScore > 0 ? 'pos' : pq.zScore != null && pq.zScore < -1 ? 'neg' : ''}">${pq.zScore != null ? `${pq.zScore > 0 ? '+' : ''}${pq.zScore.toFixed(2)}σ` : '—'}</b><small>${esc(pq.zLabel)}</small></div>` +
    `</div>`

  const renderRows = (by: string, sortable = false) => {
    let list: Any[] = (r.breakdown ?? []).filter((g: Any) => g.by === by)
    if (sortable) {
      list = [...list].sort((a, b) => {
        if (ui.reviewSort === 'bets') return (b.bets ?? 0) - (a.bets ?? 0)
        if (ui.reviewSort === 'roi') {
          const ra = a.staked?.minor > 0 ? a.net.minor / a.staked.minor : -999
          const rb = b.staked?.minor > 0 ? b.net.minor / b.staked.minor : -999
          return rb - ra
        }
        return (b.net?.minor ?? 0) - (a.net?.minor ?? 0)
      })
    }
    const maxAbs = Math.max(1, ...list.map((g: Any) => Math.abs(g.net?.minor ?? 0)))
    return list
      .map((g: Any) => {
        const minor = g.net?.minor ?? 0
        const pct = Math.max(4, Math.round((Math.abs(minor) / maxAbs) * 100))
        const rowRoi = g.staked?.minor > 0 ? `${minor >= 0 ? '+' : ''}${((minor / g.staked.minor) * 100).toFixed(1)}%` : ''
        return (
          `<div class="bar-row"><div class="line">` +
          `<span>${esc(g.label)} <em>· ${esc(g.bets)} bets (${esc(g.won)}W-${esc(g.lost)}L)${rowRoi ? ` · ${rowRoi}` : ''}</em></span>` +
          `<b class="${tone(minor).trim()}">${signed(g.net)}</b></div>` +
          `<div class="bar-track"><i class="bar-fill${tone(minor)}" style="width:${pct}%"></i></div></div>`
        )
      })
      .join('')
  }

  const presentDims = new Set((r.breakdown ?? []).map((g: Any) => g.by))
  const dimTabs =
    `<div class="chip-row scroll-x">` +
    REVIEW_DIMS.filter(([k]) => k === 'core' || k === 'risk' || presentDims.has(k))
      .map(([k, lbl]) => `<button class="chip${ui.reviewDim === k ? ' on' : ''}" data-filter="${k}">${lbl}</button>`)
      .join('') +
    `</div>`

  const timingRows = (r.breakdown ?? []).filter((g: Any) => g.by === 'timing')
  const standouts = [
    r.biggestWin ? `<div class="line"><div><div>Biggest win</div><div class="sub">${esc(r.biggestWin.description)}</div></div><b class="pos">${signed(r.biggestWin.net)}</b></div>` : '',
    r.biggestLoss ? `<div class="line"><div><div>Biggest loss</div><div class="sub">${esc(r.biggestLoss.description)}</div></div><b class="neg">${signed(r.biggestLoss.net)}</b></div>` : '',
    r.longestLosingRun != null ? `<div class="line"><span>Longest losing run</span><b>${esc(r.longestLosingRun)} bets</b></div>` : '',
    r.averageStake && clv ? `<div class="line"><span>Average stake</span><b>${money(r.averageStake)}</b></div>` : '',
  ]
    .filter(Boolean)
    .join('')

  let breakdownBody = ''
  if (ui.reviewDim === 'risk') {
    const unitMinor = r.averageStake?.minor ?? Math.max(100, Math.round((r.staked?.minor ?? 1000) / Math.max(1, r.bets)))
    const cone = varianceCone(pq.beta, unitMinor, pq.roiPct, 100, ui.reviewStressZero)
    breakdownBody =
      `<section class="market"><div class="m-head"><h3>100-bet variance &amp; drawdown model</h3>` +
      `<div class="seg-group">` +
      `<button class="seg-btn${!ui.reviewStressZero ? ' on' : ''}" data-act="risk-emp">Empirical ROI</button>` +
      `<button class="seg-btn${ui.reviewStressZero ? ' on' : ''}" data-act="risk-zero">0% Stress Test</button>` +
      `</div></div>` +
      `<div class="tiles q-tiles">` +
      `<div><span>P(Profit / 100 bets)</span><b class="${cone.probProfitPct >= 50 ? 'pos' : 'neg'}">${cone.probProfitPct.toFixed(1)}%</b><small>Drift ${(cone.driftUnits * 100).toFixed(1)}%/bet</small></div>` +
      `<div><span>P(10u Drawdown)</span><b class="${cone.probDd10uPct >= 50 ? 'neg' : ''}">${cone.probDd10uPct.toFixed(1)}%</b><small>Barrier ${esc(fmtMinor(unitMinor * 10, sampleDisp))}</small></div>` +
      `<div><span>Per-Bet Volatility</span><b>${cone.sigmaUnits.toFixed(2)}u</b><small>From Portfolio β ${pq.beta.toFixed(2)}×</small></div>` +
      `</div>` +
      varianceConeSvg(cone, sampleDisp) +
      `<p class="sub">Descriptive variance cone from your historical Portfolio β and unit size. Not a prediction or staking recommendation.</p>` +
      `</section>`
  } else if (ui.reviewDim === 'core') {
    breakdownBody =
      (standouts ? `<section class="market"><h3>Standouts &amp; variance</h3>${standouts}</section>` : '') +
      `<section class="market"><h3>By sport</h3>${renderRows('sport')}</section>` +
      `<section class="market"><h3>By bet type</h3>${renderRows('bet_type')}</section>` +
      (timingRows.length > 1 ? `<section class="market"><h3>Pre-match vs in-play</h3>${renderRows('timing')}</section>` : '')
  } else {
    const dimLabel = REVIEW_DIMS.find(([k]) => k === ui.reviewDim)?.[1] ?? ui.reviewDim
    breakdownBody =
      `<section class="market"><div class="m-head"><h3>By ${esc(dimLabel)}</h3>` +
      `<div class="seg-group">${([['net', 'Net'], ['roi', 'ROI'], ['bets', 'Vol']] as const)
        .map(([k, lbl]) => `<button class="seg-btn${ui.reviewSort === k ? ' on' : ''}" data-sort="${k}">${lbl}</button>`)
        .join('')}</div></div>` +
      (renderRows(ui.reviewDim, true) || '<p class="sub">No breakdown entries for this dimension.</p>') +
      `</section>`
  }

  return (
    header('Betting review', `${esc(date(r.from))} to ${esc(date(r.to))}`, right) +
    (ui.reviewLoading ? '<p class="sub">Updating timeframe…</p>' : '') +
    (ui.toast ? `<p class="toast">${esc(ui.toast)}</p>` : '') +
    `<div class="tiles"><div><span>Staked</span><b>${money(r.staked)}</b></div><div><span>Returned</span><b>${money(r.returned)}</b></div><div><span>Net result</span><b class="${tone(r.net?.minor).trim()}">${signed(r.net)}</b></div></div>` +
    `<div class="tiles sub-tiles"><div><span>ROI</span><b class="${tone(r.net?.minor).trim()}">${esc(roi)}</b></div><div><span>Win rate</span><b>${esc(winRate)}</b><small>${esc(r.won)}W · ${esc(r.lost)}L</small></div>${thirdTile}</div>` +
    quantStrip +
    equityCurveSvg(pq.equity, sampleDisp, ui.reviewMonthIdx) +
    `<div class="line"><span>${esc(r.bets)} settled bets</span><b>Won ${esc(r.won)} · Lost ${esc(r.lost)}${r.cashedOut ? ` · Cashed out ${esc(r.cashedOut)}` : ''}</b></div>` +
    dimTabs +
    breakdownBody +
    `<div class="links"><button data-open="${esc(r.saferGamblingUrl)}">Safer gambling tools</button>${sitePill('Account on bet365 ↗')}</div>` +
    `<footer>Past bets only. Net result is returned minus staked. β = odds volatility vs flat -110.</footer>`
  )
}

function betsListView(d: Any): string {
  const bets: Any[] = d.bets ?? []
  const sampleDisp = bets[0]?.stake?.display ?? '$0.00'
  const openBets = bets.filter((b) => b.status === 'open' || b.status === 'partially_cashed_out')
  const openStake = openBets.reduce((s, b) => s + (b.stake?.minor ?? 0), 0)
  const openRet = openBets.reduce((s, b) => s + (b.potentialReturn?.minor ?? 0), 0)

  const filtered = bets.filter((b) => {
    if (ui.betsFilter === 'open') return b.status === 'open' || b.status === 'partially_cashed_out'
    if (ui.betsFilter === 'won') return b.status === 'won'
    if (ui.betsFilter === 'lost') return b.status === 'lost'
    return true
  })

  const filters =
    bets.length > 1
      ? `<div class="chip-row">${([['all', `All (${bets.length})`], ['open', `Open (${openBets.length})`], ['won', 'Won'], ['lost', 'Lost']] as const)
          .map(([k, lbl]) => `<button class="chip${ui.betsFilter === k ? ' on' : ''}" data-filter="${k}">${lbl}</button>`)
          .join('')}</div>`
      : ''

  const exposure =
    openBets.length > 0
      ? `<div class="q-strip"><span>Open exposure <b>${esc(fmtMinor(openStake, sampleDisp))}</b></span><span>Potential return <b class="pos">${esc(fmtMinor(openRet, sampleDisp))}</b></span></div>`
      : ''

  return (
    header('My bets', `${bets.length}`, fsBtn()) +
    exposure +
    filters +
    (filtered
      .map((b: Any) => {
        const co = ui.cashOuts[b.betId]
        const canCheckCo = (b.status === 'open' || b.status === 'partially_cashed_out') && b.betId && window.parent !== window
        const coBanner = co?.loading
          ? '<div class="sub">Checking live cash out…</div>'
          : co?.error
            ? `<div class="sub">${esc(co.error)}</div>`
            : co?.offer
              ? co.offer.available
                ? `<div class="co-pill"><span>Cash out now: <b class="pos">${money(co.offer.amount)}</b></span><button class="chip" data-ask="Cash out bet ${esc(b.reference)} using offer ${esc(co.offer.offerId)}">Request cash out</button></div>`
                : `<div class="sub">Cash out: ${esc(co.offer.reason)}</div>`
              : ''
        return (
          `<article class="event"><div class="row"><div><div class="teams">${b.legs.map((l: Any) => esc(l.label)).join(' + ')}</div>` +
          `<div class="sub">${esc(String(b.betType).replace(/_/g, ' '))} · Ref ${esc(b.reference)} · ${esc(String(b.status).replace(/_/g, ' '))}</div></div><b>${money(b.stake)}</b></div>` +
          `<div class="line"><span>${b.returned ? 'Returned' : 'Potential return'}</span><b>${money(b.returned ?? b.potentialReturn)}</b></div>` +
          coBanner +
          (canCheckCo && !co ? `<div class="links"><button class="chip" data-act="check-co" data-sel="${esc(b.betId)}">Check cash out</button></div>` : '') +
          `</article>`
        )
      })
      .join('') || '<p>No bets.</p>') +
    `<div class="links"><button data-ask="Review how my bets have gone this season">Review my season</button>${sitePill()}</div>`
  )
}

const VIEWS: Record<string, (d: Any, meta?: Any) => string> = {
  sports: sportsView,
  events: eventsView,
  event: eventWorkbench,
  props: propsView,
  slip: slipView,

  receipt: (d) => {
    if (d.status === 'pending_approval')
      return (
        header(d.demo ? 'Development approval preview' : 'Approval pending', d.demo ? '' : 'Checking every 5s…') +
        `<p>${esc(d.quote ? `${d.quote.legs.map((l: Any) => l.label).join(' + ')} · ${d.quote.totalStake.display} to return ${d.quote.potentialReturn.display}` : '')}</p>` +
        (d.demo ? '<p class="notice">Synthetic preview. No customer approval or wager is available.</p>' : d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : '<p class="notice">Waiting for approval.</p>') +
        `<p class="sub">Nothing is placed until approval completes.</p>`
      )
    if (d.status === 'unresolved') return notConfirmed(d)
    if (d.status && d.status !== 'placed' && !d.bet) return header('Bet') + `<p>${esc(d.message)}</p>`
    const b = d.bet
    if (!b) return header('Bet') + `<p>${esc(d.message)}</p>`
    const o = betOutcome(b)
    if (o.status === 'failed') return header(o.title, `Ref ${esc(b.reference)}`) + `<p class="notice">${esc(o.text)}</p>`
    return (
      header(o.title, `Ref ${esc(b.reference)}`) +
      (o.status === 'placed' ? '' : `<p class="notice">${esc(o.text)}</p>`) +
      `<div class="slip">${b.legs.map((l: Any) => `<div class="leg"><div class="teams">${esc(l.label)}</div><b>${odds(l.price)}</b></div>`).join('')}<div class="line"><span>Stake</span><b>${money(b.stake)}</b></div><div class="line big"><span>Potential return</span><b>${money(b.potentialReturn)}</b></div></div>` +
      regionFoot('', true)
    )
  },

  bets: (d) => {
    if (d.review) return bettingReviewView(d.review)
    if (d.offer)
      return (
        header('Cash out', '') +
        (d.offer.available ? `<div class="line big"><span>Cash out now</span><b>${money(d.offer.amount)}</b></div><p class="sub">Offers change with the game.</p>` : `<p>${esc(d.offer.reason)}</p>`)
      )
    const asked = ASKED[d.kind] ?? ASKED.cash_out
    if (d.status === 'pending_approval') return header(asked[0]) + `<p>${esc(d.message)}</p>${d.approveUrl ? `<button class="go" data-open="${esc(d.approveUrl)}">Open approval page</button>` : ''}`
    if (d.status === 'unresolved') return notConfirmed(d)
    if (d.bet) return header(d.status === 'cashed_out' || d.status === 'edited' || d.status === 'set' ? asked[1] : asked[2], `Ref ${esc(d.bet.reference)}`) + `<p>${esc(d.message)}</p>`
    if (d.status && d.message && !d.bets) return header(asked[2]) + `<p>${esc(d.message)}</p>`
    return betsListView(d)
  },

  balance: (d) => {
    const meter = (used: number, total: number) => {
      if (!(total > 0)) return ''
      const pct = Math.min(100, Math.max(0, Math.round((used / total) * 100)))
      return `<div class="bar-track"><i class="bar-fill${pct >= 85 ? ' neg' : ' pos'}" style="width:${pct}%"></i></div>`
    }
    if (d.allowance) {
      const a = d.allowance
      return (
        header('Assistant allowance') +
        `<div class="line"><span>Betting through assistants</span><b>${!a.enabled ? 'Off' : a.paused ? 'Paused' : `${money(a.remainingToday)} left today`}</b></div>` +
        (a.enabled
          ? `<div class="line"><span>Per slip</span><b>${money(a.perBet)}</b></div><div class="line"><span>Per day</span><b>${money(a.perDay)}</b></div><div class="line"><span>Used today</span><b>${money(a.usedToday)}</b></div>${meter(a.usedToday?.minor ?? 0, a.perDay?.minor ?? 0)}`
          : '') +
        `<footer>Set by the customer in bet365. Every bet is approved on bet365.</footer>`
      )
    }
    if (d.status && !d.balance) {
      const s = d.status
      return (
        header('Safer gambling') +
        (s.limits.length
          ? s.limits
              .map((l: Any) => {
                const used = l.amount?.minor && l.remaining?.minor != null ? l.amount.minor - l.remaining.minor : 0
                return `<div class="bar-row"><div class="line"><span>${esc(({ day: 'Daily', week: 'Weekly', month: 'Monthly' } as Any)[l.period] ?? l.period)} ${esc(l.type)} limit</span><b>${money(l.amount)}</b></div>${l.remaining ? meter(used, l.amount?.minor ?? 0) : ''}</div>`
              })
              .join('')
          : '<p>No limits set.</p>') +
        (s.timeOutUntil ? `<p class="notice">Time-out until ${esc(new Date(s.timeOutUntil).toLocaleString())}</p>` : '') +
        `<footer>${esc(s.helpline?.name)} ${esc(s.helpline?.phone ?? '')}</footer>`
      )
    }
    const b = d.balance ?? {}
    const al = d.assistantAllowance
    return (
      header('Balance', esc(d.account?.jurisdiction ?? '')) +
      `<div class="tiles"><div><span>Balance</span><b>${money(b.total)}</b></div><div><span>Withdrawable</span><b>${money(b.withdrawable)}</b></div><div><span>Bonus bets</span><b>${money(b.bonusBets)}</b></div></div>` +
      (al
        ? `<div class="bar-row"><div class="line"><span>Assistant allowance</span><b>${al.enabled && !al.paused ? `${money(al.remainingToday)} left today` : al.paused ? 'Paused' : 'Off'}</b></div>${al.enabled && !al.paused && al.perDay?.minor ? meter(al.usedToday?.minor ?? 0, al.perDay.minor) : ''}</div>`
        : '') +
      (d.links ? `<div class="links"><button data-open="${esc(d.links.deposit)}">Deposit</button><button data-open="${esc(d.links.withdraw)}">Withdraw</button><button data-open="${esc(d.links.saferGambling)}">Safer gambling</button></div>` : '') +
      notes(d.availability)
    )
  },

  promos: (d) => {
    const promo = (p: Any) => `<article class="event"><div class="teams">${esc(p.title)}${p.optInRequired ? ` <em>${p.optedIn ? 'opted in' : 'opt-in'}</em>` : ''}</div><div class="sub">${esc(p.terms?.summary)}</div></article>`
    const boost = (b: Any) => {
      const d0 = decOf(b.price)
      const d1 = decOf(b.boostedPrice)
      const lift = d0 > 1 && d1 > d0 ? `<span class="tag good">+${(((d1 - d0) / d0) * 100).toFixed(1)}% lift</span>` : ''
      return `<article class="event"><div class="row"><div><div class="teams">${esc(b.label)}</div><div class="sub">${esc(b.eventName)} · ${odds(b.price)} boosted to <b>${odds(b.boostedPrice)}</b></div></div>${lift}</div></article>`
    }
    const shown = [
      ...(d.promotions ?? []).map(promo),
      ...(d.promotion ? [promo(d.promotion)] : []),
      ...(d.boosts ?? []).map(boost),
      ...(d.bonusBets ?? []).map((b: Any) => `<div class="line"><span>Bonus bet</span><b>${money(b.amount)}</b></div>`),
    ]
    const none = d.boosts ? 'No boosts right now.' : d.bonusBets && !d.promotions ? 'No bonus bets.' : 'No promotions right now.'
    return (
      header('Promotions', '', d.boosts?.length ? fmtToggle() : '') +
      shown.join('') +
      (d.message ? `<p class="notice">${esc(d.message)}</p>` : '') +
      (shown.length || d.message || d.pricesWithheld ? '' : `<p>${none}</p>`) +
      pricesFoot({ pricesWithheld: d.pricesWithheld }) +
      `<footer>Terms apply. Age limits vary by location. Gamble responsibly.</footer>`
    )
  },
}

const resultText = (r?: Any) => (r?.content ?? []).map((c: Any) => c?.text ?? '').filter(Boolean).join('\n').trim()
const errorText = (r?: Any) => resultText(r).replace(/^[A-Z][A-Z_]+: /, '')

function paint() {
  const { kind: activeKind, data, isError, meta, result } = currentView
  if (isError || meta?.[ERROR_KEY]) {
    root.innerHTML = header('bet365') + `<p class="notice">${esc(meta?.[ERROR_KEY]?.message || errorText(result) || 'Something went wrong.')}</p>`
    return
  }
  if (data === undefined) {
    const text = resultText(result)
    root.innerHTML = (activeKind === 'sports' && !meta?.[CARD_KEY] ? '' : header('bet365')) + `<p class="plain">${esc(text || 'No details returned.')}</p>`
    return
  }
  root.innerHTML = (VIEWS[activeKind] ?? VIEWS.event)(data, meta ?? {})
}

function render(data: Any | undefined, isError?: boolean, meta?: Any, result?: Any) {
  if (!oddsFormatPinned && meta?.[FORMAT_KEY]) oddsFormat = meta[FORMAT_KEY] as OddsFmt
  if (meta?.[SITE_KEY]) siteUrl = String(meta[SITE_KEY])
  ui.streamingHint = ''
  if (data?.pricesWithheld) forgetPrices()
  if (kind === 'event' && data?.markets) recordTicks(data.markets, false)
  currentView = { kind, data, isError, meta, result }
  paint()
  if (kind === 'receipt' && data && STILL_OPEN.includes(data.status) && data.quote?.quoteId && !data.demo) watchApproval(data.quote.quoteId)
}

const STILL_OPEN = ['pending_approval', 'unresolved', 'pending_acceptance']
let approvalTimer: ReturnType<typeof setInterval> | undefined
let livePollTimer: ReturnType<typeof setInterval> | undefined

/** Records selection prices into an in-session tick tape and marks ▲ (shortened) / ▼ (drifted) deltas. */
function recordTicks(markets: Any[], diffAgainstPrev: boolean) {
  const now = new Date().toISOString()
  for (const m of markets ?? []) {
    for (const s of m.selections ?? []) {
      const k = s.id ?? s.name
      const d = decOf(s.price)
      if (!k || d <= 1) continue
      const prev = ui.livePrevDec[k]
      if (diffAgainstPrev && prev && Math.abs(d - prev) > 1e-4) ui.liveDeltas[k] = d < prev ? 'up' : 'dn'
      ui.livePrevDec[k] = d
      const arr = ui.liveTicks[k] ?? []
      if (!arr.length || Math.abs(decOf(arr[arr.length - 1].price) - d) > 1e-4 || diffAgainstPrev) {
        arr.push({ at: now, price: s.price })
        if (arr.length > 40) arr.shift()
        ui.liveTicks[k] = arr
      }
    }
  }
}

function stopLivePolling() {
  clearInterval(livePollTimer)
  livePollTimer = undefined
  ui.livePoll = false
}

async function refreshEventOnce(silent = false): Promise<boolean> {
  const eventId = currentView.data?.event?.id
  if (!eventId || window.parent === window) return false
  const gen = priceGen
  try {
    const r = await callTool('get_event_markets', { eventId })
    // Prices withdrawn, or another event opened, while this was on its way: it is out of date.
    if (gen !== priceGen || currentView.data?.event?.id !== eventId) return false
    if (!oddsFormatPinned && r._meta?.[FORMAT_KEY]) oddsFormat = r._meta[FORMAT_KEY] as OddsFmt
    if (!r.isError && r.structuredContent?.event) {
      if (r.structuredContent.pricesWithheld) forgetPrices()
      recordTicks(r.structuredContent.markets ?? [], true)
      ui.liveTickCount++
      currentView = { kind: 'event', data: r.structuredContent, isError: false, meta: r._meta, result: r }
      if (!silent) flashToast('Live odds refreshed')
      else paint()
      return true
    }
  } catch {
    if (!silent) flashToast('Could not refresh odds')
  }
  return false
}

function startLivePolling() {
  if (window.parent === window || !currentView.data?.event?.id) return
  stopLivePolling()
  ui.livePoll = true
  let polls = 0
  paint()
  livePollTimer = setInterval(async () => {
    if (++polls > 20 || currentView.kind !== 'event') {
      stopLivePolling()
      paint()
      return
    }
    await refreshEventOnce(true)
  }, 15_000)
}

onTeardown(() => {
  clearInterval(approvalTimer)
  stopLivePolling()
})
function watchApproval(quoteId: string) {
  if (window.parent === window) return
  clearInterval(approvalTimer)
  let checks = 0
  approvalTimer = setInterval(async () => {
    if (++checks > 36) {
      clearInterval(approvalTimer)
      root.innerHTML = header('Bet') + `<p class="notice">This card has stopped checking this bet. Ask for the bet's status to see whether it was placed.</p>`
      return
    }
    try {
      const r = await callTool('get_bet_status', { quoteId })
      if (r.isError) {
        clearInterval(approvalTimer)
        root.innerHTML = header('Bet') + `<p class="notice">This card can't check this bet any more. Ask for the bet's status to see whether it was placed.</p>`
        return
      }
      const s = (r.structuredContent ?? {}) as Any
      if (!s.status || s.status === 'pending_approval') return
      if (STILL_OPEN.includes(s.status)) {
        if (!oddsFormatPinned && r._meta?.[FORMAT_KEY]) oddsFormat = r._meta[FORMAT_KEY] as OddsFmt
        currentView = { kind: 'receipt', data: s, isError: false, meta: r._meta, result: r }
        paint()
        return
      }
      clearInterval(approvalTimer)
      render(s, false, r._meta, r)
    } catch {
      // Retry on next tick.
    }
  }, 5000)
}

function flashToast(msg: string) {
  ui.toast = msg
  paint()
  setTimeout(() => {
    if (ui.toast === msg) {
      ui.toast = ''
      paint()
    }
  }, 2400)
}

// Bumped whenever the card forgets its prices, so a ladder still loading from before is dropped.
let priceGen = 0
// The latest ladder request for each event and type, so an older answer arriving last is dropped.
let altSeq = 0
// The latest event opened from a slate, so an earlier tap answered last doesn't replace it.
let eventOpenSeq = 0
const altLatest: Record<string, number> = {}

/** Forgets every price the card holds from earlier results: a result with prices withheld must not show them. */
function forgetPrices() {
  priceGen++
  cancelModelContext()
  slateSnapshot = null
  ui.altCache = {}
  ui.moveCache = {}
  ui.livePrevDec = {}
  ui.liveDeltas = {}
  ui.liveTicks = {}
}

/**
 * Tells the model which ladder is on screen. Names the main line and says the ladder is already
 * shown, so the next turn can answer from it instead of fetching every alternate again into a
 * second card.
 */
function syncAltContext(type: 'spread' | 'total', entry?: { markets?: Any[]; omitted?: number }) {
  const ms = entry?.markets
  if (!ms?.length) return
  const main = ms.find((m) => m.isMainLine)
  const mainText = main ? `; main line ${main.line}: ${(main.selections ?? []).map((s: Any) => `${s.name} ${fmtPrice(s.price, oddsFormat)}`).join(' / ')}` : ''
  const omitted = entry?.omitted ? `; ${entry.omitted} lines furthest out not shown` : ''
  updateModelContext(`Customer opened alternate ${type} lines (${ms.length} lines${mainText}${omitted}) in the bet365 card, which already shows those lines.`)
}

async function loadAlts(eventId: string, type: 'spread' | 'total') {
  const key = `${eventId}:${type}`
  const gen = priceGen
  const seq = (altLatest[key] = ++altSeq)
  ui.altCache[key] = { loading: true }
  paint()
  let r: Any | undefined
  try {
    r = await callTool('get_alternate_lines', { eventId, type })
  } catch {
    r = undefined
  }
  // Superseded by a newer request for this ladder, or the card has since forgotten its prices.
  if (gen !== priceGen || altLatest[key] !== seq) return
  const sc = r?.structuredContent
  // Withheld now: nothing priced from before may stay on the card, the other ladder and the view included.
  if (r && !r.isError && sc?.pricesWithheld) return void (applyWithheld(sc.pricesWithheld), paint())
  const entry: (typeof ui.altCache)[string] = !r
    ? { error: `Could not load alternate ${type} lines.` }
    : r.isError || !sc?.markets
      ? { error: r?._meta?.[ERROR_KEY]?.message || errorText(r) || `No alternate ${type} lines available.` }
      : !sc.markets.length
        ? { error: `No alternate ${type} lines available.` }
        : { markets: sc.markets, omitted: sc.alternatesOmitted }
  ui.altCache[key] = entry
  // Only the ladder actually on screen is announced.
  if (activeEventId() === eventId && ui.eventTab === 'alts' && ui.altType === type) syncAltContext(type, entry)
  paint()
}

async function loadMove(selectionId: string) {
  ui.moveSelId = selectionId
  ui.moveCache[selectionId] = { loading: true }
  paint()
  const gen = priceGen
  let r: Any | undefined
  try {
    r = await callTool('get_price_history', { selectionId })
  } catch {
    r = undefined
  }
  // Prices withdrawn while this was on its way: drop it.
  if (gen !== priceGen) return
  if (r && !r.isError && r.structuredContent?.pricesWithheld) return void (applyWithheld(r.structuredContent.pricesWithheld), paint())
  ui.moveCache[selectionId] = !r
    ? { error: 'Price history could not be loaded.' }
    : r.isError
      ? { error: r?._meta?.[ERROR_KEY]?.message || errorText(r) || 'Price history is not available from this odds feed.' }
      : { points: r.structuredContent?.points ?? [], summary: r.structuredContent?.summary }
  paint()
}

/**
 * A ladder or price history came back with prices withheld: forget every price, and take them off
 * the view too (the event's markets, the sports card's lines), so no tab can still show them.
 */
function applyWithheld(withheld: Any) {
  forgetPrices()
  const { kind: k, data, meta } = currentView
  const strippedMeta = meta?.[CARD_KEY] ? Object.fromEntries(Object.entries(meta).filter(([key]) => key !== CARD_KEY)) : meta
  const strippedEvents = k === 'events' && Array.isArray(data?.events) ? { events: data.events.map((e: Any) => ({ ...e, headline: [] })) } : {}
  currentView = { ...currentView, data: data && { ...data, pricesWithheld: withheld, ...(k === 'event' ? { markets: [] } : {}), ...strippedEvents }, meta: strippedMeta }
}

/** Opens the Alt Lines tab, by a tap or by the assistant: loads the ladder, or re-announces one already loaded. */
function openAlts() {
  // Prices withheld: the tab says so, and nothing is fetched or announced.
  if (currentView.data?.pricesWithheld) return paint()
  const evId = activeEventId()
  if (evId && !ui.altCache[`${evId}:${ui.altType}`] && window.parent !== window) return void loadAlts(evId, ui.altType)
  if (evId) syncAltContext(ui.altType, ui.altCache[`${evId}:${ui.altType}`])
  paint()
}

const activeEventId = (): string | undefined => currentView.data?.event?.id ?? currentView.data?.fixture?.eventId
const activeEventMarkets = (): Any[] => {
  if (currentView.kind === 'event') return currentView.data?.markets ?? []
  if (currentView.kind === 'sports') {
    const id = currentView.data?.fixture?.eventId
    return (id ? currentView.meta?.[CARD_KEY]?.markets?.[id] : undefined) ?? []
  }
  return []
}
const isEventInteractive = () => currentView.kind === 'event' || (currentView.kind === 'sports' && !!currentView.data?.fixture && !!currentView.meta?.[CARD_KEY])
const hasPriceHistory = () => currentView.meta?.['com.bet365/priceHistory'] !== false

const showFailure = (r?: Any) => root.insertAdjacentHTML('afterbegin', `<p class="notice">${esc(r?._meta?.[ERROR_KEY]?.message || errorText(r) || 'That event could not be opened.')}</p>`)

root.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement)?.closest?.('[data-open],[data-say],[data-ask],[data-event],[data-tab],[data-fmt],[data-act],[data-sort],[data-filter],[data-sel],[data-period],[data-mode],[data-month]') as HTMLElement | null
  if (!t) return
  const ds = t.dataset
  if (ds.open) return void openLink(ds.open)
  if (ds.ask) return void sendMessage(ds.ask)
  if (ds.say) return void sendMessage(`Add ${ds.say} to a bet slip`)
  if (ds.fmt) {
    oddsFormat = ds.fmt as OddsFmt
    oddsFormatPinned = true
    updateModelContext(`Customer switched bet365 card odds format to ${oddsFormat}.`)
    return paint()
  }
  if (ds.month != null && currentView.kind === 'bets') {
    const idx = Number(ds.month)
    ui.reviewMonthIdx = ui.reviewMonthIdx === idx ? undefined : idx
    return paint()
  }
  if (ds.mode && currentView.kind === 'events') {
    ui.slateMode = ds.mode as 'cards' | 'compare'
    updateModelContext(`Customer switched events slate to ${ui.slateMode} view.`)
    return paint()
  }
  if (ds.sort) {
    if (currentView.kind === 'events') ui.slateSort = ds.sort as typeof ui.slateSort
    else if (currentView.kind === 'bets') ui.reviewSort = ds.sort as typeof ui.reviewSort
    return paint()
  }
  if (ds.filter) {
    if (currentView.kind === 'events') ui.slateFilter = ds.filter
    else if (currentView.kind === 'props') ui.propStat = ds.filter
    else if (currentView.kind === 'bets') {
      if (currentView.data?.review) ui.reviewDim = ds.filter
      else ui.betsFilter = ds.filter as typeof ui.betsFilter
    }
    return paint()
  }
  if (ds.period && currentView.kind === 'bets' && currentView.data?.review) {
    const p = ds.period as '30d' | '90d' | '1y'
    ui.reviewPeriod = p
    ui.reviewLoading = true
    paint()
    const days = p === '30d' ? 30 : p === '90d' ? 90 : 365
    const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)
    void callTool('get_betting_review', { from }).then(
      (r) => {
        ui.reviewLoading = false
        if (!r.isError && r.structuredContent?.review) {
          currentView = { kind: 'bets', data: r.structuredContent, isError: false, meta: r._meta, result: r }
          ui.reviewMonthIdx = undefined
          updateModelContext(`Customer switched Betting Review card to ${p} window (${r.structuredContent.review.bets} bets, net ${r.structuredContent.review.net?.display}).`)
        }
        paint()
      },
      () => {
        ui.reviewLoading = false
        paint()
      },
    )
    return
  }
  if (ds.tab && isEventInteractive()) {
    ui.eventTab = ds.tab as typeof ui.eventTab
    if (ui.eventTab === 'alts') openAlts()
    else if (ui.eventTab === 'move' && window.parent !== window) {
      const firstSel = activeEventMarkets()[0]?.selections?.[0]?.id
      const targetId = ui.moveSelId || firstSel
      if (targetId && hasPriceHistory() && !ui.moveCache[targetId]) void loadMove(targetId)
      else paint()
    } else paint()
    return
  }
  if (ds.act === 'toggle-fs') return void requestDisplayMode(hostState.displayMode === 'fullscreen' ? 'inline' : 'fullscreen')
  if (ds.act === 'toggle-temp') {
    const w = currentView.data?.weather ?? currentView.data?.fixture?.weather
    const cur: 'F' | 'C' = ui.tempUnit ?? (w?.country === 'INTL' ? 'C' : 'F')
    ui.tempUnit = cur === 'F' ? 'C' : 'F'
    return paint()
  }
  if (ds.act === 'back-slate' && slateSnapshot) {
    stopLivePolling()
    currentView = { kind: 'events', ...slateSnapshot }
    slateSnapshot = null
    return paint()
  }
  if (ds.act === 'toggle-poll') {
    if (ui.livePoll) {
      stopLivePolling()
      return paint()
    }
    return startLivePolling()
  }
  if (ds.act === 'refresh-event' && currentView.data?.event?.id) return void refreshEventOnce(false)
  if (ds.act === 'cmp-pick' && ds.sel && isEventInteractive()) {
    const id = ds.sel
    const rest = ui.cmpIds.filter((x) => x !== id)
    ui.cmpIds = [id, ...rest].slice(0, 2)
    updateModelContext(`Customer selected ${id} in the bet365 head-to-head quant comparator.`)
    return paint()
  }
  if (ds.act === 'open-ev' && ds.sel && isEventInteractive()) {
    ui.evSelId = ds.sel
    ui.evProbPct = null
    ui.eventTab = 'ev'
    return paint()
  }
  if (ds.act === 'risk-emp' || ds.act === 'risk-zero') {
    ui.reviewStressZero = ds.act === 'risk-zero'
    return paint()
  }
  if (ds.act === 'alt-spread' || ds.act === 'alt-total') {
    ui.altType = ds.act === 'alt-spread' ? 'spread' : 'total'
    return openAlts()
  }
  if (ds.act === 'load-alts' && activeEventId()) return void loadAlts(activeEventId()!, ui.altType)
  if (ds.act === 'set-prob' && ds.val) {
    ui.evProbPct = Number(ds.val)
    return paint()
  }
  if (ds.act === 'set-kelly' && ds.val) {
    ui.evKellyMult = Number(ds.val)
    return paint()
  }
  if (ds.act === 'set-bankroll' && ds.val) {
    ui.evBankroll = Number(ds.val)
    return paint()
  }
  if (ds.act === 'slip-mult' && ds.val) {
    ui.slipMult = Number(ds.val)
    return paint()
  }
  if (ds.act === 'pick-move' && ds.sel) {
    ui.moveSelId = ds.sel
    if (hasPriceHistory()) return void loadMove(ds.sel)
    return paint()
  }
  if (ds.act === 'check-co' && ds.sel) {
    const betId = ds.sel
    ui.cashOuts[betId] = { loading: true }
    paint()
    void callTool('get_cash_out_offer', { betId }).then(
      (r) => {
        ui.cashOuts[betId] = r.isError ? { error: errorText(r) || 'Cash out unavailable.' } : { offer: r.structuredContent?.offer }
        paint()
      },
      () => {
        ui.cashOuts[betId] = { error: 'Could not check cash out.' }
        paint()
      },
    )
    return
  }
  if (ds.act === 'export-review' && currentView.data?.review) {
    const r = currentView.data.review
    const csv = toCsv(
      ['Dimension', 'Label', 'Bets', 'Won', 'Lost', 'Staked', 'Returned', 'Net', 'ROI %'],
      (r.breakdown ?? []).map((g: Any) => [
        g.by,
        g.label,
        g.bets,
        g.won,
        g.lost,
        g.staked?.display ?? '',
        g.returned?.display ?? '',
        g.net?.display ?? '',
        g.staked?.minor > 0 ? ((g.net.minor / g.staked.minor) * 100).toFixed(1) : '',
      ]),
    )
    void downloadTextFile('bet365-review.csv', 'text/csv', csv).then((res) => flashToast(res === 'downloaded' ? 'Exported bet365-review.csv' : res === 'copied' ? 'Review CSV copied' : 'Export unsupported by host'))
    return
  }
  if (ds.act === 'export-slate' && currentView.data?.events) {
    const csv = toCsv(
      ['Event', 'League', 'Status', 'Kickoff', 'Selection A', 'Odds A', 'Selection B', 'Odds B', 'Implied A %'],
      (currentView.data.events as Any[]).map((ev) => {
        const ml = ev.headline?.find((m: Any) => m.type === 'moneyline' || m.type === 'result_1x2')
        const mq = ml ? analyzeMarket(ml) : null
        const [a, b] = ml?.selections ?? []
        const pa = a && mq ? mq.fairProb[a.id ?? a.name] : 0
        return [ev.name, ev.league?.name, ev.status, ev.kickoff ?? ev.startsAt, a?.name ?? '', a ? fmtPrice(a.price, oddsFormat) : '', b?.name ?? '', b ? fmtPrice(b.price, oddsFormat) : '', pa ? (pa * 100).toFixed(1) : '']
      }),
    )
    void downloadTextFile('bet365-slate.csv', 'text/csv', csv).then((res) => flashToast(res === 'downloaded' ? 'Exported bet365-slate.csv' : res === 'copied' ? 'Slate CSV copied' : 'Export unsupported by host'))
    return
  }
  if (ds.sel && isEventInteractive()) {
    ui.evSelId = ds.sel
    ui.evProbPct = null
    return paint()
  }
  if (ds.event && (currentView.kind === 'events' || currentView.kind === 'sports')) {
    const prev = { data: currentView.data, meta: currentView.meta, result: currentView.result }
    const gen = priceGen
    const seq = ++eventOpenSeq
    void callTool('get_event_markets', { eventId: ds.event }).then(
      (r) => {
        // Prices withdrawn while this was on its way, or another event opened since: it is out of date.
        if (gen !== priceGen || seq !== eventOpenSeq) return
        if (!oddsFormatPinned && r._meta?.[FORMAT_KEY]) oddsFormat = r._meta[FORMAT_KEY] as OddsFmt
        if (r.isError || !r.structuredContent?.event) return showFailure(r)
        if (r.structuredContent.pricesWithheld) forgetPrices()
        else if (currentView.kind === 'events') slateSnapshot = prev
        ui.eventTab = 'markets'
        ui.evSelId = ''
        ui.evProbPct = null
        currentView = { kind: 'event', data: r.structuredContent, isError: false, meta: r._meta, result: r }
        paint()
      },
      () => {
        if (gen === priceGen && seq === eventOpenSeq) showFailure()
      },
    )
  }
})

root.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.dataset?.input === 'ev-prob') {
    ui.evProbPct = Number(el.value)
    paint()
    const evName = currentView.data?.event?.name ?? currentView.data?.fixture?.name ?? ''
    updateModelContext(`Customer is simulating EV/Kelly on ${evName} with win probability ${ui.evProbPct}%.`)
  }
})

onHostChange(() => {
  if (currentView.data !== undefined) paint()
})

// ── Bidirectional View-Registered App Tools (Host -> View `tools/list` & `tools/call`) ──────────
// Lets Claude and MCP Apps v2.1 hosts steer the ALREADY-OPEN quant workbench in place instead of
// mounting duplicate cards. All view tools are read-only UI/analytics mutations; none place bets.
function findEventSelections(): { sel: Any; mkt: Any; mq: ReturnType<typeof analyzeMarket> }[] {
  return collectEventSelections(activeEventMarkets())
}

function matchSel(sels: ReturnType<typeof findEventSelections>, query?: string) {
  if (!query) return sels[0]
  const q = query.toLowerCase()
  return (
    sels.find((x) => String(x.sel.id).toLowerCase() === q) ??
    sels.find((x) => String(x.sel.name).toLowerCase().includes(q) || String(x.sel.label).toLowerCase().includes(q)) ??
    sels[0]
  )
}

const VIEW_READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

registerViewTool(
  {
    name: 'set_card_view',
    title: 'Update open bet365 card view',
    description: 'Steers the open bet365 card in place: switch tab, odds format, slate mode/sort/filter, or fullscreen.',
    inputSchema: {
      type: 'object',
      properties: {
        oddsFormat: { type: 'string', enum: ['american', 'decimal', 'fractional'] },
        tab: { type: 'string', enum: ['markets', 'compare', 'alts', 'ev', 'move'] },
        mode: { type: 'string', enum: ['cards', 'compare'], description: 'Events slate layout' },
        sort: { type: 'string', enum: ['time', 'closest', 'dog', 'total', 'net', 'roi', 'bets'] },
        filter: { type: 'string' },
        displayMode: { type: 'string', enum: ['inline', 'fullscreen'] },
      },
    },
    annotations: VIEW_READ,
  },
  async (args) => {
    if (args.oddsFormat) {
      oddsFormat = args.oddsFormat as OddsFmt
      oddsFormatPinned = true
    }
    if (args.tab && isEventInteractive()) ui.eventTab = args.tab
    if (args.mode && currentView.kind === 'events') ui.slateMode = args.mode
    if (args.sort) {
      if (currentView.kind === 'events') ui.slateSort = args.sort
      else if (currentView.kind === 'bets') ui.reviewSort = args.sort
    }
    if (args.filter) {
      if (currentView.kind === 'events') ui.slateFilter = args.filter
      else if (currentView.kind === 'props') ui.propStat = args.filter
      else if (currentView.kind === 'bets' && currentView.data?.review) ui.reviewDim = args.filter
      else if (currentView.kind === 'bets') ui.betsFilter = args.filter
    }
    if (args.displayMode) await requestDisplayMode(args.displayMode)
    // The assistant opening Alt Lines works as a tap does: load the ladder or re-announce it.
    if (args.tab === 'alts' && isEventInteractive()) openAlts()
    else paint()
    return { content: [{ type: 'text', text: `Updated open ${currentView.kind} card (format=${oddsFormat}, tab=${ui.eventTab}, mode=${ui.slateMode}).` }] }
  },
)

registerViewTool(
  {
    name: 'simulate_ev_kelly',
    title: 'Run EV and Kelly simulation in open card',
    description: 'Opens the EV & Kelly Lab on a selection in the active event card and computes EV %, edge bps, fractional Kelly stake, and Bet Beta.',
    inputSchema: {
      type: 'object',
      properties: {
        selection: { type: 'string', description: 'Selection id or team/outcome name' },
        fairProbPct: { type: 'number', minimum: 3, maximum: 97, description: 'Estimated true win probability (percent)' },
        kellyFraction: { type: 'number', enum: [0.25, 0.5, 1] },
        bankroll: { type: 'number', minimum: 10 },
      },
    },
    annotations: VIEW_READ,
  },
  (args) => {
    const sels = findEventSelections()
    const hit = matchSel(sels, args.selection)
    if (!hit) return { isError: true, content: [{ type: 'text', text: 'No priced event selections loaded in this card.' }] }
    const dec = decOf(hit.sel.price)
    const fairP = hit.mq.fairProb[hit.sel.id ?? hit.sel.name] ?? impliedProb(dec)
    ui.eventTab = 'ev'
    ui.evSelId = hit.sel.id
    if (args.fairProbPct != null) ui.evProbPct = Number(args.fairProbPct)
    else ui.evProbPct = Math.round(fairP * 1000) / 10
    if (args.kellyFraction != null) ui.evKellyMult = Number(args.kellyFraction)
    if (args.bankroll != null) ui.evBankroll = Number(args.bankroll)
    paint()
    const userP = (ui.evProbPct ?? fairP * 100) / 100
    const ev = evPct(dec, userP)
    const edgeBps = Math.round((userP - fairP) * 10000)
    const stakePct = kellyFrac(dec, userP) * ui.evKellyMult * 100
    const stakeAmt = (ui.evBankroll * stakePct) / 100
    const beta = betBeta(dec, userP)
    return {
      content: [
        {
          type: 'text',
          text: `${hit.sel.name} @ ${fmtPrice(hit.sel.price, oddsFormat)} (implied ${(fairP * 100).toFixed(1)}%, BE ${(impliedProb(dec) * 100).toFixed(1)}%): at ${(userP * 100).toFixed(1)}% win prob -> EV ${ev >= 0 ? '+' : ''}${ev.toFixed(1)}% (${edgeBps >= 0 ? '+' : ''}${edgeBps} bps), ${ui.evKellyMult}× Kelly = $${stakeAmt.toFixed(2)} (${stakePct.toFixed(2)}% of $${ui.evBankroll}), Bet Beta ${beta.toFixed(2)}×.`,
        },
      ],
    }
  },
)

registerViewTool(
  {
    name: 'compare_selections',
    title: 'Compare two selections head-to-head',
    description: 'Opens the cross-market Risk vs Reward scatter plot and locks two selections into a side-by-side quant comparison.',
    inputSchema: {
      type: 'object',
      properties: {
        selectionA: { type: 'string', description: 'First selection id or name' },
        selectionB: { type: 'string', description: 'Second selection id or name' },
      },
    },
    annotations: VIEW_READ,
  },
  (args) => {
    const sels = findEventSelections()
    if (sels.length < 2) return { isError: true, content: [{ type: 'text', text: 'Need at least two priced selections in the active event card.' }] }
    const a = matchSel(sels, args.selectionA)
    const b = args.selectionB ? matchSel(sels.filter((x) => x.sel.id !== a.sel.id), args.selectionB) : sels.find((x) => x.sel.id !== a.sel.id)!
    ui.eventTab = 'compare'
    ui.cmpIds = [a.sel.id, b.sel.id]
    paint()
    const line = (x: typeof a) => {
      const d = decOf(x.sel.price)
      const fp = x.mq.fairProb[x.sel.id ?? x.sel.name] ?? impliedProb(d)
      return `${x.sel.name} (${fmtPrice(x.sel.price, oddsFormat)}, implied ${(fp * 100).toFixed(1)}%, β ${betBeta(d, fp).toFixed(2)}×)`
    }
    return { content: [{ type: 'text', text: `Comparing ${line(a)} vs ${line(b)}.` }] }
  },
)

registerViewTool(
  {
    name: 'inspect_portfolio_dimension',
    title: 'Inspect betting review dimension or risk cone',
    description: 'Switches the open Betting Review card to a breakdown dimension (or 100-bet variance cone), sorts rows, or selects a month on the equity curve.',
    inputSchema: {
      type: 'object',
      properties: {
        dimension: { type: 'string', enum: ['core', 'risk', 'sport', 'market', 'bet_type', 'odds', 'stake', 'month', 'timing'] },
        sort: { type: 'string', enum: ['net', 'roi', 'bets'] },
        monthIndex: { type: 'integer', minimum: 0 },
        stressZero: { type: 'boolean', description: 'When dimension is risk, run 0% break-even stress test instead of empirical ROI' },
      },
    },
    annotations: VIEW_READ,
  },
  (args) => {
    const r = currentView.data?.review
    if (!r) return { isError: true, content: [{ type: 'text', text: 'No betting review loaded in this card.' }] }
    if (args.dimension) ui.reviewDim = args.dimension
    if (args.sort) ui.reviewSort = args.sort
    if (typeof args.monthIndex === 'number') ui.reviewMonthIdx = args.monthIndex
    if (typeof args.stressZero === 'boolean') ui.reviewStressZero = args.stressZero
    paint()
    const pq = analyzePortfolio(r)
    const unitMinor = r.averageStake?.minor ?? Math.max(100, Math.round((r.staked?.minor ?? 1000) / Math.max(1, r.bets)))
    const cone = varianceCone(pq.beta, unitMinor, pq.roiPct, 100, ui.reviewStressZero)
    return {
      content: [
        {
          type: 'text',
          text: `Review view=${ui.reviewDim}: Portfolio β=${pq.beta.toFixed(2)}× (${pq.betaLabel}), Sharpe=${pq.sharpe != null ? pq.sharpe.toFixed(2) : 'n/a'}, Z=${pq.zScore != null ? `${pq.zScore.toFixed(2)}σ` : 'n/a'}, 100-bet P(profit)=${cone.probProfitPct.toFixed(1)}%, P(10u DD)=${cone.probDd10uPct.toFixed(1)}%.`,
        },
      ],
    }
  },
)

registerViewTool(
  {
    name: 'toggle_live_polling',
    title: 'Toggle live 15s odds polling',
    description: 'Starts or stops live 15-second odds polling inside the open event card, recording price movement ticks.',
    inputSchema: { type: 'object', properties: { enabled: { type: 'boolean' } }, required: ['enabled'] },
    annotations: VIEW_READ,
  },
  (args) => {
    if (currentView.kind !== 'event' || !currentView.data?.event?.id) return { isError: true, content: [{ type: 'text', text: 'Live polling requires an open event card.' }] }
    if (args.enabled) startLivePolling()
    else {
      stopLivePolling()
      paint()
    }
    return { content: [{ type: 'text', text: `Live 15s polling ${args.enabled ? 'enabled' : 'stopped'} for ${currentView.data.event.name}.` }] }
  },
)

// Streaming partial tool arguments preview (fires while the model streams tool input JSON before tool-result arrives).
function showStreaming(params?: Any) {
  if (currentView.data !== undefined) return
  const a = (params?.arguments ?? {}) as Any
  const target = a.teamName || a.playerName || a.leagueName || a.team || a.player || a.query || a.sport || ''
  if (!target) return
  ui.streamingHint = String(target)
  const msg = `Loading ${esc(ui.streamingHint)}…`
  root.innerHTML = kind === 'sports' ? `<p class="sub">${msg}</p>` : header('bet365', msg)
}
on('ui/notifications/tool-input-partial', showStreaming)
on('ui/notifications/tool-input', showStreaming)

// Register `tool-result` before calling `connect()` so the host's first notification is never missed.
on('ui/notifications/tool-result', (r: Any) => render(r?.structuredContent, r?.isError, r?._meta, r))
root.innerHTML = kind === 'sports' ? '<p class="sub">Loading…</p>' : header('bet365', 'Loading…')
if (window.parent !== window) void connect({ name: 'bet365', version: '0.3.0' }).catch(() => {})

;(window as unknown as { bet365Render?: typeof render }).bet365Render = (data, isError, meta, result) =>
  meta === undefined && data && typeof data === 'object' && 'structuredContent' in data ? render(data.structuredContent, isError, data._meta, data) : render(data, isError, meta, result)
