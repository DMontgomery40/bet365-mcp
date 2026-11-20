import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIELD_ROWS } from '../src/canonical/fieldRows.ts'

test('internal field names identify their source and service context', () => {
  const internal = Object.entries(FIELD_ROWS).filter(([, row]) => row.bet365?.confidence === 'internal')
  assert.ok(internal.length > 0)
  for (const [path, row] of internal) {
    assert.match(row.bet365.source ?? '', /^https:\/\//, `${path}: source`)
    assert.ok(row.bet365.context?.trim(), `${path}: service context`)
  }
})
