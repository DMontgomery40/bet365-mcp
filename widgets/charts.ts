// Pure inline SVG data visualizations for bet365 MCP Apps cards.
// Zero external dependencies, CSP-clean (no remote URLs), adapts automatically to light/dark CSS vars.
import { type Any, type OddsFmt, type VarianceCone, decOf, evPct, fmtMinor, fmtPrice, impliedProb, kellyFrac } from './quant'

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Compact horizontal implied-probability split meter for 2-way or 3-way markets. */
export function probSplitBar(selections: Any[], fairProb: Record<string, number>, compact = false): string {
  const items = selections.filter((s) => (fairProb[s.id ?? s.name] ?? 0) > 0)
  if (items.length < 2 || items.length > 3) return ''
  const cls = items.length === 2 ? ['seg-a', 'seg-b'] : ['seg-a', 'seg-mid', 'seg-b']
  const segs = items
    .map((s, i) => {
      const pct = Math.max(4, Math.round((fairProb[s.id ?? s.name] ?? 0) * 1000) / 10)
      return `<i class="seg ${cls[i]}" style="width:${pct}%"></i>`
    })
    .join('')
  if (compact) return `<div class="prob-bar compact" aria-hidden="true">${segs}</div>`
  const labels = items
    .map((s) => `<span>${esc(s.name)} <b>${Math.round((fairProb[s.id ?? s.name] ?? 0) * 100)}%</b></span>`)
    .join('')
  return `<div class="prob-wrap"><div class="prob-bar" aria-hidden="true">${segs}</div><div class="prob-lbls">${labels}</div></div>`
}

/** Interactive SVG cumulative P&L equity & drawdown curve across monthly review buckets. */
export function equityCurveSvg(
  equity: { label: string; netMinor: number; cumMinor: number; roiPct: number; bets: number; ddMinor: number }[],
  sampleDisplay: string,
  activeIdx?: number,
): string {
  if (equity.length < 2) return ''
  const W = 540
  const H = 138
  const padL = 52
  const padR = 14
  const padT = 14
  const padB = 24
  const vals = [0, ...equity.map((e) => e.cumMinor)]
  const minV = Math.min(...vals)
  const maxV = Math.max(...vals)
  const span = Math.max(100, maxV - minV)
  const lo = minV - span * 0.1
  const hi = maxV + span * 0.1
  const xOf = (i: number) => padL + (i / (equity.length - 1)) * (W - padL - padR)
  const yOf = (v: number) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB)
  const yZero = yOf(0)

  const pts = equity.map((e, i) => ({ x: xOf(i), y: yOf(e.cumMinor), ...e, i }))
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const areaD = `${lineD} L${pts.at(-1)!.x.toFixed(1)},${yZero.toFixed(1)} L${pts[0].x.toFixed(1)},${yZero.toFixed(1)} Z`
  const positive = (pts.at(-1)?.cumMinor ?? 0) >= 0
  const strokeCls = positive ? 'svg-pos' : 'svg-neg'

  const dots = pts
    .map(
      (p) =>
        `<g class="pt${activeIdx === p.i ? ' active' : ''}" data-month="${p.i}" role="button" tabindex="0"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${activeIdx === p.i ? 5.5 : 3.8}" class="dot ${p.cumMinor >= 0 ? 'svg-pos' : 'svg-neg'}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="12" fill="transparent"/></g>`,
    )
    .join('')

  const xLabels = pts
    .filter((_, i) => equity.length <= 6 || i === 0 || i === equity.length - 1 || i % Math.ceil(equity.length / 5) === 0)
    .map((p) => `<text x="${p.x.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="svg-lbl">${esc(p.label.replace(/\s+\d{4}$/, ''))}</text>`)
    .join('')

  const sel = activeIdx != null && equity[activeIdx] ? equity[activeIdx] : equity.at(-1)!
  const signed = (v: number) => `${v > 0 ? '+' : ''}${fmtMinor(v, sampleDisplay)}`
  const cap = `<div class="chart-cap"><span><b>${esc(sel.label)}</b> · ${sel.bets} bets · Month ${signed(sel.netMinor)} (${sel.roiPct >= 0 ? '+' : ''}${sel.roiPct.toFixed(1)}% ROI)</span><span>Cum <b>${signed(sel.cumMinor)}</b>${sel.ddMinor > 0 ? ` · DD -${fmtMinor(sel.ddMinor, sampleDisplay)}` : ''}</span></div>`

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="Cumulative P&L equity curve">` +
    `<line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" class="svg-zero"/>` +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">${esc(fmtMinor(maxV, sampleDisplay))}</text>` +
    (minV < -100 && maxV > 100 ? `<text x="${padL - 6}" y="${yZero + 3}" text-anchor="end" class="svg-lbl">0</text>` : '') +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">${esc(fmtMinor(minV, sampleDisplay))}</text>` +
    `<path d="${areaD}" class="svg-area ${strokeCls}"/>` +
    `<path d="${lineD}" fill="none" class="svg-line ${strokeCls}"/>` +
    dots +
    xLabels +
    `</svg>${cap}</div>`
  )
}

