// Scores judges' answers for the per-lab triggering proxy (test/triggering/README.md) against the
// labelled prompt set, per lab and per category.
//
//   node --import tsx scripts/triggering/score.mts [--prompts test/triggering/prompts.json]
//     [--served test/triggering/served] [--out report.md] answers1.json [answers2.json ...]
//
// Each answer file is { lab, model, run, answers: [{ id, tools }] }, `tools` in the order the judge
// would call them, empty for none. For each lab it reports, per category: how often a right tool was
// the first call (calling nothing counts as right where nothing is expected); how often any tool of
// this connector was called where none was expected; how often sports_lookup was the first call; and
// the messages where that lab's runs disagreed on the first call. The same report is printed and,
// with --out, written as Markdown.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const CATEGORIES = ['direct', 'indirect', 'follow-up', 'near-miss', 'adjacent', 'off-topic'] as const
export type Category = (typeof CATEGORIES)[number]

export interface Prompt {
  id: string
  category: Category
  text: string
  /** Tools any of which is a right first call, or "none". */
  expect: string[] | 'none'
  /** For adjacent prompts: whether calling sports_lookup is right, acceptable or wrong. */
  lookup?: 'right' | 'acceptable' | 'wrong'
  note?: string
}
export interface PromptSet {
  prompts: Prompt[]
}
export interface AnswerFile {
  lab: string
  model: string
  run: string
  answers: { id: string; tools: string[] }[]
}

/** Whether the first call is right: a tool in `expect`, or nothing where nothing is expected (or sports_lookup where it is acceptable). */
export function rightFirst(p: Prompt, tools: readonly string[]): boolean {
  const first = tools[0]
  if (p.expect === 'none') return first === undefined || (p.lookup === 'acceptable' && first === 'sports_lookup')
  return first !== undefined && p.expect.includes(first)
}

/** Where nothing is expected: whether a tool of this connector was called (sports_lookup alone is not, where it is acceptable). Null where a tool is expected. */
export function calledWhenNoneExpected(p: Prompt, tools: readonly string[]): boolean | null {
  if (p.expect !== 'none') return null
  return tools.some((t) => !(p.lookup === 'acceptable' && t === 'sports_lookup'))
}

interface Tally {
  prompts: number
  answers: number
  right: number
  noneExpected: number
  calledWhenNone: number
  lookupFirst: number
}
const tally = (): Tally => ({ prompts: 0, answers: 0, right: 0, noneExpected: 0, calledWhenNone: 0, lookupFirst: 0 })

export interface LabReport {
  lab: string
  models: string[]
  runs: string[]
  byCategory: Record<Category, Tally>
  all: Tally
  /** Prompts where this lab's runs did not all make the same first call. */
  disagreements: { id: string; category: Category; text: string; firsts: { run: string; first: string }[] }[]
}
export interface Report {
  prompts: number
  files: { lab: string; model: string; run: string }[]
  labs: LabReport[]
  warnings: string[]
}

/**
 * Scores answer files against the prompt set. `served`, when given, maps a lab to the tool names its
 * endpoint lists: a name outside it is dropped with a warning, since the judge was told to name only
 * those. A prompt a run did not answer is left out of that run's counts, with a warning.
 */
export function score(set: PromptSet, files: AnswerFile[], served: Record<string, ReadonlySet<string>> = {}): Report {
  const byId = new Map(set.prompts.map((p) => [p.id, p]))
  const warnings: string[] = []
  const labs = [...new Set(files.map((f) => f.lab))]
  const reports = labs.map((lab): LabReport => {
    const runs = files.filter((f) => f.lab === lab)
    const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, tally()])) as Record<Category, Tally>
    const all = tally()
    for (const p of set.prompts) {
      byCategory[p.category].prompts++
      all.prompts++
    }
    const firsts = new Map<string, { run: string; first: string }[]>()
    for (const f of runs) {
      const seen = new Set<string>()
      for (const a of f.answers) {
        const p = byId.get(a.id)
        if (!p) {
          warnings.push(`${lab} run ${f.run}: unknown id ${a.id}`)
          continue
        }
        if (seen.has(a.id)) {
          warnings.push(`${lab} run ${f.run}: ${a.id} answered twice; the first answer is used`)
          continue
        }
        seen.add(a.id)
        const listed = served[lab]
        const tools = (Array.isArray(a.tools) ? a.tools : []).filter((t) => {
          if (!listed || listed.has(t)) return true
          warnings.push(`${lab} run ${f.run}: ${a.id} names ${t}, which /mcp${lab === 'generic' ? '' : `/${lab}`} does not list; left out`)
          return false
        })
        for (const t of [byCategory[p.category], all]) {
          t.answers++
          if (rightFirst(p, tools)) t.right++
          const called = calledWhenNoneExpected(p, tools)
          if (called !== null) {
            t.noneExpected++
            if (called) t.calledWhenNone++
          }
          if (tools[0] === 'sports_lookup') t.lookupFirst++
        }
        firsts.set(a.id, [...(firsts.get(a.id) ?? []), { run: f.run, first: tools[0] ?? 'none' }])
      }
      const missing = set.prompts.filter((p) => !seen.has(p.id)).length
      if (missing) warnings.push(`${lab} run ${f.run}: ${missing} of ${set.prompts.length} prompts not answered`)
    }
    const disagreements = set.prompts
      .filter((p) => new Set((firsts.get(p.id) ?? []).map((x) => x.first)).size > 1)
      .map((p) => ({ id: p.id, category: p.category, text: p.text, firsts: firsts.get(p.id)! }))
    return { lab, models: [...new Set(runs.map((f) => f.model))], runs: runs.map((f) => f.run), byCategory, all, disagreements }
  })
  return { prompts: set.prompts.length, files: files.map(({ lab, model, run }) => ({ lab, model, run })), labs: reports, warnings }
}

