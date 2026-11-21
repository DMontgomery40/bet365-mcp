// Who can read their own account and promotions through an assistant (src/jurisdiction): by
// default everything but betting and cash out is on, and it is withheld only where the
// jurisdiction matrix grades it "no". Every account read and promotion read applies that one rule,
// so none answers where another refuses.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { EVERYTHING, call, connect, customer, install, reset, sandbox, tokenFor } from './helpers'

beforeEach(() => reset())

const ACCOUNT_READS: [string, Record<string, unknown>][] = [
  ['get_balance', {}],
  ['get_account_profile', {}],
  ['get_assistant_allowance', {}],
  ['get_transactions', {}],
  ['get_activity_summary', { period: 'month' }],
  ['get_betting_review', {}],
  ['list_bets', {}],
  ['get_bet_status', { betId: 'B-none' }],
  ['get_cash_out_offer', { betId: 'B-none' }],
]
const PROMOTION_READS: [string, Record<string, unknown>][] = [
  ['list_bonus_bets', {}],
  ['get_promotion_terms', { promotionId: 'P1' }],
]

test('every account read answers where viewing the account is "unclear", and every one refuses where it is "no"', async () => {
  // Austria grades viewing the account "unclear"; New Zealand grades it "no".
  await customer('acc-at', 'AT')
  await customer('acc-nz', 'NZ')
  const at = await connect({ token: tokenFor('acc-at', 'generic', EVERYTHING) })
  const nz = await connect({ token: tokenFor('acc-nz', 'generic', EVERYTHING) })
  for (const [tool, args] of ACCOUNT_READS) {
    const open = await call(at, tool, args)
    assert.doesNotMatch(open.content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in AT: ${open.content[0].text}`)
    const shut = await call(nz, tool, args)
    assert.match(shut.content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in NZ`)
  }
})

test('every promotion read answers where promotions are "unclear", and every one refuses where they are "no"', async () => {
  // Austria grades promotions "unclear"; Texas grades them "no".
  await customer('promo-at', 'AT')
  await customer('promo-tx', 'US-TX')
  const at = await connect({ token: tokenFor('promo-at', 'generic', EVERYTHING) })
  const tx = await connect({ token: tokenFor('promo-tx', 'generic', EVERYTHING) })
  for (const [tool, args] of PROMOTION_READS) {
    const open = await call(at, tool, args)
    assert.doesNotMatch(open.content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in AT: ${open.content[0].text}`)
    assert.match((await call(tx, tool, args)).content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in US-TX`)
  }
  const list = await call(tx, 'list_promotions', {})
  assert.deepEqual(list.structuredContent!.promotions, [])
  // The reason travels in the result, where the promotions card reads it, not only in the text.
  assert.match(String(list.structuredContent!.message), /^Promotions are not available through an assistant here/)
})

test('get_location_status does not call a location verified when the check names no jurisdiction', async () => {
  const location = new sandbox.SandboxLocation()
  location.getVerifiedLocation = async () => ({ verified: true, jurisdiction: null })
  install({ location })
  await customer('loc-1', 'GB')
  const r = await call(await connect({ token: tokenFor('loc-1', 'generic', EVERYTHING) }), 'get_location_status')
  assert.equal(r.structuredContent!.verified, false)
  assert.match(r.content[0].text, /^No current location check/)
})

test('calculate_returns refuses a currency it has no minor unit for, rather than failing', async () => {
  const c = await connect()
  const ok = await call(c, 'calculate_returns', { stake: 10, odds: ['2.0'], currency: 'GBP' })
  assert.equal(ok.isError, undefined, ok.content[0].text)
  const bad = await call(c, 'calculate_returns', { stake: 10, odds: ['2.0'], currency: 'JPY' })
  assert.equal(bad.isError, true)
  assert.doesNotMatch(bad.content[0].text, /Something went wrong/)
})
