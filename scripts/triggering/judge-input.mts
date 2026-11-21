// Writes the exact message to give each lab's judge (test/triggering/README.md, "Asking a judge"):
// the instruction, then what that lab's endpoint serves, then the customer messages with their
// labels left out. One file per lab in test/triggering/judge-input/, ready to paste into a fresh
// conversation or hand to a model as a file.
//   node --import tsx scripts/triggering/judge-input.mts
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../test/triggering')
const PRODUCT = { claude: 'Claude (claude.ai)', chatgpt: 'ChatGPT', grok: 'Grok (grok.com)' } as const
const readme = readFileSync(join(dir, 'README.md'), 'utf8')
const instruction = /The judge instruction:\s*```text\n([\s\S]*?)\n```/.exec(readme)?.[1]
if (!instruction) throw new Error('The judge instruction was not found in test/triggering/README.md')
const file = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8')) as { prompts: { id: string; text: string }[] }
const prompts = file.prompts
const messages = JSON.stringify(prompts.map(({ id, text }) => ({ id, text })), null, 1)

mkdirSync(join(dir, 'judge-input'), { recursive: true })
for (const [lab, product] of Object.entries(PRODUCT)) {
  const served = JSON.parse(readFileSync(join(dir, 'served', `${lab}.json`), 'utf8')) as { instructions: string; tools: unknown[] }
  const text = [instruction.replaceAll('{PRODUCT}', product), '', 'Server instructions:', served.instructions, '', 'Tools:', JSON.stringify(served.tools, null, 1), '', 'Messages:', messages, ''].join('\n')
  writeFileSync(join(dir, 'judge-input', `${lab}.txt`), text)
  console.log(`${lab}: ${text.length} characters, ${served.tools.length} tools, ${prompts.length} messages`)
}
