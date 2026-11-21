// Builds the reference data for the engineering guide (public/briefing/engineering.html) from the
// code itself, so the guide's tables cannot drift from what the server does.
//
//   node --import tsx scripts/guide-data.mts            print the JSON to stdout
//   node --import tsx scripts/guide-data.mts --write    also replace the JSON embedded in the guide
//
// Importing needs no running server and no network: nothing here builds providers or opens the store.
// Configuration that would change a default is cleared first, so the numbers are the code's own.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')

// The guide documents defaults, not this machine's settings.
for (const name of [
  'NODE_ENV', 'BET365_ODDS_PROVIDER', 'BET365_ACCOUNT_PROVIDER', 'AUTH_ISSUER', 'AUTH_SIGNING_SECRET', 'CHATGPT_UI_DOMAIN', 'CONFIRM_URL_TEMPLATE',
  'ASSISTANT_MAX_STAKE', 'ASSISTANT_DAILY_STAKE', 'RATE_LIMIT_READS_PER_MINUTE', 'RATE_LIMIT_WRITES_PER_MINUTE', 'ASSISTANT_SUGGESTIONS',
  'SUGGESTION_BETTING_REVIEW_TEXT', 'SUGGESTION_TEAM_NEWS_TEXT', 'JURISDICTION_OVERRIDES', 'KV_REST_API_URL', 'KV_REST_API_TOKEN',
  'CORPORATE_DEV_HOSTS', 'MCP_ALLOWED_ORIGINS', 'BET365_APP_URL',
])
  delete process.env[name]
process.env.PUBLIC_BASE_URL = 'https://bet365-mcp.example'

const z = await import('zod')
const { TOOLS } = await import('../src/tools/index.ts')
const { describeTool } = await import('../src/tools/define.ts')
const { PLATFORMS, cardsFor } = await import('../src/platforms/index.ts')
const { SCOPES, READ_SCOPES, WRITE_SCOPES, PREFERENCE_SCOPES, FIRST_CONSENT_SCOPES, ACCESS_TOKEN_TTL } = await import('../src/auth/scopes.ts')
const { ERROR_CODES } = await import('../src/canonical/errors.ts')
const { WIDGETS, widgetUri } = await import('../src/widgets/index.ts')
const { JURISDICTIONS } = await import('../src/jurisdiction/index.ts')
const { fieldTable } = await import('../src/canonical/fields.ts')
const { config } = await import('../src/config.ts')
const { MCP_PATHS } = await import('../src/auth/devServer.ts')
const price = await import('../src/canonical/price.ts')
const { SUGGESTION_GAP_DAYS, SUGGESTION_BACKOFF_DAYS, TEAM_NEWS_WINDOW_HOURS } = await import('../src/suggestions.ts')
const pkg = JSON.parse(read('package.json'))

// ── Tools ─────────────────────────────────────────────────────────────────────────────────────

