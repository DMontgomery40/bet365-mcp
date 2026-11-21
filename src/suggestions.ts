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
//     The stop has a key of its own that only allowSuggestionsAgain removes, so no other write
//     can undo it.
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
  /** Where an earlier version kept the customer's stop. Still honoured; the stop now lives at `offKey`. */
  off?: boolean
  quietUntil?: string
}

const key = (userId: string) => `suggest:${userId}`
/**
 * The customer's stop, on its own: written by stopSuggestions, removed only by
 * allowSuggestionsAgain, and otherwise only read. No write of the offer state can touch it.
 */
const offKey = (userId: string) => `suggest-off:${userId}`
/**
 * Quiet periods recorded when the lock on the offer state couldn't be had. Appended to, never
 * rewritten, so no other write can lose one; the longest end counts.
 */
const quietKey = (userId: string) => `suggest-quiet:${userId}`
const QUIET_KEPT = 20

/** What stops offers whatever the offer state says: the customer's stop, and the longest quiet period kept apart from it. */
interface Blocks {
  off: boolean
  quietUntil: number
}
async function blocks(userId: string): Promise<Blocks> {
  const [off, quiet] = await Promise.all([getStore().get<unknown>(offKey(userId)), getStore().list<string>(quietKey(userId), QUIET_KEPT)])
  // Anything stored at the stop's key is a stop: it fails closed.
  return { off: off !== null, quietUntil: Math.max(0, ...quiet.map((q) => Date.parse(q)).filter(Number.isFinite)) }
}
async function load(userId: string): Promise<State> {
  const raw = (await getStore().get<Partial<State> & Partial<KindState>>(key(userId))) ?? {}
  // The first version kept only the betting review, with its fields at the top level.
  const kinds = raw.kinds ?? (raw.ignored !== undefined || raw.uptakeAt ? { betting_review: { lastShownAt: raw.lastShownAt, ignored: raw.ignored ?? 0, uptakeAt: raw.uptakeAt } } : {})
  return { lastShownAt: raw.lastShownAt, kinds, off: raw.off, quietUntil: raw.quietUntil }
}

/**
 * Change one customer's offer state. The read, the change and the write happen under a lock, so
 * two calls in flight cannot overwrite each other: an offer check that started first can never
 * undo a quiet period that arrived while it was running. The stop and the quiet periods kept apart
 * are read under the same lock, fresh. Return null to leave the state as it is.
 */
async function update(userId: string, change: (s: State, b: Blocks) => State | null): Promise<State | null> {
  return withLock(key(userId), async () => {
    const [s, b] = await Promise.all([load(userId), blocks(userId)])
    const next = change(s, b)
    if (next) await getStore().set(key(userId), next)
    return next
  })
}

/** Whether what the server remembers allows this kind of offer now, and how many it has ignored in a row. */
function due(s: State, b: Blocks, kind: SuggestionKind, now: number): { ok: boolean; ignored: number } {
  const k = s.kinds[kind] ?? { ignored: 0 }
  const tookUpLast = !!k.uptakeAt && !!k.lastShownAt && Date.parse(k.uptakeAt) >= Date.parse(k.lastShownAt)
  const ignored = !k.lastShownAt || tookUpLast ? 0 : k.ignored + 1
  const ok =
    !s.off &&
    !b.off &&
    !(b.quietUntil > now) &&
    !(s.quietUntil && Date.parse(s.quietUntil) > now) &&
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
    if (!due(await load(caller.userId), await blocks(caller.userId), kind, now).ok) return false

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

/**
 * A safer-gambling tool was used: no offers for a while. Only ever extends the quiet period. If the
 * lock can't be had (busy, or the store failing), the offer state is not rewritten without it: a
 * write landing in between would be undone, or would undo this. The quiet period is appended to a
 * list of its own instead, which nothing else writes. Never throws.
 */
export async function quietSuggestions(caller: Caller | null, days: number) {
  if (!caller) return
  const until = Date.now() + days * DAY
  try {
    await update(caller.userId, (s) => ({ ...s, quietUntil: new Date(Math.max(until, s.quietUntil ? Date.parse(s.quietUntil) : 0)).toISOString() }))
  } catch (e) {
    try {
      // The longest end seen so far goes on again, so trimming the list never drops the longest.
      const longest = Math.max(until, (await blocks(caller.userId)).quietUntil)
      await getStore().push(quietKey(caller.userId), new Date(longest).toISOString(), QUIET_KEPT)
    } catch {
      console.error('[bet365-mcp] suggestion quiet period not recorded', e)
    }
  }
}

/** The customer said no more offers, of any kind. There is no tool that undoes this. */
export async function stopSuggestions(caller: Caller) {
  await getStore().set(offKey(caller.userId), true)
}

/**
 * Offers allowed again for a customer. Not reachable from any tool: it is for bet365's own
 * surface (a setting in its app, where the customer asks for it themselves) and for tests. The
 * only thing that removes a stop, including one an earlier version kept in the offer state.
 */
export async function allowSuggestionsAgain(userId: string) {
  await getStore().del(offKey(userId))
  await update(userId, (s) => ({ ...s, off: false }))
}
