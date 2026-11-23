// Builds one plugin package per AI host from the skills in skills/.
//
// A skill is a folder with a SKILL.md that a host's model loads when the customer's request matches
// the skill's description. Hosts do not reliably pass an MCP server's `instructions` to the model,
// so the workflow rules ship as skills, in each host's own package format, next to the connector.
// docs/plugins.md explains the formats and how to install a package privately.
//
//   node scripts/build-plugins.mjs                  write platform-packages/<pkg>/{plugin,extension}/
//   node scripts/build-plugins.mjs --check          write nothing; exit 1 if those folders are out of date
//   node scripts/build-plugins.mjs --origin https://host --out scratch/plugins --zip
//                                                   build against another deployment, somewhere else,
//                                                   and also write <out>/bet365-<host>.zip
//
// The MCP URL in each package is `proposedCorporateDevOrigin` + `route` from that package's
// profile.json. `--origin` (or the environment variable PLUGIN_ORIGIN) replaces the origin.
// No dependencies: the frontmatter reader and the zip writer are below.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The plugin's permanent identifier on every host, and the name of the folder inside each zip. */
export const PLUGIN_NAME = 'bet365'
/** Shown to people. Hosts add their own "plugin" or "connector" label, so it is the name alone. */
export const DISPLAY_NAME = 'bet365'
export const AUTHOR = 'bet365'
/** The team's status wording. Every manifest description starts with it. */
export const STATUS = 'Internal prototype with synthetic accounts, not registered with any directory.'
export const SUMMARY = `${STATUS} Connects an AI assistant to bet365: fixtures and live scores with bet365's card beside the answer, odds, bet slips, bets the customer approves on bet365, cash out, a betting review, alerts, the account and safer gambling tools.`
const CLI_SUMMARY = `${STATUS} Connects Gemini CLI to bet365: fixtures, live scores and main lines, odds, bet slips, bets the customer approves on bet365, cash out, a betting review, alerts, the account and safer gambling tools.`

/** The skill ChatGPT runs when someone chooses setup after installing. */
const ONBOARDING_SKILL = 'bet365-getting-started'
const ICON = 'bet365-icon-512.png'
/** Neutral starter prompts shared by ChatGPT (`defaultPrompt`) and Antigravity (`suggestedPrompts`). */
const STARTER_PROMPTS = ['Who plays in the Premier League this weekend?', 'How have my bets gone this year?', 'What can I do with bet365 here?']
/** Core sports tools marked eager in Antigravity's `mcp_config.json`, matching Claude Code's `anthropic/alwaysLoad`. */
const CORE_SPORTS_TOOLS = ['sports_lookup', 'search_events', 'get_live_scores', 'get_event_markets', 'get_player_props']

export const AGENT_PLUGIN_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
export const AGENT_MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json'
export const ANTIGRAVITY_PLUGIN_SCHEMA = 'https://antigravity.google/schemas/v1/plugin.json'

/** One entry per generated package: which platform package it belongs to, its subfolder, and its builder. */
export const HOSTS = [
  { id: 'claude', pkg: 'mcp-claude', build: claudeFiles },
  { id: 'chatgpt', pkg: 'mcp-openai', build: chatgptFiles },
  { id: 'grok', pkg: 'mcp-grok', build: grokFiles },
  { id: 'gemini', pkg: 'mcp-gemini', build: geminiFiles },
  { id: 'gemini-cli', pkg: 'mcp-gemini', subdir: 'extension', build: geminiCliFiles },
]

// ── Skills ───────────────────────────────────────────────────────────────────────────────────

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Read a SKILL.md: frontmatter between `---` lines, then the instructions.
 *
 * Every host's validator accepts `name` and `description` and some reject anything else, so those
 * two keys are all this allows. Values are one line each. An unquoted value must also be safe as
 * YAML plain text (no ": ", no " #", no leading indicator character), because each host reads the
 * same file with a real YAML parser and must get the same string this reader gets.
 */