/** SVG EV % & Kelly stake sensitivity curve across a range of estimated fair win probabilities. */
export function evKellyCurveSvg(decimal: number, fairProb: number, userProb: number, kellyMult: number): string {
  if (decimal <= 1) return ''
  const W = 540
  const H = 122
  const padL = 44
  const padR = 14
  const padT = 14
  const padB = 22
  const be = impliedProb(decimal)
  const loP = Math.max(0.02, Math.min(fairProb, userProb, be) - 0.12)
  const hiP = Math.min(0.98, Math.max(fairProb, userProb, be) + 0.12)
  const steps = 28
  const pts: { p: number; ev: number; k: number }[] = []
  for (let i = 0; i <= steps; i++) {
    const p = loP + (i / steps) * (hiP - loP)
    pts.push({ p, ev: evPct(decimal, p), k: kellyFrac(decimal, p) * kellyMult * 100 })
  }
  const evs = pts.map((x) => x.ev)
  const minEv = Math.min(-5, ...evs)
  const maxEv = Math.max(5, ...evs)
  const xOf = (p: number) => padL + ((p - loP) / Math.max(0.01, hiP - loP)) * (W - padL - padR)
  const yOf = (ev: number) => padT + ((maxEv - ev) / Math.max(1, maxEv - minEv)) * (H - padT - padB)
  const y0 = yOf(0)
  const xBe = xOf(be)
  const xUser = xOf(userProb)
  const yUser = yOf(evPct(decimal, userProb))
  const curEv = evPct(decimal, userProb)

  const lineD = pts.map((q, i) => `${i === 0 ? 'M' : 'L'}${xOf(q.p).toFixed(1)},${yOf(q.ev).toFixed(1)}`).join(' ')
  const posPts = pts.filter((q) => q.ev >= 0)
  const posArea = posPts.length
    ? `M${xOf(Math.max(loP, be)).toFixed(1)},${y0.toFixed(1)} ` +
      posPts.map((q) => `L${xOf(q.p).toFixed(1)},${yOf(q.ev).toFixed(1)}`).join(' ') +
      ` L${xOf(posPts.at(-1)!.p).toFixed(1)},${y0.toFixed(1)} Z`
    : ''

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="Expected value curve by win probability">` +
    `<line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" class="svg-zero"/>` +
    `<line x1="${xBe.toFixed(1)}" y1="${padT}" x2="${xBe.toFixed(1)}" y2="${H - padB}" class="svg-ref"/>` +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">+${Math.round(maxEv)}%</text>` +
    `<text x="${padL - 6}" y="${y0 + 3}" text-anchor="end" class="svg-lbl">0%</text>` +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">${Math.round(minEv)}%</text>` +
    `<text x="${xBe.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="svg-lbl">BE ${(be * 100).toFixed(1)}%</text>` +
    `<text x="${padL}" y="${H - 6}" text-anchor="start" class="svg-lbl">${Math.round(loP * 100)}%</text>` +
    `<text x="${W - padR}" y="${H - 6}" text-anchor="end" class="svg-lbl">${Math.round(hiP * 100)}%</text>` +
    (posArea ? `<path d="${posArea}" class="svg-area svg-pos"/>` : '') +
    `<path d="${lineD}" fill="none" class="svg-line ${curEv >= 0 ? 'svg-pos' : 'svg-neg'}"/>` +
    `<line x1="${xUser.toFixed(1)}" y1="${padT}" x2="${xUser.toFixed(1)}" y2="${H - padB}" class="svg-cursor"/>` +
    `<circle cx="${xUser.toFixed(1)}" cy="${yUser.toFixed(1)}" r="5" class="dot ${curEv >= 0 ? 'svg-pos' : 'svg-neg'}"/>` +
    `</svg>` +
    `<div class="chart-cap"><span>Break-even <b>${(be * 100).toFixed(1)}%</b> · No-vig fair <b>${(fairProb * 100).toFixed(1)}%</b></span><span>At ${(userProb * 100).toFixed(1)}%: <b class="${curEv >= 0 ? 'pos' : 'neg'}">${curEv >= 0 ? '+' : ''}${curEv.toFixed(1)}% EV</b></span></div>` +
    `</div>`
  )
}

