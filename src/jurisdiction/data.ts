// The jurisdiction matrix, read from docs/research/jurisdictions.json (legal research, 2026-11-20)
// when this module loads. Not legal advice: a starting point for bet365's legal and compliance
// teams, who can override any cell with JURISDICTION_OVERRIDES. Grades: yes / likely allow;
// unclear / no block (see ./index.ts). Viewing odds is the exception: only "no" withholds it
// (oddsMayBeShown in ./approvalGate.ts).
import type { Capability, Helpline } from '../canonical/schemas'
import research from '../../docs/research/jurisdictions.json'

export type Grade = 'yes' | 'likely' | 'unclear' | 'no'

export interface JurisdictionRule {
  code: string
  name: string
  regulator: string
  minAge: number
  currency: string
  bet365Live: boolean | 'unclear'
  capabilities: Record<Capability, Grade>
  notes?: Partial<Record<Capability, string>>
  rules: string[]
  helpline: Helpline
  sources: string[]
}

/** A row of the research file: capabilities in camelCase, the helpline as one line of text. */
interface ResearchRow {
  code: string
  name: string
  regulator: string
  minAge: number | null
  bet365Live: boolean | 'unclear'
  capabilities: Record<string, Grade>
  rules: string[]
  helpline: string
  sources: string[]
}

const CAPABILITY: Record<string, Capability> = { viewOdds: 'view_odds', viewAccount: 'view_account', placePreMatch: 'place_pre_match', placeInPlay: 'place_in_play', cashOut: 'cash_out', promotions: 'promotions' }

const CURRENCY: Record<string, string> = { GB: 'GBP', IE: 'EUR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', ES: 'EUR', IT: 'EUR', DE: 'EUR', GR: 'EUR', DK: 'DKK', SE: 'SEK', NL: 'EUR', CY: 'EUR', FR: 'EUR', PE: 'PEN', AR: 'ARS', MX: 'MXN', BR: 'BRL', PT: 'EUR', CO: 'COP', CL: 'CLP', AT: 'EUR', MT: 'EUR', BG: 'EUR' }

/** US states and the international fallback bet in dollars; elsewhere the country's currency (GB-NIR is GB's). */
const currency = (code: string) => (code.startsWith('US-') || code.startsWith('XX') ? 'USD' : (CURRENCY[code] ?? CURRENCY[code.split('-')[0]] ?? 'USD'))

/** The helpline line split into a name (before any bracket or comma), a phone number if it has one, and the line itself. */
function helpline(line: string): Helpline {
  const phone = /(\+?\d[\d\- ]{6,}\d|1-800-[A-Z0-9-]+)/.exec(line)?.[0]
  return { name: line.split(' (')[0].split(',')[0].trim().slice(0, 80), ...(phone ? { phone } : {}), text: line.slice(0, 200) }
}

/** Why a capability is off, where the grade alone does not say. */
function notesFor(row: ResearchRow, capabilities: Record<Capability, Grade>): Partial<Record<Capability, string>> {
  const notes: Partial<Record<Capability, string>> = {}
  for (const [c, grade] of Object.entries(capabilities) as [Capability, Grade][]) {
    if (grade === 'unclear' && (c.startsWith('place') || c === 'cash_out'))
      notes[c] = row.code.startsWith('US-') || row.code.startsWith('CA-') ? 'needs regulator approval of assistant betting' : 'legal position unclear'
    if (grade === 'no' && c !== 'view_odds' && row.bet365Live === false) notes[c] = 'bet365 is not licensed here'
  }
  if (row.code === 'AU') notes.place_in_play = 'online in-play betting is banned (Interactive Gambling Act); phone only'
  if (row.code === 'US-WA') notes.view_odds = 'transmitting betting information online can be a felony in Washington'
  return notes
}

export const JURISDICTIONS: JurisdictionRule[] = (research as ResearchRow[]).map((row) => {
  const capabilities = Object.fromEntries(Object.entries(row.capabilities).map(([k, grade]) => [CAPABILITY[k], grade])) as Record<Capability, Grade>
  const notes = notesFor(row, capabilities)
  return {
    code: row.code,
    name: row.name,
    regulator: row.regulator,
    minAge: row.minAge ?? (row.code.startsWith('US-') ? 21 : 18),
    currency: currency(row.code),
    bet365Live: row.bet365Live,
    capabilities,
    ...(Object.keys(notes).length ? { notes } : {}),
    rules: row.rules,
    helpline: helpline(row.helpline),
    sources: row.sources,
  }
})
