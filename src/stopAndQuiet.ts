// A customer's stop on something the server shows them unasked (bet365's cards on sports answers in
// src/sportsCards.ts, offers of extra help in src/suggestions.ts), and the quiet periods after a
// safer-gambling tool. Each side names its own two keys:
//
//   - the stop has a key of its own: only `stop` writes it and only `allowAgain` removes it, so no
//     other write can undo it. Nothing in the assistant can call `allowAgain`: turning things back
//     on is bet365's to offer in its own app.
//   - quiet periods are appended to a list nothing else writes, never rewritten. Each entry carries
//     the longest end seen so far, so trimming the list never drops it and two landing together
//     keep the longer: a quiet period only ever lengthens.
import type { Caller } from './providers/types'
import { getStore } from './store'

const DAY = 864e5
const QUIET_KEPT = 20

/** Whether the customer has stopped it, and when the longest quiet period ends (0: none). */
export interface Held {
  off: boolean
  quietUntil: number
}

const longest = (ends: string[]) => Math.max(0, ...ends.map((q) => Date.parse(q)).filter(Number.isFinite))

/** `what` names it in the log line when a quiet period can't be recorded. */
export function stopAndQuiet(keys: { off: (userId: string) => string; quiet: (userId: string) => string }, what: string) {
  return {
    /** Throws if the store can't be read, so a caller that is protecting someone fails closed. */
    async held(userId: string): Promise<Held> {
      const [off, quiet] = await Promise.all([getStore().get<unknown>(keys.off(userId)), getStore().list<string>(keys.quiet(userId), QUIET_KEPT)])
      // Anything stored at the stop's key is a stop.
      return { off: off !== null, quietUntil: longest(quiet) }
    },
    /** Quiet for `days`. Tried twice; never throws, because it rides on a tool that must answer. */
    async quiet(caller: Caller | null, days: number) {
      if (!caller) return
      const until = Date.now() + days * DAY
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const end = Math.max(until, longest(await getStore().list<string>(keys.quiet(caller.userId), QUIET_KEPT)))
          await getStore().push(keys.quiet(caller.userId), new Date(end).toISOString(), QUIET_KEPT)
          return
        } catch (e) {
          if (attempt) console.error(`[bet365-mcp] ${what} quiet period not recorded`, e)
        }
      }
    },
    /** The customer's stop. Throws if it can't be saved. */
    async stop(caller: Caller) {
      await getStore().set(keys.off(caller.userId), true)
    },
    /** The only thing that removes a stop. A quiet period still runs its course. */
    async allowAgain(userId: string) {
      await getStore().del(keys.off(userId))
    },
  }
}