/** Group headings are the comments in TOOLS (`// Sports and odds` ...), read from the source. */
function toolGroups(): Map<string, string> {
  const src = read('src/tools/index.ts')
  const body = src.slice(src.indexOf('export const TOOLS'))
  const exportName = new Map<string, string>()
  for (const file of readdirSync(join(ROOT, 'src/tools')).filter((f) => f.endsWith('.ts'))) {
    const text = read(`src/tools/${file}`)
    for (const m of text.matchAll(/export const (\w+) = defineTool\(\{\s*name: '([a-z_]+)'/g)) exportName.set(m[1], m[2])
  }
  const groups = new Map<string, string>()
  let group = ''
  for (const line of body.split('\n')) {
    const heading = /^\s*\/\/\s*(.+?)\s*$/.exec(line)
    if (heading) group = heading[1]
    const item = /^\s*(\w+),\s*$/.exec(line)
    if (item && exportName.has(item[1])) groups.set(exportName.get(item[1])!, group)
  }
  return groups
}

/** Which file defines each tool. */
function toolFiles(): Map<string, string> {
  const files = new Map<string, string>()
  for (const file of readdirSync(join(ROOT, 'src/tools')).filter((f) => f.endsWith('.ts')))
    for (const m of read(`src/tools/${file}`).matchAll(/defineTool\(\{\s*name: '([a-z_]+)'/g)) files.set(m[1], `src/tools/${file}`)
  return files
}

type JsonSchema = { type?: string | string[]; description?: string; enum?: unknown[]; items?: JsonSchema; properties?: Record<string, JsonSchema>; required?: string[]; anyOf?: JsonSchema[]; minimum?: number; maximum?: number; exclusiveMinimum?: number; minLength?: number; maxLength?: number; minItems?: number; maxItems?: number; const?: unknown; $ref?: string; default?: unknown }

function typeOf(s: JsonSchema): string {
  if (!s) return 'unknown'
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(' | ')
  if (s.const !== undefined) return JSON.stringify(s.const)
  if (s.anyOf) return s.anyOf.map(typeOf).join(' | ')
  if (s.type === 'array') return `${typeOf(s.items as JsonSchema)}[]`
  if (s.type === 'object') return s.properties ? `{ ${Object.keys(s.properties).join(', ')} }` : 'object'
  return Array.isArray(s.type) ? s.type.join(' | ') : (s.type ?? 'unknown')
}

function bounds(s: JsonSchema): string | undefined {
  const parts: string[] = []
  if (s.minimum !== undefined) parts.push(`min ${s.minimum}`)
  if (s.exclusiveMinimum !== undefined) parts.push(`above ${s.exclusiveMinimum}`)
  if (s.maximum !== undefined) parts.push(`max ${s.maximum}`)
  if (s.minLength !== undefined && s.minLength > 0) parts.push(`min length ${s.minLength}`)
  if (s.maxLength !== undefined) parts.push(`max length ${s.maxLength}`)
  if (s.minItems !== undefined) parts.push(`min items ${s.minItems}`)
  if (s.maxItems !== undefined) parts.push(`max items ${s.maxItems}`)
  if (s.type === 'array' && s.items) {
    const inner = bounds(s.items)
    if (inner) parts.push(`each: ${inner}`)
  }
  return parts.length ? parts.join(', ') : undefined
}

function inputFields(schema: unknown) {
  const json = z.toJSONSchema(schema as never, { io: 'input', unrepresentable: 'any' }) as JsonSchema
  const required = new Set(json.required ?? [])
  return Object.entries(json.properties ?? {}).map(([name, s]) => ({
    name,
    type: typeOf(s),
    required: required.has(name),
    ...(s.description ? { description: s.description } : {}),
    ...(bounds(s) ? { bounds: bounds(s) } : {}),
  }))
}

const outputKeys = (schema: unknown) => Object.keys((z.toJSONSchema(schema as never, { io: 'output', unrepresentable: 'any' }) as JsonSchema).properties ?? {})

/**
 * `extraScopes` is a function of the arguments. For each top-level enum input, try every value
 * and record the values that ask for more: that is the whole rule for the tools that use it today.
 */
function extraScopeRules(def: (typeof TOOLS)[number]) {
  if (!def.extraScopes) return undefined
  const json = z.toJSONSchema(def.input as never, { io: 'input', unrepresentable: 'any' }) as JsonSchema
  const rules: { when: string; adds: string[] }[] = []
  for (const [field, s] of Object.entries(json.properties ?? {}))
    for (const value of s.enum ?? []) {
      const adds = def.extraScopes({ [field]: value } as never)
      if (adds.length) rules.push({ when: `${field} = ${JSON.stringify(value)}`, adds })
    }
  return rules
}

const groups = toolGroups()
const files = toolFiles()
const platformOrder = ['generic', 'claude', 'chatgpt', 'grok'] as const
const endpointOf = (id: string) => (id === 'generic' ? '/mcp' : `/mcp/${id}`)
/**
 * Mirrors `buildServer` in src/server.ts for a client that sends no capabilities (the profile's
 * default): listed by the profile, and not a text-host tool where that default is cards.
 */
const listedOn = (def: (typeof TOOLS)[number], id: (typeof platformOrder)[number]) => {
  const p = PLATFORMS[id]
  return p.tools.includes(def.name) && !(def.textHostsOnly && cardsFor(p, undefined))
}

const tools = TOOLS.map((def) => ({
  name: def.name,
  title: def.title,
  group: groups.get(def.name) ?? 'Other',
  file: files.get(def.name),
  // What /mcp serves; `served` has every endpoint's text, rendered from `guide` by each profile.
  description: describeTool(PLATFORMS.generic, def),
  guide: def.guide ?? null,
  served: Object.fromEntries(platformOrder.map((id) => [id, describeTool(PLATFORMS[id], def)])),
  scope: def.scope,
  ...(def.extraScopes ? { extraScopes: extraScopeRules(def) } : {}),
  annotations: { readOnlyHint: def.annotations.readOnlyHint, destructiveHint: def.annotations.destructiveHint, idempotentHint: def.annotations.idempotentHint, openWorldHint: def.annotations.openWorldHint },
  card: def.widget ?? null,
  flags: { optionalAuth: !!def.optionalAuth, appOnly: !!def.appOnly, textHostsOnly: !!def.textHostsOnly },
  endpoints: platformOrder.filter((id) => listedOn(def, id)).map(endpointOf),
  chatgptMeta: PLATFORMS.chatgpt.toolMeta?.({ name: def.name, title: def.title, scope: def.scope, widget: def.widget, appOnly: def.appOnly, optionalAuth: def.optionalAuth }) ?? {},
  input: inputFields(def.input),
  output: outputKeys(def.output),
}))

// ── Scopes, errors ──────────────────────────────────────────────────────────────────────────────

const scopeKind = (s: string) => (READ_SCOPES.includes(s as never) ? 'read' : WRITE_SCOPES.includes(s as never) ? 'write' : PREFERENCE_SCOPES.includes(s as never) ? 'preferences' : 'other')
const scopes = Object.entries(SCOPES).map(([scope, consent]) => ({
  scope,
  consent,
  kind: scopeKind(scope),
  firstConsent: FIRST_CONSENT_SCOPES.includes(scope as never),
  tools: tools.filter((t) => t.scope === scope).map((t) => t.name),
  alsoAskedBy: tools.filter((t) => t.extraScopes?.some((r) => r.adds.includes(scope))).map((t) => t.name),
}))

const errors = Object.entries(ERROR_CODES).map(([code, message]) => ({ code, message }))

// ── Platform profiles, with the alternatives kept as comments in each profile file ───────────────

function commentedOptions(id: string) {
  const src = read(`src/platforms/${id}.ts`)
  const options: { field: string; value: string; note?: string }[] = []
  for (const m of src.matchAll(/^[ \t]*\/\/[ \t]*(tools|auth|consent|widgets|cardMode|instructions|toolMeta):[ \t]*([^,\n]+),[ \t]*(?:\/\/[ \t]*(.*))?$/gm))
    options.push({ field: m[1], value: m[2].trim(), ...(m[3] ? { note: m[3].trim() } : {}) })
  return options
}

const platforms = platformOrder.map((id) => {
  const p = PLATFORMS[id]
  const metaKeys = new Set<string>()
  for (const def of TOOLS) for (const k of Object.keys(p.toolMeta?.({ name: def.name, title: def.title, scope: def.scope, widget: def.widget, appOnly: def.appOnly, optionalAuth: def.optionalAuth }) ?? {})) metaKeys.add(k)
  return {
    id,
    name: p.name,
    endpoint: endpointOf(id),
    auth: p.auth,
    consent: p.consent,
    cards: p.widgets,
    // 'negotiate': a client that sends capabilities gets cards only if it declares MCP Apps; `cards` is the default for one that sends none.
    cardMode: p.cardMode,
    instructions: { text: p.instructions, length: p.instructions.length },
    disabled: p.disabled ?? null,
    limits: p.limits,
    oauthRedirectUris: p.oauthRedirectUris,
    listing: p.listing,
    toolCount: tools.filter((t) => t.endpoints.includes(endpointOf(id))).length,
    toolMetaKeys: [...metaKeys],
    challengeInResult: typeof p.authChallengeInResult === 'function',
    alternatives: commentedOptions(id),
  }
})

// ── Cards ────────────────────────────────────────────────────────────────────────────────────

const cards = WIDGETS.map((w) => ({ name: w.name, title: w.title, description: w.description, uri: widgetUri(w.name), tools: tools.filter((t) => t.card === w.name).map((t) => t.name) }))

// ── Provider interfaces (method names, from src/providers/types.ts) ─────────────────────────────

function providerInterfaces() {
  const src = read('src/providers/types.ts')
  const out: { interface: string; methods: { name: string; optional: boolean }[]; properties: string[] }[] = []
  for (const m of src.matchAll(/export interface (\w+Provider) \{([\s\S]*?)\n\}/g)) {
    const body = m[2].replace(/\/\*\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    const methods = [...body.matchAll(/^\s{2}(\w+)(\?)?\(/gm)].map((x) => ({ name: x[1], optional: !!x[2] }))
    const properties = [...body.matchAll(/^\s{2}readonly (\w+)/gm)].map((x) => x[1])
    out.push({ interface: m[1], methods, properties })
  }
  return out
}

// ── Configuration: .env.example, and every variable the code reads ─────────────────────────────

function envExample() {
  const lines = read('.env.example').split('\n')
  const vars: { name: string; example: string; comment: string }[] = []
  let comment: string[] = []
  for (const line of lines) {
    if (line.startsWith('#')) comment.push(line.replace(/^#\s?/, ''))
    else if (/^[A-Z0-9_]+=/.test(line)) {
      const [name, ...rest] = line.split('=')
      vars.push({ name, example: rest.join('='), comment: comment.join(' ').trim() })
    } else comment = []
  }
  return vars
}

function envReadInCode() {
  const found = new Map<string, Set<string>>()
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (/\.(ts|tsx|mjs|mts)$/.test(entry.name) && !entry.name.endsWith('generated.ts')) {
        const text = read(path)
        for (const m of text.matchAll(/process\.env\.([A-Z0-9_]+)|process\.env\[['"]([A-Z0-9_]+)['"]\]|\b(?:env|stakeCap|perMinute)\('([A-Z0-9_]+)'/g)) {
          const name = m[1] ?? m[2] ?? m[3]
          if (!found.has(name)) found.set(name, new Set())
          found.get(name)!.add(relative(ROOT, join(ROOT, path)))
        }
      }
    }
  }
  for (const dir of ['src', 'app']) walk(dir)
  for (const file of ['proxy.ts']) {
    for (const m of read(file).matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
      if (!found.has(m[1])) found.set(m[1], new Set())
      found.get(m[1])!.add(file)
    }
  }
  return [...found.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, where]) => ({ name, files: [...where].sort() }))
}

// ── Exact arithmetic, computed by the code (src/canonical/price.ts) ────────────────────────────

const gbp = (major: number) => price.moneyFromMajor(major, 'GBP')
const asShown = (p: ReturnType<typeof price.price>) => ({ decimal: price.showPrice(p, 'decimal'), american: price.showPrice(p, 'american'), fractional: price.showPrice(p, 'fractional'), exact: p.exact })
const example = (label: string, stakeMajor: number, p: ReturnType<typeof price.price>) => {
  const rounded = price.price(Number(price.showPrice(p, 'decimal')))
  return { label, stake: gbp(stakeMajor).display, price: asShown(p), returns: price.returnFor(gbp(stakeMajor), p).display, fromRoundedDecimal: price.returnFor(gbp(stakeMajor), rounded).display }
}
const legA = price.priceFromFractional('1/3')
const legB = price.priceFromAmerican('-110')
const legC = price.priceFromFractional('6/4')
const arithmetic = {
  singles: [example('Fractional 1/3', 100, legA), example('American -110', 100, legB), example('Fractional 6/4', 10, legC), example('Decimal 1.925', 10, price.price(1.925))],
  parlay: {
    legs: [asShown(legA), asShown(legB), asShown(legC)],
    stake: gbp(10).display,
    returns: price.parlayReturn(gbp(10), [legA, legB, legC]).display,
    combinedPriceShown: asShown(price.parlayPrice([legA, legB, legC]) as never),
    fromCombinedPrice: price.returnFor(gbp(10), price.price(Number(price.showPrice(price.parlayPrice([legA, legB, legC]), 'decimal')))).display,
  },
}

// ── Tests and skills (names only) ─────────────────────────────────────────────────────────────

function testNames() {
  const out: { file: string; name: string }[] = []
  const dirs = ['test', ...(existsSync(join(ROOT, 'test/contract')) ? ['test/contract'] : [])]
  for (const dir of dirs)
    for (const file of readdirSync(join(ROOT, dir)).filter((f) => /\.test\.(ts|mjs)$/.test(f)).sort()) {
      const text = read(`${dir}/${file}`)
      for (const m of text.matchAll(/^\s*(?:test|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/gm)) out.push({ file: `${dir}/${file}`, name: m[2].replace(/\\(['"`])/g, '$1') })
    }
  return out
}

/** The provider contract (test/contract/suite.ts): one clause per promise, and the sandbox's known gaps. */
function contract() {
  if (!existsSync(join(ROOT, 'test/contract/suite.ts'))) return null
  const suite = read('test/contract/suite.ts')
  const clauses: { id: string; name: string; group: string; needs: string[] }[] = []
  let group = ''
  for (const line of suite.split('\n')) {
    const g = /^\s*describe\('([^']+)'/.exec(line)
    if (g) group = g[1]
    const c = /^\s*clause\(\s*'([^']+)',\s*(['"`])((?:\\.|(?!\2).)*)\2,\s*\[([^\]]*)\]/.exec(line)
    if (c) clauses.push({ id: c[1], name: c[3].replace(/\\(['"`])/g, '$1'), group, needs: [...c[4].matchAll(/'(\w+)'/g)].map((x) => x[1]) })
  }
  const knownGaps: { file: string; id: string; why: string }[] = []
  for (const file of readdirSync(join(ROOT, 'test/contract')).filter((f) => f.endsWith('.test.ts')).sort()) {
    const text = read(`test/contract/${file}`)
    const block = /knownGaps:\s*\{([\s\S]*?)\n\s*\},?\n/.exec(text)?.[1] ?? ''
    for (const m of block.matchAll(/^\s*'([\w.-]+)':\s*(['"`])((?:\\.|(?!\2).)*)\2/gm)) knownGaps.push({ file: `test/contract/${file}`, id: m[1], why: m[3].replace(/\\(['"`])/g, '$1') })
  }
  return { files: readdirSync(join(ROOT, 'test/contract')).sort().map((f) => `test/contract/${f}`), clauses, knownGaps }
}

function skills() {
  return readdirSync(join(ROOT, 'skills'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(ROOT, 'skills', d.name, 'SKILL.md')))
    .map((d) => {
      const text = read(`skills/${d.name}/SKILL.md`)
      const description = /^description:\s*(.*)$/m.exec(text)?.[1] ?? ''
      return { name: d.name, description, lines: text.split('\n').length }
    })
}

// ── Assemble ────────────────────────────────────────────────────────────────────────────────────

const fields = fieldTable()
const data = {
  generatedBy: 'node --import tsx scripts/guide-data.mts --write',
  package: { name: pkg.name, version: pkg.version, node: pkg.engines?.node, dependencies: pkg.dependencies, scripts: pkg.scripts },
  counts: {
    tools: tools.length,
    toolsOnCardHosts: tools.filter((t) => !t.flags.textHostsOnly).length,
    readOnlyTools: tools.filter((t) => t.annotations.readOnlyHint).length,
    toolsWithCards: tools.filter((t) => t.card).length,
    toolsSignedOut: tools.filter((t) => t.scope === null).length,
    cards: cards.length,
    scopes: scopes.length,
    errorCodes: errors.length,
    providers: providerInterfaces().length,
    endpoints: MCP_PATHS.length,
    jurisdictions: JURISDICTIONS.length,
    jurisdictionsBet365Live: JURISDICTIONS.filter((j) => j.bet365Live === true).length,
    canonicalFields: fields.length,
    fieldsWithInternalEvidence: fields.filter((f) => f.bet365?.confidence === 'internal').length,
    fieldsWithoutBet365Name: fields.filter((f) => !f.bet365).length,
    skills: skills().length,
    tests: testNames().length,
    contractClauses: contract()?.clauses.length ?? 0,
    contractKnownGaps: contract()?.knownGaps.length ?? 0,
  },
  endpoints: MCP_PATHS,
  tools,
  scopes,
  scopeSets: { read: READ_SCOPES, write: WRITE_SCOPES, preferences: PREFERENCE_SCOPES, firstConsent: FIRST_CONSENT_SCOPES },
  accessTokenTtlSeconds: ACCESS_TOKEN_TTL,
  errors,
  platforms,
  cards,
  providers: providerInterfaces(),
  defaults: {
    maxStakeMajor: config.maxStakeMinor / 100,
    dailyStakeMajor: config.dailyStakeMinor / 100,
    readsPerMinute: config.readsPerMinute,
    writesPerMinute: config.writesPerMinute,
    quoteTtlSeconds: config.quoteTtlSeconds,
    suggestionKinds: config.suggestionKinds,
    suggestionGapDays: SUGGESTION_GAP_DAYS,
    suggestionBackoffDays: SUGGESTION_BACKOFF_DAYS,
    teamNewsWindowHours: TEAM_NEWS_WINDOW_HOURS,
  },
  env: { example: envExample(), readInCode: envReadInCode() },
  arithmetic,
  // What /mcp sends; each profile's own is in `platforms[].instructions`.
  serverInstructions: { text: PLATFORMS.generic.instructions, length: PLATFORMS.generic.instructions.length },
  tests: testNames(),
  contract: contract(),
  skills: skills(),
}

const json = JSON.stringify(data, null, 1)
process.stdout.write(json + '\n')

// --write replaces the data embedded in the guide; --check writes nothing and exits 1 if the guide's
// copy differs from it (test/generated.test.ts runs it).
const check = process.argv.includes('--check')
if (check || process.argv.includes('--write')) {
  const page = 'public/briefing/engineering.html'
  const START = '<!-- guide-data:start -->'
  const END = '<!-- guide-data:end -->'
  const html = read(page)
  const a = html.indexOf(START)
  const b = html.indexOf(END)
  if (a < 0 || b < a) throw new Error(`${page} has no ${START} … ${END} markers`)
  const embedded = `<script type="application/json" id="guide-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`
  // The page fills each `data-n` span from the embedded data when it loads; the text written here is
  // what shows before that, or with scripts off, so it is kept the same.
  const counts = data.counts as Record<string, number>
  const withCounts = (part: string) => part.replace(/(data-n="([A-Za-z]+)"[^>]*>)[^<]*</g, (all, open: string, key: string) => (key in counts ? `${open}${counts[key]}<` : all))
  const text = withCounts(html.slice(0, a)) + START + '\n' + embedded + '\n' + withCounts(html.slice(b))
  if (!check) {
    writeFileSync(join(ROOT, page), text)
    process.stderr.write(`Wrote the data into ${page}\n`)
  } else if (text !== html) {
    process.stderr.write(`${page} is out of date with the code. Run \`npm run guides\` and commit the page.\n`)
    process.exitCode = 1
  }
}