/** SVG Line Movement / Steam Chart for get_price_history points. */
export function lineMoveSvg(points: Any[], format: OddsFmt): string {
  const valid = (points ?? []).filter((pt) => decOf(pt.price) > 1)
  if (valid.length < 2) return ''
  const W = 540
  const H = 130
  const padL = 50
  const padR = 14
  const padT = 14
  const padB = 24
  const probs = valid.map((pt) => impliedProb(decOf(pt.price)) * 100)
  const minP = Math.min(...probs)
  const maxP = Math.max(...probs)
  const pad = Math.max(1.5, (maxP - minP) * 0.25)
  const lo = Math.max(0, minP - pad)
  const hi = Math.min(100, maxP + pad)
  const xOf = (i: number) => padL + (i / (valid.length - 1)) * (W - padL - padR)
  const yOf = (p: number) => padT + ((hi - p) / Math.max(1, hi - lo)) * (H - padT - padB)

  const coords = valid.map((pt, i) => ({ x: xOf(i), y: yOf(probs[i]), p: probs[i], pt }))
  const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
  const areaD = `${lineD} L${coords.at(-1)!.x.toFixed(1)},${H - padB} L${coords[0].x.toFixed(1)},${H - padB} Z`
  const deltaProb = probs.at(-1)! - probs[0]
  const cls = deltaProb >= 0 ? 'svg-pos' : 'svg-neg'

  const first = valid[0]
  const last = valid.at(-1)!
  const ts = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '')

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="Odds implied probability movement chart">` +
    `<line x1="${padL}" y1="${yOf(probs[0]).toFixed(1)}" x2="${W - padR}" y2="${yOf(probs[0]).toFixed(1)}" class="svg-ref"/>` +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">${hi.toFixed(0)}%</text>` +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">${lo.toFixed(0)}%</text>` +
    `<text x="${padL}" y="${H - 6}" text-anchor="start" class="svg-lbl">${esc(ts(first.at))}</text>` +
    `<text x="${W - padR}" y="${H - 6}" text-anchor="end" class="svg-lbl">${esc(ts(last.at))}</text>` +
    `<path d="${areaD}" class="svg-area ${cls}"/>` +
    `<path d="${lineD}" fill="none" class="svg-line ${cls}"/>` +
    coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.4" class="dot ${cls}"/>`).join('') +
    `</svg>` +
    `<div class="chart-cap"><span>Open <b>${esc(fmtPrice(first.price, format))}</b> (${probs[0].toFixed(1)}%) &rarr; Now <b>${esc(fmtPrice(last.price, format))}</b> (${probs.at(-1)!.toFixed(1)}%)</span><span class="${deltaProb >= 0 ? 'pos' : 'neg'}"><b>${deltaProb >= 0 ? '+' : ''}${deltaProb.toFixed(1)} pts</b> (${valid.length} ticks)</span></div>` +
    `</div>`
  )
}

