// Where the assistant can do what. Every tool asks `availability()` before acting, and the answer
// rides along in results so the assistant can say plainly what isn't available and why.
//
// The matrix (./data.ts) comes from the legal research in docs/research/legal.md. It is a starting
// point for bet365's legal and compliance teams, not legal advice. The development sandbox uses
// research grades; internal wagering and cash out require explicit reviewed "yes" overrides.
// JURISDICTION_OVERRIDES can tighten or record reviewed decisions; a value that doesn't read as
// overrides turns off betting and cash out (see readOverrides) and fails the health check.
//
// What is only seen (odds, the customer's own account, promotions) is off only where the effective
// grade is "no" (`READ_ONLY_CAPABILITIES` and `oddsMayBeShown` in ./approvalGate.ts). Betting and
// cash out need "yes" or "likely". Which tools read `can.view_odds`, and how: src/prices.ts.
import type { Availability, Capability, Helpline } from '../canonical/schemas'
import { JURISDICTIONS, type Grade, type JurisdictionRule } from './data'
import { READ_ONLY_CAPABILITIES, isCapabilityEnabled, oddsMayBeShown } from './approvalGate'
import { accountProviderMode } from '../providers/mode'

export type { JurisdictionRule, Grade }
export { JURISDICTIONS }

const CAPABILITIES: Capability[] = ['view_odds', 'view_account', 'place_pre_match', 'place_in_play', 'cash_out', 'promotions']

const DEFAULT_HELPLINE: Helpline = { name: 'Gambling help', url: 'https://www.bet365.com', text: 'Find support in your area through bet365 Responsible Gambling.' }

const GRADES: Grade[] = ['yes', 'likely', 'unclear', 'no']
type Overrides = Record<string, Partial<Record<Capability, Grade>>>

/**
 * JURISDICTION_OVERRIDES as it reads now. Unset or blank is no overrides. A value that is set and
 * is not an object of capability grades is a problem, never "no overrides": an override written to
 * tighten a rule ("no in-play in GB") would otherwise be lost without a sound.
 */
function readOverrides(): { overrides: Overrides; problem?: string } {
  const raw = process.env.JURISDICTION_OVERRIDES?.trim()
  if (!raw) return { overrides: {} }
  const bad = (why: string) => ({
    overrides: {},
    problem: `JURISDICTION_OVERRIDES must be an object of capability grades, such as {"GB":{"place_in_play":"no"}}, but ${why}. Until it is fixed, betting and cash out are off through assistants; odds, the account and promotions follow the research grades.`,
  })
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return bad("it isn't valid JSON")
  }
  const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  if (!isObject(parsed)) return bad('it is not an object')
  for (const [code, grades] of Object.entries(parsed)) {
    if (!isObject(grades)) return bad(`"${code}" is not an object of grades`)
    for (const [capability, grade] of Object.entries(grades)) {
      if (!CAPABILITIES.includes(capability as Capability)) return bad(`"${code}" names "${capability}", which is not a capability (${CAPABILITIES.join(', ')})`)
      if (!GRADES.includes(grade as Grade)) return bad(`"${code}" grades ${capability} ${JSON.stringify(grade)}, which is not one of ${GRADES.join(', ')}`)
    }
  }
  return { overrides: parsed as Overrides }
}

const overrides = () => readOverrides().overrides

/** Why JURISDICTION_OVERRIDES can't be used, for the health check; null when it can (or is unset). */
export const overridesProblem = () => readOverrides().problem ?? null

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
    const read = readOverrides()
    const provider = accountProviderMode(process.env.BET365_ACCOUNT_PROVIDER)
    if (provider === 'sandbox' && !read.problem) {
      const reviewed = read.overrides[input.jurisdiction]
      for (const c of CAPABILITIES) can[c] = isCapabilityEnabled(c, undefined, provider, reviewed?.[c])
      const off = CAPABILITIES.filter((c) => !can[c])
      if (off.length) reasons.push(`${input.jurisdiction}: not available through an assistant: ${off.map((c) => LABEL[c]).join(', ')}.`)
    } else {
      // No row for this place: nothing is known about it, so no betting. What is only seen is shown
      // unless it is known to be prohibited, and nothing is known here.
      for (const c of READ_ONLY_CAPABILITIES) can[c] = isCapabilityEnabled(c, undefined, provider)
      reasons.push(`bet365 has no rules on record for ${input.jurisdiction}, so betting and cash out are not available through an assistant there.`)
    }
  } else {
    const read = readOverrides()
    const provider = accountProviderMode(process.env.BET365_ACCOUNT_PROVIDER)
    if (read.problem) {
      // Fail closed: the overrides that can't be read may have tightened betting or cash out here,
      // so both stay off. What is only seen keeps its research grade, under the same rule as
      // always: withheld only where that grade is "no".
      for (const c of READ_ONLY_CAPABILITIES) can[c] = oddsMayBeShown(r.capabilities[c])
      const seen = [...READ_ONLY_CAPABILITIES].filter((c) => !can[c])
      reasons.push(
        `${r.name}: betting and cash out are off through an assistant right now, because of a fault in bet365's settings for this service. Use bet365's own app for them.` +
          (seen.length ? ` Also not available here: ${seen.map((c) => LABEL[c] + (r.notes?.[c] ? ` (${r.notes[c]})` : '')).join(', ')}.` : ''),
      )
    } else {
      const reviewed = read.overrides[input.jurisdiction]
      for (const c of CAPABILITIES) can[c] = isCapabilityEnabled(c, r.capabilities[c], provider, reviewed?.[c])
      const off = CAPABILITIES.filter((c) => !can[c])
      if (off.length)
        reasons.push(`${r.name}: not available through an assistant: ${off.map((c) => LABEL[c] + (r.notes?.[c] ? ` (${r.notes[c]})` : '')).join(', ')}. Use bet365's own app for these.`)
    }
  }
  if (input.accountBlocked) {
    for (const c of ['place_pre_match', 'place_in_play', 'promotions'] as Capability[]) can[c] = false
    reasons.push(input.accountBlocked)
  }
  return { jurisdiction: input.jurisdiction, locationVerified: input.locationVerified, can, reasons, appLink: input.appLink }
}