export function parseSkill(text, folder = 'skill') {
  const fail = (why) => {
    throw new Error(`skills/${folder}/SKILL.md: ${why}`)
  }
  const lines = text.split(/\r?\n/)
  if (lines[0] !== '---') fail('must start with a "---" line')
  const end = lines.indexOf('---', 1)
  if (end < 0) fail('frontmatter has no closing "---" line')
  const frontmatter = {}
  for (const line of lines.slice(1, end)) {
    if (!line.trim()) continue
    const m = /^([A-Za-z][\w-]*):[ \t]+(.+)$/.exec(line)
    if (!m) fail(`frontmatter line is not "key: value" on one line: ${line}`)
    if (m[1] in frontmatter) fail(`frontmatter repeats "${m[1]}"`)
    frontmatter[m[1]] = readScalar(m[2].trim(), (why) => fail(`"${m[1]}" ${why}`))
  }
  const keys = Object.keys(frontmatter).sort()
  if (keys.join(',') !== 'description,name') fail(`frontmatter must have exactly "name" and "description" (found: ${keys.join(', ') || 'none'})`)
  const { name, description } = frontmatter
  if (name !== folder) fail(`name "${name}" must equal its folder name "${folder}"`)
  if (!SKILL_NAME.test(name) || name.length > 64) fail('name must be lowercase letters, digits and single hyphens, at most 64 characters')
  if (`${PLUGIN_NAME}:${name}`.length > 64) fail(`"${PLUGIN_NAME}:${name}" must be at most 64 characters`)
  if (!description || description.length > 1024) fail(`description must be 1 to 1,024 characters (it is ${description.length})`)
  const body = lines.slice(end + 1).join('\n').trim()
  if (!body) fail('has no instructions after the frontmatter')
  const lineCount = text.replace(/\n$/, '').split('\n').length
  if (lineCount >= 500) fail(`must be under 500 lines (it is ${lineCount})`)
  return { name, description, body }
}

