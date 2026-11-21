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
import { money, moneyFromMajor, parlayReturn, returnFor, showPrice } from '../canonical/price'
import { Availability, Bet, CashOutOffer, PriceChangePolicy, Quote, QuoteRequest, type OddsFormat } from '../canonical/schemas'
import { sportFromText } from '../canonical/sports'
import { sign, verify } from '../auth/tokens'
import { buildQuote, claimQuote, loadQuote, quoteState, recoverPlacement, saveQuote, audit } from '../betting/quote'
import { confirmUrl, loadCashOutRequest, newCashOutRequest, pendingIndex, saveCashOutRequest, trackPending, type CashOutRequest } from '../betting/confirm'
import { checkEdit, loadEditRequest, newEditId, saveEditRequest, type EditRequest } from '../betting/edit'
import { realAccountsWithoutSharedStore } from '../config'
import { getStore } from '../store'
import { Suggestion, bettingReviewSuggestion, suggestionLine } from '../suggestions'
import type { Caller } from '../providers/types'
import { availabilityFor, defineTool, oddsFormatFor, ok, requireCaller, type InputRequired, type ToolContext, type ToolResult } from './define'

const describeQuote = (q: Quote, format: OddsFormat) => {
  const legs = q.legs.map((l) => `${l.label} ${showPrice(l.price, format)}`).join(' + ')
  const kind = q.betType === 'single' ? (q.betCount > 1 ? `${q.betCount} singles` : 'Single') : q.betType.replace(/_/g, ' ')
  const price = q.combinedPrice ? ` at ${showPrice(q.combinedPrice, format)}` : ''
  return `${kind}: ${legs}${price}. Stake ${q.totalStake.display}${q.bonusBet ? ' (bonus bet)' : ''}, returns ${q.potentialReturn.display}${q.boost ? ` including ${q.boost.description}` : ''}.`
}

const words = (s: string) => s.replace(/_/g, ' ')

/** A bet in one line of text, with the id the next call needs. */
const betLine = (b: Bet, format: OddsFormat) => {
  const outcome =
    b.status === 'open' || b.status === 'pending' || b.status === 'partially_cashed_out'
      ? `${words(b.status)}, returns ${b.potentialReturn.display}${b.cashOut?.available ? ', cash out available' : ''}`
      : `${words(b.status)}${b.returned?.minor ? `, returned ${b.returned.display}` : ''}`
  return `${b.reference} ${words(b.betType)}: ${b.legs.map((l) => l.label).join(' + ')}${b.price ? ` at ${showPrice(b.price, format)}` : ''}, stake ${(b.originalStake ?? b.stake).display}, ${outcome}, placed ${b.placedAt.slice(0, 10)} [${b.betId}]`
}

