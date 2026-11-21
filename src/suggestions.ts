// The occasional offer of extra help: a review of how the customer's bets have gone, or a check
// of the latest team news for a game they are looking at.
//
// The server decides when one appears, never the model: left to itself a model offers every time
// or never. On a request served cards (`ToolContext.cards`, negotiated per request from the
// profile and the client's capabilities), cards show a quiet button (`ui/message` in
// `widgets/main.ts`) instead and this module returns `undefined`. On a request served text only,
// the offer rides on `structuredContent.suggestion` and appended text in `content`
// (`suggestionLine`), and is deliberately rare:
//
//   - only on a result it relates to: their bets or activity (the review), or a game that starts
//     within two days that they have just looked up (team news). Never on a bet slip.
//   - only when bet365 says this customer may be offered things (AccountProvider.suggestionsAllowed:
//     marketing consent and no safer-gambling or account flag); the answer defaults to no
//   - never for an account that isn't active, is on a time-out, is self-excluded or has used up a limit
//   - never within a day of a bet settling at a loss (lost, or cashed out for less than was staked),
//     whenever that bet was placed, and never for a while after any safer-gambling tool
//   - at most one offer of any kind in SUGGESTION_GAP_DAYS; a kind nobody took up three times
//     running is then offered once in SUGGESTION_BACKOFF_DAYS
//   - never again once the customer says so (stop_suggestions). Like a limit, the assistant can
//     switch offers off and cannot switch them back on; that is bet365's to offer in its own app.
//     The stop and the quiet periods are kept as src/stopAndQuiet.ts keeps them, so no other write
//     can undo either.
//   - only where the connection lists stop_suggestions, so whoever sees an offer can stop them
//   - never on a deployment that serves real accounts without a shared store: the stop and the
//     quiet periods live in the store, and there it forgets them (src/config.ts,
//     `realAccountsWithoutSharedStore`); stop_suggestions then says the stop could not be saved
//
// The team-news check itself is not a bet365 tool: the assistant looks with its own search, under
// the rules in skills/bet365-team-news. So the server cannot see whether that offer was taken up,
// and it simply becomes rarer: three times, then once in SUGGESTION_BACKOFF_DAYS.
//
// The wording is bet365's (SUGGESTION_BETTING_REVIEW_TEXT, SUGGESTION_TEAM_NEWS_TEXT).
// ASSISTANT_SUGGESTIONS chooses which kinds exist: on, off, or a list such as `betting_review`.
import * as z from 'zod'
import { config, realAccountsWithoutSharedStore } from './config'
import type { Bet, Event } from './canonical/schemas'
import type { Caller } from './providers/types'
import { getStore, withLock } from './store'
import { stopAndQuiet, type Held } from './stopAndQuiet'
import { cardsOf, type ToolContext } from './tools/define'

export const SUGGESTION_KINDS = ['betting_review', 'team_news'] as const
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number]

export const Suggestion = z
  .object({
    kind: z.enum(SUGGESTION_KINDS),
    say: z.string().describe('What to ask the customer, in these words or close to them'),
    tool: z.literal('get_betting_review').optional().describe('betting_review: the tool to use if they say yes. team_news has none: the assistant looks with its own search'),
  })
  .describe('An optional offer the assistant may make once in this conversation. Present only occasionally.')
export type Suggestion = z.infer<typeof Suggestion>

export const SUGGESTION_GAP_DAYS = 7
export const SUGGESTION_BACKOFF_DAYS = 60
/** Team news is "late" news: only offered for a game this close to starting. */
export const TEAM_NEWS_WINDOW_HOURS = 48
const IGNORED_BEFORE_BACKOFF = 3
const HOURS_AFTER_A_LOSS = 24
/** Bets read per page when looking for a recent loss, and the most pages read before giving up with no offer. */
export const SETTLED_PAGE_SIZE = 50
export const MAX_SETTLED_PAGES = 10
const DAY = 864e5