function readScalar(raw, fail) {
  if (raw.startsWith('"')) {
    try {
      const value = JSON.parse(raw)
      if (typeof value === 'string') return value
    } catch {}
    return fail('is not a valid double-quoted value')
  }
  if (raw.startsWith("'")) {
    if (raw.length < 2 || !raw.endsWith("'") || /(^|[^'])'([^']|$)/.test(raw.slice(1, -1))) return fail('is not a valid single-quoted value')
    return raw.slice(1, -1).replaceAll("''", "'")
  }
  if (/^[!&*?|>%@`{}[\],#-]/.test(raw) || raw.includes(': ') || raw.endsWith(':') || raw.includes(' #')) return fail('must be quoted: unquoted, YAML would read it differently')
  return raw
}

async function filesUnder(dir, prefix = '') {
  const out = []
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.name.startsWith('.')) continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...(await filesUnder(path.join(dir, entry.name), rel)))
    else if (entry.isFile()) out.push(rel)
  }
  return out
}

/** Every skill under skills/, in name order, with the files to copy into each package. */
export async function loadSkills(root = REPO_ROOT) {
  const dir = path.join(root, 'skills')
  const skills = []
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    const text = await readFile(path.join(dir, entry.name, 'SKILL.md'), 'utf8').catch(() => {
      throw new Error(`skills/${entry.name}/ has no SKILL.md`)
    })
    const files = new Map()
    for (const rel of await filesUnder(path.join(dir, entry.name))) files.set(rel, await readFile(path.join(dir, entry.name, rel)))
    skills.push({ ...parseSkill(text, entry.name), files })
  }
  if (!skills.length) throw new Error('skills/ holds no skills')
  return skills
}

// ── Origin ───────────────────────────────────────────────────────────────────────────────────

/** `https://host[:port]`, nothing after it. Plain http is accepted for a local server only. */
export function normalizeOrigin(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error(`"${value}" is not an origin. Give it like https://host`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new Error(`The origin must be https (http only for localhost): ${value}`)
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) throw new Error(`The origin must be a scheme and host only, like https://host: ${value}`)
  return url.origin
}

// ── One builder per host ─────────────────────────────────────────────────────────────────────

const json = (value) => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const firstSentence = (text) => /^.*?[.?!](?=\s|$)/.exec(text)?.[0] ?? text

function addSkills(files, skills) {
  for (const skill of skills) for (const [rel, bytes] of skill.files) files.set(`skills/${skill.name}/${rel}`, bytes)
}

/**
 * Claude: `.claude-plugin/plugin.json`, `.mcp.json`, `skills/`, `README.md`.
 * `.mcp.json` carries no auth fields: each person connects the server from the plugin's Connectors
 * tab and signs in through the server's own OAuth flow. There is deliberately no `bin/` folder,
 * which would stop claude.ai installing the plugin.
 */
function claudeFiles({ url, origin, version, skills }) {
  const files = new Map()
  files.set('.claude-plugin/plugin.json', json({ name: PLUGIN_NAME, displayName: DISPLAY_NAME, version, description: SUMMARY, author: { name: AUTHOR }, homepage: `${origin}/` }))
  files.set('.mcp.json', json({ mcpServers: { [PLUGIN_NAME]: { type: 'http', url } } }))
  addSkills(files, skills)
  const readme = [
    `# ${DISPLAY_NAME}`,
    '',
    STATUS,
    '',
    `This plugin pairs the bet365 connector with ${skills.length} skills. The connector gives Claude the bet365 tools. The skills tell Claude how to use them: how a bet goes from a priced slip to the customer's approval on bet365, what each refusal means, and what Claude must never do, such as suggesting a bet or saying one is likely to win.`,
    '',
    '## Skills',
    '',
    ...skills.map((s) => `- \`${s.name}\`: ${firstSentence(s.description)}`),
    '',
    '## Connector',
    '',
    `\`.mcp.json\` points at \`${url}\`. After installing the plugin, connect it from the plugin's Connectors tab and sign in on the server's own sign-in page. The package holds no keys or tokens.`,
    '',
    '## Source',
    '',
    'Generated by `npm run plugins` from `skills/` in the core repository. Edit the skills there, not here.',
    '',
  ]
  files.set('README.md', Buffer.from(readme.join('\n')))
  return files
}

/**
 * ChatGPT: the portable Agent Plugins layout (`plugin.json`, `mcp.json`, `skills/`, `assets/`).
 * Skills are found in `skills/`, so the manifest has no `skills` field. OpenAI's own settings sit
 * under `extensions["com.openai"]`: the listing text in plugin.json, and in mcp.json the auth type
 * "mixed" (odds tools work signed out; account tools ask for sign-in).
 * `supportURL`, `privacyPolicyURL` and `termsOfServiceURL` are left out because there are no true
 * values for them yet; platform-packages/mcp-openai/README.md lists them as to fill before any submission.
 */
function chatgptFiles({ url, origin, version, skills, icon }) {
  if (!skills.some((s) => s.name === ONBOARDING_SKILL)) throw new Error(`skills/${ONBOARDING_SKILL}/ is missing: the ChatGPT manifest names it as the setup skill`)
  const files = new Map()
  files.set(
    'plugin.json',
    json({
      $schema: AGENT_PLUGIN_SCHEMA,
      name: PLUGIN_NAME,
      version,
      description: SUMMARY,
      extensions: {
        'com.openai': {
          onboardingSkill: `./skills/${ONBOARDING_SKILL}/SKILL.md`,
          interface: {
            displayName: DISPLAY_NAME,
            shortDescription: 'Scores, odds and your account',
            longDescription: [
              STATUS,
              'For a bet365 customer who wants to use their account from a chat. It answers questions about fixtures, kick-off times and live scores, and shows bet365\'s card for that game or player, with its prices, beside the answer; the customer can turn the card off. It shows bet365 odds and markets, prices a bet slip, and asks for a bet that the customer then approves on bet365. It also covers cash out, a review of settled bets, alerts that bet365 sends through its own app, the balance and statement, and safer gambling tools.',
              'Limits: the assistant never approves a bet; the customer does that on bet365. Betting needs the assistant allowance the customer switches on in bet365. Deposits, withdrawals and raising limits stay in bet365\'s own app. What is available depends on where the customer is.',
            ].join(' '),
            developerName: AUTHOR,
            category: 'Entertainment',
            capabilities: [
              "Answer questions on fixtures and live scores, with bet365's card for that game or player",
              'Show bet365 odds and markets, pre-match and in-play',
              'Price a bet slip without placing it',
              'Ask for a bet that the customer approves on bet365',
              'Check a bet, cash out or edit a bet, approved on bet365',
              "Review the customer's settled bets",
              'Set alerts that bet365 delivers through its own app',
              'Show the balance, statement and assistant allowance',
              'Lower a limit or start a time-out',
              "Turn off bet365's cards on sports answers when the customer asks",
            ],
            websiteURL: `${origin}/`,
            defaultPrompt: STARTER_PROMPTS,
            logo: `./assets/${ICON}`,
          },
        },
      },
    }),
  )
  files.set('mcp.json', json({ $schema: AGENT_MCP_SCHEMA, mcpServers: { [PLUGIN_NAME]: { type: 'streamable-http', url, extensions: { 'com.openai': { auth: { type: 'mixed' } } } } } }))
  addSkills(files, skills)
  files.set(`assets/${ICON}`, icon)
  return files
}

/**
 * Grok Bot and the Cursor marketplace: the same portable layout with nothing host-specific.
 * The Agent Plugins schema is closed, and an unknown field makes a server entry invalid, so this
 * mcp.json must not carry the `com.openai` block. That is why each host gets its own mcp.json.
 */
function grokFiles({ url, version, skills }) {
  const files = new Map()
  files.set('plugin.json', json({ $schema: AGENT_PLUGIN_SCHEMA, name: PLUGIN_NAME, version, description: SUMMARY }))
  files.set('mcp.json', json({ $schema: AGENT_MCP_SCHEMA, mcpServers: { [PLUGIN_NAME]: { type: 'streamable-http', url } } }))
  addSkills(files, skills)
  return files
}

/**
 * Google Antigravity (App, IDE, IDE extensions and `agy` CLI): `plugin.json` using Antigravity's
 * own schema, `mcp_config.json` with Streamable HTTP `url` and eager loading on the core sports
 * tools (Antigravity lazy-loads MCP tools by default), `assets/`, `README.md` and `skills/`.
 * Kept free of `gemini-extension.json` and `mcp.json` so `agy plugin validate --strict` emits no
 * multi-tool warnings.
 */
function geminiFiles({ url, origin, version, skills, icon }) {
  const files = new Map()
  files.set(
    'plugin.json',
    json({
      $schema: ANTIGRAVITY_PLUGIN_SCHEMA,
      name: PLUGIN_NAME,
      displayName: DISPLAY_NAME,
      version,
      description: SUMMARY,
      logo: `assets/${ICON}`,
      suggestedPrompts: STARTER_PROMPTS,
      author: { name: AUTHOR },
      homepage: `${origin}/`,
      keywords: ['sports', 'scores', 'odds', 'bet365'],
    }),
  )
  const tools = Object.fromEntries(CORE_SPORTS_TOOLS.map((name) => [name, { eager: true }]))
  files.set('mcp_config.json', json({ mcpServers: { [PLUGIN_NAME]: { url, tools } } }))
  addSkills(files, skills)
  files.set(`assets/${ICON}`, icon)
  const readme = [
    `# ${DISPLAY_NAME}`,
    '',
    STATUS,
    '',
    `This plugin pairs the bet365 connector with ${skills.length} skills for Google Antigravity. The connector gives the agent the bet365 tools (with the core sports tools loaded eagerly and the rest loaded on demand). The skills tell the agent how to use them: how a bet goes from a priced slip to the customer's approval on bet365, what each refusal means, and what the agent must never do, such as suggesting a bet or saying one is likely to win.`,
    '',
    '## Skills',
    '',
    ...skills.map((s) => `- \`${s.name}\`: ${firstSentence(s.description)}`),
    '',
    '## Connector',
    '',
    `\`mcp_config.json\` points at \`${url}\` over Streamable HTTP. Sign-in uses standard OAuth 2.1 discovery (CIMD or DCR) on the server's own sign-in page. The package holds no keys or tokens.`,
    '',
    '## Source',
    '',
    'Generated by `npm run plugins` from `skills/` in the core repository. Edit the skills there, not here.',
    '',
  ]
  files.set('README.md', Buffer.from(readme.join('\n')))
  return files
}

/**
 * Gemini CLI extension (`gemini-extension.json` + `skills/`): uses `url` + `type: 'http'` for
 * Streamable HTTP (replacing deprecated `httpUrl`) with `oauth: { enabled: true }` so Gemini CLI
 * lists the server under `/mcp auth` while still connecting anonymously for sports and odds tools.
 * Validated locally with `gemini extensions validate`.
 */
function geminiCliFiles({ url, version, skills }) {
  const files = new Map()
  files.set(
    'gemini-extension.json',
    json({
      name: PLUGIN_NAME,
      version,
      description: CLI_SUMMARY,
      mcpServers: { [PLUGIN_NAME]: { url, type: 'http', oauth: { enabled: true } } },
    }),
  )
  addSkills(files, skills)
  return files
}

// ── Generate, write, compare ─────────────────────────────────────────────────────────────────

/**
 * Work out every file of every package, in memory. Writes nothing.
 * `origin` replaces the origin from each profile.json. `hosts` limits the result to those host ids.
 * Each result: { host, pkg, dir, url, zipName, files } where `dir` is relative to the output root
 * and `files` maps a path inside the plugin folder to its bytes.
 */
export async function generatePlugins({ root = REPO_ROOT, origin, hosts } = {}) {
  const version = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version
  const skills = await loadSkills(root)
  const packages = []
  for (const host of HOSTS) {
    if (hosts && !hosts.includes(host.id)) continue
    const pkgDir = path.join(root, 'platform-packages', host.pkg)
    const profile = JSON.parse(await readFile(path.join(pkgDir, 'profile.json'), 'utf8'))
    const hostOrigin = normalizeOrigin(origin ?? profile.proposedCorporateDevOrigin)
    if (typeof profile.route !== 'string' || !profile.route.startsWith('/mcp')) throw new Error(`platform-packages/${host.pkg}/profile.json has no MCP route`)
    const url = hostOrigin + profile.route
    const icon = await readFile(path.join(pkgDir, 'assets', ICON))
    const files = host.build({ url, origin: hostOrigin, version, skills, icon })
    const dir = `${host.pkg}/${host.subdir ?? 'plugin'}`
    packages.push({ host: host.id, pkg: host.pkg, dir, url, zipName: `${PLUGIN_NAME}-${host.id}.zip`, files: new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1))) })
  }
  return packages
}

/** Replace each package's plugin folder under `outDir` with the generated files. */
export async function writePlugins(packages, outDir) {
  for (const p of packages) {
    const dir = path.join(outDir, p.dir)
    await rm(dir, { recursive: true, force: true })
    for (const [rel, bytes] of p.files) {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
      await writeFile(path.join(dir, rel), bytes)
    }
  }
}

async function allFilesUnder(dir, prefix = '') {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...(await allFilesUnder(path.join(dir, entry.name), rel)))
    else out.push(rel)
  }
  return out
}

/** What differs between the generated packages and the folders under `outDir`. Empty: up to date. */
export async function diffPlugins(packages, outDir) {
  const problems = []
  for (const p of packages) {
    const dir = path.join(outDir, p.dir)
    const onDisk = new Set(await allFilesUnder(dir))
    for (const [rel, bytes] of p.files) {
      if (!onDisk.delete(rel)) problems.push(`${p.dir}/${rel}: missing`)
      else if (!bytes.equals(await readFile(path.join(dir, rel)))) problems.push(`${p.dir}/${rel}: out of date`)
    }
    for (const rel of onDisk) problems.push(`${p.dir}/${rel}: not produced by the generator`)
  }
  return problems
}

// ── Zip ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A zip archive of `files` (a Map of path to bytes), every path placed under `topFolder`, which
 * hosts accept as "the plugin folder as the single top-level entry". Times are fixed at
 * 1980-01-01 so the same files always give the same bytes.
 */
export function zipFiles(files, topFolder = PLUGIN_NAME) {
  const DOS_DATE = (0 << 9) | (1 << 5) | 1
  const local = []
  const central = []
  let offset = 0
  for (const [rel, bytes] of files) {
    const name = Buffer.from(`${topFolder}/${rel}`)
    const deflated = deflateRawSync(bytes, { level: 9 })
    const stored = deflated.length >= bytes.length
    const data = stored ? bytes : deflated
    const fields = Buffer.alloc(26)
    fields.writeUInt16LE(20, 0) // version needed
    fields.writeUInt16LE(0x0800, 2) // names are UTF-8
    fields.writeUInt16LE(stored ? 0 : 8, 4) // method: stored or deflate
    fields.writeUInt16LE(0, 6) // time
    fields.writeUInt16LE(DOS_DATE, 8)
    fields.writeUInt32LE(crc32(bytes), 10)
    fields.writeUInt32LE(data.length, 14)
    fields.writeUInt32LE(bytes.length, 18)
    fields.writeUInt16LE(name.length, 22)
    fields.writeUInt16LE(0, 24) // no extra field
    const localHeader = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), fields, name])
    const centralFixed = Buffer.alloc(14)
    centralFixed.writeUInt16LE(0, 0) // comment length
    centralFixed.writeUInt16LE(0, 2) // disk number
    centralFixed.writeUInt16LE(0, 4) // internal attributes
    centralFixed.writeUInt32LE((0o100644 << 16) >>> 0, 6) // a regular file, rw-r--r--
    centralFixed.writeUInt32LE(offset, 10)
    central.push(Buffer.concat([Buffer.from([0x50, 0x4b, 0x01, 0x02, 20, 3]), fields, centralFixed, name])) // made by: Unix, 2.0
    local.push(localHeader, data)
    offset += localHeader.length + data.length
  }
  const centralSize = central.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.size, 8)
  end.writeUInt16LE(files.size, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, ...central, end])
}

