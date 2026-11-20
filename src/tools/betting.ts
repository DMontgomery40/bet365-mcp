// Bet slips, placement, approvals and cash out. The assistant can quote, request and cancel; only
// the customer approves, on bet365 (see src/betting/confirm.ts).
import * as z from 'zod'
import { Bet365Error } from '../canonical/errors.js'
import { money, moneyFromMajor, parlayPrice, returnFor } from '../canonical/price.js'
import { Availability, Bet, CashOutOffer, PriceChangePolicy, Quote, QuoteRequest } from '../canonical/schemas.js'
import { buildQuote, claimQuote, loadQuote, quoteState, saveQuote, audit } from '../betting/quote.js'
import { confirmUrl, loadCashOutRequest, newCashOutRequest, pendingIndex, saveCashOutRequest, trackPending } from '../betting/confirm.js'
import { loadEditRequest, newEditId, saveEditRequest, type EditRequest } from '../betting/edit.js'
import { availabilityFor, defineTool, ok, requireCaller, type InputRequired, type ToolContext, type ToolResult } from './define.js'

const describeQuote = (q: Quote) => {
  const legs = q.legs.map((l) => `${l.label} ${l.price.american}`).join(' + ')
  const kind = q.betType === 'single' ? (q.betCount > 1 ? `${q.betCount} singles` : 'Single') : q.betType.replace(/_/g, ' ')
  const price = q.combinedPrice ? ` at ${q.combinedPrice.american}` : ''
  return `${kind}: ${legs}${price}. Stake ${q.totalStake.display}${q.bonusBet ? ' (bonus bet)' : ''}, returns ${q.potentialReturn.display}${q.boost ? ` including ${q.boost.description}` : ''}.`
}

/** Did this request's client declare URL elicitation (MCP 2026-07-28 envelope)? */
const canOpenUrl = (ctx: ToolContext) => !!(ctx.clientCapabilities?.elicitation as Record<string, unknown> | undefined)?.url

/** Send the customer to approve on bet365: inside the tool call where the host can, else as a link. */
function approvalStep(ctx: ToolContext, url: string, message: string): InputRequired | null {
  if (canOpenUrl(ctx) && !ctx.inputResponses?.approve)
    return { inputRequired: { inputRequests: { approve: { method: 'elicitation/create', params: { mode: 'url', url, message } } } } }
  return null
}

const ApprovalStatus = z.enum(['pending_approval', 'placed', 'declined', 'cancelled', 'expired', 'not_requested'])