/** Find a bet by its id or by the reference on the customer's receipt (which is what they read out). */
export async function findBet(ctx: ToolContext, caller: Caller, idOrReference: string): Promise<Bet | null> {
  const { betting } = ctx.providers
  const byId = await betting.getBet(caller, idOrReference)
  if (byId) return byId
  const wanted = idOrReference.trim().toUpperCase()
  return (await betting.listBets(caller, { status: 'all', limit: 50 })).find((b) => b.reference.toUpperCase() === wanted) ?? null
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

const ApprovalStatus = z.enum(['pending_approval', 'placed', 'declined', 'cancelled', 'failed', 'expired', 'not_requested'])

export const quoteBetSlip = defineTool({
  name: 'quote_bet_slip',
  title: 'Price a bet slip',
  description:
    'Price a bet slip without placing it: singles, parlays, same game parlays, round robins, teasers or system bets. Use selection ids exactly as get_event_markets or get_player_props returned them. Returns a quoteId and what it would return. Read the slip back to the customer; nothing is placed unless they ask to place it and then approve it on bet365.',
  input: QuoteRequest,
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
    const rec = await buildQuote(ctx.caller, args, ctx.providers)
    const availability = await availabilityFor(ctx.caller, ctx.providers)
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
  message: z.string(),
})

/** How a placed bet is reported: with its reference and id, and honestly if bet365 hasn't accepted it yet. */
const placedMessage = (bet: Bet | null) =>
  !bet ? 'Placed.' : bet.status === 'pending' ? `Bet ${bet.reference} is with bet365 and not accepted yet. Check it with get_bet_status. [${bet.betId}]` : `Placed: reference ${bet.reference}. [${bet.betId}]`

export const placeBet = defineTool({
  name: 'place_bet',
  title: 'Request a bet',
  description:
    "Ask to place a quoted bet with real money, only when the customer has clearly asked to place that exact slip. Takes only the quoteId from quote_bet_slip: legs, prices and stake can't change here. The customer then approves it on bet365 (in the bet365 app, or on the bet365 page linked in the result); identity and location are checked there. You can't approve it for them. If a price or line moved or the game started by then, it stops unless priceChange allows a better price. Safe to repeat: one quote can only ever become one bet.",
  input: z.object({ quoteId: z.string().min(1).max(100), priceChange: PriceChangePolicy.optional() }),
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
    const rec = await recoverPlacement(caller, loaded, ctx.providers)
    const state = quoteState(rec)
    if (state === 'placed') {
      const bet = await ctx.providers.betting.getBet(caller, rec.betId!)
      return ok({ status: 'placed', bet: bet ?? undefined, message: placedMessage(bet) }, placedMessage(bet))
    }
    if (state === 'declined' || state === 'cancelled') return ok({ status: state, message: `This bet was ${state}. Quote it again to start over.` }, `This bet was ${state}. Quote it again to start over.`)
    if (state === 'failed') {
      const message = `Not placed: ${rec.failure!.message} Nothing was staked. Quote the slip again.`
      return ok({ status: 'failed', message }, message)
    }
    if (state === 'expired') throw new Bet365Error('QUOTE_EXPIRED')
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
      rec.pending = { idempotencyKey: `quote:${rec.quote.quoteId}`, priceChange: args.priceChange ?? 'reject', channel: `assistant:${ctx.platform.id}`, requestedAt: new Date().toISOString() }
      rec.quote = { ...rec.quote, status: 'pending_approval' }
      // Target design: a pending approval in the bet365 app (push), like Robinhood's trade approvals.
      if (ctx.providers.betting.requestApproval) rec.approvalId = (await ctx.providers.betting.requestApproval(caller, rec.quote)).approvalId
      await saveQuote(rec)
      await audit(caller, 'bet_requested', { quoteId: rec.quote.quoteId, stake: rec.quote.totalStake, host: ctx.platform.id })
      await trackPending(caller.userId, 'bet', rec.quote.quoteId)
    }
    if (rec.approvalId) {
      const message = `Waiting for the customer to approve it in the bet365 app. Check with get_bet_status.`
      return ok({ status: 'pending_approval', quote: rec.quote, message }, `${readBack} ${message}`)
    }
    const url = confirmUrl(rec.quote.quoteId, caller.userId, rec.quote.expiresAt)
    const step = approvalStep(ctx, caller, 'place_bet', rec.quote.quoteId, url, `Approve on bet365: ${readBack}`)
    if (step) return step
    const reloaded = await loadQuote(rec.quote.quoteId)
    const after = reloaded && (await recoverPlacement(caller, reloaded, ctx.providers))
    if (after?.betId) {
      const bet = await ctx.providers.betting.getBet(caller, after.betId)
      return ok({ status: 'placed', bet: bet ?? undefined, message: placedMessage(bet) }, `${readBack} ${placedMessage(bet)}`)
    }
    if (after && quoteState(after) === 'failed') {
      const message = `Not placed: ${after.failure!.message} Nothing was staked. Quote the slip again.`
      return ok({ status: 'failed', message }, message)
    }
    // An approval that didn't go through but can be tried again (a location check, a fault at bet365).
    const lastTry = after?.failure ? ` The last attempt to approve it didn't go through: ${after.failure.message}` : ''
    const message = `The customer approves it on bet365: ${url} . Nothing is placed until they do. Then check with get_bet_status.${lastTry}`
    return ok({ status: 'pending_approval', quote: rec.quote, approveUrl: url, message }, `${readBack} ${message}`)
  },
})

