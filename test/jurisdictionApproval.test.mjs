import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isCapabilityEnabled } from '../src/jurisdiction/approvalGate.ts'

test('research grades never enable betting or cash out on an internal provider', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'internal'), false)
  assert.equal(isCapabilityEnabled('place_pre_match', 'yes', 'internal'), false)
  assert.equal(isCapabilityEnabled('cash_out', 'yes', 'internal'), false)
})

test('what is only seen (odds, the account, promotions) is off only where graded "no" on internal, or explicitly overridden on sandbox', () => {
  for (const capability of ['view_odds', 'view_account', 'promotions']) {
    for (const grade of ['yes', 'likely', 'unclear', undefined]) assert.equal(isCapabilityEnabled(capability, grade, 'internal'), true, `${capability} ${grade} internal`)
    assert.equal(isCapabilityEnabled(capability, 'no', 'internal'), false, `${capability} no internal`)
    assert.equal(isCapabilityEnabled(capability, 'likely', 'internal', 'no'), false, `${capability} reviewed no internal`)
    // In sandbox mode, location research grades are not load-bearing unless overridden.
    for (const grade of ['yes', 'likely', 'unclear', 'no', undefined]) assert.equal(isCapabilityEnabled(capability, grade, 'sandbox'), true, `${capability} ${grade} sandbox`)
    assert.equal(isCapabilityEnabled(capability, 'likely', 'sandbox', 'no'), false, `${capability} reviewed no sandbox`)
  }
})

test('an explicit yes override enables only its reviewed capability', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'internal', 'yes'), true)
  assert.equal(isCapabilityEnabled('place_in_play', 'likely', 'internal'), false)
  assert.equal(isCapabilityEnabled('cash_out', 'yes', 'internal', 'no'), false)
})

test('the development sandbox does not gate on location unless explicitly overridden', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'sandbox'), true)
  assert.equal(isCapabilityEnabled('place_pre_match', 'unclear', 'sandbox'), true)
  assert.equal(isCapabilityEnabled('place_pre_match', 'no', 'sandbox'), true)
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'sandbox', 'no'), false)
  assert.equal(isCapabilityEnabled('view_odds', 'yes', 'internal'), true)
})