// ── Command line ─────────────────────────────────────────────────────────────────────────────

function readArgs(argv) {
  const args = { check: false, zip: false, origin: undefined, out: undefined }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = () => {
      const eq = a.indexOf('=')
      const v = eq > 0 ? a.slice(eq + 1) : argv[++i]
      if (!v || v.startsWith('--')) throw new Error(`${a.split('=')[0]} needs a value`)
      return v
    }
    if (a === '--check') args.check = true
    else if (a === '--zip') args.zip = true
    else if (a === '--origin' || a.startsWith('--origin=')) args.origin = value()
    else if (a === '--out' || a.startsWith('--out=')) args.out = value()
    else throw new Error(`Unknown option ${a}. Options: --origin https://host, --out <dir>, --zip, --check`)
  }
  return args
}

async function main(argv) {
  const args = readArgs(argv)
  const origin = args.origin ?? (process.env.PLUGIN_ORIGIN || undefined)
  const outDir = args.out ? path.resolve(args.out) : path.join(REPO_ROOT, 'platform-packages')
  const packages = await generatePlugins({ origin })
  const shown = path.relative(process.cwd(), outDir) || '.'

  if (args.check) {
    const problems = await diffPlugins(packages, outDir)
    if (!problems.length) return console.log(`plugins: ${shown} is up to date`)
    console.error(`plugins: ${shown} differs from what skills/ and profile.json produce:\n${problems.map((p) => `  ${p}`).join('\n')}\nRun \`npm run plugins\` and commit the result.`)
    process.exitCode = 1
    return
  }

  await writePlugins(packages, outDir)
  for (const p of packages) {
    console.log(`plugins: ${path.join(shown, p.dir)}  ${p.files.size} files  ${p.url}`)
    if (args.zip) {
      await writeFile(path.join(outDir, p.zipName), zipFiles(p.files))
      console.log(`plugins: ${path.join(shown, p.zipName)}`)
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`plugins: ${e.message}`)
    process.exitCode = 1
  })
}
