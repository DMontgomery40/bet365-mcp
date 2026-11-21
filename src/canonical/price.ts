// Price and money arithmetic. A price is exact in one of its three formats (`Price.exact`): payouts
// are calculated from that format with integer arithmetic, and the other two are rounded for
// display. Money is integer minor units of its currency (ISO 4217), so payouts never drift by a cent.
import type { Money, OddsFormat, Price } from './schemas'

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp

/** Decimal odds as shown: two places, more for prices so short that two would hide them (1.005). */
function tidyDecimal(x: number): number {
  if (!(x > 1) || !Number.isFinite(x)) throw new RangeError(`decimal odds must be above 1, got ${x}`)
  const r = round(x, x >= 1.1 ? 2 : x >= 1.01 ? 3 : x >= 1.001 ? 4 : 6)
  return r > 1 ? r : round(x, 8)
}

export function americanFromDecimal(decimal: number): string {
  if (!(decimal > 1)) throw new RangeError(`decimal odds must be above 1, got ${decimal}`)
  return decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `${Math.round(-100 / (decimal - 1))}`
}

/** American odds as decimal, rounded for display. For money, build a Price with priceFromAmerican. */
export function decimalFromAmerican(american: string | number): number {
  const n = Number(String(american).replace(/^\+/, ''))
  if (!Number.isFinite(n) || Math.abs(n) < 100) throw new RangeError(`not American odds: ${american}`)
  return tidyDecimal(n > 0 ? 1 + n / 100 : 1 + 100 / -n)
}

const FRACTION = /^(\d+)\/(\d+)$/

