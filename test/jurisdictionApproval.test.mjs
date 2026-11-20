import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isCapabilityEnabled } from '../src/jurisdiction/approvalGate.ts'

test('research grades never enable real-money tools on an internal provider', () => {
  assert.equal(isCapabilityEnabled('place_pre_match', 'likely', 'internal'), false)
  assert.equal(isCapabilityEnabled('place_pre_match', 'yes', 'internal'), false)
  assert.equal(isCapabilityEnabled('cash_out', 'yes', 'internal'), false)
  assert.equal(isCapabilityEnabled('promotions', 'likely', 'internal'), false)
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
