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
import { beforeSending, claimQuote, executeQuote, lastKnownOutcome, loadQuote, outcomeOf, quoteState, recoverPlacement, updateQuote, audit, bookkeeping, type QuoteRecord } from './quote'
import { Bet365Error } from '../canonical/errors'
import type { Bet, Money } from '../canonical/schemas'
import type { Caller } from '../providers/types'
import { getStore } from '../store'
import { availabilityFor } from '../tools/define'
import { EDIT_UNRESOLVED, executeEdit, loadEditRequest, recoverEdit, saveEditRequest, type EditRequest } from './edit'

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
   * Set just before bet365 is asked to cash out (or to change Auto Cash Out), with the offer it was
   * asked at and that offer's full value. From then on it may have happened even if we never heard
   * back: the request is unresolved until bet365 answers the same cash out again, or, for Auto Cash
   * Out, until the bet can be read (`autoCashOutNow`).
   */
  attempt?: { offerId: string; value?: Money }
  result?: Bet
  /** What this cash out paid into the balance (a partial's amount, or the full value it was made at). */
  paid?: Money
  error?: string
}

/** Sent to bet365, and no answer since: neither the clock nor a decline can say nothing happened. */
export const cashOutUnresolved = (r: CashOutRequest) => r.status === 'pending_approval' && !!r.attempt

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
const usedKey = (claims: ConfirmClaims) => `confirm-used:${claims.jti}`
/** Whether this link's one use has been made: its page then offers no buttons. */
export const linkUsed = async (claims: ConfirmClaims) => (await getStore().get(usedKey(claims))) !== null
async function consume(claims: ConfirmClaims) {
  if (!(await getStore().setIfAbsent(usedKey(claims), 1, 86400))) throw new Bet365Error('DUPLICATE_REQUEST', 'This confirmation link was already used.')
}

/** Production: bet365's page signs the customer in as this owner and runs geolocation here. */
async function stepUpAndLocate(caller: Caller) {
  if (config.accountProvider !== 'internal') await recordSandboxLocationCheck(caller.userId)
}

/** What an approval did. An Auto Cash Out rule is its own kind: no money moved. */
export type ApprovedKind = Pending['kind'] | 'auto_cash_out'

/**
 * Approve what the link is for. `shown` is what the page displayed for a bet: its price-change
 * policy, the one term a pending bet can change (place_bet can change it until the customer first
 * tries to approve). A bet whose policy is no longer that one is not placed (CONFIRMATION_REQUIRED),
 * so the customer is shown it as it is now.
 */
export async function approve(id: string, token: string, shown?: { priceChange: string }): Promise<{ kind: ApprovedKind; bet: Bet; paid?: Money }> {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  const kind: ApprovedKind = pending.kind === 'cash_out' && pending.req.autoTarget !== undefined ? 'auto_cash_out' : pending.kind
  if (pending.kind === 'bet' && pending.rec.betId) {
    const bet = await getProviders().betting.getBet(caller, pending.rec.betId)
    if (bet) return { kind, bet }
    throw new Bet365Error('DUPLICATE_REQUEST', lastKnownOutcome(pending.rec).text)
  }
  if (pending.kind === 'cash_out' && pending.req.result) return { kind, bet: pending.req.result, paid: pending.req.paid }
  if (pending.kind === 'edit' && pending.req.result) return { kind, bet: pending.req.result }
  if (pending.kind === 'edit' && pending.req.attempted && pending.req.status === 'pending_approval') {
    // An edit that reached bet365 with its answer lost: look for it first. Approving again repeats
    // the edit with the same key only when bet365 answered the lookup and the request still runs.
    // Otherwise the edit's own checks would run against a bet that may already have been edited,
    // fail, and call it "failed" or "expired".
    const { bet, answered } = await lookUpEdit(pending.req, caller)
    if (bet) return { kind, bet }
    if (!answered || Date.parse(pending.req.expiresAt) < Date.now()) throw new Bet365Error('UPSTREAM_UNAVAILABLE', EDIT_UNRESOLVED)
  }
  await consume(claims)
  try {
    await stepUpAndLocate(caller)
    if (pending.kind === 'bet') return { kind, bet: await executeQuote(id, caller, getProviders(), shown) }
    if (pending.kind === 'edit') return { kind, bet: await executeEdit(pending.req, caller) }
    const bet = await executeCashOut(pending.req, caller)
    return { kind, bet, paid: (await loadCashOutRequest(id))?.paid }
  } catch (e) {
    // Turned away before anything was tried (`outcomeOf`'s retry): the same link approves again.
    if (outcomeOf(e).retry) await bookkeeping('free a confirmation link nothing was done with', () => getStore().del(usedKey(claims)))
    throw e
  }
}