/** SVG Alternate Line or Milestone Threshold Probability Curve (spreads, totals, or player props). */
export function lineLadderSvg(
  points: { line: number; label: string; probPct: number; priceText: string; isMain?: boolean }[],
  title: string,
): string {
  if (points.length < 2) return ''
  const sorted = [...points].sort((a, b) => a.line - b.line)
  const W = 540
  const H = 126
  const padL = 40
  const padR = 16
  const padT = 14
  const padB = 24
  const minX = sorted[0].line
  const maxX = sorted.at(-1)!.line
  const spanX = Math.max(0.5, maxX - minX)
  const xOf = (v: number) => padL + ((v - minX) / spanX) * (W - padL - padR)
  const yOf = (p: number) => padT + ((100 - Math.min(98, Math.max(2, p))) / 96) * (H - padT - padB)

  const lineD = sorted.map((q, i) => `${i === 0 ? 'M' : 'L'}${xOf(q.line).toFixed(1)},${yOf(q.probPct).toFixed(1)}`).join(' ')
  const areaD = `${lineD} L${xOf(sorted.at(-1)!.line).toFixed(1)},${H - padB} L${xOf(sorted[0].line).toFixed(1)},${H - padB} Z`
  const main = sorted.find((q) => q.isMain)
  const labels = sorted
    .filter((_, i) => sorted.length <= 7 || i === 0 || i === sorted.length - 1 || i % Math.ceil(sorted.length / 6) === 0)
    .map((q) => `<text x="${xOf(q.line).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="svg-lbl">${esc(q.label)}</text>`)
    .join('')

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="${esc(title)}">` +
    `<line x1="${padL}" y1="${yOf(50).toFixed(1)}" x2="${W - padR}" y2="${yOf(50).toFixed(1)}" class="svg-zero"/>` +
    (main ? `<line x1="${xOf(main.line).toFixed(1)}" y1="${padT}" x2="${xOf(main.line).toFixed(1)}" y2="${H - padB}" class="svg-ref"/>` : '') +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">100%</text>` +
    `<text x="${padL - 6}" y="${yOf(50) + 3}" text-anchor="end" class="svg-lbl">50%</text>` +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">0%</text>` +
    `<path d="${areaD}" class="svg-area svg-pos"/>` +
    `<path d="${lineD}" fill="none" class="svg-line svg-pos"/>` +
    sorted.map((q) => `<circle cx="${xOf(q.line).toFixed(1)}" cy="${yOf(q.probPct).toFixed(1)}" r="${q.isMain ? 5 : 3.5}" class="dot ${q.isMain ? 'svg-gold' : 'svg-pos'}"/>`).join('') +
    labels +
    `</svg>` +
    `<div class="chart-cap"><span>${esc(title)}</span><span>${sorted.length} lines · 50% dashed baseline</span></div>` +
    `</div>`
  )
}

