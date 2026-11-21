import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isCapabilityEnabled } from '../src/jurisdiction/approvalGate.ts'

test('research grades never enable betting or cash out on an internal provider', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'internal'), false)
  assert.equal(isCapabilityEnabled('place_pre_match', 'yes', 'internal'), false)
  assert.equal(isCapabilityEnabled('cash_out', 'yes', 'internal'), false)
})

test('what is only seen (odds, the account, promotions) is off only where graded "no", on either provider', () => {
  for (const capability of ['view_odds', 'view_account', 'promotions'])
    for (const provider of ['sandbox', 'internal']) {
      for (const grade of ['yes', 'likely', 'unclear', undefined]) assert.equal(isCapabilityEnabled(capability, grade, provider), true, `${capability} ${grade} ${provider}`)
      assert.equal(isCapabilityEnabled(capability, 'no', provider), false, `${capability} no ${provider}`)
      assert.equal(isCapabilityEnabled(capability, 'likely', provider, 'no'), false, `${capability} reviewed no ${provider}`)
    }
})

test('an explicit yes override enables only its reviewed capability', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'internal', 'yes'), true)
  assert.equal(isCapabilityEnabled('place_in_play', 'likely', 'internal'), false)
  assert.equal(isCapabilityEnabled('cash_out', 'yes', 'internal', 'no'), false)
})

test('the development sandbox keeps its research-based demonstration behavior', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'sandbox'), true)
  assert.equal(isCapabilityEnabled('place_pre_match', 'no', 'sandbox'), false)
  assert.equal(isCapabilityEnabled('view_odds', 'yes', 'internal'), true)
})