/** `recoverEdit`, telling a lookup bet365 didn't answer apart from one that found nothing. */
async function lookUpEdit(req: EditRequest, caller: Caller): Promise<{ bet: Bet | null; answered: boolean }> {
  const p = getProviders()
  let answered = true
  const findByIdempotencyKey = (c: Caller, key: string) =>
    p.betting.findByIdempotencyKey(c, key).catch((e: unknown) => {
      answered = false
      throw e
    })
  const bet = await recoverEdit(req, caller, { ...p, betting: Object.assign(Object.create(p.betting), { findByIdempotencyKey }) })
  return { bet, answered }
}

/** An earlier approval may have gone through without our hearing back: nobody can say "nothing happened". */
const MAYBE_DONE = "An earlier approval of this may already have gone through: bet365 hasn't confirmed either way, so it can't be declined now. Check My Bets in bet365."
export { EDIT_UNRESOLVED }
export const CASH_OUT_UNRESOLVED = "bet365 hasn't confirmed whether this went through: it was approved and sent to bet365, and the answer was lost. Check My Bets in bet365. Approving it again can't make it happen twice."

export async function decline(id: string, token: string) {
  const { pending, caller, claims } = await loadForConfirmation(id, token)
  // Declining can't undo an approval that already reached bet365, nor one whose answer was lost.
  // Those are refused before the link is used up: there is nothing to decline until bet365
  // answers, and the same link must still approve (which repeats the same request) or find it.
  if (pending.kind === 'bet') {
    const rec = await recoverPlacement(caller, pending.rec, getProviders())
    if (rec.betId) throw new Bet365Error('DUPLICATE_REQUEST', 'This bet was already approved and placed.')
    if (quoteState(rec) === 'unresolved') throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
  }
  if (pending.kind === 'edit' && (await recoverEdit(pending.req, caller))) throw new Bet365Error('DUPLICATE_REQUEST', 'This edit was already approved and made.')
  if (pending.kind === 'edit' && pending.req.attempted && pending.req.status === 'pending_approval') throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
  if (pending.kind === 'cash_out' && cashOutUnresolved(pending.req)) throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
  await consume(claims)
  try {
    await decideDecline(id, pending, caller)
  } catch (e) {
    // Turned away before anything was done (busy): the same link works again.
    if (outcomeOf(e).retry) await bookkeeping('free a confirmation link nothing was done with', () => getStore().del(usedKey(claims)))
    throw e
  }
}

async function decideDecline(id: string, pending: Pending, caller: Caller) {
  if (pending.kind === 'bet') {
    // The claim and the record change together, from the record as it is now, under its lock.
    let taken: Awaited<ReturnType<typeof claimQuote>> | undefined
    await updateQuote(id, async (fresh) => {
      if (quoteState(fresh) === 'unresolved') throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
      taken = await claimQuote(id, 'declined')
      return taken.ok ? { ...fresh, declinedAt: new Date().toISOString(), quote: { ...fresh.quote, status: 'declined' } } : null
    })
    if (taken && !taken.ok) throw new Bet365Error('DUPLICATE_REQUEST', taken.current === 'executing' ? 'This bet was already approved.' : `This bet was already ${taken.current}.`)
    await audit(caller, 'bet_declined', { quoteId: id })
    return
  }
  if (pending.kind === 'edit') {
    const latest = await takeDecline(`edit-claim:${id}`, 'edit', () => loadEditRequest(id), (r) => !!r.attempted)
    await saveEditRequest({ ...latest, status: 'declined' })
    await audit(caller, 'bet_edit_declined', { requestId: id })
  } else {
    const latest = await takeDecline(`cashout-claim:${id}`, 'cash out', () => loadCashOutRequest(id), (r) => !!r.attempt)
    await saveCashOutRequest({ ...latest, status: 'declined' })
    await audit(caller, 'cash_out_declined', { requestId: id })
  }
}

