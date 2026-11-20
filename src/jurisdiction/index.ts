// Where the assistant can do what. Every tool asks `availability()` before acting, and the answer
// rides along in results so the assistant can say plainly what isn't available and why.
//
// The matrix (./data.ts) comes from the legal research in docs/research/legal.md. It is a starting
// point for bet365's legal and compliance teams, not legal advice. The development sandbox uses
// research grades; internal wagering, cash out and promotions require explicit reviewed "yes"
// overrides. JURISDICTION_OVERRIDES can tighten or record reviewed decisions.
import type { Availability, Capability, Helpline } from '../canonical/schemas'
import { JURISDICTIONS, type Grade, type JurisdictionRule } from './data'
import { isCapabilityEnabled } from './approvalGate'
import { accountProviderMode } from '../providers/mode'

export type { JurisdictionRule, Grade }
export { JURISDICTIONS }

const CAPABILITIES: Capability[] = ['view_odds', 'view_account', 'place_pre_match', 'place_in_play', 'cash_out', 'promotions']

const DEFAULT_HELPLINE: Helpline = { name: 'Gambling help', url: 'https://www.bet365.com', text: 'Find support in your area through bet365 Responsible Gambling.' }

function overrides(): Record<string, Partial<Record<Capability, Grade>>> {
  try {
    return JSON.parse(process.env.JURISDICTION_OVERRIDES || '{}')
  } catch {
    return {}
  }
}

export function rule(code: string | null | undefined): JurisdictionRule | null {
  if (!code) return null
  const base = JURISDICTIONS.find((j) => j.code === code)
  if (!base) return null
  const o = overrides()[code]
  return o ? { ...base, capabilities: { ...base.capabilities, ...o } } : base
}

export const allowed = (g: Grade | undefined) => g === 'yes' || g === 'likely'

const US_TZ: Record<string, string> = {
  ...Object.fromEntries(['NJ', 'PA', 'MI', 'WV', 'DC', 'OH', 'IN', 'NC', 'MD', 'VA', 'KY', 'NY', 'MA', 'CT', 'NH', 'RI', 'DE', 'ME', 'VT', 'FL', 'GA', 'SC'].map((s) => [s, 'America/New_York'])),
  ...Object.fromEntries(['IL', 'IA', 'KS', 'LA', 'TN', 'MO', 'AR', 'MS', 'AL', 'MN', 'OK', 'TX', 'WI', 'NE', 'SD', 'ND'].map((s) => [s, 'America/Chicago'])),
  ...Object.fromEntries(['CO', 'NM', 'UT', 'MT', 'WY', 'ID'].map((s) => [s, 'America/Denver'])),
  AZ: 'America/Phoenix', CA: 'America/Los_Angeles', NV: 'America/Los_Angeles', OR: 'America/Los_Angeles', WA: 'America/Los_Angeles', AK: 'America/Anchorage', HI: 'Pacific/Honolulu',
}
const TZ: Record<string, string> = {
  GB: 'Europe/London', 'GB-NIR': 'Europe/London', IE: 'Europe/Dublin', 'CA-ON': 'America/Toronto', 'CA-AB': 'America/Edmonton', AU: 'Australia/Sydney', NZ: 'Pacific/Auckland',
  ES: 'Europe/Madrid', IT: 'Europe/Rome', DE: 'Europe/Berlin', GR: 'Europe/Athens', DK: 'Europe/Copenhagen', SE: 'Europe/Stockholm', NL: 'Europe/Amsterdam', CY: 'Asia/Nicosia',
  FR: 'Europe/Paris', AT: 'Europe/Vienna', MT: 'Europe/Malta', BG: 'Europe/Sofia', PT: 'Europe/Lisbon', PE: 'America/Lima', 'AR-B': 'America/Argentina/Buenos_Aires',
  MX: 'America/Mexico_City', BR: 'America/Sao_Paulo', CO: 'America/Bogota', CL: 'America/Santiago',
}
/** The customer's time zone for kickoff times; UTC when we don't know where they are. */
export function timeZoneFor(code: string | null | undefined) {
  if (!code) return 'UTC'
  return code.startsWith('US-') ? (US_TZ[code.slice(3)] ?? 'UTC') : (TZ[code] ?? 'UTC')
}

export function currencyFor(code: string) {
  return rule(code)?.currency ?? 'USD'
}

export function helplineFor(code: string | null | undefined): Helpline {
  return rule(code)?.helpline ?? DEFAULT_HELPLINE
}

const LABEL: Record<Capability, string> = {
  view_odds: 'viewing odds',
  view_account: 'viewing the account',
  place_pre_match: 'placing pre-match bets',
  place_in_play: 'placing in-play bets',
  cash_out: 'cashing out',
  promotions: 'using promotions',
}

/**
 * What a customer can do here, now. Combines the jurisdiction matrix with the account's own
 * state. Location: the jurisdiction is the account's until a certified location check says
 * otherwise; placing waits for that check, which runs during confirmation.
 */
export function availability(input: {
  jurisdiction: string | null
  locationVerified: boolean
  accountBlocked?: string | null
  appLink?: string
}): Availability {
  const r = rule(input.jurisdiction)
  const can = Object.fromEntries(CAPABILITIES.map((c) => [c, false])) as Record<Capability, boolean>
  const reasons: string[] = []
  if (!input.jurisdiction) {
    // Not signed in: public odds only, with nothing implied about where betting is legal.
    can.view_odds = true
    reasons.push('Not signed in to bet365: odds only. Sign in to see the account and to bet where that is allowed.')
  } else if (!r) {
    reasons.push(`bet365 is not available through assistants in ${input.jurisdiction}.`)
  } else {
    const reviewed = overrides()[input.jurisdiction]
    const provider = accountProviderMode(process.env.BET365_ACCOUNT_PROVIDER)
    for (const c of CAPABILITIES) can[c] = isCapabilityEnabled(c, r.capabilities[c], provider, reviewed?.[c])
    const off = CAPABILITIES.filter((c) => !can[c])
    if (off.length)
      reasons.push(`${r.name}: not available through an assistant: ${off.map((c) => LABEL[c] + (r.notes?.[c] ? ` (${r.notes[c]})` : '')).join(', ')}. Use bet365's own app for these.`)
  }
  if (input.accountBlocked) {
    for (const c of ['place_pre_match', 'place_in_play', 'promotions'] as Capability[]) can[c] = false
    reasons.push(input.accountBlocked)
  }
  return { jurisdiction: input.jurisdiction, locationVerified: input.locationVerified, can, reasons, appLink: input.appLink }
}
