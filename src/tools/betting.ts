// Bet slips, placement, approvals, cash out, and Edit Bet. The assistant can quote, request, and
// cancel; money never moves on the model's say-so, and only the customer approves on bet365 (see
// `src/betting/confirm.ts`). Two MCP 2026-07-28 patterns shape these tools:
// 1. URL-mode elicitation (`elicitation/create`, `mode: "url"`) via `input_required` (MRTR) with a
//    signed `requestState`, so approval happens out-of-band on a bet365 page.
// 2. Idempotency of repeated `tools/call` requests: stateless MCP has no resumable SSE streams, so
//    a dropped stream is re-sent as a new call, and MRTR repeats `tools/call` by design. Every
//    money action is therefore keyed on a server-chosen ID (`quoteId`, cash-out request, edit ID).
// - URL-mode elicitation: https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#url-mode-elicitation-requests
// - MRTR & `requestState`: https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
// - Dropped streams & retries: https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http#receiving-messages
// - Explicit state IDs: https://modelcontextprotocol.io/specification/2026-07-28/server/tools#stateful-tools
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors'
import { money, moneyFromMajor, showPrice } from '../canonical/price'
import { Availability, Bet, CashOutOffer, PriceChangePolicy, Quote, QuoteRequest, type Money, type OddsFormat } from '../canonical/schemas'
import { SPORT_CATALOG, sportFromText } from '../canonical/sports'
import { sign, verify } from '../auth/tokens'
import { approvalTried, betOutcome, buildQuote, claimQuote, forConnection, lastKnownOutcome, loadQuote, refusalFor, quoteState, recoverPlacement, updateQuote, audit, UNRESOLVED_BET, type QuoteRecord } from '../betting/quote'
import { CASH_OUT_UNRESOLVED, cashOutUnresolved, confirmUrl, EDIT_UNRESOLVED, loadCashOutRequest, newCashOutRequest, pendingIndex, saveCashOutRequest, trackPending, type CashOutRequest } from '../betting/confirm'
import { checkEdit, loadEditRequest, newEditId, recoverEdit, saveEditRequest, type EditRequest } from '../betting/edit'
import type { BetHistoryQuery } from '../providers/types'
import { realAccountsWithoutSharedStore } from '../config'
import { priceAccess } from '../prices'
import { getStore, withLock } from '../store'
import { Suggestion, bettingReviewSuggestion, suggestionLine } from '../suggestions'
import { timeZoneFor } from '../jurisdiction'
import { parseDay } from './review'
import type { Caller } from '../providers/types'
import { availabilityFor, defineTool, oddsFormatFor, ok, requireCapability, requireCaller, type InputRequired, type ToolContext, type ToolResult } from './define'

const describeQuote = (q: Quote, format: OddsFormat) => {
  const legs = q.legs.map((l) => `${l.label} ${showPrice(l.price, format)}`).join(' + ')
  const kind = q.betType === 'single' ? (q.betCount > 1 ? `${q.betCount} singles` : 'Single') : q.betType.replace(/_/g, ' ')
  const price = q.combinedPrice ? ` at ${showPrice(q.combinedPrice, format)}` : ''
  return `${kind}: ${legs}${price}. Stake ${q.totalStake.display}${q.bonusBet ? ' (bonus bet)' : ''}, returns ${q.potentialReturn.display}${q.boost ? ` including ${q.boost.description}` : ''}.`
}

const words = (s: string) => s.replace(/_/g, ' ')

/**
 * A bet in one line of text, with the id the next call needs. What its status means comes from
 * `betOutcome`, the one mapping: a bet bet365 rejected or hasn't accepted is never called placed.
 */
const betLine = (b: Bet, format: OddsFormat) => {
  const o = betOutcome(b)
  const outcome =
    o.status === 'failed' ? `${o.title.toLowerCase()}: bet365 did not accept it, nothing was staked`
    : o.status === 'pending_acceptance' ? `${o.title.toLowerCase()}, would return ${b.potentialReturn.display}`
    : b.status === 'open' || b.status === 'partially_cashed_out'
      ? `${words(b.status)}, returns ${b.potentialReturn.display}${b.cashOut?.available ? ', cash out available' : ''}`
      : `${words(b.status)}${b.returned?.minor ? `, returned ${b.returned.display}` : ''}`
  return `${b.reference} ${words(b.betType)}: ${b.legs.map((l) => l.label).join(' + ')}${b.price ? ` at ${showPrice(b.price, format)}` : ''}, stake ${(b.originalStake ?? b.stake).display}, ${outcome}, ${o.status === 'placed' ? 'placed' : 'sent'} ${b.placedAt.slice(0, 10)} [${b.betId}]`
}

/** Find a bet by its id or by the reference on the customer's receipt (which is what they read out). */
export async function findBet(ctx: ToolContext, caller: Caller, idOrReference: string): Promise<Bet | null> {
  const { betting } = ctx.providers
  const byId = await betting.getBet(caller, idOrReference)
  if (byId) return byId
  const wanted = idOrReference.trim().toUpperCase()
  // A receipt can be for any bet, however old: page through the whole history, not just the newest.
  let after: BetHistoryQuery['after']
  for (let page = 0; page < 200; page++) {
    const bets = await betting.listBets(caller, { status: 'all', limit: 50, after })
    const hit = bets.find((b) => b.reference.toUpperCase() === wanted)
    if (hit) return hit
    const last = bets.at(-1)
    // The end of the history, or a page that doesn't move on.
    if (bets.length < 50 || !last || (after && last.betId === after.betId && last.placedAt === after.placedAt)) return null
    after = { placedAt: last.placedAt, betId: last.betId }
  }
  return null
}
const BetRef = z.string().min(1).max(100).describe('The bet id, or the bet reference from the receipt')

/** Money actions refuse with real accounts and no shared store: a lost idempotency record could act twice (see `src/config.ts`). */
function requireSharedStore() {
  if (realAccountsWithoutSharedStore())
    throw new Bet365Error('NOT_WIRED', "Betting, cash out and Edit Bet are switched off on this server until bet365 connects a shared store: without one, a repeated request could be acted on twice. Nothing was done. The customer can use bet365's own app.")
}

/**
 * Checks whether this request's client declared URL-mode elicitation in
 * `_meta["io.modelcontextprotocol/clientCapabilities"]`. Servers MUST NOT send an elicitation mode
 * the client did not declare (https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#capabilities).
 * As of November 2026, hosted Claude apps and Grok do not document elicitation (docs/research/mcp-protocol.md, Not verified #3, #6).
 */
const canOpenUrl = (ctx: ToolContext) => !!(ctx.clientCapabilities?.elicitation as Record<string, unknown> | undefined)?.url

/**
 * Hands the customer off to approve on bet365 via MCP URL-mode elicitation (`input_required` MRTR)
 * when the client supports it; returns `null` otherwise so the tool falls back to a link in its
 * result. `url` carries a signed request reference, not a session; the page it opens MUST verify
 * the browser's own sign-in
 * (https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#safe-url-handling).
 * The development page does.
 * `requestState` is signed (user, tool, request ID, 900s expiry) because it is the only memory
 * across the stateless round trip and comes back through the client as untrusted input.
 */
