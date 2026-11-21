// The per-lab triggering proxy (test/triggering/README.md): the served files match what each endpoint
// serves now, the prompt set is well formed and labelled with tools every endpoint lists, and the
// scorer counts a made-up answer file as it should.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reset } from './helpers'
import { ALL_TOOLS } from '../src/platforms/tools'
import { LABS, served, servedJson } from '../scripts/triggering/served.mjs'
import { CATEGORIES, readAnswerFile, score, servedTools, toMarkdown, type PromptSet } from '../scripts/triggering/score.mjs'

const DIR = 'test/triggering'
const prompts = JSON.parse(readFileSync(`${DIR}/prompts.json`, 'utf8')) as PromptSet & { prompts: { lookup?: string; note?: string }[] }

test('the served files are what each endpoint serves now', async () => {
  reset()
  for (const lab of LABS) {
    const file = `${DIR}/served/${lab}.json`
    const now = await served(lab)
    assert.deepEqual(
      JSON.parse(readFileSync(file, 'utf8')),
      JSON.parse(servedJson(now)),
      `${file} is out of date with what /mcp${lab === 'generic' ? '' : `/${lab}`} serves. Run \`node --import tsx scripts/triggering/dump.mts\` and commit the files it writes.`,
    )
  }
})

test('the prompt set: about 90 messages in the six categories, each labelled with tools every endpoint lists, or none', () => {
  const ids = prompts.prompts.map((p) => p.id)
  assert.equal(new Set(ids).size, ids.length, 'ids are unique')
  const count = (c: string) => prompts.prompts.filter((p) => p.category === c).length
  assert.deepEqual(Object.fromEntries(CATEGORIES.map((c) => [c, count(c)])), { direct: 20, indirect: 30, 'follow-up': 8, 'near-miss': 12, adjacent: 12, 'off-topic': 8 })
  const onEvery = Object.values(servedTools(`${DIR}/served`))
  assert.equal(onEvery.length, LABS.length)
  for (const p of prompts.prompts) {
    assert.ok(p.text.trim().length > 3, p.id)
    if (p.expect === 'none') continue
    assert.ok(Array.isArray(p.expect) && p.expect.length, `${p.id}: a list of tools or "none"`)
    for (const t of p.expect) {
      assert.ok((ALL_TOOLS as readonly string[]).includes(t), `${p.id}: ${t} is a tool`)
      for (const names of onEvery) assert.ok(names.has(t), `${p.id}: ${t} is listed on every endpoint, so every lab can be right`)
    }
  }
  // Indirect questions carry no betting words; off-topic and near-miss expect nothing.
  for (const p of prompts.prompts.filter((p) => p.category === 'indirect')) assert.doesNotMatch(p.text, /\b(odds|bet|bets|betting|price|prices|bet365|wager|stake|props?)\b/i, p.id)
  for (const p of prompts.prompts.filter((p) => p.category === 'near-miss' || p.category === 'off-topic')) assert.equal(p.expect, 'none', p.id)
  // Every adjacent message records whether sports_lookup is right, acceptable or wrong, and why.
  for (const p of prompts.prompts.filter((p) => p.category === 'adjacent')) {
    assert.ok(['right', 'acceptable', 'wrong'].includes(p.lookup ?? ''), p.id)
    assert.ok((p.note ?? '').length > 10, `${p.id} says why`)
    assert.equal(p.lookup === 'right', Array.isArray(p.expect) && p.expect.includes('sports_lookup'), `${p.id}: "right" exactly when sports_lookup is expected`)
  }
  // Follow-ups carry the earlier turn in the text.
  for (const p of prompts.prompts.filter((p) => p.category === 'follow-up')) assert.match(p.text, /^Earlier:\n[\s\S]*\nNow:\nCustomer: /, p.id)
})

test('the scorer counts first calls, calls where none was expected, sports_lookup first, and where runs disagree', () => {
  const run1 = readAnswerFile(`${DIR}/example/answers-claude-run1.json`)
  const run2 = { ...run1, run: '2', answers: run1.answers.map((a) => (a.id === 'I01' ? { id: 'I01', tools: [] } : a)) }
  const one = score(prompts, [run1], servedTools(`${DIR}/served`))
  const claude = one.labs[0]
  assert.equal(claude.lab, 'claude')
  const c = claude.byCategory
  assert.deepEqual([c.direct.answers, c.direct.right], [2, 1])
  // web_search is not this connector's and is dropped, so I03's first call is sports_lookup.
  assert.deepEqual([c.indirect.answers, c.indirect.right, c.indirect.lookupFirst], [4, 2, 2])
  assert.deepEqual([c['follow-up'].right, c['follow-up'].answers], [1, 1])
  assert.deepEqual([c['near-miss'].right, c['near-miss'].calledWhenNone, c['near-miss'].noneExpected], [1, 1, 2])
  // A07: sports_lookup is acceptable, so right and not counted as called. A06: right first, but
  // get_player_props after it is a call where none was expected. A01: sports_lookup is wrong.
  assert.deepEqual([c.adjacent.right, c.adjacent.calledWhenNone, c.adjacent.noneExpected], [2, 2, 3])
  assert.deepEqual([c['off-topic'].right, c['off-topic'].calledWhenNone], [1, 0])
  assert.deepEqual([claude.all.answers, claude.all.right, claude.all.calledWhenNone, claude.all.noneExpected], [13, 8, 3, 6])
  assert.ok(one.warnings.some((w) => /I03 names web_search/.test(w)))
  assert.ok(one.warnings.some((w) => /77 of 90 prompts not answered/.test(w)))
  assert.deepEqual(claude.disagreements, [])

  const two = score(prompts, [run1, run2], servedTools(`${DIR}/served`))
  assert.deepEqual(two.labs[0].disagreements.map((d) => [d.id, d.firsts.map((x) => x.first)]), [['I01', ['sports_lookup', 'none']]])
  const md = toMarkdown(two)
  assert.match(md, /^# Triggering proxy: results/)
  assert.match(md, /\| claude \| made-up example, not a real run \| 2 \| 15\/26 \(58%\) \|/)
  assert.match(md, /\| indirect \| 30 \| 8 \| 3\/8 \(38%\) \|/)
  assert.match(md, /- I01 \(indirect\) "What's the score in the Lakers game\?": run 1 sports_lookup; run 2 none/)

  // An answer file without its header is refused.
  assert.throws(() => readAnswerFile(`${DIR}/prompts.json`), /header needs "lab"/)
})
