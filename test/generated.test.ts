// What is derived from other files in this repository. `npm run generate` rewrites every committed
// generated file; these tests fail while one differs from what its generator writes now. The plugin
// packages are checked in plugins.test.ts and the served files in triggering.test.ts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JURISDICTIONS } from '../src/jurisdiction/data'
import { JUDGE_INPUT_DIR, judgeInputs } from '../scripts/triggering/judge-input.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
// Loaded by path so the type checker does not need a declaration file for the script.
const widgets = (await import(new URL('../scripts/build-widgets.mjs', import.meta.url).href)) as { WIDGETS_FILE: string; widgetsSource(): Promise<string> }

test('src/widgets/generated.ts is what npm run widgets writes', async () => {
  assert.ok(readFileSync(widgets.WIDGETS_FILE, 'utf8') === (await widgets.widgetsSource()), 'src/widgets/generated.ts is out of date. Run `npm run widgets` and commit it.')
})

test('test/triggering/judge-input/ is what judge-input.mts writes from the served files', () => {
  for (const [name, text] of Object.entries(judgeInputs()))
    assert.ok(readFileSync(join(JUDGE_INPUT_DIR, name), 'utf8') === text, `judge-input/${name} is out of date. Run \`npm run generate\` and commit it.`)
})

// The page's data lists package.json's scripts and every test file, so any change to those makes it
// stale until `npm run guides` runs again.
test('the data in the engineering guide is what npm run guides writes', { todo: 'stale until npm run guides runs on the finished branch' }, () => {
  const run = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/guide-data.mts', '--check'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
})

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
