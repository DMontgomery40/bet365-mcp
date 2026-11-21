// Prototype approval orchestration. The model cannot approve a sandbox bet or cash out:
//
//   1. The proposed bet365 app handoff through BettingProvider.requestApproval has no verified
//      service contract or implementation yet.
//   2. Development uses a signed, single-use link to this server's synthetic-account page.
//      Hosts may open or show the link. GET never places a bet; only an authenticated POST does.
//      CONFIRM_URL_TEMPLATE alone does not provide a production customer approval contract.
//
// There is no in-chat form for money: a host-rendered form can't check identity or location.
import { config, getProviders } from '../config'
import { randomId, sign, verify } from '../auth/tokens'
import { recordSandboxLocationCheck } from '../providers/sandbox'
import { claimQuote, executeQuote, loadQuote, outcomeOf, recoverPlacement, saveQuote, audit, bookkeeping, type QuoteRecord } from './quote'
import { Bet365Error } from '../canonical/errors'
import type { Bet, Money } from '../canonical/schemas'
import type { Caller } from '../providers/types'
import { getStore } from '../store'
import { executeEdit, loadEditRequest, recoverEdit, saveEditRequest, type EditRequest } from './edit'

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
  /**
   * Set just before bet365 is asked to cash out, with the offer it was asked at. From then on the
   * cash out may have happened even if we never heard back.
   */
  attempt?: { offerId: string }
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
  if (config.accountProvider !== 'internal') await recordSandboxLocationCheck(caller.userId)
}

/** What an approval did. An Auto Cash Out rule is its own kind: no money moved. */
export type ApprovedKind = Pending['kind'] | 'auto_cash_out'

export async function approve(id: string, token: string): Promise<{ kind: ApprovedKind; bet: Bet }> {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  const kind: ApprovedKind = pending.kind === 'cash_out' && pending.req.autoTarget !== undefined ? 'auto_cash_out' : pending.kind
  if (pending.kind === 'bet' && pending.rec.betId) {
    const bet = await getProviders().betting.getBet(caller, pending.rec.betId)
    if (bet) return { kind, bet }
  }
  if (pending.kind !== 'bet' && pending.req.result) return { kind, bet: pending.req.result }
  await consume(claims)
  await stepUpAndLocate(caller)
  if (pending.kind === 'bet') return { kind, bet: await executeQuote(id, caller, getProviders()) }
  if (pending.kind === 'edit') return { kind, bet: await executeEdit(pending.req, caller) }
  return { kind, bet: await executeCashOut(pending.req, caller) }
}

/** An earlier approval may have gone through without our hearing back: nobody can say "nothing happened". */
const MAYBE_DONE = 'An earlier approval of this may already have gone through. Check My Bets in bet365.'

export async function decline(id: string, token: string) {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  await consume(claims)
  // Declining can't undo an approval that already reached bet365.
  if (pending.kind === 'bet' && (await recoverPlacement(caller, pending.rec, getProviders())).betId) throw new Bet365Error('DUPLICATE_REQUEST', 'This bet was already approved and placed.')
  if (pending.kind === 'edit' && (await recoverEdit(pending.req, caller))) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already approved and made.')
  if (pending.kind === 'cash_out' && pending.req.attempt) throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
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
  // An attempt whose answer was lost is never abandoned to the clock: it is repeated to find out.
  if (!req.attempt && Date.parse(req.expiresAt) < Date.now()) {
    await saveCashOutRequest({ ...req, status: 'expired' })
    throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'The cash out offer expired. Ask for a new one.')
  }
  // First decision wins (approve or decline). A losing duplicate changes nothing, unless an earlier
  // approval is unresolved: then this one repeats that same call, which is safe to repeat.
  const claim = `cashout-claim:${req.id}`
  if (!(await getStore().setIfAbsent(claim, 'approve', 86400)) && !req.attempt) throw new Bet365Error('DUPLICATE_REQUEST', 'This cash out was already decided.')
  const betting = getProviders().betting
  const idempotencyKey = `cashout:${req.id}`
  let bet: Bet
  try {
    if (req.autoTarget !== undefined) {
      // Setting the same rule twice is harmless, so there is nothing to recover here.
      if (!betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
      bet = await betting.setAutoCashOut(caller, req.betId, req.autoTarget)
    } else if (req.attempt) {
      // An earlier approval reached bet365 and we never heard back. The same call again, with the
      // same key and the same offer: bet365 answers with what it did then, or acts now at that
      // offer, or refuses because the offer has gone. No fresh offer is fetched: against a bet
      // that is already cashed out that would read as "unavailable" and hide the truth.
      bet = await betting.cashOut(caller, { betId: req.betId, offerId: req.attempt.offerId, amount: req.amount, idempotencyKey })
    } else {
      // Offers last seconds and approval takes longer, so re-price now. offerAmount is the full value
      // the customer saw; a partial takes the same fixed amount, so a fresh value at or above it can
      // only close the same share of the bet or less. If it dropped, stop rather than take less.
      const fresh = await betting.getCashOutOffer(caller, req.betId)
      if (!fresh.available || !fresh.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', fresh.reason ?? 'Cash out is suspended right now.')
      if (fresh.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The cash out value dropped to ${fresh.amount.display} (you approved at ${req.offerAmount.display}). Ask for a new offer.`)
      // Written before bet365 is asked: if this can't be recorded, nothing is cashed out.
      req = { ...req, attempt: { offerId: fresh.offerId } }
      await saveCashOutRequest(req)
      bet = await betting.cashOut(caller, { betId: req.betId, offerId: fresh.offerId, amount: req.amount, idempotencyKey })
    }
  } catch (e) {
    await bookkeeping('record a failed cash out', async () => {
      // A definite refusal finishes the request. When the outcome isn't known it stays open, so
      // approving it again repeats the same call with the same idempotency key.
      if (outcomeOf(e).final) await saveCashOutRequest({ ...req, status: 'failed', error: (e as Error).message })
      else await getStore().del(claim)
    })
    throw e
  }
  // bet365 has acted from here on. Nothing below may turn that into "nothing happened".
  await bookkeeping('record a cash out', () => saveCashOutRequest({ ...req, status: 'cashed_out', result: bet }))
  if (req.autoTarget !== undefined) await audit(caller, req.autoTarget ? 'auto_cash_out_set' : 'auto_cash_out_cleared', { requestId: req.id, betId: req.betId, target: req.autoTarget })
  else await audit(caller, 'cash_out', { requestId: req.id, betId: req.betId, amount: bet.returned })
  return bet
}