/** SVG Parlay Leg Probability Compounding Waterfall. */
export function parlayWaterfallSvg(legs: Any[]): string {
  const valid = (legs ?? []).filter((l) => decOf(l.price) > 1)
  if (valid.length < 2) return ''
  let running = 1
  const steps = valid.map((l, i) => {
    const p = impliedProb(decOf(l.price))
    running *= p
    return { idx: i + 1, name: String(l.label ?? `Leg ${i + 1}`), legProb: p * 100, cumProb: running * 100 }
  })
  return (
    `<div class="wf-box">` +
    `<div class="wf-head"><span>Leg compounding probability</span><b>${steps.at(-1)!.cumProb.toFixed(1)}% combined</b></div>` +
    steps
      .map(
        (s) =>
          `<div class="wf-row"><span class="wf-lbl">${s.idx}. ${esc(s.name)}</span><div class="wf-track"><i class="wf-fill" style="width:${Math.max(3, Math.round(s.cumProb))}%"></i></div><span class="wf-val">${s.cumProb.toFixed(1)}%</span></div>`,
      )
      .join('') +
    `</div>`
  )
}

/**
 * SVG Cross-Market Risk vs Reward Scatter Plot: X = No-Vig Fair Win Probability (%),
 * Y = Single-Bet Volatility Beta (β). Highlights selected comparison points.
 */
export function riskRewardScatterSvg(
  items: { id: string; name: string; probPct: number; beta: number; priceText: string; vigPct: number; picked?: boolean }[],
): string {
  if (items.length < 2) return ''
  const W = 540
  const H = 160
  const padL = 44
  const padR = 18
  const padT = 16
  const padB = 26
  const maxBeta = Math.max(2.2, ...items.map((x) => x.beta * 1.12))
  const minX = Math.max(0, Math.min(...items.map((x) => x.probPct)) - 6)
  const maxX = Math.min(100, Math.max(...items.map((x) => x.probPct)) + 6)
  const xOf = (p: number) => padL + ((p - minX) / Math.max(10, maxX - minX)) * (W - padL - padR)
  const yOf = (b: number) => padT + ((maxBeta - b) / Math.max(0.5, maxBeta)) * (H - padT - padB)
  const yBase = yOf(1.0)
  const xMid = xOf(50)

  const dots = items
    .map((it) => {
      const cx = xOf(it.probPct)
      const cy = yOf(it.beta)
      const r = it.picked ? 6.5 : 4.5
      const cls = it.picked ? 'svg-gold' : it.beta > 1.25 ? 'svg-neg' : 'svg-pos'
      const anchor = cx > W - 90 ? 'end' : 'start'
      const lx = anchor === 'end' ? cx - 8 : cx + 8
      return (
        `<g class="pt" data-act="cmp-pick" data-sel="${esc(it.id)}" role="button" tabindex="0">` +
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" class="dot ${cls}"/>` +
        `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="12" fill="transparent"/>` +
        (it.picked ? `<text x="${lx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="${anchor}" class="svg-lbl">${esc(it.name)} ${esc(it.priceText)}</text>` : '') +
        `</g>`
      )
    })
    .join('')

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="Cross-market win probability vs beta scatter plot">` +
    `<line x1="${padL}" y1="${yBase.toFixed(1)}" x2="${W - padR}" y2="${yBase.toFixed(1)}" class="svg-ref"/>` +
    (minX < 50 && maxX > 50 ? `<line x1="${xMid.toFixed(1)}" y1="${padT}" x2="${xMid.toFixed(1)}" y2="${H - padB}" class="svg-zero"/>` : '') +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">${maxBeta.toFixed(1)}×</text>` +
    `<text x="${padL - 6}" y="${yBase + 3}" text-anchor="end" class="svg-lbl">β 1.0</text>` +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">0×</text>` +
    `<text x="${padL}" y="${H - 6}" text-anchor="start" class="svg-lbl">${Math.round(minX)}% dog</text>` +
    (minX < 50 && maxX > 50 ? `<text x="${xMid.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="svg-lbl">50%</text>` : '') +
    `<text x="${W - padR}" y="${H - 6}" text-anchor="end" class="svg-lbl">${Math.round(maxX)}% fav</text>` +
    dots +
    `</svg>` +
    `<div class="chart-cap"><span>Win Prob % vs Payoff Beta (β) &middot; Gold dashed = flat -110 (β 1.0×)</span><span>Tap any dot to compare head-to-head</span></div>` +
    `</div>`
  )
}

