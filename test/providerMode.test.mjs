import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountProviderMode, oddsProviderMode } from '../src/providers/mode.ts'

test('provider mode parsing treats whitespace as configuration, not a gate bypass', () => {
  assert.equal(accountProviderMode(' internal '), 'internal')
  assert.equal(oddsProviderMode(' internal '), 'internal')
  assert.equal(oddsProviderMode(' odds-api-io '), 'odds-api-io')
  assert.equal(accountProviderMode(undefined), 'sandbox')
  assert.throws(() => accountProviderMode('internl'), /Invalid BET365_ACCOUNT_PROVIDER/)
  assert.throws(() => oddsProviderMode('other'), /Invalid BET365_ODDS_PROVIDER/)
})