interface KindState {
  lastShownAt?: string
  /** Offers of this kind in a row that were not followed by the customer taking it up. */
  ignored: number
  uptakeAt?: string
}
interface State {
  /** The last offer of any kind: the gap between offers is shared. */
  lastShownAt?: string
  kinds: Partial<Record<SuggestionKind, KindState>>
}

/** The offer state. The customer's stop and the quiet periods are kept apart from it, where no write of it can touch them. */
const key = (userId: string) => `suggest:${userId}`
const offers = stopAndQuiet({ off: (userId) => `suggest-off:${userId}`, quiet: (userId) => `suggest-quiet:${userId}` }, 'suggestion')
const load = async (userId: string): Promise<State> => (await getStore().get<State>(key(userId))) ?? { kinds: {} }

/**
 * Change one customer's offer state. The read, the change and the write happen under a lock, so
 * two calls in flight cannot overwrite each other's offer or uptake. The stop and the quiet periods
 * are read under the same lock, fresh. Return null to leave the state as it is.
 */
async function update(userId: string, change: (s: State, b: Held) => State | null): Promise<State | null> {
  return withLock(key(userId), async () => {
    const [s, b] = await Promise.all([load(userId), offers.held(userId)])
    const next = change(s, b)
    if (next) await getStore().set(key(userId), next)
    return next
  })
}

/** Whether what the server remembers allows this kind of offer now, and how many it has ignored in a row. */
function due(s: State, b: Held, kind: SuggestionKind, now: number): { ok: boolean; ignored: number } {
  const k = s.kinds[kind] ?? { ignored: 0 }
  const tookUpLast = !!k.uptakeAt && !!k.lastShownAt && Date.parse(k.uptakeAt) >= Date.parse(k.lastShownAt)
  const ignored = !k.lastShownAt || tookUpLast ? 0 : k.ignored + 1
  const ok =
    !b.off &&
    !(b.quietUntil > now) &&
    !(s.lastShownAt && now - Date.parse(s.lastShownAt) < SUGGESTION_GAP_DAYS * DAY) &&
    !(ignored >= IGNORED_BEFORE_BACKOFF && k.lastShownAt && now - Date.parse(k.lastShownAt) < SUGGESTION_BACKOFF_DAYS * DAY)
  return { ok, ignored }
}

/** Whether this kind of offer may go on this result. Never throws: it rides on someone else's tool. */
async function offer(ctx: ToolContext, kind: SuggestionKind): Promise<boolean> {
  try {
    const caller = ctx.caller
    if (!caller || !config.suggestionKinds.includes(kind) || cardsOf(ctx)) return false
    // The customer's stop and the quiet periods live in the store. Where the store forgets them
    // (`realAccountsWithoutSharedStore` in src/config.ts), they can't be known: no offer at all.
    if (realAccountsWithoutSharedStore()) return false
    // Never an offer the customer could not refuse: this connection must list the tool that stops them.
    if (!ctx.platform.tools.includes('stop_suggestions')) return false
    const now = Date.now()
    if (!due(await load(caller.userId), await offers.held(caller.userId), kind, now).ok) return false

    const { account, betting, saferGambling } = ctx.providers
    if (!(await account.suggestionsAllowed(caller))) return false
    if ((await account.getAccount(caller)).status !== 'active') return false
    const sg = await saferGambling.getStatus(caller)
    if (sg.selfExcluded || sg.timeOutUntil || sg.limits.some((l) => l.remaining && l.remaining.minor <= 0)) return false
    // Anything that settled in the last day, whenever it was placed, read a page at a time to the
    // end (as get_betting_review does). More than MAX_SETTLED_PAGES pages, or a service that keeps
    // returning the same page, and there is no offer: a loss must never go unseen.
    const settledFrom = new Date(now - HOURS_AFTER_A_LOSS * 3600e3).toISOString()
    const justSettled: Bet[] = []
    const seen = new Set<string>()
    let after: { placedAt: string; betId: string } | undefined
    for (let pages = 0; ; pages++) {
      if (pages === MAX_SETTLED_PAGES) return false
      const page = await betting.listBets(caller, { status: 'settled', limit: SETTLED_PAGE_SIZE, settledFrom, after })
      const fresh = page.filter((b) => !seen.has(b.betId))
      for (const b of fresh) seen.add(b.betId)
      justSettled.push(...fresh)
      const last = page.at(-1)
      if (page.length < SETTLED_PAGE_SIZE || !last) break
      if (!fresh.length) return false
      after = { placedAt: last.placedAt, betId: last.betId }
    }
    const staked = (b: Bet) => (b.bonusBetUsed ? 0 : (b.originalStake ?? b.stake).minor)
    if (justSettled.some((b) => b.status === 'lost' || (b.status !== 'void' && (b.returned?.minor ?? 0) < staked(b)))) return false
    // A review needs something to review.
    if (kind === 'betting_review' && !justSettled.length && !(await betting.listBets(caller, { status: 'settled', limit: 1 })).length) return false

    // Decide and record in one step, against the state as it is now: a stop, a quiet period or
    // another call's offer may have landed while the checks above were running.
    const shownAt = new Date(now).toISOString()
    const recorded = await update(caller.userId, (s, b) => {
      const d = due(s, b, kind, now)
      return d.ok ? { ...s, lastShownAt: shownAt, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], lastShownAt: shownAt, ignored: d.ignored } } } : null
    })
    return !!recorded
  } catch (e) {
    console.error('[bet365-mcp] suggestion check failed', e)
    return false
  }
}

