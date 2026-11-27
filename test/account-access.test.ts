// Who can read their own account and promotions through an assistant (src/jurisdiction): by
// default everything but betting and cash out is on, and it is withheld only where the
// jurisdiction matrix grades it "no". Every account read and promotion read applies that one rule,
// so none answers where another refuses.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { EVERYTHING, call, connect, customer, install, reset, sandbox, tokenFor } from './helpers'

beforeEach(() => reset())

const ACCOUNT_READS: [string, Record<string, unknown>][] = [
  ['get_account', {}],
  ['get_account', { view: 'allowance' }],
  ['get_account_profile', {}],
  ['get_transactions', {}],
  ['get_transactions', { period: 'month' }],
  ['get_betting_review', {}],
  ['list_bets', {}],
  ['get_bet_status', { betId: 'B-none' }],
  ['get_cash_out_offer', { betId: 'B-none' }],
]
const PROMOTION_READS: [string, Record<string, unknown>][] = [
  ['list_bonus_bets', {}],
  ['list_promotions', { promotionId: 'P1' }],
]

test('every account read answers where viewing the account is "unclear", and every one refuses where it is "no"', async () => {
  // Austria grades viewing the account "unclear"; New Zealand overridden to "no".
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ NZ: { view_account: 'no' } })
  try {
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
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('every promotion read answers where promotions are "unclear", and every one refuses where they are "no"', async () => {
  // Austria grades promotions "unclear"; Texas overridden to "no".
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-TX': { promotions: 'no' } })
  try {
    await customer('promo-at', 'AT')
    await customer('promo-tx', 'US-TX')
    const at = await connect({ token: tokenFor('promo-at', 'generic', EVERYTHING) })
    const tx = await connect({ token: tokenFor('promo-tx', 'generic', EVERYTHING) })
    for (const [tool, args] of PROMOTION_READS) {
      const open = await call(at, tool, args)
      assert.doesNotMatch(open.content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in AT: ${open.content[0].text}`)
      assert.match((await call(tx, tool, args)).content[0].text, /^JURISDICTION_BLOCKED/, `${tool} in US-TX`)
    }
    // get_account carries the bonus bets only where promotions may be shown.
    assert.ok(((await call(at, 'get_account', {})).structuredContent!.bonusBets as unknown[]).length > 0)
    assert.deepEqual((await call(tx, 'get_account', {})).structuredContent!.bonusBets, [])
    const list = await call(tx, 'list_promotions', {})
    assert.deepEqual(list.structuredContent!.promotions, [])
    // The reason travels in the result, where the promotions card reads it, not only in the text.
    assert.match(String(list.structuredContent!.message), /^Promotions are not available through an assistant here/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test("one promotion's terms: public when signed out or without promotions:read, refused where promotions are \"no\"", async () => {
  process.env.JURISDICTION_OVERRIDES = JSON.stringify({ 'US-TX': { promotions: 'no' } })
  try {
    const anon = await call(await connect(), 'list_promotions', { promotionId: 'PROMO-NBA-OPTIN' })
    assert.equal(anon.isError, undefined, anon.content[0].text)
    assert.equal(anon.structuredContent!.promotion.id, 'PROMO-NBA-OPTIN')
    assert.equal(anon.structuredContent!.promotions, undefined, 'one promotion, not the list')
    // A token without promotions:read reads the public terms, even in Texas, as it did before.
    await customer('promo-tx2', 'US-TX')
    const narrow = await call(await connect({ token: tokenFor('promo-tx2', 'generic', 'account:read') }), 'list_promotions', { promotionId: 'PROMO-NBA-OPTIN' })
    assert.equal(narrow.isError, undefined, narrow.content[0].text)
    // With it, the same customer is refused, and the list path keeps its message.
    const full = await connect({ token: tokenFor('promo-tx2', 'generic', EVERYTHING) })
    assert.match((await call(full, 'list_promotions', { promotionId: 'PROMO-NBA-OPTIN' })).content[0].text, /^JURISDICTION_BLOCKED/)
    assert.match((await call(full, 'list_promotions', {})).content[0].text, /^Promotions are not available through an assistant here/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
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
