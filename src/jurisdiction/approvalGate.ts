import type { Capability } from '../canonical/schemas'
import type { Grade } from './data'

const REVIEW_REQUIRED = new Set<Capability>(['place_pre_match', 'place_in_play', 'cash_out', 'promotions'])

/** Public legal research is not an internal approval to expose wagering or offers. */
export function isCapabilityEnabled(capability: Capability, researchGrade: Grade | undefined, provider: 'sandbox' | 'internal', reviewedGrade?: Grade): boolean {
  if (provider === 'internal' && REVIEW_REQUIRED.has(capability)) return reviewedGrade === 'yes'
  const grade = reviewedGrade ?? researchGrade
  return grade === 'yes' || grade === 'likely'
}