function approvalStep(ctx: ToolContext, caller: Caller, tool: string, id: string, url: string, message: string): InputRequired | null {
  if (canOpenUrl(ctx) && !ctx.inputResponses?.approve)
    return { inputRequired: { inputRequests: { approve: { method: 'elicitation/create', params: { mode: 'url', url, message } } }, requestState: sign({ typ: 'approval', id, u: caller.userId, t: tool }, 900) } }
  return null
}

/**
 * Recovers the server-side approval request ID when the client retries `tools/call` after URL-mode
 * elicitation. Treats `requestState` as attacker-controlled input (MRTR requirement): verifies
 * HMAC signature, expiry, type, `caller.userId`, and `tool`, and each caller then checks the ID
 * matches the bet requested. `inputResponses.approve` (`action: "accept"`) only means the user
 * agreed to open the URL, never that approval finished, so every tool reads the real outcome from
 * the server store.
 */
function resumedRequest(ctx: ToolContext, caller: Caller, tool: string): string | null {
  if (!ctx.inputResponses?.approve || !ctx.requestState) return null
  const state = verify<{ typ: string; id: string; u: string; t: string }>(ctx.requestState)
  return state && state.typ === 'approval' && state.u === caller.userId && state.t === tool ? state.id : null
}

// unresolved: approved and sent to bet365, and bet365 hasn't confirmed since whether it was placed.
// pending_acceptance: bet365 has the bet and hasn't accepted it yet.
const ApprovalStatus = z.enum(['pending_approval', 'placed', 'pending_acceptance', 'unresolved', 'declined', 'cancelled', 'failed', 'expired', 'not_requested'])

export const quoteBetSlip = defineTool({
  name: 'quote_bet_slip', group: 'Betting',
  title: 'Price a bet slip',
  guide: {
    returns: 'A priced bet slip on bet365 that is not placed: the legs at their prices, the stake, what it would return, any warnings, and a quoteId that holds it for a short time',
    when: 'the customer asks to price or build a bet: a single, parlay (accumulator), same game parlay, round robin, teaser or system bet',
    examples: ['what would a £5 double on these two pay', 'build a same game parlay with these legs', 'price up that bet for $10'],
    caveats: 'Use selection ids exactly as the odds tools returned them, and read the slip back to the customer; nothing is placed unless they ask to place it and then approve it on bet365',
    notFor: 'placing the bet',
    next: 'If the customer asks to place this exact slip, pass the quoteId to place_bet',
  },
  input: QuoteRequest.extend({
    legs: QuoteRequest.shape.legs.describe('One entry per selection, 1 to 20, each { selectionId } exactly as get_event_markets, get_player_props, search_markets, get_futures or get_racecard returned it'),
  }),
  output: z.object({ quote: Quote, readBack: z.string(), availability: Availability }),
  // Marked `readOnlyHint: true` although `buildQuote` stores a short-lived quote record on this
  // server: nothing on the customer's bet365 account changes (MCP's schema defines `readOnlyHint`
  // as not modifying its environment, and OpenAI's guidelines advise `false` when persisting
  // artifacts; see docs/research/mcp-protocol.md, A11, F-O5).
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'slip',
  async run(args, ctx) {
    // A priced slip is nothing but prices, so where they may not be shown (src/prices.ts) there is
    // no slip to give: it refuses, before anything is priced or stored, with the reason.
    const access = await priceAccess(ctx)
    if (!access.show) throw new Bet365Error(access.withheld.reason === 'check_failed' ? 'UPSTREAM_UNAVAILABLE' : 'JURISDICTION_BLOCKED', access.withheld.message)
    const availability = access.availability
    const rec = await buildQuote(ctx.caller, args, ctx.providers)
    const readBack = describeQuote(rec.quote, await oddsFormatFor(ctx))
    const extra = rec.quote.warnings.length ? ` ${rec.quote.warnings.join(' ')}` : ''
    const blocked = ctx.caller && !availability.can[rec.quote.legs.some((l) => l.inPlay) ? 'place_in_play' : 'place_pre_match'] ? ` Placing this through an assistant is not available here: ${availability.reasons.join(' ')}` : ''
    return ok({ quote: rec.quote, readBack, availability }, `${readBack}${extra}${blocked} Quote ${rec.quote.quoteId}, valid until ${rec.quote.expiresAt}.`)
  },
})

const PlaceResult = z.object({
  status: ApprovalStatus,
  bet: Bet.optional(),
  quote: Quote.optional(),
  approveUrl: z.string().url().optional().describe('Where the customer approves it on bet365'),
  priceChange: PriceChangePolicy.optional().describe('The price-change policy this request is under, whatever this call asked for'),
  message: z.string(),
})

/** What each price-change policy does, in the customer's terms. */
const POLICY: Record<z.infer<typeof PriceChangePolicy>, string> = {
  reject: 'stop if a price has moved',
  accept_better: 'go ahead at a better price, stop at a worse one',
}

/** place_bet's results say which price-change policy the request is under. */
const underPolicy = (r: ToolResult, rec: QuoteRecord | null | undefined): ToolResult =>
  rec?.pending && r.structuredContent ? { ...r, structuredContent: { ...r.structuredContent, priceChange: rec.pending.priceChange } } : r

/**
 * A quote bet365 gave a bet for, reported from that bet's status now (`betOutcome`): placed, not
 * accepted yet, or refused; or, while its receipt can't be read, from what bet365 last said
 * (`lastKnownOutcome`). Never "placed" for a bet bet365 hasn't accepted.
 */
function placedResult(bet: Bet | null, rec: QuoteRecord, prefix = ''): ToolResult {
  const quote = rec.quote
  if (!bet) {
    const o = lastKnownOutcome(rec)
    return ok({ status: o.status, quote, message: o.text }, `${prefix}${o.text}`)
  }
  const o = betOutcome(bet)
  const message = `${o.text}${o.status === 'pending_acceptance' ? ' Check it again with get_bet_status.' : ''} [${bet.betId}]`
  return ok({ status: o.status, bet, quote, message }, `${prefix}${message}`)
}

/**
 * Report a quote that is no longer simply waiting for approval, or null if it is. An approval
 * whose answer was lost is reported as unresolved, whatever the clock says, with a link to approve
 * it again while the quote lasts: that repeats the same request, which can't place it twice.
 */