/**
 * Take a cash out's or an edit's decision for a decline, and return the request as it is now, to
 * decline from: an approval may have reached bet365, and lost its answer, since the decline first
 * read it. One that has, or a request no longer waiting, lets the decision go again and is refused.
 */
async function takeDecline<R extends { status: string }>(claim: string, what: string, load: () => Promise<R | null>, sent: (r: R) => boolean): Promise<R> {
  if (!(await getStore().setIfAbsent(claim, 'decline', 86400))) throw new Bet365Error('DUPLICATE_REQUEST', `This ${what} was already decided.`)
  const latest = await load()
  if (latest?.status === 'pending_approval' && !sent(latest)) return latest
  await getStore().delIfEquals(claim, 'decline')
  if (latest?.status === 'pending_approval') throw new Bet365Error('UPSTREAM_UNAVAILABLE', MAYBE_DONE)
  throw new Bet365Error('DUPLICATE_REQUEST', `This ${what} was already decided.`)
}

/**
 * An Auto Cash Out change sent to bet365 with its answer lost, found out by reading the bet's rule
 * (`Bet.autoCashOutAt`), never by sending the change again: the customer may have changed the rule
 * since, approved here or in bet365's own app, and sending it again would undo that. The bet with
 * the rule asked for is the change made; any other rule is a final refusal saying what the rule is
 * now. A bet that can't be read leaves the change unresolved (UPSTREAM_UNAVAILABLE).
 */
