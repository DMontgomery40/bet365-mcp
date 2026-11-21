// Lists every field path in the canonical schemas (e.g. "Balance.withdrawable.minor"), with its
// type and description. The field table must cover all of them: test/fields.test.ts checks it.
import * as z from 'zod'
import * as S from './schemas'

export const ENTITIES = {
  Account: S.Account,
  Balance: S.Balance,
  Event: S.Event,
  Market: S.Market,
  Selection: S.Selection,
  Price: S.Price,
  Money: S.Money,
  QuoteRequest: S.QuoteRequest,
  Quote: S.Quote,
  Bet: S.Bet,
  CashOutOffer: S.CashOutOffer,
  Promotion: S.Promotion,
  BonusBet: S.BonusBet,
  SaferGambling: S.SaferGambling,
  Limit: S.Limit,
  QuotedLeg: S.QuotedLeg,
  Availability: S.Availability,
  AssistantAllowance: S.AssistantAllowance,
  SportSummary: S.SportSummary,
  PricePoint: S.PricePoint,
  Transaction: S.Transaction,
  ActivitySummary: S.ActivitySummary,
  Boost: S.Boost,
  Meeting: S.Meeting,
  Race: S.Race,
  Runner: S.Runner,
  Alert: S.Alert,
  AlertEvent: S.AlertEvent,
} as const

export type Entity = keyof typeof ENTITIES

export interface SchemaField {
  path: string
  type: string
  required: boolean
  description?: string
  enumValues?: string[]
}

// Shapes used in many places (Money, Price, Selection...) are documented once, under their own
// name, and referenced elsewhere. They're recognised by their exact set of keys, because
// `.describe()` makes a new schema object.
const keysOf = (s: z.ZodType) => {
  const def = (s as any)._zod?.def
  return def?.type === 'object' ? Object.keys(def.shape).sort().join(',') : null
}
const REFS: [string, z.ZodType][] = [['Money', S.Money], ['Price', S.Price], ['Selection', S.Selection], ['QuotedLeg', S.QuotedLeg], ['Limit', S.Limit], ['Runner', S.Runner]]

function unwrap(s: z.ZodType): { inner: z.ZodType; optional: boolean } {
  let inner = s
  let optional = false
  for (;;) {
    const def = (inner as any)._zod?.def
    if (def?.type === 'optional' || def?.type === 'nullable' || def?.type === 'default') {
      optional = true
      inner = def.innerType
    } else return { inner, optional }
  }
}

const sharedName = (s: z.ZodType) => {
  const k = keysOf(s)
  return k ? (REFS.find(([, r]) => keysOf(r) === k)?.[0] ?? null) : null
}

/** A shape that is a known one plus extra keys (Bet legs are QuotedLeg plus a result). */
const extendsShared = (s: z.ZodType) => {
  const k = keysOf(s)?.split(',')
  if (!k) return null
  for (const [name, r] of REFS) {
    const base = keysOf(r)!.split(',')
    if (base.length < k.length && base.every((b) => k.includes(b))) return { name, extra: k.filter((x) => !base.includes(x)) }
  }
  return null
}

function typeName(s: z.ZodType): string {
  const def = (s as any)._zod?.def
  const shared = sharedName(s)
  if (shared) return shared
  switch (def?.type) {
    case 'string': return 'string'
    case 'number': return def.checks?.some?.((c: any) => c._zod?.def?.check === 'number_format') ? 'integer' : 'number'
    case 'boolean': return 'boolean'
    case 'enum': return 'enum'
    case 'array': return `${typeName(unwrap(def.element).inner)}[]`
    case 'record': return 'map'
    case 'object': return 'object'
    default: return def?.type ?? 'unknown'
  }
}

export function walk(entity: string, schema: z.ZodType, prefix = entity, out: SchemaField[] = []): SchemaField[] {
  const { inner } = unwrap(schema)
  const def = (inner as any)._zod?.def
  if (def?.type !== 'object') return out
  for (const [key, child] of Object.entries(def.shape as Record<string, z.ZodType>)) {
    const { inner: c, optional } = unwrap(child)
    const cdef = (c as any)._zod?.def
    const path = `${prefix}.${key}`
    let t = typeName(c)
    const el = cdef?.type === 'array' ? unwrap(cdef.element).inner : null
    const ext = el ? extendsShared(el) : extendsShared(c)
    if (ext && !sharedName(el ?? c)) t = `${ext.name}${el ? '[]' : ''} + ${ext.extra.join(', ')}`
    out.push({
      path,
      type: t,
      required: !optional,
      description: (child as any).description ?? (c as any).description,
      enumValues: cdef?.type === 'enum' ? Object.keys(cdef.entries) : el && (el as any)._zod?.def?.type === 'enum' ? Object.keys((el as any)._zod.def.entries) : undefined,
    })
    if (sharedName(c)) continue
    if (cdef?.type === 'object') {
      if (ext) for (const x of ext.extra) walk(entity, z.object({ [x]: (cdef.shape as any)[x] }), path, out)
      else walk(entity, c, path, out)
    }
    if (el && !sharedName(el) && (el as any)._zod?.def?.type === 'object') {
      if (ext) walk(entity, z.object(Object.fromEntries(ext.extra.map((x) => [x, (el as any)._zod.def.shape[x]]))), `${path}[]`, out)
      else walk(entity, el, `${path}[]`, out)
    }
  }
  return out
}

export const allSchemaFields = () => Object.entries(ENTITIES).flatMap(([name, schema]) => walk(name, schema as z.ZodType))