export const quoteBetSlip = defineTool({
  name: 'quote_bet_slip',
  title: 'Price a bet slip',
  description:
    'Price a bet slip without placing it: singles, parlays, same game parlays, round robins, teasers or system bets. Use selection ids exactly as get_event_markets or get_player_props returned them. Returns a quoteId and what it would return. Read the slip back to the customer; nothing is placed unless they ask to place it and then approve it on bet365.',
  input: QuoteRequest,
  output: z.object({ quote: Quote, readBack: z.string(), availability: Availability }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  scope: null,
  optionalAuth: true,
  widget: 'slip',
  async run(args, ctx) {
    const rec = await buildQuote(ctx.caller, args, ctx.providers)
    const availability = await availabilityFor(ctx.caller, ctx.providers)
    const readBack = describeQuote(rec.quote)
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

export const placeBet = defineTool({
  name: 'place_bet',
  title: 'Request a bet',
  description:
    "Ask to place a quoted bet with real money, only when the customer has clearly asked to place that exact slip. Takes only the quoteId from quote_bet_slip: legs, prices and stake can't change here. The customer then approves it on bet365 (in the bet365 app, or on the bet365 page linked in the result); identity and location are checked there. You can't approve it for them. If a price moved by then, it stops unless priceChange allows it. Safe to repeat: one quote can only ever become one bet.",
  input: z.object({ quoteId: z.string().min(1).max(100), priceChange: PriceChangePolicy.optional() }),
  output: PlaceResult,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:place',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:place')
    const rec = await loadQuote(args.quoteId)
    if (!rec || (rec.userId && rec.userId !== caller.userId)) throw new Bet365Error('QUOTE_NOT_FOUND')
    if (!rec.userId) throw new Bet365Error('QUOTE_NOT_FOUND', 'That quote was priced before signing in. Quote the slip again now that you are signed in.')
    const state = quoteState(rec)
    if (state === 'placed') {
      const bet = await ctx.providers.betting.getBet(caller, rec.betId!)
      return ok({ status: 'placed', bet: bet ?? undefined, message: `Placed: reference ${bet?.reference}.` }, `Placed: reference ${bet?.reference}.`)
    }
    if (state === 'declined' || state === 'cancelled') return ok({ status: state, message: `This bet was ${state}. Quote it again to start over.` }, `This bet was ${state}. Quote it again to start over.`)
    if (state === 'expired') throw new Bet365Error('QUOTE_EXPIRED')
    const avail = await availabilityFor(caller, ctx.providers)
    const needed = rec.quote.legs.some((l) => l.inPlay) ? 'place_in_play' : 'place_pre_match'
    if (!avail.can[needed]) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '), { appLink: avail.appLink })
    const allowance = await ctx.providers.account.getAssistantAllowance(caller)
    if (!allowance.enabled || allowance.paused)
      throw new Bet365Error('ASSISTANT_STAKE_CAP', `Betting through assistants is ${allowance.paused ? 'paused' : 'off'} for this account. The customer can change that in bet365${allowance.manageUrl ? `: ${allowance.manageUrl}` : ''}.`)

    const readBack = describeQuote(rec.quote)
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
    const step = approvalStep(ctx, url, `Approve on bet365: ${readBack}`)
    if (step) return step
    const after = await loadQuote(rec.quote.quoteId)
    if (after?.betId) {
      const bet = await ctx.providers.betting.getBet(caller, after.betId)
      return ok({ status: 'placed', bet: bet ?? undefined, message: `Placed: reference ${bet?.reference}.` }, `Placed. ${readBack} Reference ${bet?.reference}.`)
    }
    const message = `The customer approves it on bet365: ${url} . Nothing is placed until they do. Then check with get_bet_status.`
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
    const rec = await loadQuote(args.quoteId)
    if (!rec || rec.userId !== caller.userId) throw new Bet365Error('QUOTE_NOT_FOUND')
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
    'Where a bet stands: pending approval, placed, declined, cancelled or expired. Look it up by quoteId (after asking to place it) or betId. Call this before saying whether something was placed; never place again to check.',
  input: z.object({ betId: z.string().max(100).optional(), quoteId: z.string().max(100).optional() }),
  output: z.object({ status: z.union([ApprovalStatus, z.literal('not_found')]), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'receipt',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    let betId = args.betId
    if (!betId && args.quoteId) {
      const rec = await loadQuote(args.quoteId)
      if (!rec || rec.userId !== caller.userId) return ok({ status: 'not_found', message: 'No quote with that id on this account.' }, 'No quote with that id on this account.')
      // A placement that died between placing and recording: find the bet by its idempotency key.
      if (!rec.betId && rec.pending) {
        const found = await ctx.providers.betting.findByIdempotencyKey(caller, rec.pending.idempotencyKey)
        if (found) {
          rec.betId = found.betId
          rec.quote = { ...rec.quote, status: 'placed' }
          await saveQuote(rec)
        }
      }
      const state = quoteState(rec)
      if (state !== 'placed') {
        const msg = {
          quoted: 'Not requested: nobody asked to place this quote.',
          pending_approval: 'Waiting for the customer to approve it on bet365.',
          declined: 'The customer declined it on bet365; nothing was placed.',
          cancelled: 'Cancelled; nothing was placed.',
          expired: 'Not placed, and the quote has expired.',
        }[state]
        return ok({ status: state === 'quoted' ? 'not_requested' : state, message: msg }, msg)
      }
      betId = rec.betId
    }
    if (!betId) throw new Bet365Error('NOT_FOUND', 'Give a betId or a quoteId.')
    const bet = await ctx.providers.betting.getBet(caller, betId)
    if (!bet) return ok({ status: 'not_found', message: 'No bet with that id on this account.' }, 'No bet with that id on this account.')
    return ok({ status: 'placed', bet, message: `${bet.status}: reference ${bet.reference}` }, `Bet ${bet.reference} is ${bet.status.replace(/_/g, ' ')}. Stake ${bet.stake.display}, potential return ${bet.potentialReturn.display}.`)
  },
})

export const listBets = defineTool({
  name: 'list_bets',
  title: 'My bets',
  description: "The customer's open or settled bets, with cash out availability.",
  input: z.object({ status: z.enum(['open', 'settled', 'all']).optional().describe('Default open'), limit: z.number().int().min(1).max(50).optional() }),
  output: z.object({ bets: z.array(Bet) }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const bets = await ctx.providers.betting.listBets(caller, { status: args.status ?? 'open', limit: args.limit ?? 20 })
    const text = bets.length
      ? bets.map((b) => `${b.reference} ${b.betType.replace(/_/g, ' ')}: ${b.legs.map((l) => l.label).join(' + ')} — stake ${b.stake.display}, ${b.status.replace(/_/g, ' ')}${b.cashOut?.available ? ', cash out available' : ''} [${b.betId}]`).join('\n')
      : `No ${args.status ?? 'open'} bets.`
    return ok({ bets }, text)
  },
})

export const getCashOutOffer = defineTool({
  name: 'get_cash_out_offer',
  title: 'Cash out value',
  description: 'What the customer would get for cashing out a bet right now. Offers move with the game.',
  input: z.object({ betId: z.string().min(1).max(100) }),
  output: z.object({ offer: CashOutOffer }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  scope: 'bets:read',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:read')
    const offer = await ctx.providers.betting.getCashOutOffer(caller, args.betId)
    return ok({ offer }, offer.available ? `Cash out now for ${offer.amount!.display}${offer.partialAllowed ? ' (partial cash out allowed)' : ''}. Offer ${offer.offerId}.` : `Cash out unavailable: ${offer.reason}`)
  },
})

export const cashOut = defineTool({
  name: 'cash_out',
  title: 'Request a cash out',
  description:
    "Ask to cash out a bet (all of it, or part with amount) at an offer from get_cash_out_offer, only when the customer clearly asked to. The customer approves it on bet365. If the value has dropped below the offer by then, it stops rather than paying less.",
  input: z.object({
    betId: z.string().min(1).max(100),
    offerId: z.string().min(1).max(100),
    amount: z.number().positive().optional().describe('Partial cash out: amount to take now, major units. Omit for a full cash out.'),
  }),
  output: z.object({ status: z.enum(['cashed_out', 'pending_approval', 'declined', 'expired', 'failed']), bet: Bet.optional(), approveUrl: z.string().url().optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:cashout',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:cashout')
    const avail = await availabilityFor(caller, ctx.providers)
    if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '), { appLink: avail.appLink })
    const bet = await ctx.providers.betting.getBet(caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
    const offer = await ctx.providers.betting.getCashOutOffer(caller, args.betId)
    if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason)
    const amount = args.amount ? moneyFromMajor(args.amount, bet.stake.currency) : undefined
    if (amount && !offer.partialAllowed) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Partial cash out is not available on this bet.')
    if (amount && amount.minor > offer.amount.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The most available is ${offer.amount.display}.`)
    // One request per offer the assistant was shown, so a retry doesn't make a second one.
    const key = `cashout-for:${caller.userId}:${args.offerId}`
    const { getStore } = await import('../store/index.js')
    const existingId = await getStore().get<string>(key)
    let req = existingId ? await loadCashOutRequest(existingId) : null
    if (!req) {
      // offerAmount is always the full cash-out value the customer saw; a partial is `amount` of it.
      req = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: args.offerId, amount, offerAmount: offer.amount, expiresAt: new Date(Date.now() + 120_000).toISOString() })
      await saveCashOutRequest(req)
      await getStore().set(key, req.id, 3600)
      await audit(caller, 'cash_out_requested', { requestId: req.id, betId: bet.betId, amount: req.offerAmount })
      await trackPending(caller.userId, 'cash_out', req.id)
    }
    if (req.status === 'cashed_out') {
      const message = `Cashed out ${req.result?.status === 'partially_cashed_out' ? 'part of ' : ''}${bet.reference}: ${req.result?.returned?.display} to the balance.`
      return ok({ status: 'cashed_out', bet: req.result, message }, message)
    }
    if (req.status !== 'pending_approval') return ok({ status: req.status === 'cancelled' ? 'declined' : req.status, message: `This cash out is ${req.status}.` }, `This cash out is ${req.status}.`)
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, url, `Approve on bet365: cash out ${bet.reference} (value ${req.offerAmount.display})`)
    if (step) return step
    const after = await loadCashOutRequest(req.id)
    if (after?.status === 'cashed_out') {
      const message = `Cashed out ${bet.reference}: ${after.result?.returned?.display} to the balance.`
      return ok({ status: 'cashed_out', bet: after.result, message }, message)
    }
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
      } else {
        const req = p.kind === 'edit' ? await loadEditRequest(p.id) : await loadCashOutRequest(p.id)
        if (req && req.userId === caller.userId && req.status === 'pending_approval' && Date.parse(req.expiresAt) > Date.now())
          out.push({ kind: p.kind, id: p.id, summary: p.kind === 'edit' ? `Edit bet ${req.reference}` : `Cash out ${req.reference} (${req.offerAmount.display})`, expiresAt: req.expiresAt, approveUrl: confirmUrl(p.id, caller.userId, req.expiresAt) })
      }
    }
    return ok({ pending: out }, out.length ? out.map((x) => `${x.kind.replace('_', ' ')}: ${x.summary} [${x.id}]`).join('\n') : 'Nothing is waiting for approval.')
  },
})

export const editBet = defineTool({
  name: 'edit_bet',
  title: 'Edit a bet',
  description:
    "Take legs out of an open bet (bet365's Edit Bet), only when the customer asks. The bet is cashed out at its current value and that whole value is staked on the legs that remain, at today's prices. The customer approves it on bet365.",
  input: z.object({ betId: z.string().min(1).max(100), removeSelectionIds: z.array(z.string().min(1).max(200)).min(1).max(19) }),
  output: z.object({ status: z.enum(['pending_approval', 'edited']), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  scope: 'bets:place',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:place')
    const avail = await availabilityFor(caller, ctx.providers)
    if (!avail.can.cash_out || !(avail.can.place_pre_match || avail.can.place_in_play)) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '))
    const bet = await ctx.providers.betting.getBet(caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
    if (bet.status !== 'open') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${bet.status.replace(/_/g, ' ')}.`)
    const kept = bet.legs.filter((l) => !args.removeSelectionIds.includes(l.selectionId))
    if (kept.length === bet.legs.length) throw new Bet365Error('NOT_FOUND', 'None of those selections are on this bet.')
    if (!kept.length) throw new Bet365Error('INVALID_COMBINATION', 'Removing every leg is a cash out: use cash_out.')
    const offer = await ctx.providers.betting.getCashOutOffer(caller, bet.betId)
    if (!offer.available || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', offer.reason ?? 'The bet can’t be edited right now.')
    const current = await ctx.providers.odds.resolveSelections(kept.map((l) => l.selectionId))
    const keptLegs = kept.map(({ result: _r, ...l }) => ({ ...l, price: current.get(l.selectionId)?.selection.price ?? l.price }))
    const expectedReturn = returnFor(offer.amount, parlayPrice(keptLegs.map((l) => l.price)))
    const req: EditRequest = { id: newEditId(), userId: caller.userId, betId: bet.betId, reference: bet.reference, removeSelectionIds: args.removeSelectionIds, keptLegs, offerAmount: offer.amount, expectedReturn, expiresAt: new Date(Date.now() + 120_000).toISOString(), status: 'pending_approval' }
    await saveEditRequest(req)
    await trackPending(caller.userId, 'edit', req.id)
    await audit(caller, 'bet_edit_requested', { requestId: req.id, betId: bet.betId, removed: args.removeSelectionIds })
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, url, `Approve on bet365: edit bet ${bet.reference}`)
    if (step) return step
    const after = await loadEditRequest(req.id)
    if (after?.status === 'edited') return ok({ status: 'edited', bet: after.result, message: `Edited: new bet ${after.result?.reference}.` }, `Edited: new bet ${after.result?.reference}.`)
    const message = `Edit ${bet.reference}: keep ${keptLegs.map((l) => l.label).join(' + ')}, staking the bet's ${offer.amount.display} value to return ${expectedReturn.display}. The customer approves it on bet365: ${url}`
    return ok({ status: 'pending_approval', approveUrl: url, message }, message)
  },
})

export const setAutoCashOut = defineTool({
  name: 'set_auto_cash_out',
  title: 'Auto cash out',
  description: 'Set a rule to cash a bet out automatically when its value reaches an amount, or clear it (amount omitted), only when the customer asks. The customer approves it on bet365; bet365 then runs the rule.',
  input: z.object({ betId: z.string().min(1).max(100), amount: z.number().positive().optional().describe('Cash out when the value reaches this (major units). Omit to remove the rule.') }),
  output: z.object({ status: z.enum(['pending_approval', 'set']), approveUrl: z.string().url().optional(), bet: Bet.optional(), message: z.string() }),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  scope: 'bets:cashout',
  widget: 'bets',
  async run(args, ctx) {
    const caller = requireCaller(ctx, 'bets:cashout')
    const avail = await availabilityFor(caller, ctx.providers)
    if (!avail.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', avail.reasons.join(' '))
    if (!ctx.providers.betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
    const bet = await ctx.providers.betting.getBet(caller, args.betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
    const target = args.amount ? moneyFromMajor(args.amount, bet.stake.currency) : null
    if (target && target.minor >= bet.potentialReturn.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The amount must be below the potential return (${bet.potentialReturn.display}).`)
    const req = newCashOutRequest({ userId: caller.userId, betId: bet.betId, reference: bet.reference, offerId: 'auto', offerAmount: target ?? money(0, bet.stake.currency), autoTarget: target, expiresAt: new Date(Date.now() + 600_000).toISOString() })
    await saveCashOutRequest(req)
    await trackPending(caller.userId, 'cash_out', req.id)
    const url = confirmUrl(req.id, caller.userId, req.expiresAt)
    const step = approvalStep(ctx, url, `Approve on bet365: auto cash out ${bet.reference}${target ? ` at ${target.display}` : ' off'}`)
    if (step) return step
    const after = await loadCashOutRequest(req.id)
    if (after?.status === 'cashed_out') return ok({ status: 'set', bet: after.result, message: 'Auto Cash Out updated.' }, 'Auto Cash Out updated.')
    const message = `${target ? `Auto Cash Out at ${target.display}` : 'Removing Auto Cash Out'} on ${bet.reference}: the customer approves it on bet365: ${url}`
    return ok({ status: 'pending_approval', approveUrl: url, message }, message)
  },
})

export type { ToolResult }