async function autoCashOutNow(caller: Caller, req: CashOutRequest): Promise<Bet> {
  const bet = await getProviders().betting.getBet(caller, req.betId).catch(() => null)
  if (!bet) throw new Bet365Error('UPSTREAM_UNAVAILABLE', CASH_OUT_UNRESOLVED)
  const asked = req.autoTarget ?? null
  const now = bet.autoCashOutAt ?? null
  if (asked && now ? asked.currency === now.currency && asked.minor === now.minor : asked === now) return bet
  const rule = (m: Money | null) => (m ? `Auto Cash Out at ${m.display}` : 'no Auto Cash Out')
  throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The change asked for (${rule(asked)}) is not in effect on ${req.reference}: it has ${rule(now)} now. Ask again if it is still wanted.`)
}

export async function executeCashOut(req: CashOutRequest, caller: Caller): Promise<Bet> {
  // First decision wins (approve or decline), and is made from the request as it is now: another
  // approval may have finished it since this one read it.
  const claim = `cashout-claim:${req.id}`
  const won = await getStore().setIfAbsent(claim, 'approve', 86400)
  req = (await loadCashOutRequest(req.id)) ?? req
  if (req.result) return req.result
  if (req.status !== 'pending_approval') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `This cash out is ${req.status.replace(/_/g, ' ')}.`)
  // An attempt whose answer was lost is never abandoned to the clock: it is repeated to find out.
  // Only the approval holding the decision records the expiry.
  if (!req.attempt && Date.parse(req.expiresAt) < Date.now()) {
    if (won) await saveCashOutRequest({ ...req, status: 'expired' })
    throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'The cash out offer expired. Ask for a new one.')
  }
  // A losing duplicate changes nothing, unless an earlier approval is unresolved: then this one
  // finds out what that one did (below).
  if (!won && !req.attempt) throw new Bet365Error('DUPLICATE_REQUEST', 'This cash out was already decided.')
  const betting = getProviders().betting
  const idempotencyKey = `cashout:${req.id}`
  let bet: Bet
  /** Whether bet365 has been asked to act by now: until then every call here only reads. */
  let asked = !!req.attempt
  try {
    if (req.attempt) {
      // An earlier approval reached bet365 and we never heard back. A cash out is the same call
      // again, with the same key and the same offer: bet365 answers with what it did then, or acts
      // now at that offer, or refuses because the offer has gone. No fresh offer is fetched and
      // nothing is re-checked: against a bet that is already cashed out that would read as
      // "unavailable" and hide the truth. An Auto Cash Out change is read from the bet instead.
      if (req.autoTarget !== undefined) bet = await autoCashOutNow(caller, req)
      else bet = await betting.cashOut(caller, { betId: req.betId, offerId: req.attempt.offerId, amount: req.amount, idempotencyKey })
    } else {
      // Whether this account may cash out here is checked as it is now, not as it was when the
      // request was made: the approval can come minutes later, after the rules changed.
      const availability = await availabilityFor(caller, getProviders())
      if (!availability.can.cash_out) throw new Bet365Error('JURISDICTION_BLOCKED', availability.reasons.join(' ') || undefined, { appLink: availability.appLink })
      const target = req.autoTarget
      if (target !== undefined) {
        if (!betting.setAutoCashOut) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Auto Cash Out is not available from the connected betting service.')
        // Written before bet365 is asked, like a cash out: from then on the rule may be set.
        req = { ...req, attempt: { offerId: req.offerId } }
        await saveCashOutRequest(req)
        asked = true
        bet = await betting.setAutoCashOut(caller, req.betId, target)
      } else {
        // Offers last seconds and approval takes longer, so re-price now. offerAmount is the full value
        // the customer saw; a partial takes the same fixed amount, so a fresh value at or above it can
        // only close the same share of the bet or less. If it dropped, stop rather than take less.
        const fresh = await betting.getCashOutOffer(caller, req.betId)
        if (!fresh.available || !fresh.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', fresh.reason ?? 'Cash out is suspended right now.')
        if (fresh.amount.minor < req.offerAmount.minor) throw new Bet365Error('PRICE_CHANGED', `The cash out value dropped to ${fresh.amount.display} (you approved at ${req.offerAmount.display}). Ask for a new offer.`)
        // Written before bet365 is asked: if this can't be recorded, nothing is cashed out.
        req = { ...req, attempt: { offerId: fresh.offerId, value: fresh.amount } }
        await saveCashOutRequest(req)
        asked = true
        bet = await betting.cashOut(caller, { betId: req.betId, offerId: fresh.offerId, amount: req.amount, idempotencyKey })
      }
    }
  } catch (thrown) {
    const e = asked ? thrown : beforeSending(thrown)
    await bookkeeping('record a failed cash out', async () => {
      // A definite refusal finishes the request. When the outcome isn't known it stays open, so
      // approving it again repeats the same cash out with the same idempotency key, or reads an
      // Auto Cash Out change from the bet.
      if (outcomeOf(e).final) await saveCashOutRequest({ ...req, status: 'failed', error: (e as Error).message })
      else await getStore().del(claim)
    })
    throw e
  }
  // bet365 has acted from here on. Nothing below may turn that into "nothing happened".
  const paid = req.autoTarget !== undefined ? undefined : (req.amount ?? req.attempt?.value)
  await bookkeeping('record a cash out', () => saveCashOutRequest({ ...req, status: 'cashed_out', result: bet, paid }))
  if (req.autoTarget !== undefined) await audit(caller, req.autoTarget ? 'auto_cash_out_set' : 'auto_cash_out_cleared', { requestId: req.id, betId: req.betId, target: req.autoTarget })
  else await audit(caller, 'cash_out', { requestId: req.id, betId: req.betId, amount: paid })
  return bet
}
