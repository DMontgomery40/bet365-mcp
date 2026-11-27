import type { Capability } from '../canonical/schemas'
import type { Grade } from './data'

const REVIEW_REQUIRED = new Set<Capability>(['place_pre_match', 'place_in_play', 'cash_out'])

/**
 * What is only seen or read: odds, the customer's own account, and promotions. Through an
 * assistant these are restricted only where a grade says "no" (`oddsMayBeShown`): what is held
 * back by default is betting, and cashing out a bet. bet365's legal team tightens any of them per
 * jurisdiction with JURISDICTION_OVERRIDES.
 */
export const READ_ONLY_CAPABILITIES = new Set<Capability>(['view_odds', 'view_account', 'promotions'])

/**
 * Whether viewing odds through an assistant is allowed for a jurisdiction's effective grade (the
 * reviewed grade from JURISDICTION_OVERRIDES when there is one, otherwise the research grade).
 *
 * A line on a game is public information: what is restricted is betting, not seeing a price. So
 * prices are withheld only where the grade is "no", a place where the research found that showing
 * them is forbidden (Washington, where "transmitting betting information online can be a felony").
 * "unclear" means the research found no prohibition, which is the position of someone who is not
 * signed in, whose location is not known at all and who is shown prices. An undefined grade (an
 * account whose jurisdiction has no row) is the same: not known to be prohibited, so shown.
 */
export const oddsMayBeShown = (grade: Grade | undefined) => grade !== 'no'

/**
 * Whether a capability is on through assistants, from a jurisdiction's grades.
 *
 * In development `sandbox` mode (placeholder auth, no real device geolocation), location is not
 * load-bearing: every capability is enabled unless an explicit `JURISDICTION_OVERRIDES` entry is
 * set for that jurisdiction and capability.
 *
 * On the `internal` provider, viewing odds, the account and promotions follow `oddsMayBeShown`,
 * while betting and cash out require an explicit reviewed "yes" override: public legal research is
 * not an internal approval to expose wagering.
 */
export function isCapabilityEnabled(capability: Capability, researchGrade: Grade | undefined, provider: 'sandbox' | 'internal', reviewedGrade?: Grade): boolean {
  if (provider === 'sandbox') {
    if (reviewedGrade === undefined) return true
    if (READ_ONLY_CAPABILITIES.has(capability)) return oddsMayBeShown(reviewedGrade)
    return reviewedGrade === 'yes' || reviewedGrade === 'likely'
  }
  const grade = reviewedGrade ?? researchGrade
  if (READ_ONLY_CAPABILITIES.has(capability)) return oddsMayBeShown(grade)
  if (REVIEW_REQUIRED.has(capability)) return reviewedGrade === 'yes'
  return grade === 'yes' || grade === 'likely'
}