async function reportQuote(ctx: ToolContext, caller: Caller, rec: QuoteRecord): Promise<ToolResult | null> {
  const state = quoteState(rec)
  if (state === 'placed') return placedResult(await ctx.providers.betting.getBet(caller, rec.betId!), rec)
  if (state === 'unresolved') {
    const url = !rec.approvalId && Date.parse(rec.quote.expiresAt) >= Date.now() ? confirmUrl(rec.quote.quoteId, caller.userId, rec.quote.expiresAt) : undefined
    const message = `${UNRESOLVED_BET}${url ? ` If it isn't there, the customer can approve it again: ${url} . That repeats the same request, so it can't be placed twice.` : ''}`
    return ok({ status: 'unresolved', quote: rec.quote, approveUrl: url, message }, message)
  }
  if (state === 'declined' || state === 'cancelled') return ok({ status: state, message: `This bet was ${state}. Quote it again to start over.` }, `This bet was ${state}. Quote it again to start over.`)
  if (state === 'failed') {
    const message = `Not placed: ${refusalFor(caller.scopes, rec.failure!)} Nothing was staked. Quote the slip again.`
    return ok({ status: 'failed', message }, message)
  }
  if (state === 'expired') throw new Bet365Error('QUOTE_EXPIRED')
  return null
}

export const placeBet = defineTool({
  name: 'place_bet', group: 'Betting',
  title: 'Request a bet',
  guide: {
    returns:
      'A request to place a quoted bet slip with real money on bet365, which the customer then approves on bet365; it returns where the bet stands: waiting for approval with the link to approve it, placed, not accepted yet, or why not',
    when: 'the customer has clearly asked to place that exact slip, by the quoteId from quote_bet_slip',
    examples: ['place it', 'yes, put that bet on', 'place the £10 double'],
    caveats:
      "Legs, prices and stake can't change here; nothing is placed until the customer approves it on bet365 (in the bet365 app or on the page linked in the result, where identity and location are checked), never in chat, and you can't approve it for them. If a price or line moves or the game starts first, it stops unless priceChange allows a better price; a slip of several bets (singles on more than one leg, a round robin, a system bet) is only placed at the quoted prices, and one quote can only ever become one bet, so it is safe to repeat",
    notFor: 'pricing a slip (quote_bet_slip), or any bet the customer has not asked to place',
  },
  input: z.object({ quoteId: z.string().min(1).max(100).describe('The quoteId from quote_bet_slip for the exact slip the customer asked to place'), priceChange: PriceChangePolicy.optional() }),
  output: PlaceResult,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:place',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:place')
    requireSharedStore()
    const loaded = await loadQuote(args.quoteId)
    if (!loaded || (loaded.userId && loaded.userId !== caller.userId)) throw new Bet365Error('QUOTE_NOT_FOUND')
    if (!loaded.userId) throw new Bet365Error('QUOTE_NOT_FOUND', 'That quote was priced before signing in. Quote the slip again now that you are signed in.')
    // If an approval reached bet365 and its answer was lost, the bet may exist: find out before
    // calling the quote expired or failed, which would send the customer off to bet twice.
    let rec = await recoverPlacement(caller, loaded, ctx.providers)
    const reported = await reportQuote(ctx, caller, rec)
    if (reported) return underPolicy(reported, rec)
    const avail = await availabilityFor(caller, ctx.providers)
    const needed = rec.quote.legs.some((l) => l.inPlay) ? 'place_in_play' : 'place_pre_match'
    if (!avail.can[needed]) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '), { appLink: avail.appLink })
    const allowance = await ctx.providers.account.getAssistantAllowance(caller)
    if (!allowance.enabled || allowance.paused)
      throw new Bet365Error('ASSISTANT_STAKE_CAP', `Betting through assistants is ${allowance.paused ? 'paused' : 'off'} for this account. The customer can change that in bet365${allowance.manageUrl ? `: ${allowance.manageUrl}` : ''}.`)

    const readBack = describeQuote(rec.quote, await oddsFormatFor(ctx))
    // Idempotent on `quote:<quoteId>`: a repeated `tools/call` (dropped stream or `input_required`
    // retry) reuses this pending record rather than opening a second placement. Unlike `cash_out`,
    // `place_bet` does not need `resumedRequest` because `args.quoteId` already identifies the record.
    if (!rec.pending) {
      // Made under the quote's lock from the record as it is now, and only if nobody got there
      // first: a cancel that won stays cancelled, and a place_bet that won is the one request.
      const { rec: now, changed } = await updateQuote(rec.quote.quoteId, async (fresh) => {
        if (fresh.pending || quoteState(fresh) !== 'quoted') return null
        const quote = { ...fresh.quote, status: 'pending_approval' as const }
        const pending = { idempotencyKey: `quote:${fresh.quote.quoteId}`, priceChange: args.priceChange ?? 'reject', channel: `assistant:${ctx.platform.id}`, requestedAt: new Date().toISOString() }
        // Target design: a pending approval in the bet365 app (push), like Robinhood's trade approvals.
        const approvalId = ctx.providers.betting.requestApproval ? (await ctx.providers.betting.requestApproval(caller, quote)).approvalId : fresh.approvalId
        return { ...fresh, pending, quote, approvalId }
      })
      if (changed) {
        await audit(caller, 'bet_requested', { quoteId: rec.quote.quoteId, stake: rec.quote.totalStake, host: ctx.platform.id })
        await trackPending(caller.userId, 'bet', rec.quote.quoteId)
      }
      rec = now ?? rec
      const settled = await reportQuote(ctx, caller, rec)
      if (settled) return underPolicy(settled, rec)
    }
    // A different policy asked for later applies until the customer first tries to approve; after
    // that, what they approved under stays. Either way the result says which one is in force.
    let policyNote = ''
    const wanted = args.priceChange
    if (rec.pending && wanted && wanted !== rec.pending.priceChange) {
      const was = rec.pending.priceChange
      let tried = false
      const { rec: now, changed } = await updateQuote(rec.quote.quoteId, async (fresh) => {
        if (!fresh.pending || fresh.pending.priceChange === wanted || quoteState(fresh) !== 'pending_approval') return null
        if (await approvalTried(fresh)) {
          tried = true
          return null
        }
        return { ...fresh, pending: { ...fresh.pending, priceChange: wanted } }
      })
      rec = now ?? rec
      if (changed) {
        policyNote = ` The price-change policy is now ${wanted} (${POLICY[wanted]}), changed from ${was}.`
        await audit(caller, 'bet_price_change_policy', { quoteId: rec.quote.quoteId, from: was, to: wanted })
      } else if (tried && rec.pending) policyNote = ` The price-change policy stays ${rec.pending.priceChange}: the customer has already tried to approve this bet under it, so it can't change now. Quote the slip again to use ${wanted}.`
      const settled = await reportQuote(ctx, caller, rec)
      if (settled) return underPolicy(settled, rec)
    }
    // A slip of several bets is only placed at the quoted prices, whatever the policy says.
    const onMove = rec.pending ? ` If a price moves first: ${rec.quote.betCount !== 1 ? 'a slip of several bets is only placed at the quoted prices, so it stops' : POLICY[rec.pending.priceChange]} (priceChange ${rec.pending.priceChange}).${policyNote}` : ''
    if (rec.approvalId) {
      const message = `Waiting for the customer to approve it in the bet365 app. Check with get_bet_status.${onMove}`
      return underPolicy(ok({ status: 'pending_approval', quote: rec.quote, message }, `${readBack} ${message}`), rec)
    }
    const url = confirmUrl(rec.quote.quoteId, caller.userId, rec.quote.expiresAt)
    const step = approvalStep(ctx, caller, 'place_bet', rec.quote.quoteId, url, `Approve on bet365: ${readBack}`)
    if (step) return step
    const reloaded = await loadQuote(rec.quote.quoteId)
    const after = reloaded && (await recoverPlacement(caller, reloaded, ctx.providers))
    if (after?.betId) return underPolicy(placedResult(await ctx.providers.betting.getBet(caller, after.betId), after, `${readBack} `), after)
    const settled = after && (await reportQuote(ctx, caller, after))
    if (settled) return underPolicy(settled, after)
    // An approval that didn't go through but can be tried again (a location check, a fault at bet365).
    const lastTry = after?.failure ? ` The last attempt to approve it didn't go through: ${refusalFor(caller.scopes, after.failure)}` : ''
    const message = `The customer approves it on bet365: ${url} . Nothing is placed until they do. Then check with get_bet_status.${lastTry}${onMove}`
    return underPolicy(ok({ status: 'pending_approval', quote: rec.quote, approveUrl: url, message }, `${readBack} ${message}`), rec)
  },
})

