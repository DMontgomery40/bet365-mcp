// Pure client-side betting quant math bundled into MCP Apps cards:
// implied probability, overround/hold %, multiplicative no-vig fair odds, expected value (EV),
// fractional Kelly sizing, single-bet payoff volatility (beta vs -110 standard), and portfolio
// risk metrics (portfolio beta, Sharpe-style monthly ratio, max drawdown, skill Z-score).

export type Any = Record<string, any>
export type OddsFmt = 'decimal' | 'american' | 'fractional'

/** Standard flat -110 (1.9091) 50/50 single-unit return standard deviation: sqrt(0.25) * 1.9091. */
const BASELINE_SIGMA = 0.954545

export const decOf = (p?: Any): number => {
  const d = Number(p?.decimal)
  return Number.isFinite(d) && d > 1 ? d : 0
}

/** Raw implied probability (0..1) from decimal odds. */
export const impliedProb = (decimal: number): number => (decimal > 1 ? 1 / decimal : 0)

/** Convert decimal odds to American string (+150 / -110). */
export function decToAmerican(d: number): string {
  if (!Number.isFinite(d) || d <= 1) return '—'
  if (d >= 2) return `+${Math.round((d - 1) * 100)}`
  return `${Math.round(-100 / (d - 1))}`
}

/** Convert decimal odds to compact fractional string (e.g. 5/4, 10/11). */
export function decToFractional(d: number): string {
  if (!Number.isFinite(d) || d <= 1) return '—'
  const net = d - 1
  let bestN = Math.round(net * 10)
  let bestD = 10
  let bestErr = Infinity
  for (const denom of [1, 2, 4, 5, 8, 10, 11, 20, 25, 100]) {
    const num = Math.max(1, Math.round(net * denom))
    const err = Math.abs(num / denom - net)
    if (err < bestErr - 1e-6) {
      bestErr = err
      bestN = num
      bestD = denom
      if (err < 0.004) break
    }
  }
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const g = gcd(bestN, bestD)
  return `${bestN / g}/${bestD / g}`
}

/** Format a Price object (or raw decimal) in the chosen display format. */
export function fmtPrice(p: Any | number | undefined, format: OddsFmt): string {
  if (p == null) return ''
  if (typeof p === 'number') {
    if (!Number.isFinite(p) || p <= 1) return '—'
    if (format === 'american') return decToAmerican(p)
    if (format === 'fractional') return decToFractional(p)
    return p.toFixed(2)
  }
  if (format === 'american') return p.american ? String(p.american) : decToAmerican(decOf(p))
  if (format === 'fractional') return p.fractional ? String(p.fractional) : decToFractional(decOf(p))
  const s = String(p.decimal ?? '')
  return /\.\d{2,}$/.test(s) ? s : Number(p.decimal).toFixed(2)
}

export interface MarketQuant {
  /** Total book overround (e.g. 1.045 for 4.5% hold). */
  overround: number
  /** Market hold / vig percentage (e.g. 4.3). */
  vigPct: number
  /** Whether all selections form a complete mutually exclusive book (2-way or 3-way). */
  complete: boolean
  /** De-vigged fair probability (0..1) per selection id. */
  fairProb: Record<string, number>
  /** Raw implied probability (0..1) per selection id. */
  rawProb: Record<string, number>
  /** Fair decimal odds per selection id. */
  fairDecimal: Record<string, number>
}

