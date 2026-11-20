// How a customer approves a bet or a cash out. The model can never approve anything:
//
//   1. In the bet365 app (the target design, after Robinhood's trade approvals): with
//      BettingProvider.requestApproval wired, the bet appears as a pending approval in the
//      customer's bet365 app, where step-up sign-in and certified geolocation run on their device.
//      Nothing travels through the model, so injected content can't swap the approval for a fake.
//   2. On a bet365 web page (the fallback, and what development uses): a signed, single-use link
//      to a page showing the exact slip. Hosts with URL elicitation open it inside the tool call;
//      others show the link. The page never acts on GET (hosts prefetch links): only an explicit
//      POST places the bet. In production it's bet365's page (CONFIRM_URL_TEMPLATE), which signs
//      the customer in as the quote's owner and runs geolocation before calling executeQuote.
//
// There is no in-chat form for money: a host-rendered form can't check identity or location.
import { config, getProviders } from '../config.js'
import { randomId, sign, verify } from '../auth/tokens.js'
import { recordSandboxLocationCheck } from '../providers/sandbox/index.js'
import { claimQuote, executeQuote, loadQuote, saveQuote, audit, type QuoteRecord } from './quote.js'
import { Bet365Error } from '../canonical/errors.js'
import type { Bet, Money } from '../canonical/schemas.js'
import type { Caller } from '../providers/types.js'
import { getStore } from '../store/index.js'
import { executeEdit, loadEditRequest, saveEditRequest, type EditRequest } from './edit.js'

export interface ConfirmClaims extends Record<string, unknown> {
  typ: 'confirm'
  q: string
  u: string
  jti: string
}

export function readConfirmToken(token: string): ConfirmClaims | null {
  const c = verify<ConfirmClaims>(token)
  return c && c.typ === 'confirm' ? c : null
}

/** A signed, single-use link to approve one quote or cash-out request. */
export function confirmUrl(id: string, userId: string, expiresAt: string) {
  const ttl = Math.max(30, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000) + 60)
  const token = sign({ typ: 'confirm', q: id, u: userId, jti: randomId(12) }, ttl)
  const template = process.env.CONFIRM_URL_TEMPLATE
  if (template) return template.replace('{quoteId}', encodeURIComponent(id)).replace('{token}', encodeURIComponent(token))
  return `${config.baseUrl}/confirm/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`
}

// ── Cash-out requests: an approval record like a quote, pinned to one offer ──────────────────

export interface CashOutRequest {
  id: string
  userId: string
  betId: string
  reference: string
  offerId: string
  amount?: Money
  offerAmount: Money
  /** Set (or with null, clear) an Auto Cash Out rule instead of cashing out now. */
  autoTarget?: Money | null
  expiresAt: string
  status: 'pending_approval' | 'cashed_out' | 'declined' | 'cancelled' | 'expired' | 'failed'
  result?: Bet
  error?: string
}

const ckey = (id: string) => `cashout-req:${id}`
export const loadCashOutRequest = (id: string) => getStore().get<CashOutRequest>(ckey(id))
export const saveCashOutRequest = (r: CashOutRequest) => getStore().set(ckey(r.id), r, 86400)

export function newCashOutRequest(input: Omit<CashOutRequest, 'id' | 'status'>): CashOutRequest {
  return { ...input, id: `C${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`, status: 'pending_approval' }
}

// ── The confirmation page's server side ─────────────────────────────────────────────────────

export type Pending = { kind: 'bet'; rec: QuoteRecord } | { kind: 'cash_out'; req: CashOutRequest } | { kind: 'edit'; req: EditRequest }

/** Everything a customer has waiting for approval, newest first (list_pending_approvals). */
export const trackPending = (userId: string, kind: Pending['kind'], id: string) => getStore().push(`pending:${userId}`, { kind, id, at: new Date().toISOString() }, 200)
export const pendingIndex = (userId: string) => getStore().list<{ kind: Pending['kind']; id: string; at: string }>(`pending:${userId}`, 200)

export async function loadForConfirmation(id: string, token: string): Promise<{ pending: Pending; caller: Caller; claims: ConfirmClaims }> {
  const claims = readConfirmToken(token)
  const invalid = () => new Bet365Error('QUOTE_NOT_FOUND', 'This confirmation link is invalid or has expired.')
  if (!claims || claims.q !== id) throw invalid()
  const caller: Caller = { userId: claims.u, scopes: ['bets:place', 'bets:cashout', 'bets:read'], host: 'confirmation-page' }
  if (id.startsWith('C')) {
    const req = await loadCashOutRequest(id)
    if (!req || req.userId !== claims.u) throw invalid()
    return { pending: { kind: 'cash_out', req }, caller, claims }
  }
  if (id.startsWith('E')) {
    const req = await loadEditRequest(id)
    if (!req || req.userId !== claims.u) throw invalid()
    return { pending: { kind: 'edit', req }, caller, claims }
  }
  const rec = await loadQuote(id)
  if (!rec || rec.userId !== claims.u) throw invalid()
  return { pending: { kind: 'bet', rec }, caller, claims }
}

