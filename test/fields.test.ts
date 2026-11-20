// The canonical field table covers every field, and the mapping helper does what the wiring guide says.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldTable, missingRows } from '../src/canonical/fields.js'
import { FIELD_ROWS } from '../src/canonical/fieldRows.js'
import { allSchemaFields } from '../src/canonical/walk.js'
import { mapFrom, money, fractionalToPrice, epochToIso, enumMap } from '../src/canonical/map.js'
import * as z from 'zod'
import { Balance, Selection } from '../src/canonical/schemas.js'

test('every canonical field has a row, and no row points at a field that no longer exists', () => {
  assert.deepEqual(missingRows(), [])
  const paths = new Set(allSchemaFields().map((f) => f.path))
  assert.deepEqual(Object.keys(FIELD_ROWS).filter((p) => !paths.has(p)), [])
  assert.ok(fieldTable().length > 150)
})

test('no guess is presented as confirmed: confirmed rows cite a bet365 source', () => {
  for (const r of fieldTable()) if (r.bet365?.confidence === 'confirmed') assert.match(r.bet365.source ?? '', /bet365/, r.path)
})

test('mapFrom turns a bet365-shaped balance into a canonical one, and fails loudly on a bad mapping', () => {
  const src = { currencyCode: 'USD', totalBalance: '482.50', withdrableBalance: '450.00', bonusBalance: '10', ts: 1795200000 }
  const b = mapFrom(Balance, src, {
    currency: 'currencyCode',
    total: { from: 'totalBalance', transform: money('currencyCode') },
    withdrawable: { from: 'withdrableBalance', transform: money('currencyCode') },
    bonusBets: { from: 'bonusBalance', transform: money('currencyCode') },
    updatedAt: { from: 'ts', transform: epochToIso },
  })
  assert.equal(b.total.minor, 48250)
  assert.equal(b.withdrawable.display, '$450.00')
  assert.throws(() => mapFrom(Balance, src, { currency: 'currencyCode', total: 'totalBalance' }), /total/)
})

test('a bet365 participant with fractional odds maps to a canonical selection', () => {
  const pa = { ID: '1234567', FI: '98765', MA: '40', NA: 'Denver Broncos', HD: '-10.5', OD: '10/11', SU: '0' }
  const s = mapFrom(Selection, pa, {
    id: 'ID', eventId: 'FI', marketId: 'MA', name: 'NA', label: 'NA',
    line: { from: 'HD', transform: (v: unknown) => Number(v) },
    price: { from: 'OD', transform: fractionalToPrice },
    status: { from: 'SU', transform: enumMap({ '0': 'open', '1': 'suspended' }) },
  })
  assert.equal(s.price.decimal, 1.91)
  assert.equal(s.price.american, '-110')
  assert.equal(s.status, 'open')
  void z
})