export function decimalFromFractional(fractional: string): number {
  const m = FRACTION.exec(fractional.trim())
  if (!m || Number(m[2]) === 0) throw new RangeError(`not fractional odds: ${fractional}`)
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

// ── Building prices ──────────────────────────────────────────────────────────

/**
 * A price whose true value is decimal odds, kept as given to four places (1.925 stays 1.925; it is
 * never rounded to a shorter price and then paid at that). `displayFractional` only changes how it
 * is shown.
 */
export function price(decimal: number, displayFractional?: string): Price {
  if (!(decimal > 1) || !Number.isFinite(decimal)) throw new RangeError(`decimal odds must be above 1, got ${decimal}`)
  const d = round(decimal, 4) > 1 ? round(decimal, 4) : round(decimal, 8)
  return { decimal: d, american: americanFromDecimal(d), fractional: displayFractional ?? fractionalFromDecimal(d), exact: 'decimal' }
}

/** A price whose true value is American odds: -110 pays 100/110 of the stake, not 0.91 of it. */
export function priceFromAmerican(american: string | number): Price {
  const n = Number(String(american).trim().replace(/^\+/, ''))
  if (!Number.isFinite(n) || Math.abs(n) < 100) throw new RangeError(`not American odds: ${american}`)
  const exact = n > 0 ? 1 + n / 100 : 1 + 100 / -n
  if (!Number.isInteger(n)) return price(exact)
  return { decimal: tidyDecimal(exact), american: n > 0 ? `+${n}` : `${n}`, fractional: fractionalFromDecimal(exact), exact: 'american' }
}

/** A price whose true value is a fraction, as bet365's own feed carries it: 1/3 pays a third. */
export function priceFromFractional(fractional: string): Price {
  const f = fractional.trim()
  const exact = decimalFromFractional(f)
  return { decimal: tidyDecimal(exact), american: americanFromDecimal(exact), fractional: f, exact: 'fractional' }
}

/** Read odds as a person writes them: "+150", "-110", "2.5" or "6/4". Null when it isn't odds. */
export function parsePrice(text: string): Price | null {
  const t = text.trim()
  try {
    if (FRACTION.test(t)) return priceFromFractional(t)
    if (/^[+-]\d+$/.test(t)) return priceFromAmerican(t)
    const d = Number(t)
    return d > 1 ? price(d) : null
  } catch {
    return null
  }
}

/**
 * A price as one customer reads it: in the odds format their account is set to. Every line of text
 * and every card shows prices through this, so a customer never approves a price in a format they
 * don't use. Decimal shows at least two places (2.50), and more where the price has them (1.925).
 */
export function showPrice(p: Price, format: OddsFormat): string {
  if (format === 'american') return p.american
  if (format === 'fractional') return p.fractional ?? fractionalFromDecimal(p.decimal)
  const s = String(p.decimal)
  return /\.\d{2,}$/.test(s) ? s : p.decimal.toFixed(2)
}

// ── Exact arithmetic ─────────────────────────────────────────────────────────

/** Decimal odds as a fraction of integers: `n / d` comes back per 1 staked. */
type Ratio = { n: bigint; d: bigint }

function ratioOf(p: Price): Ratio {
  if (p.exact === 'fractional' && p.fractional) {
    const m = FRACTION.exec(p.fractional.trim())
    if (m && BigInt(m[1]) > 0n && BigInt(m[2]) > 0n) return { n: BigInt(m[1]) + BigInt(m[2]), d: BigInt(m[2]) }
  }
  if (p.exact === 'american') {
    const a = Number(p.american)
    if (Number.isInteger(a) && Math.abs(a) >= 100) return a > 0 ? { n: BigInt(a + 100), d: 100n } : { n: BigInt(100 - a), d: BigInt(-a) }
  }
  // Decimal is the true price (or the only one we have).
  return { n: BigInt(Math.round(p.decimal * 1e8)), d: 100_000_000n }
}

/**
 * An amount too large to hold exactly: a stake, or a return from many legs, past what a number can
 * carry to the cent. Its own class so the tools can tell the model the stake or the number of legs
 * is too large, rather than calling it a fault worth retrying.
 */
export class AmountTooLargeError extends RangeError {
  override readonly name = 'AmountTooLargeError'
}

const product = (legs: Price[]): Ratio => legs.map(ratioOf).reduce((a, b) => ({ n: a.n * b.n, d: a.d * b.d }), { n: 1n, d: 1n })
const toNumber = (r: Ratio) => Number((r.n * 1_000_000_000_000n) / r.d) / 1e12

/** The true decimal value of a price, for comparing and estimating; never for paying out. */
export const decimalOf = (p: Price) => toNumber(ratioOf(p))

const payout = (stake: Money, r: Ratio) => {
  if (!Number.isInteger(stake.minor) || stake.minor < 0) throw new RangeError(`stake must be whole minor units, got ${stake.minor}`)
  const minor = (BigInt(stake.minor) * r.n) / r.d
  // Beyond this a number can't hold every whole minor unit: refuse rather than pay a rounded figure.
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new AmountTooLargeError(`a return of ${minor} minor units is too large to be paid exactly`)
  return money(Number(minor), stake.currency)
}

/** What a stake returns at a price, stake included, rounded down to the cent as books do. */
export const returnFor = (stake: Money, p: Price) => payout(stake, ratioOf(p))

/**
 * What a stake returns on a parlay of independent legs: the stake times every leg's true price,
 * rounded down once at the end. Always use this for money; `parlayPrice` is rounded for display.
 */
export const parlayReturn = (stake: Money, legs: Price[]) => payout(stake, product(legs))

/**
 * A parlay's combined price, for showing. Only valid for independent legs (not same game parlays).
 * It is rounded, so pay out with `parlayReturn`, not with this.
 */
export function parlayPrice(legs: Price[]): Price {
  const d = toNumber(product(legs))
  return { decimal: tidyDecimal(d), american: americanFromDecimal(d), fractional: fractionalFromDecimal(d) }
}

const compare = (a: Price, b: Price) => {
  const x = ratioOf(a)
  const y = ratioOf(b)
  const l = x.n * y.d
  const r = y.n * x.d
  return l === r ? 0 : l < r ? -1 : 1
}
export const samePrice = (a: Price, b: Price) => compare(a, b) === 0
/** True when `now` pays less than `then`: the move went against the customer. */
export const shorterThan = (now: Price, then: Price) => compare(now, then) < 0

export const impliedProbability = (p: Price) => 1 / decimalOf(p)

/** The true combined decimal of independent legs, for comparing and estimating; never for paying out. */
export const parlayDecimal = (legs: Price[]) => toNumber(product(legs))

// ── Money ────────────────────────────────────────────────────────────────────

/**
 * ISO 4217 minor-unit digits (the standard's "minor unit" column) for every currency an account
 * can hold here: those of src/jurisdiction/data.ts. Not `Intl.NumberFormat`, whose display digits
 * differ from ISO's (it gives 0 for COP and HUF, where ISO 4217 gives 2). A currency missing here
 * throws rather than being assumed to have two: add it with its ISO digits.
 */
const MINOR_DIGITS: Record<string, number> = { ARS: 2, AUD: 2, BRL: 2, CAD: 2, CLP: 0, COP: 2, DKK: 2, EUR: 2, GBP: 2, MXN: 2, NZD: 2, PEN: 2, SEK: 2, USD: 2 }
/** The currencies `money` accepts. */
export const CURRENCIES = Object.keys(MINOR_DIGITS)

/** How many digits of a currency's amounts are minor units (2 for GBP's pence, 0 for CLP). */
export function minorDigits(currency: string): number {
  const d = Object.hasOwn(MINOR_DIGITS, currency) ? MINOR_DIGITS[currency] : undefined
  if (d === undefined) throw new RangeError(`no ISO 4217 minor unit is known for currency ${JSON.stringify(currency)}`)
  return d
}

const SYMBOL: Record<string, string> = { USD: '$', CAD: 'CA$', GBP: '£', EUR: '€', AUD: 'A$', MXN: 'MX$' }

/** An amount in integer minor units of its currency (ISO 4217): pence for GBP, whole pesos for CLP. */
export function money(minor: number, currency: string): Money {
  // Safe integers only: a total added up past MAX_SAFE_INTEGER (several returns on one slip) is no longer exact.
  if (Math.abs(minor) > Number.MAX_SAFE_INTEGER) throw new AmountTooLargeError(`money must be no larger than ${Number.MAX_SAFE_INTEGER} minor units, got ${minor}`)
  if (!Number.isInteger(minor)) throw new RangeError(`money must be integer minor units, got ${minor}`)
  const digits = minorDigits(currency)
  const sign = minor < 0 ? '-' : ''
  const abs = Math.abs(minor)
  const unit = 10 ** digits
  const whole = Math.floor(abs / unit).toLocaleString('en-US')
  const fraction = digits ? `.${String(abs % unit).padStart(digits, '0')}` : ''
  return { minor, currency, display: `${sign}${SYMBOL[currency] ?? currency + ' '}${whole}${fraction}` }
}

/** An amount given in major units (10.5 pounds, 1000 pesos), rounded to its currency's minor unit. */
export const moneyFromMajor = (major: number, currency: string) => money(Math.round(major * 10 ** minorDigits(currency)), currency)

/** An amount in major units, as a customer or bet365's slip service states a stake. */
export const majorOf = (m: Money) => m.minor / 10 ** minorDigits(m.currency)

export const addMoney = (a: Money, b: Money) => {
  if (a.currency !== b.currency) throw new Error(`currency mismatch: ${a.currency} vs ${b.currency}`)
  return money(a.minor + b.minor, a.currency)
}