/** SVG Portfolio Variance Fan Chart (P10–P90 and P25–P75 outcome cones across next N bets). */
export function varianceConeSvg(cone: VarianceCone, sampleDisplay: string): string {
  const s = cone.steps
  if (s.length < 2) return ''
  const W = 540
  const H = 148
  const padL = 56
  const padR = 14
  const padT = 14
  const padB = 24
  const minV = Math.min(0, ...s.map((x) => x.p10))
  const maxV = Math.max(0, ...s.map((x) => x.p90))
  const span = Math.max(200, maxV - minV)
  const lo = minV - span * 0.08
  const hi = maxV + span * 0.08
  const xOf = (n: number) => padL + (n / Math.max(1, cone.horizon)) * (W - padL - padR)
  const yOf = (v: number) => padT + ((hi - v) / (hi - lo)) * (H - padT - padB)
  const y0 = yOf(0)

  const band = (upper: (x: (typeof s)[0]) => number, lower: (x: (typeof s)[0]) => number) =>
    s.map((x, i) => `${i === 0 ? 'M' : 'L'}${xOf(x.n).toFixed(1)},${yOf(upper(x)).toFixed(1)}`).join(' ') +
    ' ' +
    [...s].reverse().map((x) => `L${xOf(x.n).toFixed(1)},${yOf(lower(x)).toFixed(1)}`).join(' ') +
    ' Z'

  const medD = s.map((x, i) => `${i === 0 ? 'M' : 'L'}${xOf(x.n).toFixed(1)},${yOf(x.p50).toFixed(1)}`).join(' ')
  const last = s[s.length - 1]
  const signed = (v: number) => `${v > 0 ? '+' : ''}${fmtMinor(v, sampleDisplay)}`
  const cls = last.p50 >= 0 ? 'svg-pos' : 'svg-neg'

  return (
    `<div class="chart-box">` +
    `<svg viewBox="0 0 ${W} ${H}" class="q-svg" role="img" aria-label="100-bet portfolio variance cone">` +
    `<line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" class="svg-zero"/>` +
    `<text x="${padL - 6}" y="${padT + 4}" text-anchor="end" class="svg-lbl">${esc(signed(maxV))}</text>` +
    (minV < -100 && maxV > 100 ? `<text x="${padL - 6}" y="${y0 + 3}" text-anchor="end" class="svg-lbl">0</text>` : '') +
    `<text x="${padL - 6}" y="${H - padB}" text-anchor="end" class="svg-lbl">${esc(signed(minV))}</text>` +
    `<text x="${padL}" y="${H - 6}" text-anchor="start" class="svg-lbl">Now</text>` +
    `<text x="${xOf(cone.horizon / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="svg-lbl">+${Math.round(cone.horizon / 2)} bets</text>` +
    `<text x="${W - padR}" y="${H - 6}" text-anchor="end" class="svg-lbl">+${cone.horizon} bets</text>` +
    `<path d="${band((x) => x.p90, (x) => x.p10)}" class="svg-cone-outer"/>` +
    `<path d="${band((x) => x.p75, (x) => x.p25)}" class="svg-cone-inner"/>` +
    `<path d="${medD}" class="svg-line ${cls}"/>` +
    `<circle cx="${xOf(last.n).toFixed(1)}" cy="${yOf(last.p50).toFixed(1)}" r="4" class="dot ${cls}"/>` +
    `</svg>` +
    `<div class="chart-cap"><span>P10 / Median / P90: <b class="neg">${esc(signed(last.p10))}</b> / <b>${esc(signed(last.p50))}</b> / <b class="pos">${esc(signed(last.p90))}</b></span><span>Unit ${esc(fmtMinor(cone.unitMinor, sampleDisplay))} &middot; &sigma;=${cone.sigmaUnits.toFixed(2)}u/bet</span></div>` +
    `</div>`
  )
}