/** Computes market overround, hold %, and multiplicative no-vig fair probabilities. */
export function analyzeMarket(m: Any): MarketQuant {
  const sels: Any[] = (m?.selections ?? []).filter((s: Any) => decOf(s.price) > 1)
  const rawProb: Record<string, number> = {}
  const fairProb: Record<string, number> = {}
  const fairDecimal: Record<string, number> = {}
  let sum = 0
  for (const s of sels) {
    const p = impliedProb(decOf(s.price))
    rawProb[s.id ?? s.name] = p
    sum += p
  }
  // A complete head-to-head / 2-way / 3-way market has 2 or 3 outcomes summing >= 1.0.
  const isTwoOrThreeWay = sels.length >= 2 && sels.length <= 3 && m?.type !== 'player_prop' && sum >= 0.99 && sum <= 1.35
  const isOverUnderProp = sels.length === 2 && m?.type === 'player_prop' && sels.some((s) => /over/i.test(s.name)) && sels.some((s) => /under/i.test(s.name)) && sum >= 0.99 && sum <= 1.35
  const complete = isTwoOrThreeWay || isOverUnderProp
  for (const s of sels) {
    const k = s.id ?? s.name
    const p = rawProb[k]
    const fp = complete && sum > 0 ? p / sum : p
    fairProb[k] = fp
    fairDecimal[k] = fp > 0 ? 1 / fp : 0
  }
  return {
    overround: sum,
    vigPct: complete ? Math.max(0, (sum - 1) * 100) : 0,
    complete,
    fairProb,
    rawProb,
    fairDecimal,
  }
}

/** Single-bet payoff volatility Beta relative to a standard -110 (50% win) unit bet. */
export function betBeta(decimal: number, winProb?: number): number {
  if (decimal <= 1) return 0
  const p = winProb != null ? Math.min(0.995, Math.max(0.005, winProb)) : Math.min(0.995, Math.max(0.005, 1 / decimal))
  const sigma = Math.sqrt(p * (1 - p)) * decimal
  return sigma / BASELINE_SIGMA
}

/** Expected value percentage (e.g. +4.2 means +4.2% EV per dollar staked). */
export const evPct = (decimal: number, fairWinProb: number): number => (fairWinProb * decimal - 1) * 100

/** Full Kelly stake fraction (0..1) given decimal odds and estimated win probability. */
export function kellyFrac(decimal: number, fairWinProb: number): number {
  const b = decimal - 1
  if (b <= 0) return 0
  const f = (b * fairWinProb - (1 - fairWinProb)) / b
  return Math.max(0, Math.min(1, f))
}

/** Midpoint decimal odds for a review's odds band label (supports decimal/american/fractional). */
function bandMidpointDecimal(label: string): number {
  const nums = label.match(/[+-]?\d+(?:\.\d+)?(?:\/\d+)?/g) ?? []
  const parse = (tok: string): number | null => {
    if (tok.includes('/')) {
      const [n, d] = tok.split('/').map(Number)
      return d > 0 ? 1 + n / d : null
    }
    if (tok.startsWith('+')) return 1 + Number(tok.slice(1)) / 100
    if (tok.startsWith('-')) return 1 + 100 / Math.abs(Number(tok))
    const v = Number(tok)
    return v > 1 ? v : null
  }
  const vals = nums.map(parse).filter((v): v is number => v != null && Number.isFinite(v) && v > 1.01)
  if (!vals.length) return 1.91
  if (/shorter|under/i.test(label)) return Math.max(1.18, (1.1 + vals[0]) / 2)
  if (/longer|or more/i.test(label)) return vals[0] * 1.35
  if (vals.length >= 2) return (vals[0] + vals[1]) / 2
  return vals[0]
}

export interface PortfolioQuant {
  roiPct: number | null
  winRatePct: number | null
  clvPct: number | null
  /** Odds-volatility beta vs flat -110 action (1.00 = standard, >1.3 = dog/parlay heavy, <0.85 = chalk). */
  beta: number
  betaLabel: string
  /** Risk-adjusted return across months (mean monthly ROI / std monthly ROI). */
  sharpe: number | null
  /** Maximum peak-to-trough drawdown across cumulative monthly P&L (minor units, positive number). */
  maxDrawdownMinor: number
  /** Statistical Z-score comparing actual wins against implied break-even wins. */
  zScore: number | null
  zLabel: string
  /** Cumulative equity curve points from monthly breakdown. */
  equity: { label: string; netMinor: number; cumMinor: number; stakedMinor: number; roiPct: number; bets: number; won: number; lost: number; ddMinor: number }[]
}

