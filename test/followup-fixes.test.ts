// Follow-ups from the money-path review: the shared approval helper posts what the page's form
// carries, Auto Cash Out is recovered by reading the bet rather than by setting the rule again,
// amounts follow each currency's ISO 4217 minor unit, and an odds-feed outage while an approval
// re-checks its legs leaves the bet waiting.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { loadQuote } from '../src/betting/quote'
import { approveOnPage, call, connect, customer, odds, placed, quoteAndRequest, reset, tokenFor } from './helpers'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.prices['E1|ml|home'] = 1.16
  for (const e of odds.events) e.status = 'pre_match'
})

// ── The shared approval helper ───────────────────────────────────────────────────────────────

test('approveOnPage posts the fields the rendered form carries: a bet its price-change policy, a cash out none', async () => {
  await customer('f5')
  const c = await connect({ token: tokenFor('f5') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|away'], 5)
  const bet = await approveOnPage('f5', p.structuredContent!.approveUrl)
  assert.match(bet.text, /Bet placed/, bet.text)
  assert.equal(bet.posted.p, (await loadQuote(q.quoteId))!.pending!.priceChange, 'the policy the page showed goes with the approval')

  const open = await placed(c, ['E2|ml|home'], 5)
  odds.prices['E2|ml|home'] = 2.5
  const offer = (await call(c, 'get_cash_out_offer', { betId: open.betId })).structuredContent!.offer
  const req = await call(c, 'cash_out', { betId: open.betId, offerId: offer.offerId })
  const cashed = await approveOnPage('f5', req.structuredContent!.approveUrl)
  assert.match(cashed.text, /Cashed out/, cashed.text)
  assert.equal(cashed.posted.p, undefined)
  assert.ok(cashed.posted.t, 'the link token')
})