export const cancelPendingBet = defineTool({
  name: 'cancel_pending_bet', group: 'Betting',
  title: 'Cancel a pending bet',
  guide: {
    returns: "Cancels a bet that is waiting for the customer's approval on bet365, so nothing is placed",
    when: 'the customer asks to cancel a bet they have not approved yet, or wants to change it before approving',
    examples: ['cancel that bet', 'scrap it, I want to change the stake'],
    caveats: 'The assistant can cancel a pending bet but never approve one',
    notFor: "a bet already placed, which can't be cancelled (get_cash_out_offer shows what cashing it out would pay)",
  },
  input: z.object({ quoteId: z.string().min(1).max(100).describe('The quoteId of the bet waiting for approval, from quote_bet_slip or list_pending_approvals') }),
  output: z.object({ status: ApprovalStatus, message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:place',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:place')
    const loaded = await loadQuote(args.quoteId)
    if (!loaded || loaded.userId !== caller.userId) throw new Bet365Error('QUOTE_NOT_FOUND')
    const rec = await recoverPlacement(caller, loaded, ctx.providers)
    const state = quoteState(rec)
    // Sent to bet365 with the answer lost: a cancel can't stop that, and can't say nothing happened.
    const unresolved = () => ok({ status: 'unresolved', message: `Not cancelled. ${UNRESOLVED_BET}` }, `Not cancelled. ${UNRESOLVED_BET}`)
    if (state === 'placed') throw new Bet365Error('DUPLICATE_REQUEST', 'Already placed, so it can only be cashed out, not cancelled.')
    if (state === 'unresolved') return unresolved()
    if (state === 'pending_approval' || state === 'quoted') {
      // The claim and the record change together, from the record as it is now, under its lock.
      let claim: Awaited<ReturnType<typeof claimQuote>> | undefined
      await updateQuote(args.quoteId, async (fresh) => {
        const s = quoteState(fresh)
        if (s !== 'pending_approval' && s !== 'quoted') return null
        claim = await claimQuote(args.quoteId, 'cancelled')
        return claim.ok ? { ...fresh, cancelledAt: new Date().toISOString(), quote: { ...fresh.quote, status: 'cancelled' } } : null
      })
      if (claim && !claim.ok && claim.current === 'executing') throw new Bet365Error('DUPLICATE_REQUEST', 'The customer approved it and it is being placed now. Check with get_bet_status.')
      if (claim?.ok) await audit(caller, 'bet_cancelled', { quoteId: args.quoteId })
    }
    const now = quoteState((await loadQuote(args.quoteId))!)
    if (now === 'placed') throw new Bet365Error('DUPLICATE_REQUEST', 'Already placed, so it can only be cashed out, not cancelled.')
    if (now === 'unresolved') return unresolved()
    return ok({ status: now === 'quoted' ? 'not_requested' : now, message: `Bet ${now}.` }, `Bet ${now}. Nothing was placed.`)
  },
})