/** Computes hardcore quant portfolio diagnostics from a BettingReview payload. */
export function analyzePortfolio(review: Any): PortfolioQuant {
  const breakdown: Any[] = review?.breakdown ?? []
  const staked = review?.staked?.minor ?? 0
  const net = review?.net?.minor ?? 0
  const roiPct = staked > 0 ? (net / staked) * 100 : null
  const decided = (review?.won ?? 0) + (review?.lost ?? 0)
  const winRatePct = decided > 0 ? (review.won / decided) * 100 : null
  const clvPct = review?.closingPrice?.legs ? (review.closingPrice.better / review.closingPrice.legs) * 100 : null

  // 1. Portfolio Beta from odds bands (or fallback to bet types if odds bands missing)
  const oddsRows = breakdown.filter((g) => g.by === 'odds' && g.bets > 0)
  let betaNum = 0
  let betaDen = 0
  let expectedWins = 0
  let winVar = 0
  let bandDecided = 0
  for (const g of oddsRows) {
    const midD = bandMidpointDecimal(String(g.label ?? ''))
    const pImp = Math.min(0.95, Math.max(0.05, 1 / midD))
    const w = Math.max(1, g.staked?.minor || g.bets)
    betaNum += betBeta(midD, pImp) * w
    betaDen += w
    const n = (g.won ?? 0) + (g.lost ?? 0)
    if (n > 0) {
      expectedWins += n * pImp
      winVar += n * pImp * (1 - pImp)
      bandDecided += n
    }
  }
  // Fallback beta estimate if odds bands weren't populated
  if (betaDen === 0) {
    const typeRows = breakdown.filter((g) => g.by === 'bet_type' && g.bets > 0)
    for (const g of typeRows) {
      const w = Math.max(1, g.staked?.minor || g.bets)
      const b = /parlay|accum|same game/i.test(g.label) ? 1.85 : 1.0
      betaNum += b * w
      betaDen += w
    }
  }
  const beta = betaDen > 0 ? betaNum / betaDen : 1.0
  const betaLabel = beta >= 1.35 ? 'High-variance' : beta <= 0.85 ? 'Chalk-tilted' : 'Balanced'

  // 2. Z-Score (actual wins vs break-even implied wins)
  let zScore: number | null = null
  if (bandDecided >= 10 && winVar > 0) {
    const actualWins = oddsRows.reduce((s, g) => s + (g.won ?? 0), 0)
    zScore = (actualWins - expectedWins) / Math.sqrt(winVar)
  } else if (decided >= 10) {
    // Baseline 52.38% (-110 break-even)
    const p0 = 0.5238
    zScore = (review.won - decided * p0) / Math.sqrt(decided * p0 * (1 - p0))
  }
  const zLabel =
    zScore == null ? 'Small sample' : zScore >= 1.96 ? 'Strong edge' : zScore >= 1.0 ? 'Positive tilt' : zScore <= -1.96 ? 'Cold / leak' : 'In variance'

  // 3. Monthly Equity Curve, Max Drawdown & Sharpe-style ratio
  const monthRows = breakdown.filter((g) => g.by === 'month')
  let cum = 0
  let peak = 0
  let maxDrawdownMinor = 0
  const equity = monthRows.map((g) => {
    const mNet = g.net?.minor ?? 0
    const mStaked = g.staked?.minor ?? 0
    cum += mNet
    if (cum > peak) peak = cum
    const dd = Math.max(0, peak - cum)
    if (dd > maxDrawdownMinor) maxDrawdownMinor = dd
    return {
      label: String(g.label ?? ''),
      netMinor: mNet,
      cumMinor: cum,
      stakedMinor: mStaked,
      roiPct: mStaked > 0 ? (mNet / mStaked) * 100 : 0,
      bets: g.bets ?? 0,
      won: g.won ?? 0,
      lost: g.lost ?? 0,
      ddMinor: dd,
    }
  })

  let sharpe: number | null = null
  if (equity.length >= 2) {
    const rois = equity.map((e) => e.roiPct)
    const mean = rois.reduce((a, b) => a + b, 0) / rois.length
    const variance = rois.reduce((a, r) => a + (r - mean) ** 2, 0) / rois.length
    const sd = Math.sqrt(variance)
    sharpe = sd > 0.01 ? mean / sd : null
  }

  return { roiPct, winRatePct, clvPct, beta, betaLabel, sharpe, maxDrawdownMinor, zScore, zLabel, equity }
}

