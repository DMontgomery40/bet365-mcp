import type { Capability } from '../canonical/schemas'
import type { Grade } from './data'

const REVIEW_REQUIRED = new Set<Capability>(['place_pre_match', 'place_in_play', 'cash_out', 'promotions'])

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
 * Viewing odds follows `oddsMayBeShown`, on every provider. Everything else needs "yes" or
 * "likely", so "unclear" stays off; and on the internal provider betting, cash out and promotions
 * need a reviewed "yes": public legal research is not an internal approval to expose wagering or
 * offers.
 */
export function isCapabilityEnabled(capability: Capability, researchGrade: Grade | undefined, provider: 'sandbox' | 'internal', reviewedGrade?: Grade): boolean {
  const grade = reviewedGrade ?? researchGrade
  if (capability === 'view_odds') return oddsMayBeShown(grade)
  if (provider === 'internal' && REVIEW_REQUIRED.has(capability)) return reviewedGrade === 'yes'
  return grade === 'yes' || grade === 'likely'
}