export const cancelPendingBet = defineTool({
  name: 'cancel_pending_bet',
  title: 'Cancel a pending bet',
  description: "Cancel a bet that is waiting for the customer's approval, when they ask to or want to change it. The assistant can cancel but never approve. Placed bets can't be cancelled (see cash out).",
  input: z.object({ quoteId: z.string().min(1).max(100) }),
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
    if (state === 'placed') throw new Bet365Error('DUPLICATE_REQUEST', 'Already placed, so it can only be cashed out, not cancelled.')
    if (state === 'pending_approval' || state === 'quoted') {
      const claim = await claimQuote(args.quoteId, 'cancelled')
      if (!claim.ok && claim.current === 'executing') throw new Bet365Error('DUPLICATE_REQUEST', 'The customer approved it and it is being placed now. Check with get_bet_status.')
      if (claim.ok) {
        const fresh = (await loadQuote(args.quoteId))!
        fresh.cancelledAt = new Date().toISOString()
        fresh.quote = { ...fresh.quote, status: 'cancelled' }
        await saveQuote(fresh)
        await audit(caller, 'bet_cancelled', { quoteId: args.quoteId })
      }
    }
    const now = quoteState((await loadQuote(args.quoteId))!)
    return ok({ status: now === 'quoted' ? 'not_requested' : now, message: `Bet ${now}.` }, `Bet ${now}. Nothing was placed.`)
  },
})

export const getBetStatus = defineTool({
  name: 'get_bet_status',
  title: 'Check a bet',
  description:
    'Where a bet stands: pending approval, placed, declined, cancelled, failed (with the reason) or expired. Look it up by quoteId (after asking to place it), or by betId or the bet reference. Call this before saying whether something was placed; never place again to check.',
  input: z.object({ betId: BetRef.optional(), quoteId: z.string().max(100).optional() }),
  output: z.object({ status: z.union([ApprovalStatus, z.literal('not_found')]), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    let betId = args.betId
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
          pending_approval: `Waiting for the customer to approve it on bet365.${rec.failure ? ` The last attempt didn't go through: ${rec.failure.message}` : ''}`,
          declined: 'The customer declined it on bet365; nothing was placed.',
          cancelled: 'Cancelled; nothing was placed.',
          failed: `Not placed: ${rec.failure?.message ?? 'it could not be placed when it was approved.'} Nothing was staked. Quote the slip again.`,
          expired: 'Not placed, and the quote has expired.',
        }[state]
        return ok({ status: state === 'quoted' ? 'not_requested' : state, message: msg }, msg)
      }
      betId = rec.betId
    }
    if (!betId) throw new Bet365Error('NOT_FOUND', 'Give a betId or a quoteId.')
    const bet = await findBet(ctx, caller, betId)
    if (!bet) return ok({ status: 'not_found', message: 'No bet with that id or reference on this account.' }, 'No bet with that id or reference on this account.')
    if (bet.status === 'rejected') {
      const message = `bet365 did not accept bet ${bet.reference}. Nothing was staked.`
      return ok({ status: 'failed', bet, message }, `${message} [${bet.betId}]`)
    }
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
  name: 'list_bets',
  title: 'My bets',
  description:
    "The customer's open or settled bets, newest first, with cash out availability. Settled bets can be narrowed by date, sport or how they ended, and paged with `cursor`. For totals and a breakdown of a period, get_betting_review does the adding up.",
  input: z.object({
    status: z.enum(['open', 'settled', 'all']).optional().describe('Default open; settled when a result is given'),
    limit: z.number().int().min(1).max(50).optional(),
    from: day.describe('Only bets placed on or after this date, YYYY-MM-DD'),
    to: day.describe('Only bets placed before this date, YYYY-MM-DD'),
    sport: z.string().max(40).optional().describe('Only bets with a leg in this sport, as the customer said it'),
    result: z.enum(['won', 'lost', 'void', 'cashed_out']).optional(),
    cursor: z.string().max(300).optional().describe('For the next page: the nextCursor value from the last result, exactly as given'),
  }),
  output: z.object({ bets: z.array(Bet), nextCursor: z.string().optional().describe('Present when there may be more: pass it as `cursor` for the next page'), suggestion: Suggestion.optional() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const when = (text: string | undefined, name: string) => {
      if (!text) return undefined
      const t = Date.parse(text)
      if (!Number.isFinite(t)) throw new Bet365Error('NOT_FOUND', `Couldn't read "${text}" as a date for ${name}. Use YYYY-MM-DD.`)
      return new Date(t).toISOString()
    }
    const status = args.status ?? (args.result ? 'settled' : 'open')
    const limit = args.limit ?? 20
    const bets = await ctx.providers.betting.listBets(caller, { status, limit, from: when(args.from, 'from'), to: when(args.to, 'to'), after: readCursor(args.cursor), sport: sportFromText(args.sport), result: args.result })
    const nextCursor = bets.length === limit ? betCursor(bets.at(-1)!) : undefined
    const suggestion = await bettingReviewSuggestion(ctx)
    const format = await oddsFormatFor(ctx)
    const text = bets.length ? bets.map((b) => betLine(b, format)).join('\n') + (nextCursor ? `\nThere may be more: call again with cursor "${nextCursor}".` : '') : `No ${status === 'all' ? '' : status + ' '}bets${args.from || args.to || args.sport || args.result || args.cursor ? ' matching that' : ''}.`
    return ok({ bets, nextCursor, suggestion }, text + suggestionLine(suggestion))
  },
})

