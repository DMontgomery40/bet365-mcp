// Wiring helper: turn a bet365 response into a canonical object with one declarative spec.
//
//   const balance = mapFrom(Balance, response, {
//     currency: 'CurrencyCode',
//     total:        { from: 'Balance.Cash', transform: money('CurrencyCode') },
//     withdrawable: { from: 'Balance.Withdrawable', transform: money('CurrencyCode') },
//     bonusBets:    { from: 'Balance.BonusBets', transform: money('CurrencyCode') },
//     updatedAt:    { from: 'Timestamp', transform: epochToIso },
//   })
//
// Paths use dots and [n]; a spec value can also be a function of the whole source. The result is
// validated against the canonical schema, so a wrong mapping fails loudly at the field it broke.
import type * as z from 'zod'
import { money as mkMoney, moneyFromMajor, price, priceFromAmerican, priceFromFractional } from './price'
import type { Money, Price } from './schemas'

type Src = Record<string, unknown>
export type Transform = (value: unknown, source: Src) => unknown
export type FieldSpec = string | ((source: Src) => unknown) | { from: string; transform?: Transform } | { value: unknown } | { each: string; spec: MapSpec }
export type MapSpec = { [canonicalKey: string]: FieldSpec | MapSpec }

export function get(source: unknown, path: string): unknown {
  return path.split(/\.|\[(\d+)\]/).filter(Boolean).reduce<unknown>((o, k) => (o == null ? undefined : (o as Src)[k]), source)
}

const isSpecObject = (v: unknown): v is MapSpec => !!v && typeof v === 'object' && !('from' in v) && !('value' in v) && !('each' in v)

function apply(source: Src, spec: MapSpec): Src {
  const out: Src = {}
  for (const [key, s] of Object.entries(spec)) {
    let v: unknown
    if (typeof s === 'string') v = get(source, s)
    else if (typeof s === 'function') v = s(source)
    else if ('value' in s) v = s.value
    else if ('each' in s) v = ((get(source, s.each as string) as unknown[]) ?? []).map((item) => apply(item as Src, s.spec as MapSpec))
    else if ('from' in s) v = (s.transform as Transform | undefined) ? (s.transform as Transform)(get(source, s.from as string), source) : get(source, s.from as string)
    else if (isSpecObject(s)) v = apply(source, s)
    if (v !== undefined) out[key] = v
  }
  return out
}

export function mapFrom<S extends z.ZodType>(schema: S, source: unknown, spec: MapSpec): z.infer<S> {
  const mapped = apply(source as Src, spec)
  const r = schema.safeParse(mapped)
  if (!r.success) {
    const issues = r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ')
    throw new Error(`Mapping did not produce a valid canonical object: ${issues}`)
  }
  return r.data
}

// ── Transforms for the differences we expect between bet365's systems and the canonical model ──

/** "10.50" or 10.5 (major units) → Money, taking the currency from a source path or a fixed code. */
export const money =
  (currency: string): Transform =>
  (v, src) => {
    const code = /^[A-Z]{3}$/.test(currency) ? currency : String(get(src, currency))
    return moneyFromMajor(Number(v), code) satisfies Money
  }

/** Already in minor units of the currency (cents, pence; whole pesos for CLP) → Money. */
export const minorMoney =
  (currency: string): Transform =>
  (v, src) =>
    mkMoney(Number(v), /^[A-Z]{3}$/.test(currency) ? currency : String(get(src, currency)))

export const fractionalToPrice: Transform = (v) => priceFromFractional(String(v)) satisfies Price
export const americanToPrice: Transform = (v) => priceFromAmerican(String(v))
export const decimalToPrice: Transform = (v) => price(Number(v))
export const epochToIso: Transform = (v) => new Date(Number(v) * (Number(v) < 1e12 ? 1000 : 1)).toISOString()
export const toStr: Transform = (v) => (v == null ? v : String(v))
export const toBool: Transform = (v) => v === true || v === 1 || v === '1' || v === 'Y' || v === 'true'

/** Map one system's codes to canonical enum values; unknown codes fail validation loudly. */
export const enumMap =
  (map: Record<string, string>): Transform =>
  (v) =>
    map[String(v)] ?? `unmapped:${String(v)}`
