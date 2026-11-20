// Price and money arithmetic. Decimal odds are the source of truth; American and fractional
// are derived for display. Money is integer minor units, so payouts never drift by a cent.
import type { Money, Price } from './schemas.js'

const round2 = (n: number) => Math.round(n * 100) / 100

export function americanFromDecimal(decimal: number): string {
  if (!(decimal > 1)) throw new RangeError(`decimal odds must be above 1, got ${decimal}`)
  return decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `${Math.round(-100 / (decimal - 1))}`
}

export function decimalFromAmerican(american: string | number): number {
  const n = Number(String(american).replace(/^\+/, ''))
  if (!Number.isFinite(n) || Math.abs(n) < 100) throw new RangeError(`not American odds: ${american}`)
  return round2(n > 0 ? 1 + n / 100 : 1 + 100 / -n)
}

export function decimalFromFractional(fractional: string): number {
  const m = /^(\d+)\/(\d+)$/.exec(fractional.trim())
  if (!m) throw new RangeError(`not fractional odds: ${fractional}`)
  return 1 + Number(m[1]) / Number(m[2])
}

// The fraction a UK sportsbook would show: the first denominator from the usual ladder (halves,
// quarters, fifths, tenths, then elevenths, twentieths...) that lands within 0.35% of the price.
const LADDER = [1, 2, 4, 5, 10, 3, 6, 8, 11, 20, 25, 40, 50, 100, 7, 9, 12, 13, 14, 15, 16, 17, 18, 19, 30, 33]
export function fractionalFromDecimal(decimal: number): string {
  const x = decimal - 1
  const tolerance = 0.0035 * decimal
  let best = { n: Math.max(1, Math.round(x * 100)), d: 100, err: Infinity }
  for (const d of LADDER) {
    const n = Math.round(x * d)
    const err = Math.abs(x - n / d)
    if (n > 0 && err <= tolerance) {
      best = { n, d, err }
      break
    }
    if (n > 0 && err < best.err) best = { n, d, err }
  }
  const g = gcd(best.n, best.d)
  return `${best.n / g}/${best.d / g}`
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

export function price(decimal: number, fractional?: string): Price {
  const d = round2(decimal)
  return { decimal: d, american: americanFromDecimal(d), fractional: fractional ?? fractionalFromDecimal(d) }
}

export const priceFromAmerican = (american: string | number) => price(decimalFromAmerican(american))
export const priceFromFractional = (fractional: string) => price(decimalFromFractional(fractional), fractional)

/** Parlay price: the product of the legs. Only valid for independent legs (not same game parlays). */
export const parlayPrice = (legs: Price[]) => price(legs.reduce((p, l) => p * l.decimal, 1))

export const impliedProbability = (p: Price) => 1 / p.decimal

// ── Money ────────────────────────────────────────────────────────────────────

const SYMBOL: Record<string, string> = { USD: '$', CAD: 'CA$', GBP: '£', EUR: '€', AUD: 'A$', MXN: 'MX$' }

export function money(minor: number, currency: string): Money {
  if (!Number.isInteger(minor)) throw new RangeError(`money must be integer minor units, got ${minor}`)
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(minor)
  const whole = Math.floor(abs / 100).toLocaleString('en-US')
  return { minor, currency, display: `${sign}${SYMBOL[currency] ?? currency + ' '}${whole}.${String(abs % 100).padStart(2, '0')}` }
}

export const moneyFromMajor = (major: number, currency: string) => money(Math.round(major * 100), currency)

/** What a stake returns at a price, stake included, rounded down to the cent as books do. */
export const returnFor = (stake: Money, p: Price) => money(Math.floor(stake.minor * p.decimal + 1e-6), stake.currency)

export const addMoney = (a: Money, b: Money) => {
  if (a.currency !== b.currency) throw new Error(`currency mismatch: ${a.currency} vs ${b.currency}`)
  return money(a.minor + b.minor, a.currency)
}
