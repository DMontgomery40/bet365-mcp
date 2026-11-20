// The canonical field table: for every field in the canonical model, what it means, what other
// systems call it, and the evidence for a bet365 name where one is known.
//
// bet365 engineers: start here when wiring a provider. Each row says where a canonical field
// comes from; ./map.ts turns that into code. Confidence:
//   internal   seen in an internal bet365 source (cited; service context matters)
//   confirmed  seen in a public bet365 source (cited)
//   observed   seen in third-party data about bet365 (odds providers, public write-ups)
//   guess      our inference: verify before relying on it
//
// Coverage is enforced: test/fields.test.ts fails if a canonical field has no row.
import { allSchemaFields, type SchemaField } from './walk'
import { FIELD_ROWS } from './fieldRows'

export type Confidence = 'internal' | 'confirmed' | 'observed' | 'guess'

export interface FieldRow {
  /** Source-specific name; internal fields are not necessarily universal API names. */
  bet365?: { name: string; confidence: Confidence; source?: string; context?: string }
  /** Other names the same thing goes by across sportsbooks, odds feeds and wallets. */
  aliases?: string[]
  /** How to convert, when it isn't a straight copy (see ./map.ts transforms). */
  transform?: string
  note?: string
}

export interface FieldTableRow extends SchemaField, FieldRow {
  entity: string
}

export function fieldTable(): FieldTableRow[] {
  return allSchemaFields().map((f) => ({ ...f, entity: f.path.split('.')[0], ...(FIELD_ROWS[f.path] ?? {}) }))
}

export const missingRows = () => allSchemaFields().filter((f) => !FIELD_ROWS[f.path]).map((f) => f.path)
