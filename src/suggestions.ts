// The occasional offer of a betting review ("want me to break down how your bets have gone?").
//
// The server decides when it appears, never the model: left to itself a model offers every time
// or never. Hosts that show cards get a quiet button on the bets card instead (widgets/main.ts),
// which needs no limit. This is for hosts that show text only, and it is deliberately rare:
//
//   - only on results where it relates to what the customer just asked (their bets, their activity)
//   - only when bet365 says this customer may be offered things (AccountProvider.suggestionsAllowed:
//     marketing consent and no safer-gambling or account flag); the answer defaults to no
//   - never for an account that isn't active, is on a time-out, is self-excluded or has used up a limit
//   - never within a day of a bet settling at a loss (lost, or cashed out for less than was staked),
//     whenever that bet was placed, and never for a while after any safer-gambling tool
//   - at most once in SUGGESTION_GAP_DAYS; after three offers nobody took up, once in SUGGESTION_BACKOFF_DAYS
//   - never again once the customer says so (stop_suggestions). Like a limit, the assistant can
//     switch offers off and cannot switch them back on; that is bet365's to offer in its own app.
//
// The wording is bet365's (SUGGESTION_BETTING_REVIEW_TEXT). ASSISTANT_SUGGESTIONS=off removes it for everyone.
import * as z from 'zod'
import { config } from './config'
import type { Caller } from './providers/types'
import { getStore } from './store'
import type { ToolContext } from './tools/define'

export const Suggestion = z
  .object({
    kind: z.literal('betting_review'),
    say: z.string().describe('What to ask the customer, in these words or close to them'),
    tool: z.literal('get_betting_review').describe('The tool to use if they say yes'),
  })
  .describe('An optional offer the assistant may make once in this conversation. Present only occasionally.')
export type Suggestion = z.infer<typeof Suggestion>

export const SUGGESTION_GAP_DAYS = 7
export const SUGGESTION_BACKOFF_DAYS = 60
const IGNORED_BEFORE_BACKOFF = 3
const HOURS_AFTER_A_LOSS = 24
const DAY = 864e5

interface State {
  lastShownAt?: string
  /** Offers in a row that were not followed by a review. */
  ignored: number
  uptakeAt?: string
  off?: boolean
  quietUntil?: string
}

const key = (userId: string) => `suggest:${userId}`
const load = async (userId: string): Promise<State> => (await getStore().get<State>(key(userId))) ?? { ignored: 0 }
const save = (userId: string, s: State) => getStore().set(key(userId), s)

/** The offer to attach to this result, or nothing. Never throws: it rides on someone else's tool. */
export async function bettingReviewSuggestion(ctx: ToolContext): Promise<Suggestion | undefined> {
  try {
    const caller = ctx.caller
    if (!caller || !config.suggestions || ctx.platform.widgets !== 'none') return undefined
    const now = Date.now()
    const s = await load(caller.userId)
    if (s.off) return undefined
    if (s.quietUntil && Date.parse(s.quietUntil) > now) return undefined
    const tookUpLast = !!s.uptakeAt && !!s.lastShownAt && Date.parse(s.uptakeAt) >= Date.parse(s.lastShownAt)
    const ignored = !s.lastShownAt || tookUpLast ? 0 : s.ignored + 1
    const gapDays = ignored >= IGNORED_BEFORE_BACKOFF ? SUGGESTION_BACKOFF_DAYS : SUGGESTION_GAP_DAYS
    if (s.lastShownAt && now - Date.parse(s.lastShownAt) < gapDays * DAY) return undefined

    const { account, betting, saferGambling } = ctx.providers
    if (!(await account.suggestionsAllowed(caller))) return undefined
    if ((await account.getAccount(caller)).status !== 'active') return undefined
    const sg = await saferGambling.getStatus(caller)
    if (sg.selfExcluded || sg.timeOutUntil || sg.limits.some((l) => l.remaining && l.remaining.minor <= 0)) return undefined
    // Anything that settled in the last day, whenever it was placed. A loss is money down: a
    // losing bet, or a cash out for less than was staked.
    const justSettled = await betting.listBets(caller, { status: 'settled', limit: 50, settledFrom: new Date(now - HOURS_AFTER_A_LOSS * 3600e3).toISOString() })
    const staked = (b: (typeof justSettled)[number]) => (b.bonusBetUsed ? 0 : (b.originalStake ?? b.stake).minor)
    if (justSettled.some((b) => b.status !== 'void' && (b.returned?.minor ?? 0) < staked(b))) return undefined
    // And there has to be something to review.
    if (!justSettled.length && !(await betting.listBets(caller, { status: 'settled', limit: 1 })).length) return undefined

    await save(caller.userId, { ...s, lastShownAt: new Date(now).toISOString(), ignored })
    return { kind: 'betting_review', say: config.suggestionText, tool: 'get_betting_review' }
  } catch (e) {
    console.error('[bet365-mcp] suggestion check failed', e)
    return undefined
  }
}

/** How the offer reads to the model, appended to the tool's text. */
export const suggestionLine = (s: Suggestion | undefined) =>
  s ? `\nOptional, once: if it fits the conversation you can ask the customer "${s.say}" and use ${s.tool} if they say yes. Leave it out if it doesn't fit. If they would rather not get offers like this, stop_suggestions turns them off.` : ''

/** The customer asked for a review: the last offer (if any) was wanted. */
export async function recordReviewUptake(caller: Caller) {
  try {
    const s = await load(caller.userId)
    await save(caller.userId, { ...s, uptakeAt: new Date().toISOString(), ignored: 0 })
  } catch (e) {
    console.error('[bet365-mcp] suggestion uptake not recorded', e)
  }
}

/** A safer-gambling tool was used: no offers for a while. Only ever extends the quiet period. */
export async function quietSuggestions(caller: Caller | null, days: number) {
  if (!caller) return
  try {
    const s = await load(caller.userId)
    const until = Math.max(Date.now() + days * DAY, s.quietUntil ? Date.parse(s.quietUntil) : 0)
    await save(caller.userId, { ...s, quietUntil: new Date(until).toISOString() })
  } catch (e) {
    console.error('[bet365-mcp] suggestion quiet period not recorded', e)
  }
}

/** The customer said no more offers. There is no tool that undoes this. */
export async function stopSuggestions(caller: Caller) {
  const s = await load(caller.userId)
  await save(caller.userId, { ...s, off: true })
}

/**
 * Offers allowed again for a customer. Not reachable from any tool: it is for bet365's own
 * surface (a setting in its app, where the customer asks for it themselves) and for tests.
 */
export async function allowSuggestionsAgain(userId: string) {
  const s = await load(userId)
  await save(userId, { ...s, off: false })
}