const offerSeenKey = (userId: string, offerId: string) => `offer-seen:${userId}:${offerId}`

export const getCashOutOffer = defineTool({
  name: 'get_cash_out_offer',
  title: 'Cash out value',
  description: 'What the customer would get for cashing out a bet right now. Offers move with the game. The offerId in the result is what cash_out takes.',
  input: z.object({ betId: BetRef }),
  output: z.object({ offer: CashOutOffer }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
    // Remember which offers this customer was shown, so cash_out only acts on a real, recent one.
    if (offer.available) await getStore().set(offerSeenKey(caller.userId, offer.offerId), { betId: bet.betId }, 600)
    return ok({ offer }, offer.available ? `Cash out ${bet.reference} now for ${offer.amount!.display}${offer.partialAllowed ? ' (partial cash out allowed)' : ''}. Offer ${offer.offerId}. [${bet.betId}]` : `Cash out unavailable on ${bet.reference}: ${offer.reason}`)
  },
})

const CashOutResult = z.object({ status: z.enum(['cashed_out', 'pending_approval', 'declined', 'expired', 'failed']), bet: Bet.optional(), approveUrl: z.string().url().optional(), message: z.string() })

/** Report a cash-out request that is no longer waiting: done, or why it didn't happen. */
function settledCashOut(req: CashOutRequest): ToolResult | null {
  if (req.status === 'pending_approval') return null
  if (req.status === 'cashed_out') {
    const message =
      req.result?.status === 'partially_cashed_out' && req.amount
        ? `Cashed out ${req.amount.display} of ${req.reference} to the balance. The rest of the bet is still running.`
        : `Cashed out ${req.reference}. ${req.result?.returned?.display ?? 'Its value'} has been returned on the bet in total.`
    return ok({ status: 'cashed_out', bet: req.result, message }, message)
  }
  const message = req.status === 'failed' ? `Not cashed out: ${req.error ?? 'it could not be done when it was approved.'} Nothing changed. Get a new offer to try again.` : `This cash out was ${req.status}. Nothing changed.`
  return ok({ status: req.status === 'cancelled' ? 'declined' : req.status, message }, message)
}

