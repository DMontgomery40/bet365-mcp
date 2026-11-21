// bet365's card on sports questions: when it may carry markets, and the customer's switch to stop it.
//
// sports_lookup (src/tools/lookup.ts) answers a question about a sport, a team, a player, a fixture
// or a score with the facts, and shows bet365's card for that game or player beside the answer.
// A line on a game is public information, so the card shows prices to everyone, signed in or not:
// there is no age, sign-in or marketing-consent gate on seeing them. The markets are left off, and
// the question is still answered with the facts and nothing that draws attention to betting, only
// when:
//
//   - the signed-in account is self-excluded, on a time-out, restricted or closed;
//   - the customer has told the assistant gambling is harming them: gambling_harm_support quiets
//     the cards for as long as it quiets the offers (quietSportsCards);
//   - the customer has turned the cards off (stop_sports_cards);
//   - the law where the customer is forbids showing odds through an assistant. That one is not the
//     card's own: it is the rule every tool that returns a price applies (`priceAccess` in
//     src/prices.ts, which also says why the three cases above stay with the card).
//
// A store that can't be read leaves the markets off: these are protections, so they fail closed.
// So does a store that forgets: on a deployment serving real accounts without a shared store
// (`realAccountsWithoutSharedStore` in src/config.ts) the stop and the quiet period can't be known,
// so a signed-in customer is shown no markets (`check_failed`), and stop_sports_cards says the
// choice could not be saved rather than that it was. gambling_harm_support answers in full either way.
// The card never carries promotions, boosts or bonus bets.
//
// The switch works like stop_suggestions (src/suggestions.ts): any signed-in connection may turn the
// cards off, whatever scopes it holds; nothing in the assistant can turn them back on, which is
// bet365's to offer in its own app (allowSportsCardsAgain); and it changes nothing about the account.
// The stop and the quiet period are kept as src/stopAndQuiet.ts keeps them, so no other write, and no
// two writes landing together, can undo either.
//
// The first time a signed-in customer is shown bet365's markets this way, the text says, once, that
// they can ask to stop them (firstShowing).
import type { Caller } from './providers/types'
import { getStore } from './store'
import { stopAndQuiet } from './stopAndQuiet'

const cards = stopAndQuiet({ off: (userId) => `sports-cards-off:${userId}`, quiet: (userId) => `sports-cards-quiet:${userId}` }, 'sports card')
/** Set once the customer has been told they can stop the cards. */
const toldKey = (userId: string) => `sports-cards-told:${userId}`

/** Why markets are off for this customer by their own choice or a quiet period, or null. Throws if the store can't be read. */
export async function sportsCardsHeld(userId: string, now = Date.now()): Promise<'turned_off' | 'support_period' | null> {
  const { off, quietUntil } = await cards.held(userId)
  return off ? 'turned_off' : quietUntil > now ? 'support_period' : null
}

/** No bet365 markets on sports answers for `days`. Only ever lengthens; never throws, because it rides on the support tool. */
export const quietSportsCards = cards.quiet

/** The customer said no more bet365 cards on sports questions. No tool undoes this. */
export const stopSportsCards = cards.stop

/**
 * bet365's cards on sports questions allowed again for a customer. Not reachable from any tool: it
 * is for bet365's own surfaces (a setting in its app, where the customer asks for it themselves) and
 * for tests. A quiet period after gambling_harm_support still runs its course.
 */
export const allowSportsCardsAgain = cards.allowAgain

/** True the first time this customer is shown bet365's markets on a sports answer, and never again. Never throws. */
export async function firstShowing(caller: Caller): Promise<boolean> {
  try {
    return await getStore().setIfAbsent(toldKey(caller.userId), new Date().toISOString())
  } catch {
    return false
  }
}