/** Links work once: the first POST consumes the token. */
async function consume(claims: ConfirmClaims) {
  if (!(await getStore().setIfAbsent(`confirm-used:${claims.jti}`, 1, 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This confirmation link was already used.')
}

/** Production: bet365's page signs the customer in as this owner and runs geolocation here. */
async function stepUpAndLocate(caller: Caller) {
  if (process.env.BET365_ACCOUNT_PROVIDER !== 'internal') await recordSandboxLocationCheck(caller.userId)
}

export async function approve(id: string, token: string): Promise<{ kind: Pending['kind']; bet: Bet }> {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  if (pending.kind === 'bet' && pending.rec.betId) {
    const bet = await getProviders().betting.getBet(caller, pending.rec.betId)
    if (bet) return { kind: 'bet', bet }
  }
  if (pending.kind !== 'bet' && pending.req.result) return { kind: pending.kind, bet: pending.req.result }
  await consume(claims)
  await stepUpAndLocate(caller)
  if (pending.kind === 'bet') return { kind: 'bet', bet: await executeQuote(id, caller, getProviders()) }
  if (pending.kind === 'edit') return { kind: 'edit', bet: await executeEdit(pending.req, caller) }
  return { kind: 'cash_out', bet: await executeCashOut(pending.req, caller) }
}

export async function decline(id: string, token: string) {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  await consume(claims)
  if (pending.kind === 'bet') {
    const claim = await claimQuote(id, 'declined')
    if (!claim.ok) throw new Bet365Error('DUPLICATE_REQUEST', claim.current === 'executing' ? 'This bet was already approved.' : `This bet was already ${claim.current}.`)
    const fresh = (await loadQuote(id))!
    fresh.declinedAt = new Date().toISOString()
    fresh.quote = { ...fresh.quote, status: 'declined' }
    await saveQuote(fresh)
    await audit(caller, 'bet_declined', { quoteId: id })
  } else if (pending.kind === 'edit') {
    if (!(await getStore().setIfAbsent(`edit-claim:${id}`, 'decline', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already decided.')
    await saveEditRequest({ ...pending.req, status: 'declined' })
    await audit(caller, 'bet_edit_declined', { requestId: id })
  } else {
    if (!(await getStore().setIfAbsent(`cashout-claim:${id}`, 'decline', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This cash out was already decided.')
    await saveCashOutRequest({ ...pending.req, status: 'declined' })
    await audit(caller, 'cash_out_declined', { requestId: id })
  }
}

export async function executeCashOut(req: CashOutRequest, caller: Caller): Promise<Bet> {
  if (req.status !== 'pending_approval') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `This cash out is ${req.status.replace(/_/g, ' ')}.`)
  if (Date.parse(req.expiresAt) < Date.now()) {
    await saveCashOutRequest({ ...req, status: 'expired' })
    throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'The cash out offer expired. Ask for a new one.')
  }
  // First decision wins (approve or decline). A losing duplicate changes nothing.
  if (!(await getStore().setIfAbsent(`cashout-claim:${req.id}`, 'approve', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This cash out was already decided.')
  if (req.autoTarget !== undefined) {
    const betting = getProviders().betting
    if (!betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
    const bet = await betting.setAutoCashOut(caller, req.betId, req.autoTarget)
    await saveCashOutRequest({ ...req, status: 'cashed_out', result: bet })
    await audit(caller, req.autoTarget ? 'auto_cash_out_set' : 'auto_cash_out_cleared', { requestId: req.id, betId: req.betId, target: req.autoTarget })
    return bet
  }
  try {
    // Offers last seconds and approval takes longer, so re-price now. offerAmount is the full value
    // the customer saw; a partial takes the same fixed amount, so a fresh value at or above it can
    // only close the same share of the bet or less. If it dropped, stop rather than take less.
    const betting = getProviders().betting
    const fresh = await betting.getCashOutOffer(caller, req.betId)
    if (!fresh.available || !fresh.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', fresh.reason ?? 'Cash out is suspended right now.')
    if (fresh.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The cash out value dropped to ${fresh.amount.display} (you approved at ${req.offerAmount.display}). Ask for a new offer.`)
    const bet = await betting.cashOut(caller, { betId: req.betId, offerId: fresh.offerId, amount: req.amount, idempotencyKey: `cashout:${req.id}` })
    await saveCashOutRequest({ ...req, status: 'cashed_out', result: bet })
    await audit(caller, 'cash_out', { requestId: req.id, betId: req.betId, amount: bet.returned })
    return bet
  } catch (e) {
    await saveCashOutRequest({ ...req, status: 'failed', error: (e as Error).message })
    throw e
  }
}