export const cashOut = defineTool({
  name: 'cash_out',
  title: 'Request a cash out',
  description:
    "Ask to cash out a bet (all of it, or part with amount) at an offer from get_cash_out_offer, only when the customer clearly asked to. The customer approves it on bet365. If the value has dropped below the offer by then, it stops rather than paying less.",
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
    const avail = await availabilityFor(caller, ctx.providers)
    if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '), { appLink: avail.appLink })
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const amount = args.amount ? moneyFromMajor(args.amount, bet.stake.currency) : undefined

    // A request already made for this offer and amount comes first: a retry, or the call returning
    // after the customer approved, must report that request and never look for a fresh offer (the
    // bet may be fully cashed out by now, which is success, not "unavailable").
    const key = `cashout-for:${caller.userId}:${bet.betId}:${args.offerId}:${amount?.minor ?? 'full'}`
    const existingId = resumedRequest(ctx, caller, 'cash_out') ?? (await getStore().get<string>(key))
    let req = existingId ? await loadCashOutRequest(existingId) : null
    if (req && (req.userId !== caller.userId || req.betId !== bet.betId || req.autoTarget !== undefined)) req = null
    if (req) {
      const settled = settledCashOut(req)
      if (settled) return settled
    } else {
      const seen = await getStore().get<{ betId: string }>(offerSeenKey(caller.userId, args.offerId))
      if (!seen || seen.betId !== bet.betId) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'That offer is not a current one for this bet. Get the value now with get_cash_out_offer, then ask again with its offerId.')
      const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
      if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason)
      if (amount && !offer.partialAllowed) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Partial cash out is not available on this bet.')
      if (amount && amount.minor > offer.amount.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The most available is ${offer.amount.display}.`)
      // offerAmount is always the full cash-out value the customer saw; a partial is `amount` of it.
      req = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: args.offerId, amount, offerAmount: offer.amount, expiresAt: new Date(Date.now() + 120_000).toISOString() })
      await saveCashOutRequest(req)
      await getStore().set(key, req.id, 3600)
      await audit(caller, 'cash_out_requested', { requestId: req.id, betId: bet.betId, amount: req.amount ?? req.offerAmount })
      await trackPending(caller.userId, 'cash_out', req.id)
    }
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, caller, 'cash_out', req.id, url, `Approve on bet365: cash out ${bet.reference} (value ${req.offerAmount.display})`)
    if (step) return step
    const after = await loadCashOutRequest(req.id)
    const settled = after && settledCashOut(after)
    if (settled) return settled
    const what = req.amount ? `${req.amount.display} of the ${req.offerAmount.display} cash-out value` : req.offerAmount.display
    const message = `The customer approves cashing out ${bet.reference} for ${what} on bet365: ${url} . If the value drops first, it stops.`
    return ok({ status: 'pending_approval', approveUrl: url, message }, message)
  },
})

export const listPendingApprovals = defineTool({
  name: 'list_pending_approvals',
  title: 'Waiting for approval',
  description: "Bets, cash outs and edits waiting for the customer's approval on bet365. Check this before saying whether something is pending: approvals happen outside the chat and expire.",
  input: z.object({}),
  output: z.object({ pending: z.array(z.object({ kind: z.enum(['bet', 'cash_out', 'edit']), id: z.string(), summary: z.string(), expiresAt: z.string(), approveUrl: z.string().url().optional() })) }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  async run(_args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const out: { kind: 'bet' | 'cash_out' | 'edit'; id: string; summary: string; expiresAt: string; approveUrl?: string }[] = []
    const seen = new Set<string>()
    for (const p of await pendingIndex(caller.userId)) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      if (p.kind === 'bet') {
        const rec = await loadQuote(p.id)
        if (rec && rec.userId === caller.userId && quoteState(rec) === 'pending_approval')
          out.push({ kind: 'bet', id: p.id, summary: `${rec.quote.legs.map((l) => l.label).join(' + ')}, stake ${rec.quote.totalStake.display}`, expiresAt: rec.quote.expiresAt, approveUrl: rec.approvalId ? undefined : confirmUrl(p.id, caller.userId, rec.quote.expiresAt) })
      } else if (p.kind === 'edit') {
        const req = await loadEditRequest(p.id)
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && Date.parse(req.expiresAt) > Date.now())
          out.push({ kind: 'edit', id: p.id, summary: `Edit bet ${req.reference}`, expiresAt: req.expiresAt, approveUrl: confirmUrl(p.id, caller.userId, req.expiresAt) })
      } else {
        const req = await loadCashOutRequest(p.id)
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && Date.parse(req.expiresAt) > Date.now()) {
          const summary = req.autoTarget === undefined ? `Cash out ${req.reference} (${(req.amount ?? req.offerAmount).display})` : req.autoTarget ? `Auto Cash Out on ${req.reference} at ${req.autoTarget.display}` : `Remove Auto Cash Out from ${req.reference}`
          out.push({ kind: 'cash_out', id: p.id, summary, expiresAt: req.expiresAt, approveUrl: confirmUrl(p.id, caller.userId, req.expiresAt) })
        }
      }
    }
    return ok({ pending: out }, out.length ? out.map((x) => `${words(x.kind)}: ${x.summary} [${x.id}]`).join('\n') : 'Nothing is waiting for approval.')
  },
})

const EditResult = z.object({ status: z.enum(['pending_approval', 'edited', 'declined', 'expired', 'failed']), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() })

function settledEdit(req: EditRequest): ToolResult | null {
  if (req.status === 'pending_approval') return null
  if (req.status === 'edited') {
    const message = `Edited: new bet ${req.result?.reference}, stake ${req.result?.stake.display}, returns ${req.result?.potentialReturn.display}. [${req.result?.betId}]`
    return ok({ status: 'edited', bet: req.result, message }, message)
  }
  const message = req.status === 'failed' ? `Not edited: ${req.error ?? 'it could not be done when it was approved.'} The bet is unchanged.` : `This edit was ${req.status}. The bet is unchanged.`
  return ok({ status: req.status, message }, message)
}

export const editBet = defineTool({
  name: 'edit_bet',
  title: 'Edit a bet',
  description:
    "Take legs out of an open bet (bet365's Edit Bet), only when the customer asks. The bet is closed at its current cash-out value and that whole value is staked on the legs that remain, at today's prices, in one step. It counts as a slip of that value, so the customer's per-slip assistant allowance and their limits apply. The customer approves it on bet365.",
  input: z.object({ betId: BetRef, removeSelectionIds: z.array(z.string().min(1).max(200)).min(1).max(19) }),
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
    let bet: Bet | null = null
    if (req) {
      const settled = settledEdit(req)
      if (settled) return settled
    } else {
      bet = await findBet(ctx, caller, args.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
      if (bet.status !== 'open') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${words(bet.status)}.`)
      const kept = bet.legs.filter((l) => !args.removeSelectionIds.includes(l.selectionId))
      if (kept.length === bet.legs.length) throw new Bet365Error('NOT_FOUND', `None of those selections are on this bet. Its legs: ${bet.legs.map((l) => `${l.label} [${l.selectionId}]`).join(', ')}.`)
      if (!kept.length) throw new Bet365Error('INVALID_COMBINATION', 'Removing every leg is a cash out: use cash_out.')
      const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
      if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'The bet can’t be edited right now.')
      // The same checks as a new bet of this value, now, so the customer isn't sent to approve
      // something that would be refused. They run again at approval.
      const { legs: keptLegs } = await checkEdit(caller, kept.map(({ result: _result, closingPrice: _closing, ...l }) => l), offer.amount, ctx.providers)
      const expectedReturn = keptLegs.length > 1 ? parlayReturn(offer.amount, keptLegs.map((l) => l.price)) : returnFor(offer.amount, keptLegs[0].price)
      req = { id: newEditId(), userId: caller.userId, betId: bet.betId, reference: bet.reference, removeSelectionIds: args.removeSelectionIds, keptLegs, offerAmount: offer.amount, expectedReturn, expiresAt: new Date(Date.now() + 120_000).toISOString(), status: 'pending_approval' }
      await saveEditRequest(req)
      await trackPending(caller.userId, 'edit', req.id)
      await audit(caller, 'bet_edit_requested', { requestId: req.id, betId: bet.betId, removed: args.removeSelectionIds })
    }
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, caller, 'edit_bet', req.id, url, `Approve on bet365: edit bet ${req.reference}`)
    if (step) return step
    const after = await loadEditRequest(req.id)
    const settled = after && settledEdit(after)
    if (settled) return settled
    const message = `Edit ${req.reference}: keep ${req.keptLegs.map((l) => l.label).join(' + ')}, staking the bet's ${req.offerAmount.display} value to return ${req.expectedReturn.display}. The customer approves it on bet365: ${url}`
    return ok({ status: 'pending_approval', approveUrl: url, message }, message)
  },
})