export const getBetStatus = defineTool({
  name: 'get_bet_status', group: 'Betting',
  title: 'Check a bet',
  guide: {
    returns: 'Where one bet stands: pending approval, placed, not accepted yet (pending_acceptance), unresolved, declined, cancelled, failed with the reason, or expired',
    when: 'the customer asks whether a bet went through, and before saying whether something was placed',
    examples: ['did my bet go through', 'has that bet been placed', 'what happened to my parlay'],
    caveats:
      "Look it up by quoteId after asking to place it, or by betId or the bet reference. unresolved means it was approved and sent to bet365 and bet365 hasn't confirmed whether it was placed: tell the customer exactly that and to check My Bets, never that it wasn't placed",
    notFor: 'placing a bet again to check, which is never needed',
  },
  input: z.object({ betId: BetRef.optional(), quoteId: z.string().max(100).optional().describe('The quoteId, after asking to place it') }),
  output: z.object({ status: z.union([ApprovalStatus, z.literal('not_found')]), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    await requireCapability(caller, 'view_account', ctx)
    let betId = args.betId
    let fromQuote: QuoteRecord | undefined
    if (!betId && args.quoteId) {
      const loaded = await loadQuote(args.quoteId)
      if (!loaded || loaded.userId !== caller.userId) return ok({ status: 'not_found', message: 'No quote with that id on this account.' }, 'No quote with that id on this account.')
      // A placement that died between placing and recording: find the bet by its idempotency key.
      // A bet bet365 rejected is not a placed bet, and never turns a failed quote into a placed one.
      const rec = await recoverPlacement(caller, loaded, ctx.providers)
      const state = quoteState(rec)
      if (state !== 'placed') {
        const msg = {
          quoted: 'Not requested: nobody asked to place this quote.',
          // The customer tried and it didn't go through, but the same quote can still be approved.
          pending_approval: `Waiting for the customer to approve it on bet365.${rec.failure ? ` The last attempt didn't go through: ${refusalFor(caller.scopes, rec.failure)}` : ''}`,
          // Looked up again (recoverPlacement above) every time this is asked, until bet365 says.
          unresolved: UNRESOLVED_BET,
          declined: 'The customer declined it on bet365; nothing was placed.',
          cancelled: 'Cancelled; nothing was placed.',
          failed: `Not placed: ${rec.failure ? refusalFor(caller.scopes, rec.failure) : 'it could not be placed when it was approved.'} Nothing was staked. Quote the slip again.`,
          expired: 'Not placed, and the quote has expired.',
        }[state]
        return ok({ status: state === 'quoted' ? 'not_requested' : state, message: msg }, msg)
      }
      betId = rec.betId
      fromQuote = rec
    }
    if (!betId) throw new Bet365Error('NOT_FOUND', 'Give a betId or a quoteId.')
    const bet = await findBet(ctx, caller, betId)
    if (!bet && fromQuote) {
      // The quote's bet exists; bet365 just can't give its receipt now.
      const o = lastKnownOutcome(fromQuote)
      return ok({ status: o.status, message: o.text }, o.text)
    }
    if (!bet) return ok({ status: 'not_found', message: 'No bet with that id or reference on this account.' }, 'No bet with that id or reference on this account.')
    const o = betOutcome(bet)
    if (o.status !== 'placed') return ok({ status: o.status, bet, message: o.text }, `${o.text} [${bet.betId}]`)
    return ok({ status: 'placed', bet, message: `${bet.status}: reference ${bet.reference}` }, `Bet ${bet.reference} is ${words(bet.status)}. Stake ${bet.stake.display}, potential return ${bet.potentialReturn.display}. [${bet.betId}]`)
  },
})

const day = z.string().max(30).optional()

/** Where a page of bets ended: the last bet's time and id, since several bets can share a time. */
export const betCursor = (b: Bet) => `${b.placedAt}|${b.betId}`
export function readCursor(cursor: string | undefined): { placedAt: string; betId: string } | undefined {
  if (!cursor) return undefined
  const i = cursor.indexOf('|')
  const placedAt = cursor.slice(0, i)
  if (i < 1 || !Number.isFinite(Date.parse(placedAt)) || i === cursor.length - 1) throw new Bet365Error('NOT_FOUND', 'That cursor is not one this server issued. Use nextCursor from the last result exactly as given.')
  return { placedAt, betId: cursor.slice(i + 1) }
}

export const listBets = defineTool({
  name: 'list_bets', group: 'Betting',
  title: 'My bets',
  guide: {
    returns: "The customer's bets on bet365, open or settled, newest first: what each was on, the stake, the price, the return or result, and whether cash out is available",
    when: 'the customer asks about their bets: what is open, what won or lost, or their bets on a sport or between dates',
    examples: ['show my open bets', 'what bets did I win last week', 'my football bets this month'],
    caveats: 'Settled bets can be narrowed by date, sport or how they ended, and paged with cursor',
    notFor: 'totals or a breakdown over a period (get_betting_review adds those up)',
  },
  input: z.object({
    status: z.enum(['open', 'settled', 'all']).optional().describe('Default open; settled when a result is given'),
    limit: z.number().int().min(1).max(50).optional().describe('How many bets to list, 1 to 50'),
    from: day.describe('Only bets placed on or after this date, YYYY-MM-DD, in the account’s time zone'),
    to: day.describe('Only bets placed on or before this date, YYYY-MM-DD: the whole of that day, in the account’s time zone'),
    sport: z.string().max(40).optional().describe('Only bets with a leg in this sport, as the customer said it'),
    result: z.enum(['won', 'lost', 'void', 'cashed_out']).optional().describe('Only settled bets that ended this way'),
    cursor: z.string().max(300).optional().describe('For the next page: the nextCursor value from the last result, exactly as given'),
  }),
  output: z.object({ bets: z.array(Bet), nextCursor: z.string().optional().describe('Present when there may be more: pass it as `cursor` for the next page'), suggestion: Suggestion.optional() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    await requireCapability(caller, 'view_account', ctx)
    // A bare date is a whole day in the account's time zone, and `to` takes in all of its day.
    const tz = args.from || args.to ? timeZoneFor((await ctx.providers.account.getAccount(caller)).jurisdiction) : 'UTC'
    const when = (text: string | undefined, name: string, edge: 'start' | 'end') => {
      const t = parseDay(text, name, tz, edge)
      return t === undefined ? undefined : new Date(t).toISOString()
    }
    const status = args.status ?? (args.result ? 'settled' : 'open')
    const limit = args.limit ?? 20
    const from = when(args.from, 'from', 'start')
    const to = when(args.to, 'to', 'end')
    const after = readCursor(args.cursor)
    // A sport the customer named that matches none is answered as such, never with every sport.
    if (args.sport && !sportFromText(args.sport))
      throw new Bet365Error('NOT_FOUND', `Found nothing for "${args.sport}": it doesn't match a sport bet365 offers, so no bets were listed. Ask for one of these instead: ${SPORT_CATALOG.filter((s) => s.slug !== 'other').map((s) => s.name).join(', ')}; or leave the sport out to list bets on every sport.`)
    const bets = await ctx.providers.betting.listBets(caller, { status, limit, from, to, after, sport: sportFromText(args.sport), result: args.result })
    const nextCursor = bets.length === limit ? betCursor(bets.at(-1)!) : undefined
    const suggestion = await bettingReviewSuggestion(ctx)
    const format = await oddsFormatFor(ctx)
    const text = bets.length ? bets.map((b) => betLine(b, format)).join('\n') + (nextCursor ? `\nThere may be more: call again with cursor "${nextCursor}".` : '') : `No ${status === 'all' ? '' : status + ' '}bets${args.from || args.to || args.sport || args.result || args.cursor ? ' matching that' : ''}.`
    return ok({ bets, nextCursor, suggestion }, text + suggestionLine(suggestion))
  },
})

const offerSeenKey = (userId: string, offerId: string) => `offer-seen:${userId}:${offerId}`
/** An offer as the customer was shown it: its value and expiry, and what the bet had paid out by then. */
type OfferSeen = { betId: string; amount?: Money; expiresAt?: string; returnedMinor?: number }

export const getCashOutOffer = defineTool({
  name: 'get_cash_out_offer', group: 'Betting',
  title: 'Cash out value',
  guide: {
    returns: 'What the customer would get for cashing out one of their bets right now, and whether a partial cash out is allowed',
    when: 'the customer asks what their bet is worth now or how much a cash out would pay',
    examples: ["what's my bet worth now", 'how much can I cash out for'],
    caveats: 'Offers move with the game',
    notFor: 'cashing out (cash_out does that when the customer asks)',
    next: 'The offerId in the result is what cash_out takes',
  },
  input: z.object({ betId: BetRef }),
  output: z.object({ offer: CashOutOffer }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    await requireCapability(caller, 'view_account', ctx)
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
    // Remember which offers this customer was shown, and at what value, so cash_out only acts on a
    // real, recent one and never for less than the customer saw without asking them again.
    if (offer.available) await getStore().set(offerSeenKey(caller.userId, offer.offerId), { betId: bet.betId, amount: offer.amount, expiresAt: offer.expiresAt, returnedMinor: bet.returned?.minor ?? 0 } satisfies OfferSeen, 600)
    return ok({ offer }, offer.available ? `Cash out ${bet.reference} now for ${offer.amount!.display}${offer.partialAllowed ? ' (partial cash out allowed)' : ''}. Offer ${offer.offerId}. [${bet.betId}]` : `Cash out unavailable on ${bet.reference}: ${offer.reason}`)
  },
})

/** What a cash-out style request asked for, so a card can name it: a cash out, an Edit Bet or an Auto Cash Out change. */
const Asked = z.enum(['cash_out', 'edit', 'auto_cash_out']).describe('What was asked for')
const CashOutResult = z.object({ status: z.enum(['cashed_out', 'pending_approval', 'unresolved', 'declined', 'expired', 'failed']), kind: Asked.optional(), bet: Bet.optional(), approveUrl: z.string().url().optional(), message: z.string() })

/**
 * A cash out or Auto Cash Out change sent to bet365 with its answer lost: unresolved, never
 * "nothing changed", however long ago. Approving it again finds out what happened (a cash out
 * repeats the same keyed call; an Auto Cash Out change reads the bet), so the link stays.
 */
function unresolvedCashOut(req: CashOutRequest, caller: Caller): ToolResult {
  const url = confirmUrl(req.id, caller.userId, new Date(Date.now() + 120_000).toISOString())
  const message = `${CASH_OUT_UNRESOLVED} ${url}`
  return ok({ status: 'unresolved', kind: req.autoTarget === undefined ? 'cash_out' : 'auto_cash_out', approveUrl: url, message }, message)
}

/** A cash-out request that expired without the customer's answer, and was never sent to bet365: asking again starts a new one. */
const lapsed = (r: CashOutRequest) => !r.attempt && (r.status === 'expired' || (r.status === 'pending_approval' && Date.parse(r.expiresAt) <= Date.now()))

/** An amount in the account's currency, refused before the customer is asked when it is less than one minor unit (it would be nothing). */
function amountOf(major: number, currency: string): Money {
  const m = moneyFromMajor(major, currency)
  if (m.minor < 1) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The amount is less than ${money(1, currency).display}, the smallest amount there is.`)
  return m
}

/** Report a cash-out request that is no longer waiting: done, unresolved, or why it didn't happen. */
function settledCashOut(req: CashOutRequest, caller: Caller): ToolResult | null {
  if (cashOutUnresolved(req)) return unresolvedCashOut(req, caller)
  if (req.status === 'pending_approval') return null
  if (req.status === 'cashed_out') {
    const message =
      req.result?.status === 'partially_cashed_out' && req.amount
        ? `Cashed out ${req.amount.display} of ${req.reference} to the balance. The rest of the bet is still running.`
        : `Cashed out ${req.reference}. ${req.result?.returned?.display ?? 'Its value'} has been returned on the bet in total.`
    return ok({ status: 'cashed_out', kind: 'cash_out', bet: req.result, message }, message)
  }
  const message = req.status === 'failed' ? `Not cashed out: ${req.error ?? 'it could not be done when it was approved.'} Nothing changed. Get a new offer to try again.` : `This cash out was ${req.status}. Nothing changed.`
  return ok({ status: req.status === 'cancelled' ? 'declined' : req.status, kind: 'cash_out', message }, message)
}

export const cashOut = defineTool({
  name: 'cash_out', group: 'Betting',
  title: 'Request a cash out',
  guide: {
    returns:
      "A request to cash out one of the customer's bets, all of it or part, at an offer from get_cash_out_offer, which the customer then approves on bet365; it returns whether it was cashed out, is waiting for approval with the link, or why not",
    when: 'the customer has clearly asked to cash out a bet',
    examples: ['cash it out', 'cash out half of my parlay', 'take the £20 now'],
    caveats: 'Nothing changes until the customer approves it on bet365, and if the value has dropped below the offer by then it stops rather than paying less',
    notFor: 'checking what a bet is worth (get_cash_out_offer)',
  },
  input: z.object({
    betId: BetRef,
    offerId: z.string().min(1).max(100).describe('From get_cash_out_offer, fetched just now'),
    amount: z.number().positive().optional().describe('Partial cash out: amount to take now, major units. Omit for a full cash out.'),
  }),
  output: CashOutResult,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:cashout',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:cashout')
    requireSharedStore()
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const amount = args.amount ? amountOf(args.amount, bet.stake.currency) : undefined
    const mine = (r: CashOutRequest | null) => (r && r.userId === caller.userId && r.betId === bet.betId && r.autoTarget === undefined ? r : null)

    // A request already made for this offer and amount comes first: a retry, or the call returning
    // after the customer approved, must report that request and never look for a fresh offer (the
    // bet may be fully cashed out by now, which is success, not "unavailable"). Found or made under
    // a lock, so two identical calls at once share one request and one idempotency key. One that
    // expired unanswered is replaced, as Edit Bet's is: its link could only say "expired".
    const key = `cashout-for:${caller.userId}:${bet.betId}:${args.offerId}:${amount?.minor ?? 'full'}`
    const resumed = resumedRequest(ctx, caller, 'cash_out')
    let req = resumed ? mine(await loadCashOutRequest(resumed)) : null
    if (req && lapsed(req)) req = null
    req ??= await withLock(key, async () => {
      const existingId = await getStore().get<string>(key)
      const existing = existingId ? mine(await loadCashOutRequest(existingId)) : null
      if (existing && !lapsed(existing)) return existing
      const avail = await availabilityFor(caller, ctx.providers)
      if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '), { appLink: avail.appLink })
      const seen = await getStore().get<OfferSeen>(offerSeenKey(caller.userId, args.offerId))
      if (!seen || seen.betId !== bet.betId) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'That offer is not a current one for this bet. Get the value now with get_cash_out_offer, then ask again with its offerId.')
      const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
      if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason)
      // The customer agreed to the value they were shown, less anything cashed out of the bet since
      // (a partial cash out leaves less bet to value, at the same price). If it is lower now, stop
      // and say both, so they are asked again; a higher value may go ahead (and is what they approve).
      const takenSince = Math.max(0, (bet.returned?.minor ?? 0) - (seen.returnedMinor ?? 0))
      if (seen.amount && offer.amount.minor < seen.amount.minor - takenSince)
        throw new Bet365Error('PRICE_CHANGED', `The cash out value is now ${offer.amount.display}, down from the ${seen.amount.display} the customer was shown${takenSince ? ` (${money(seen.amount.minor - takenSince, seen.amount.currency).display} after what was cashed out since)` : ''}. Ask them again at the new value: get_cash_out_offer gives the new offer.`)
      if (amount && !offer.partialAllowed) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Partial cash out is not available on this bet.')
      if (amount && amount.minor > offer.amount.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The most available is ${offer.amount.display}.`)
      // offerAmount is always the full cash-out value the customer saw; a partial is `amount` of it.
      const created = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: args.offerId, amount, offerAmount: offer.amount, expiresAt: new Date(Date.now() + 120_000).toISOString() })
      await saveCashOutRequest(created)
      await getStore().set(key, created.id, 3600)
      await audit(caller, 'cash_out_requested', { requestId: created.id, betId: bet.betId, amount: created.amount ?? created.offerAmount })
      await trackPending(caller.userId, 'cash_out', created.id)
      return created
    })
    const reported = settledCashOut(req, caller)
    if (reported) return reported
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, caller, 'cash_out', req.id, url, `Approve on bet365: cash out ${bet.reference} (value ${req.offerAmount.display})`)
    if (step) return step
    const after = await loadCashOutRequest(req.id)
    const settled = after && settledCashOut(after, caller)
    if (settled) return settled
    const what = req.amount ? `${req.amount.display} of the ${req.offerAmount.display} cash-out value` : req.offerAmount.display
    const message = `The customer approves cashing out ${bet.reference} for ${what} on bet365: ${url} . If the value drops first, it stops.`
    return ok({ status: 'pending_approval', kind: 'cash_out', approveUrl: url, message }, message)
  },
})

