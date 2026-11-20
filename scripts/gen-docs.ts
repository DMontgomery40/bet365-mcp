// Writes docs/canonical-fields.md (the field table bet365 engineers map against) and
// docs/tools.md (every tool, its scope and annotations) from the code, so they never drift.
import { writeFileSync } from 'node:fs'
import { fieldTable } from '../src/canonical/fields.js'
import { TOOLS } from '../src/tools/index.js'
import { PLATFORMS } from '../src/platforms/index.js'

const cell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')
const rows = fieldTable()
let md = `# Canonical fields\n\nGenerated from \`src/canonical/fields.ts\` by \`npm run docs\`. ${rows.length} fields. Confidence: **confirmed** = public bet365 source; **observed** = third-party material about bet365; **guess** = inferred, verify first.\n\n`
for (const entity of [...new Set(rows.map((r) => r.entity))]) {
  md += `## ${entity}\n\n| Field | Type | bet365 (likely) | Also called | Notes |\n|---|---|---|---|---|\n`
  for (const r of rows.filter((x) => x.entity === entity))
    md += `| \`${r.path}\`${r.required ? '' : ' (optional)'} | ${cell(r.type)}${r.enumValues ? `: ${cell(r.enumValues.join(', '))}` : ''} | ${r.bet365 ? `\`${cell(r.bet365.name)}\` ${r.bet365.confidence}` : ''} | ${cell(r.aliases?.join(', '))} | ${cell([r.description, r.transform && `Transform: ${r.transform}`, r.note].filter(Boolean).join(' '))} |\n`
  md += '\n'
}
writeFileSync('docs/canonical-fields.md', md)

let tools = `# Tools\n\nGenerated from \`src/tools/\` by \`npm run docs\`. ${TOOLS.length} tools.\n\n| Tool | What it does | Scope | Kind | ${(['claude', 'chatgpt', 'grok'] as const).map((p) => PLATFORMS[p].name).join(' | ')} |\n|---|---|---|---|---|---|---|\n`
for (const t of TOOLS)
  tools += `| \`${t.name}\` | ${cell(t.description)} | ${t.scope ?? (t.optionalAuth ? 'none (more if signed in)' : 'none')} | ${t.annotations.readOnlyHint ? 'read' : t.annotations.destructiveHint ? 'write, money' : 'write'} | ${(['claude', 'chatgpt', 'grok'] as const).map((p) => (PLATFORMS[p].tools.includes(t.name) ? 'yes' : '')).join(' | ')} |\n`
writeFileSync('docs/tools.md', tools)
console.log(`docs: ${rows.length} fields, ${TOOLS.length} tools`)
