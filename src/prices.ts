// Who is shown bet365's prices through an assistant. One decision, made here, for every tool that
// returns a price: the sports card (`gate` in src/tools/lookup.ts), the odds tools
// (src/tools/odds.ts, src/tools/sports.ts), the bet slip (`quote_bet_slip`) and a price alert
// (`create_alert`). They all call `priceAccess`, so they cannot drift apart again.
//
// A line on a game is public information. What is restricted is betting, not seeing a price, so
// prices are shown to everyone, signed in or not, of any age, as a search engine's sports panel
// would show them. They are withheld for a stated reason only:
//
//   - not_offered_here: where the customer is, the law forbids showing them through an assistant.
//     That is `availability.can.view_odds`, which is false only where the effective grade for
//     viewing odds is "no" (`oddsMayBeShown` in src/jurisdiction/approvalGate.ts). "unclear" and
//     a place with no row show prices, as they are shown to someone whose location is not known.
//   - check_failed: the customer is signed in and what applies to them could not be read. Their
//     location decides the rule above, so with it unknown nothing is shown until it can be read.
//
// Why the sports card has three more reasons that are not here. The card holds its markets back
// for an account that is self-excluded, on a time-out, restricted or closed; during the quiet
// period after `gambling_harm_support`; and once the customer has asked `stop_sports_cards` to
// stop them (src/sportsCards.ts). Each of those is about what bet365 volunteers beside an answer
// the customer did not ask to be priced. A customer who asks for odds outright, by calling an
// odds tool, has asked, and is answered: the same as if they had looked them up on bet365's
// public site. So those three stay with the card and are not applied here.
//
// Where prices are withheld a tool still answers. It returns what is not a price (the games, start
// times, scores, runners) with no prices and no markets, sets `pricesWithheld` in its structured
// result, and says why in its text, in the customer's terms. That is an answer, not a failure, so
// it is not an `isError` result. The two exceptions are tools that have nothing but prices to give:
// `quote_bet_slip`, whose output is a priced slip, and a price alert; those refuse with
// `JURISDICTION_BLOCKED` (or `UPSTREAM_UNAVAILABLE` when the check failed).
import * as z from 'zod'
import type { Availability, Capability } from './canonical/schemas'
import { rule } from './jurisdiction'
import { availabilityFor, type ToolContext } from './tools/define'

/** The optional field every price-returning tool adds to its `outputSchema` for this. */
export const PricesWithheld = z
  .object({
    reason: z
      .enum(['not_offered_here', 'check_failed'])
      .describe("not_offered_here: the law where the customer is forbids showing odds through an assistant. check_failed: bet365 could not check what applies to this signed-in customer just now"),
    message: z.string().describe("Why no prices are shown, in the customer's terms: tell them this, and give the rest of the answer"),
  })
  .describe('Present only when no prices are shown. The rest of the result is still the answer, without prices or markets')
export type PricesWithheld = z.infer<typeof PricesWithheld>

export type PriceAccess = { show: true; availability: Availability } | { show: false; availability: Availability; withheld: PricesWithheld }

const NOTHING = Object.fromEntries((['view_odds', 'view_account', 'place_pre_match', 'place_in_play', 'cash_out', 'promotions'] as Capability[]).map((c) => [c, false])) as Record<Capability, boolean>

/**
 * Whether bet365's prices may be shown to this caller now, with the availability it was read from.
 * Never throws: a check that can't be made withholds prices, with `check_failed`, and stands in an
 * availability that allows nothing, so a tool that returns `availability` still has one to return.
 */
export async function priceAccess(ctx: Pick<ToolContext, 'caller' | 'providers'>): Promise<PriceAccess> {
  let availability: Availability
  try {
    availability = await availabilityFor(ctx.caller, ctx.providers)
  } catch (e) {
    console.error('[bet365-mcp] availability not read, so no prices', e)
    const message = "bet365 couldn't check what can be shown for this account just now, so no odds are shown. That is a fault on bet365's side; try again shortly."
    return { show: false, availability: { jurisdiction: null, locationVerified: false, can: { ...NOTHING }, reasons: [message] }, withheld: { reason: 'check_failed', message } }
  }
  if (availability.can.view_odds) return { show: true, availability }
  // Only a signed-in customer has a jurisdiction, so only they can get here.
  const r = rule(availability.jurisdiction)
  const where = r?.name ?? availability.jurisdiction ?? 'this location'
  const note = r?.notes?.view_odds
  const message = `bet365 can't show odds through an assistant in ${where}${note ? `: ${note}` : ''}.`
  return { show: false, availability, withheld: { reason: 'not_offered_here', message } }
}