export const listPendingApprovals = defineTool({
  name: 'list_pending_approvals', group: 'Betting',
  title: 'Waiting for approval',
  guide: {
    returns: "Bets, cash outs and edits waiting for the customer's approval on bet365, with what each is, when it expires and the link to approve it",
    when: 'the customer asks what is waiting for them to approve, and before saying whether something is still pending',
    examples: ['is my bet still waiting', 'what do I need to approve'],
    caveats: 'Approvals happen outside the chat and expire, so check here rather than from memory',
    notFor: 'bets already placed (list_bets)',
  },
  input: z.object({}),
  output: z.object({ pending: z.array(z.object({ kind: z.enum(['bet', 'cash_out', 'edit']), id: z.string(), summary: z.string(), expiresAt: z.string(), approveUrl: z.string().url().optional() })) }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const out: { kind: 'bet' | 'cash_out' | 'edit'; id: string; summary: string; expiresAt: string; approveUrl?: string }[] = []
    const seen = new Set<string>()
    // Something approved and sent to bet365 with its answer lost stays listed, expired or not,
    // until bet365 says what happened: it is never quietly dropped as if nothing had. Bets and edits
    // are looked up again first, as the other tools do, so one bet365 has made isn't listed as waiting.
    const NOT_CONFIRMED = ' (sent to bet365 and not confirmed either way: check My Bets)'
    const live = (expiresAt: string) => Date.parse(expiresAt) > Date.now()
    for (const p of await pendingIndex(caller.userId)) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      if (p.kind === 'bet') {
        const loaded = await loadQuote(p.id)
        const rec = loaded && loaded.userId === caller.userId ? await recoverPlacement(caller, loaded, ctx.providers) : null
        const state = rec ? quoteState(rec) : null
        if (rec && (state === 'pending_approval' || state === 'unresolved'))
          out.push({ kind: 'bet', id: p.id, summary: `${rec.quote.legs.map((l) => l.label).join(' + ')}, stake ${rec.quote.totalStake.display}${state === 'unresolved' ? NOT_CONFIRMED : ''}`, expiresAt: rec.quote.expiresAt, approveUrl: rec.approvalId || !live(rec.quote.expiresAt) ? undefined : confirmUrl(p.id, caller.userId, rec.quote.expiresAt) })
      } else if (p.kind === 'edit') {
        const req = await loadEditRequest(p.id)
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && req.attempted && (await recoverEdit(req, caller, ctx.providers))) continue
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && (req.attempted || live(req.expiresAt)))
          out.push({ kind: 'edit', id: p.id, summary: `Edit bet ${req.reference}${req.attempted ? NOT_CONFIRMED : ''}`, expiresAt: req.expiresAt, approveUrl: confirmUrl(p.id, caller.userId, live(req.expiresAt) ? req.expiresAt : new Date(Date.now() + 120_000).toISOString()) })
      } else {
        const req = await loadCashOutRequest(p.id)
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && (req.attempt || live(req.expiresAt))) {
          const summary = (req.autoTarget === undefined ? `Cash out ${req.reference} (${(req.amount ?? req.offerAmount).display})` : req.autoTarget ? `Auto Cash Out on ${req.reference} at ${req.autoTarget.display}` : `Remove Auto Cash Out from ${req.reference}`) + (req.attempt ? NOT_CONFIRMED : '')
          out.push({ kind: 'cash_out', id: p.id, summary, expiresAt: req.expiresAt, approveUrl: confirmUrl(p.id, caller.userId, live(req.expiresAt) ? req.expiresAt : new Date(Date.now() + 120_000).toISOString()) })
        }
      }
    }
    return ok({ pending: out }, out.length ? out.map((x) => `${words(x.kind)}: ${x.summary} [${x.id}]`).join('\n') : 'Nothing is waiting for approval.')
  },
})