/** The offer of a betting review to attach to this result, or nothing. */
export async function bettingReviewSuggestion(ctx: ToolContext): Promise<Suggestion | undefined> {
  return (await offer(ctx, 'betting_review')) ? { kind: 'betting_review', say: config.suggestionText, tool: 'get_betting_review' } : undefined
}

/** The offer of a team-news check for a game the customer has just looked up, or nothing. */
export async function teamNewsSuggestion(ctx: ToolContext, event: Pick<Event, 'status' | 'startsAt'>): Promise<Suggestion | undefined> {
  const untilStart = Date.parse(event.startsAt) - Date.now()
  if (event.status !== 'pre_match' || !(untilStart > 0 && untilStart <= TEAM_NEWS_WINDOW_HOURS * 3600e3)) return undefined
  return (await offer(ctx, 'team_news')) ? { kind: 'team_news', say: config.teamNewsText } : undefined
}

const STOP = 'If they would rather not get offers like this, stop_suggestions turns them off.'

/** How the offer reads to the model, appended to the tool's text. */
export const suggestionLine = (s: Suggestion | undefined) =>
  !s
    ? ''
    : s.kind === 'team_news'
    ? `\nOptional, once: if it fits the conversation you can ask the customer "${s.say}" If they say yes, look with your own search and report only what an official or a named source has said, with the source and when; do not suggest a bet. Leave it out if it doesn't fit. ${STOP}`
    : `\nOptional, once: if it fits the conversation you can ask the customer "${s.say}" and use ${s.tool} if they say yes. Leave it out if it doesn't fit. ${STOP}`

/** The customer asked for a review: the last offer of one (if any) was wanted. */
export async function recordReviewUptake(caller: Caller) {
  try {
    await update(caller.userId, (s) => ({ ...s, kinds: { ...s.kinds, betting_review: { ...s.kinds.betting_review, uptakeAt: new Date().toISOString(), ignored: 0 } } }))
  } catch (e) {
    console.error('[bet365-mcp] suggestion uptake not recorded', e)
  }
}

/** A safer-gambling tool was used: no offers for `days`. Only ever extends the quiet period. Never throws. */
export const quietSuggestions = offers.quiet

/** The customer said no more offers, of any kind. There is no tool that undoes this. */
export const stopSuggestions = offers.stop

/**
 * Offers allowed again for a customer. Not reachable from any tool: it is for bet365's own
 * surface (a setting in its app, where the customer asks for it themselves) and for tests.
 */
export const allowSuggestionsAgain = offers.allowAgain
