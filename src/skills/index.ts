// Serves the repository's `skills/*/SKILL.md` workflow guides over the MCP Beta Skills extension
// (`io.modelcontextprotocol/skills`, SEP-2640) whenever a client negotiates that capability.
// Cached once per process; `next.config.ts` traces `skills/**/*` into the serverless bundle.
import path from 'node:path'
import type { SkillsExtension } from '@modelcontextprotocol/server/ext/skills'
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node'

let cached: Promise<SkillsExtension | null> | undefined

export function getSkillsExtension(): Promise<SkillsExtension | null> {
  if (!cached) {
    cached = loadSkills(path.join(process.cwd(), 'skills')).catch((e) => {
      console.error('[bet365-mcp] skills extension not loaded', e)
      return null
    })
  }
  return cached
}