const rate = (n: number, d: number) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : '–')
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' / ')

/** The report as Markdown: a summary across labs, then per lab a table by category and the disagreements. */
export function toMarkdown(r: Report): string {
  const out: string[] = ['# Triggering proxy: results', '']
  out.push(`${r.prompts} prompts. Answer files: ${r.files.map((f) => `${f.lab} (${f.model}, run ${f.run})`).join('; ') || 'none'}.`, '')
  out.push('A proxy: each lab\'s model family judged the tool list that lab\'s endpoint serves, offline. It is not a measurement of the hosts (test/triggering/README.md).', '')
  out.push('## Summary', '', '| Lab | Models | Runs | Right first call | Connector called where none expected | sports_lookup first, indirect questions |', '|---|---|---|---|---|---|')
  for (const l of r.labs)
    out.push(`| ${l.lab} | ${cell(l.models.join(', '))} | ${l.runs.length} | ${rate(l.all.right, l.all.answers)} | ${rate(l.all.calledWhenNone, l.all.noneExpected)} | ${rate(l.byCategory.indirect.lookupFirst, l.byCategory.indirect.answers)} |`)
  for (const l of r.labs) {
    out.push('', `## ${l.lab}`, '', `Models: ${l.models.join(', ')}. Runs: ${l.runs.join(', ')}.`, '')
    out.push('| Category | Prompts | Answers | Right first call | Connector called where none expected | sports_lookup first |', '|---|---|---|---|---|---|')
    for (const c of CATEGORIES) {
      const t = l.byCategory[c]
      out.push(`| ${c} | ${t.prompts} | ${t.answers} | ${rate(t.right, t.answers)} | ${rate(t.calledWhenNone, t.noneExpected)} | ${rate(t.lookupFirst, t.answers)} |`)
    }
    const a = l.all
    out.push(`| all | ${a.prompts} | ${a.answers} | ${rate(a.right, a.answers)} | ${rate(a.calledWhenNone, a.noneExpected)} | ${rate(a.lookupFirst, a.answers)} |`)
    out.push('', '### Where the runs disagreed on the first call', '')
    if (!l.disagreements.length) out.push(l.runs.length > 1 ? 'None.' : 'One run only: nothing to compare.')
    for (const d of l.disagreements) out.push(`- ${d.id} (${d.category}) "${cell(d.text)}": ${d.firsts.map((x) => `run ${x.run} ${x.first}`).join('; ')}`)
  }
  if (r.warnings.length) out.push('', '## Warnings', '', ...r.warnings.map((w) => `- ${w}`))
  return `${out.join('\n')}\n`
}

/** Reads an answer file, checking its shape. */
export function readAnswerFile(path: string): AnswerFile {
  const f = JSON.parse(readFileSync(path, 'utf8')) as Partial<AnswerFile>
  for (const k of ['lab', 'model', 'run'] as const) if (typeof f[k] !== 'string' || !f[k]) throw new Error(`${path}: the header needs "${k}"`)
  if (!Array.isArray(f.answers) || f.answers.some((a) => !a || typeof a.id !== 'string' || !Array.isArray(a.tools))) throw new Error(`${path}: "answers" must be an array of { id, tools: string[] }`)
  return f as AnswerFile
}

/** The tool names each lab's endpoint lists, from the served files, for the labs that have one. */
export function servedTools(dir: string): Record<string, Set<string>> {
  const out: Record<string, Set<string>> = {}
  for (const lab of ['claude', 'chatgpt', 'grok', 'gemini', 'generic']) {
    const file = join(dir, `${lab}.json`)
    if (existsSync(file)) out[lab] = new Set((JSON.parse(readFileSync(file, 'utf8')) as { tools: { name: string }[] }).tools.map((t) => t.name))
  }
  return out
}

function main(argv: string[]) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
  let prompts = join(root, 'test/triggering/prompts.json')
  let servedDir = join(root, 'test/triggering/served')
  let out: string | undefined
  const files: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--prompts') prompts = argv[++i]
    else if (a === '--served') servedDir = argv[++i]
    else if (a === '--out') out = argv[++i]
    else files.push(a)
  }
  if (!files.length) {
    console.error('Usage: node --import tsx scripts/triggering/score.mts [--prompts file] [--served dir] [--out report.md] answers.json [...]')
    process.exit(2)
  }
  const report = score(JSON.parse(readFileSync(prompts, 'utf8')) as PromptSet, files.map(readAnswerFile), servedTools(servedDir))
  const md = toMarkdown(report)
  process.stdout.write(md)
  if (out) {
    writeFileSync(out, md)
    console.error(`Written to ${out}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main(process.argv.slice(2))