/** Format minor currency units using a sample formatted Money display string (e.g. "$1,000.00" or "£10.00"). */
export function fmtMinor(minor: number, sampleDisplay = '$0.00'): string {
  const symMatch = /^[^0-9+-]+/.exec(sampleDisplay.replace(/^-/, ''))
  const sym = symMatch ? symMatch[0] : '$'
  const abs = (Math.abs(minor) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${minor < 0 ? '-' : ''}${sym}${abs}`
}

/** Standard normal CDF approximation (Abramowitz & Stegun 7.1.26, error < 1.5e-7). */
export function normCdf(z: number): number {
  const s = z < 0 ? -1 : 1
  const x = Math.abs(z) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * x)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x)
  return 0.5 * (1 + s * y)
}

export interface VarianceCone {
  horizon: number
  unitMinor: number
  /** Per-bet drift in units (e.g. +0.025 for +2.5% ROI, clamped to realistic descriptive range). */
  driftUnits: number
  /** Per-bet standard deviation in units (beta * baseline -110 sigma). */
  sigmaUnits: number
  /** Probability of finishing positive over `horizon` bets at empirical drift & volatility. */
  probProfitPct: number
  /** Approximate probability of touching a 10-unit drawdown at any point over `horizon` bets. */
  probDd10uPct: number
  /** Step points (0..horizon) with P10, P25, P50, P75, P90 cumulative P&L in minor units. */
  steps: { n: number; p10: number; p25: number; p50: number; p75: number; p90: number }[]
}

/**
 * Analytical Gaussian / reflection-principle variance cone modeling future variance across `horizon`
 * bets given empirical Portfolio Beta, unit size, and assumed drift (default empirical ROI clamped
 * to [-8%, +8%], or 0% break-even stress test). Pure descriptive variance math.
 */
export function varianceCone(beta: number, unitMinor: number, roiPct: number | null, horizon = 100, stressZero = false): VarianceCone {
  const sigma = Math.max(0.35, beta * BASELINE_SIGMA)
  const drift = stressZero ? 0 : Math.max(-0.08, Math.min(0.08, (roiPct ?? 0) / 100))
  const totalMean = horizon * drift
  const totalSd = Math.sqrt(horizon) * sigma
  const probProfitPct = normCdf(totalMean / Math.max(0.01, totalSd)) * 100
  // Brownian motion max-drawdown tail approximation for barrier D = 10 units over T = horizon
  const D = 10
  const ddArg1 = (-D - totalMean) / Math.max(0.01, totalSd)
  const ddArg2 = (-D + totalMean) / Math.max(0.01, totalSd)
  const expTerm = Math.exp(Math.max(-40, Math.min(40, (-2 * drift * D) / (sigma * sigma))))
  const probDd10uPct = Math.min(99.9, Math.max(0.1, (normCdf(ddArg1) + expTerm * normCdf(ddArg2)) * 100))

  const checkpoints = [0, 10, 20, 35, 50, 75, 100].filter((n) => n <= horizon)
  if (checkpoints[checkpoints.length - 1] !== horizon) checkpoints.push(horizon)
  const steps = checkpoints.map((n) => {
    const mu = n * drift * unitMinor
    const sd = Math.sqrt(n) * sigma * unitMinor
    return {
      n,
      p10: Math.round(mu - 1.2816 * sd),
      p25: Math.round(mu - 0.6745 * sd),
      p50: Math.round(mu),
      p75: Math.round(mu + 0.6745 * sd),
      p90: Math.round(mu + 1.2816 * sd),
    }
  })
  return { horizon, unitMinor, driftUnits: drift, sigmaUnits: sigma, probProfitPct, probDd10uPct, steps }
}

/** RFC 4180 CSV encoder for one-click quant exports. */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: unknown) => {
    const s = String(v ?? '')
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\n')
}
