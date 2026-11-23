// Writes the exact message to give each lab's judge (test/triggering/README.md, "Asking a judge"):
// the instruction, then what that lab's endpoint serves, then the customer messages with their
// labels left out. One file per lab in test/triggering/judge-input/, ready to paste into a fresh
// conversation or hand to a model as a file.
//   node --import tsx scripts/triggering/judge-input.mts
// It reads served/*.json, so it runs after dump.mts (`npm run generate` runs both in that order).
// test/generated.test.ts fails while the committed files differ from what this writes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const JUDGE_INPUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../test/triggering/judge-input')
const dir = dirname(JUDGE_INPUT_DIR)
const PRODUCT = { claude: 'Claude (claude.ai)', chatgpt: 'ChatGPT', grok: 'Grok (grok.com)', gemini: 'Gemini (gemini.google.com)' } as const

/** Each lab's file name in judge-input/ and its text. */
export function judgeInputs(): Record<string, string> {
  const readme = readFileSync(join(dir, 'README.md'), 'utf8')
  const instruction = /The judge instruction:\s*```text\n([\s\S]*?)\n```/.exec(readme)?.[1]
  if (!instruction) throw new Error('The judge instruction was not found in test/triggering/README.md')
  const file = JSON.parse(readFileSync(join(dir, 'prompts.json'), 'utf8')) as { prompts: { id: string; text: string }[] }
  const messages = JSON.stringify(file.prompts.map(({ id, text }) => ({ id, text })), null, 1)
  const files: Record<string, string> = {}
  for (const [lab, product] of Object.entries(PRODUCT)) {
    const served = JSON.parse(readFileSync(join(dir, 'served', `${lab}.json`), 'utf8')) as { instructions: string; tools: unknown[] }
    files[`${lab}.txt`] = [instruction.replaceAll('{PRODUCT}', product), '', 'Server instructions:', served.instructions, '', 'Tools:', JSON.stringify(served.tools, null, 1), '', 'Messages:', messages, ''].join('\n')
    console.log(`${lab}: ${files[`${lab}.txt`].length} characters, ${served.tools.length} tools, ${file.prompts.length} messages`)
  }
  return files
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(JUDGE_INPUT_DIR, { recursive: true })
  for (const [name, text] of Object.entries(judgeInputs())) writeFileSync(join(JUDGE_INPUT_DIR, name), text)
}