export const setAutoCashOut = defineTool({
  name: 'set_auto_cash_out',
  title: 'Auto cash out',
  description: 'Set a rule to cash a bet out automatically when its value reaches an amount, or clear it (amount omitted), only when the customer asks. The customer approves it on bet365; bet365 then runs the rule.',
  input: z.object({ betId: BetRef, amount: z.number().positive().optional().describe('Cash out when the value reaches this (major units). Omit to remove the rule.') }),
  output: z.object({ status: z.enum(['pending_approval', 'set', 'declined', 'expired', 'failed']), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:cashout',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:cashout')
    requireSharedStore()
    const avail = await availabilityFor(caller, ctx.providers)
    if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '))
    if (!ctx.providers.betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
    const bet = await findBet(ctx, caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id or reference on this account.')
    const target = args.amount ? moneyFromMajor(args.amount, bet.stake.currency) : null
    // One request per rule asked for: a retry, or the call returning after approval, reuses it.
    const key = `autoco-for:${caller.userId}:${bet.betId}:${target?.minor ?? 'off'}`
    const resumedId = resumedRequest(ctx, caller, 'set_auto_cash_out')
    const existingId = resumedId ?? (await getStore().get<string>(key))
    let req = existingId ? await loadCashOutRequest(existingId) : null
    if (req && (req.userId !== caller.userId || req.betId !== bet.betId || req.autoTarget === undefined)) req = null
    // A finished request is reported only to the call it belongs to; asking again later starts afresh.
    if (req && req.status !== 'pending_approval' && !resumedId) req = null
    if (!req) {
      if (target && target.minor >= bet.potentialReturn.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The amount must be below the potential return (${bet.potentialReturn.display}).`)
      req = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: 'auto', offerAmount: target ?? money(0, bet.stake.currency), autoTarget: target, expiresAt: new Date(Date.now() + 600_000).toISOString() })
      await saveCashOutRequest(req)
      await getStore().set(key, req.id, 600)
      await trackPending(caller.userId, 'cash_out', req.id)
    }
    const report = (r: CashOutRequest): ToolResult | null => {
      if (r.status === 'pending_approval') return null
      if (r.status === 'cashed_out') {
        const message = r.autoTarget ? `Auto Cash Out set on ${r.reference} at ${r.autoTarget.display}.` : `Auto Cash Out removed from ${r.reference}.`
        return ok({ status: 'set', bet: r.result, message }, message)
      }
      const message = r.status === 'failed' ? `Auto Cash Out not changed: ${r.error ?? 'it could not be done when it was approved.'}` : `This Auto Cash Out change was ${r.status}. Nothing changed.`
      return ok({ status: r.status === 'cancelled' ? 'declined' : r.status, message }, message)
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
    return ok({ status: 'pending_approval', approveUrl: url, message }, message)
  },
})

export type { ToolResult }
