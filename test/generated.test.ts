// What is derived from other files in this repository: the jurisdiction rows, read from the legal
// research when the server loads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JURISDICTIONS } from '../src/jurisdiction/data'

test('the jurisdiction rows read from the research keep their ages, currencies, notes and helplines', () => {
  const row = (code: string) => {
    const j = JURISDICTIONS.find((r) => r.code === code)!
    return { minAge: j.minAge, currency: j.currency, notes: j.notes, helpline: j.helpline }
  }
  assert.equal(JURISDICTIONS.length, 79)
  const unclear = 'legal position unclear'
  const approval = 'needs regulator approval of assistant betting'
  const unlicensed = 'bet365 is not licensed here'
  assert.deepEqual(row('GB-NIR'), {
    minAge: 18,
    currency: 'GBP',
    notes: { place_pre_match: unclear, place_in_play: unclear, cash_out: unclear },
    // The name is the line up to a bracket or comma, cut at 80 characters.
    helpline: { name: 'Dunlewey Gambling Helpline 08000 886 725; National Gambling Helpline 0808 8020 1', phone: '08000 886 725', text: 'Dunlewey Gambling Helpline 08000 886 725; National Gambling Helpline 0808 8020 133' },
  })
  assert.deepEqual(row('AU'), {
    minAge: 18,
    currency: 'AUD',
    notes: { cash_out: unclear, place_in_play: 'online in-play betting is banned (Interactive Gambling Act); phone only' },
    helpline: { name: 'Gambling Help Online 1800 858 858', phone: '1800 858 858', text: 'Gambling Help Online 1800 858 858' },
  })
  assert.deepEqual(row('CA-ON'), {
    minAge: 19,
    currency: 'CAD',
    notes: { place_pre_match: approval, place_in_play: approval, cash_out: approval },
    helpline: { name: 'ConnexOntario 1-866-531-2600', phone: '1-866-531-2600', text: 'ConnexOntario 1-866-531-2600' },
  })
  // No age in the research: 21 in a US state.
  assert.deepEqual(row('US-CA'), {
    minAge: 21,
    currency: 'USD',
    notes: { place_pre_match: unlicensed, place_in_play: unlicensed, cash_out: unlicensed, promotions: unlicensed },
    helpline: { name: '1-800-GAMBLER', phone: '1-800-GAMBLER', text: '1-800-GAMBLER' },
  })
  assert.deepEqual(row('XX-INTL'), { minAge: 18, currency: 'USD', notes: { place_pre_match: unclear, place_in_play: unclear, cash_out: unclear }, helpline: { name: 'Per country', text: 'Per country (not verified)' } })
  assert.equal(row('GB').notes, undefined)
  assert.equal(row('AR-B').currency, 'ARS')
})