const EditResult = z.object({ status: z.enum(['pending_approval', 'edited', 'unresolved', 'declined', 'expired', 'failed']), kind: Asked.optional(), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() })

function settledEdit(req: EditRequest, scopes: readonly string[]): ToolResult | null {
  // Sent to bet365 with the answer lost, and still not found: unresolved, never "unchanged".
  if (req.status === 'pending_approval' && req.attempted && !req.result) return ok({ status: 'unresolved', kind: 'edit', message: EDIT_UNRESOLVED }, EDIT_UNRESOLVED)
  if (req.status === 'pending_approval') return null
  if (req.status === 'edited') {
    const message = `Edited: new bet ${req.result?.reference}, stake ${req.result?.stake.display}, returns ${req.result?.potentialReturn.display}. [${req.result?.betId}]`
    return ok({ status: 'edited', kind: 'edit', bet: req.result, message }, message)
  }
  const message = req.status === 'failed' ? `Not edited: ${req.error ? refusalFor(scopes, { message: req.error, withheld: req.withheld }) : 'it could not be done when it was approved.'} The bet is unchanged.` : `This edit was ${req.status}. The bet is unchanged.`
  return ok({ status: req.status, kind: 'edit', message }, message)
}

export const editBet = defineTool({
  name: 'edit_bet', group: 'Betting',
  title: 'Edit a bet',
  guide: {
    returns:
      "A request to take legs out of one of the customer's open bets (bet365's Edit Bet), which the customer approves on bet365: the bet is closed at its cash-out value and that whole value is staked on the legs that remain, at today's prices, in one step",
    when: 'the customer asks to remove a leg or legs from an open bet',
    examples: ['take the Chiefs leg out of my parlay', 'edit my bet to drop the last leg'],
    caveats: "It counts as a new slip of that value, so the customer's per-slip assistant allowance and their limits apply",
    notFor: 'adding legs, or cashing out the whole bet (cash_out)',
  },
  input: z.object({ betId: BetRef, removeSelectionIds: z.array(z.string().min(1).max(200)).min(1).max(19).describe('The selection ids of the legs to take out, as list_bets shows them') }),
  output: EditResult,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  scope: 'bets:place',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:place')
    requireSharedStore()
    // The call returning after the customer answered: report that request, don't start another.
    const resumed = resumedRequest(ctx, caller, 'edit_bet')
    let req = resumed ? await loadEditRequest(resumed) : null
    if (req && (req.userId !== caller.userId || (req.betId !== args.betId && req.reference.toUpperCase() !== args.betId.trim().toUpperCase()))) req = null
    if (!req) {
      const bet = await findBet(ctx, caller, args.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
      // The same edit asked for again while it waits (or while its outcome is unresolved) is the
      // same request: found or made under a lock, so two identical calls at once share one.
      const key = `edit-for:${caller.userId}:${bet.betId}:${[...new Set(args.removeSelectionIds)].sort().join(',')}`
      req = await withLock(key, async () => {
        const existingId = await getStore().get<string>(key)
        const existing = existingId ? await loadEditRequest(existingId) : null
        if (existing && existing.userId === caller.userId && existing.status === 'pending_approval' && (existing.attempted || Date.parse(existing.expiresAt) > Date.now())) return existing
        if (bet.status !== 'open') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${words(bet.status)}.`)
        const kept = bet.legs.filter((l) => !args.removeSelectionIds.includes(l.selectionId))
        if (kept.length === bet.legs.length) throw new Bet365Error('NOT_FOUND', `None of those selections are on this bet. Its legs: ${bet.legs.map((l) => `${l.label} [${l.selectionId}]`).join(', ')}.`)
        if (!kept.length) throw new Bet365Error('INVALID_COMBINATION', 'Removing every leg is a cash out: use cash_out.')
        const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
        if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'The bet can’t be edited right now.')
        // The same checks as a new bet of this value, now, so the customer isn't sent to approve
        // something that would be refused. They run again at approval. The return is the kept legs
        // priced as a new slip of their kind (a same game parlay by bet365's pricer): what the
        // customer is shown here and on the page, and what bet365 is held to (`minReturn`).
        // Worded for this connection: a limit or allowance figure only with the scope that shows it.
        const { legs: keptLegs, expectedReturn } = await checkEdit(caller, kept.map(({ result: _result, closingPrice: _closing, ...l }) => l), offer.amount, ctx.providers).catch((e) => {
          throw forConnection(e, caller.scopes)
        })
        const created: EditRequest = { id: newEditId(), userId: caller.userId, betId: bet.betId, reference: bet.reference, removeSelectionIds: args.removeSelectionIds, keptLegs, offerAmount: offer.amount, expectedReturn, expiresAt: new Date(Date.now() + 120_000).toISOString(), status: 'pending_approval' }
        await saveEditRequest(created)
        await getStore().set(key, created.id, 3600)
        await trackPending(caller.userId, 'edit', created.id)
        await audit(caller, 'bet_edit_requested', { requestId: created.id, betId: bet.betId, removed: args.removeSelectionIds })
        return created
      })
    }
    // An edit sent to bet365 with its answer lost: look for it again before saying anything.
    if (req.status === 'pending_approval' && req.attempted && !req.result) {
      const found = await recoverEdit(req, caller, ctx.providers)
      if (found) req = { ...req, status: 'edited', result: found }
    }
    const reported = settledEdit(req, caller.scopes)
    if (reported) return reported
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, caller, 'edit_bet', req.id, url, `Approve on bet365: edit bet ${req.reference}`)
    if (step) return step
    const after = await loadEditRequest(req.id)
    const settled = after && settledEdit(after, caller.scopes)
    if (settled) return settled
    const message = `Edit ${req.reference}: keep ${req.keptLegs.map((l) => l.label).join(' + ')}, staking the bet's ${req.offerAmount.display} value to return ${req.expectedReturn.display}. The customer approves it on bet365: ${url}`
    return ok({ status: 'pending_approval', kind: 'edit', approveUrl: url, message }, message)
  },
})

export const setAutoCashOut = defineTool({
  name: 'set_auto_cash_out', group: 'Betting',
  title: 'Auto cash out',
  guide: {
    returns: "A rule to cash one of the customer's bets out automatically when its value reaches an amount, or the rule's removal, which the customer approves on bet365 and bet365 then runs",
    when: 'the customer asks to set, change or clear an automatic cash out on a bet',
    examples: ['auto cash out my parlay at £50', 'remove the auto cash out on that bet'],
    caveats: 'Leave amount out to clear the rule',
    notFor: 'cashing out now (cash_out)',
  },
  input: z.object({ betId: BetRef, amount: z.number().positive().optional().describe('Cash out when the value reaches this (major units). Omit to remove the rule.') }),
  output: z.object({ status: z.enum(['pending_approval', 'set', 'unresolved', 'declined', 'expired', 'failed']), kind: Asked.optional(), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:cashout',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:cashout')
    requireSharedStore()
    if (!ctx.providers.betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const target = args.amount ? amountOf(args.amount, bet.stake.currency) : null
    const mine = (r: CashOutRequest | null) => (r && r.userId === caller.userId && r.betId === bet.betId && r.autoTarget !== undefined ? r : null)
    // One request per rule asked for: a retry, or the call returning after approval, reuses it.
    // Found or made under a lock, so two identical calls at once share one request.
    const key = `autoco-for:${caller.userId}:${bet.betId}:${target?.minor ?? 'off'}`
    const resumedId = resumedRequest(ctx, caller, 'set_auto_cash_out')
    let req = resumedId ? mine(await loadCashOutRequest(resumedId)) : null
    req ??= await withLock(key, async () => {
      const existingId = await getStore().get<string>(key)
      const existing = existingId ? mine(await loadCashOutRequest(existingId)) : null
      // A finished request is reported only to the call it belongs to; asking again later starts afresh.
      if (existing && existing.status === 'pending_approval') return existing
      const avail = await availabilityFor(caller, ctx.providers)
      if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '))
      if (target && target.minor >= bet.potentialReturn.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The amount must be below the potential return (${bet.potentialReturn.display}).`)
      const created = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: 'auto', offerAmount: target ?? money(0, bet.stake.currency), autoTarget: target, expiresAt: new Date(Date.now() + 600_000).toISOString() })
      await saveCashOutRequest(created)
      await getStore().set(key, created.id, 600)
      await trackPending(caller.userId, 'cash_out', created.id)
      return created
    })
    const report = (r: CashOutRequest): ToolResult | null => {
      if (cashOutUnresolved(r)) return unresolvedCashOut(r, caller)
      if (r.status === 'pending_approval') return null
      if (r.status === 'cashed_out') {
        const message = r.autoTarget ? `Auto Cash Out set on ${r.reference} at ${r.autoTarget.display}.` : `Auto Cash Out removed from ${r.reference}.`
        return ok({ status: 'set', kind: 'auto_cash_out', bet: r.result, message }, message)
      }
      const message = r.status === 'failed' ? `Auto Cash Out not changed: ${r.error ?? 'it could not be done when it was approved.'}` : `This Auto Cash Out change was ${r.status}. Nothing changed.`
      return ok({ status: r.status === 'cancelled' ? 'declined' : r.status, kind: 'auto_cash_out', message }, message)
    }
    const already = report(req)
    if (already) return already
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, caller, 'set_auto_cash_out', req.id, url, `Approve on bet365: auto cash out ${bet.reference}${target ? ` at ${target.display}` : ' off'}`)
    if (step) return step
    const after = await loadCashOutRequest(req.id)
    const settled = after && report(after)
    if (settled) return settled
    const message = `${target ? `Auto Cash Out at ${target.display}` : 'Removing Auto Cash Out'} on ${bet.reference}: the customer approves it on bet365: ${url}`
    return ok({ status: 'pending_approval', kind: 'auto_cash_out', approveUrl: url, message }, message)
  },
})

export type { ToolResult }
