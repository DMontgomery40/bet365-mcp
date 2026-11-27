// Writes what each endpoint serves a host into test/triggering/served/{claude,chatgpt,grok,gemini,generic}.json:
// the server instructions and every listed tool's name, title, served description and input schema,
// read through the real MCP client from an in-process server (`served.mts`). These are what each
// lab's judge model is shown in the triggering proxy (test/triggering/README.md).
//
//   node --import tsx scripts/triggering/dump.mts
//
// `npm run generate` runs it with every other generator. Re-run after changing a tool's guide, title,
// input, a profile's instructions or its tool list, and commit the files with the change:
// test/triggering.test.ts fails while they are out of date.
// No running server and no network: tokens are signed locally and the store is in memory.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// The files record the code's defaults, not this machine's settings.
for (const name of ['NODE_ENV', 'AUTH_ISSUER', 'AUTH_SIGNING_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'MCP_ALLOWED_ORIGINS', 'CORPORATE_DEV_HOSTS'])
  delete process.env[name]
process.env.PUBLIC_BASE_URL = 'https://bet365-mcp.example'

const { useMemoryStore } = await import('../../src/store/index.ts')
const { LABS, served, servedJson } = await import('./served.mts')
useMemoryStore()

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'test', 'triggering', 'served')
mkdirSync(out, { recursive: true })
for (const lab of LABS) {
  const s = await served(lab)
  writeFileSync(join(out, `${lab}.json`), servedJson(s))
  console.log(`${lab}: ${s.tools.length} tools, cards ${s.cards ? 'on' : 'off'}, instructions ${s.instructions.length} characters`)
}
