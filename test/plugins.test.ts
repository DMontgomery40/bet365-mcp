// The skills in skills/ and the per-host plugin packages built from them (scripts/build-plugins.mjs).
// Checks the rules every host's validator applies, that the skills only name tools and error codes
// that exist, and that the committed packages are what the generator produces.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ERROR_CODES } from '../src/canonical/errors'
import { ALL_TOOLS } from '../src/platforms/tools'

type Files = Map<string, Buffer>
interface Package { host: 'claude' | 'chatgpt' | 'grok' | 'gemini' | 'gemini-cli'; pkg: string; dir: string; url: string; zipName: string; files: Files }
interface Generator {
  PLUGIN_NAME: string
  parseSkill(text: string, folder?: string): { name: string; description: string; body: string }
  normalizeOrigin(value: string): string
  generatePlugins(options?: { root?: string; origin?: string; hosts?: string[] }): Promise<Package[]>
  diffPlugins(packages: Package[], outDir: string): Promise<string[]>
  zipFiles(files: Files, topFolder?: string): Buffer
}

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = path.join(ROOT, 'scripts/build-plugins.mjs')
// Loaded by path so the type checker does not need a declaration file for the script.
const generatorPath: string = new URL('../scripts/build-plugins.mjs', import.meta.url).href
const gen = (await import(generatorPath)) as Generator

const SKILLS = ['bet365-alerts', 'bet365-betting-review', 'bet365-getting-started', 'bet365-placing-a-bet', 'bet365-sports-questions', 'bet365-team-news']
const CATEGORIES = ['Productivity', 'Creativity', 'Developer Tools', 'Business & Operations', 'Data & Analytics', 'Communication', 'Education & Research', 'Security', 'Finance', 'Healthcare', 'Travel', 'Entertainment', 'Other']
const PLUGIN_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json'
const MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json'
const ANTIGRAVITY_SCHEMA = 'https://antigravity.google/schemas/v1/plugin.json'
/** The only top-level fields the Agent Plugins manifest schema permits. */
const AGENT_PLUGIN_FIELDS = ['$schema', 'name', 'version', 'description', 'author', 'homepage', 'repository', 'license', 'keywords', 'extensions']

const skillText = (name: string) => readFileSync(path.join(ROOT, 'skills', name, 'SKILL.md'), 'utf8')
const rootVersion = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version as string
const profile = (pkg: string) => JSON.parse(readFileSync(path.join(ROOT, 'platform-packages', pkg, 'profile.json'), 'utf8')) as { route: string; proposedCorporateDevOrigin: string }
const committed = (pkg: string, rel: string, subdir = 'plugin') => readFileSync(path.join(ROOT, 'platform-packages', pkg, subdir, rel))
const committedJson = (pkg: string, rel: string, subdir = 'plugin') => JSON.parse(committed(pkg, rel, subdir).toString('utf8'))
const expectedUrl = (pkg: string) => profile(pkg).proposedCorporateDevOrigin + profile(pkg).route

/** The team's status wording, which every manifest description has to keep. */
function assertStatusWording(description: string, where: string) {
  for (const phrase of [/internal prototype/i, /synthetic accounts/i, /not registered with any directory/i]) assert.match(description, phrase, `${where} keeps the status wording`)
}

function assertPluginName(name: string, where: string) {
  assert.equal(name, 'bet365', where)
  assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, `${where}: lowercase letters, digits and single hyphens`)
  assert.ok(name.length <= 64, `${where}: at most 64 characters`)
  assert.doesNotMatch(name, /^(claude|anthropic|antigravity|gemini|cursor)/, `${where}: must not start with a host brand`)
}

function assertSkillsCopied(pkg: string, subdir = 'plugin') {
  const dir = path.join(ROOT, 'platform-packages', pkg, subdir, 'skills')
  assert.deepEqual(readdirSync(dir).sort(), SKILLS, `${pkg}/${subdir} carries every skill and nothing else under skills/`)
  for (const name of SKILLS) assert.equal(committed(pkg, `skills/${name}/SKILL.md`, subdir).toString('utf8'), skillText(name), `${pkg}/${subdir}: ${name} is an exact copy`)
}

test('there are exactly the six skills, one folder each', () => {
  const folders = readdirSync(path.join(ROOT, 'skills'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  assert.deepEqual(folders, SKILLS)
})

for (const name of SKILLS) {
  test(`skill ${name}: frontmatter, limits and the tools it names`, () => {
    const text = skillText(name)
    const lines = text.split('\n')
    assert.equal(lines[0], '---', 'starts with frontmatter')
    const end = lines.indexOf('---', 1)
    assert.ok(end > 1, 'frontmatter is closed')

    // Exactly two keys, each a one-line value.
    const fields = new Map<string, string>()
    for (const line of lines.slice(1, end)) {
      const m = /^([A-Za-z][\w-]*):[ \t]+(\S.*)$/.exec(line)
      assert.ok(m, `frontmatter line is "key: value" on one line: ${line}`)
      fields.set(m[1], m[2])
    }
    assert.deepEqual([...fields.keys()].sort(), ['description', 'name'], 'frontmatter has exactly name and description')

    assert.equal(fields.get('name'), name, 'name equals the folder name')
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'lowercase letters, digits and hyphens')
    assert.ok(name.length <= 64, 'name is at most 64 characters')
    assert.ok(`bet365:${name}`.length <= 64, 'plugin-name:skill-name is at most 64 characters')

    const description = fields.get('description')!
    assert.ok(description.length > 0 && description.length <= 1024, `description is 1 to 1,024 characters (${description.length})`)
    // Unquoted, so it has to read the same in a YAML parser: no ": ", no " #", no leading indicator.
    assert.doesNotMatch(description, /: | #|:$|^[!&*?|>%@`{}[\],#'"-]/, 'description is plain text every YAML parser reads the same way')

    const body = lines.slice(end + 1).join('\n').trim()
    assert.ok(body.length > 0, 'has instructions')
    assert.ok(text.trimEnd().split('\n').length < 500, 'under 500 lines')

    // The generator's own reader agrees.
    assert.deepEqual(gen.parseSkill(text, name), { name, description, body })

    // Hosts prefix tool names differently, so a skill uses the bare name and no host's prefix.
    assert.doesNotMatch(text, /mcp__|plugin[-_:]bet365|bet365:[a-z]+_/, 'no host-specific tool prefix')

    // In a skill, backticked snake_case is a tool name and backticked CAPITALS is an error code.
    const known = new Set<string>(ALL_TOOLS)
    const backticked = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
    for (const tool of backticked.filter((t) => /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(t))) assert.ok(known.has(tool), `\`${tool}\` is not a tool this server has`)
    for (const code of backticked.filter((t) => /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(t))) assert.ok(code in ERROR_CODES, `\`${code}\` is not an error code this server returns`)
  })
}

test('the skill reader refuses what a host would refuse', () => {
  const skill = (frontmatter: string, body = 'Do the thing.') => `---\n${frontmatter}\n---\n\n${body}\n`
  assert.throws(() => gen.parseSkill(skill('name: a-skill\ndescription: Use when asked.\nlicense: MIT'), 'a-skill'), /exactly "name" and "description"/)
  assert.throws(() => gen.parseSkill(skill('name: other\ndescription: Use when asked.'), 'a-skill'), /must equal its folder name/)
  assert.throws(() => gen.parseSkill(skill('name: A_Skill\ndescription: Use when asked.'), 'A_Skill'), /lowercase letters/)
  assert.throws(() => gen.parseSkill(skill(`name: a-skill\ndescription: ${'x'.repeat(1025)}`), 'a-skill'), /1,024 characters/)
  assert.throws(() => gen.parseSkill(skill('name: a-skill\ndescription: Use when: asked.'), 'a-skill'), /must be quoted/)
  assert.throws(() => gen.parseSkill(skill('name: a-skill\ndescription: Use when asked.', ''), 'a-skill'), /no instructions/)
  assert.throws(() => gen.parseSkill(skill('name: a-skill\ndescription: Use when asked.', 'line\n'.repeat(500)), 'a-skill'), /under 500 lines/)
  assert.equal(gen.parseSkill(skill('name: a-skill\ndescription: "Use when: asked."'), 'a-skill').description, 'Use when: asked.')
})

test('Claude package: manifest, connector entry, README, no bin/', () => {
  const pkg = 'mcp-claude'
  const manifest = committedJson(pkg, '.claude-plugin/plugin.json')
  assert.deepEqual(Object.keys(manifest), ['name', 'displayName', 'version', 'description', 'author', 'homepage'])
  assertPluginName(manifest.name, 'Claude plugin name')
  assert.equal(manifest.displayName, 'bet365')
  assert.doesNotMatch(manifest.displayName, /mcp|plugin/i, 'the display name is the name alone')
  assert.equal(manifest.version, rootVersion, 'version comes from the root package.json')
  assertStatusWording(manifest.description, 'Claude description')
  assert.ok(manifest.author.name.length > 0)
  assert.equal(new URL(manifest.homepage).origin, profile(pkg).proposedCorporateDevOrigin)

  // No auth fields: each person signs in through the server's own OAuth flow.
  assert.deepEqual(committedJson(pkg, '.mcp.json'), { mcpServers: { bet365: { type: 'http', url: expectedUrl(pkg) } } })
  assert.match(expectedUrl(pkg), /^https:\/\/[^/]+\/mcp\/claude$/, 'the URL is the origin and route from profile.json')

  const dir = path.join(ROOT, 'platform-packages', pkg, 'plugin')
  assert.deepEqual(readdirSync(dir).sort(), ['.claude-plugin', '.mcp.json', 'README.md', 'skills'], 'nothing else at the top level, and no bin/')
  assert.deepEqual(readdirSync(path.join(dir, '.claude-plugin')), ['plugin.json'], 'only the manifest inside .claude-plugin/')

  // The directory wants at least 40 words, and words inside code blocks do not count.
  const prose = committed(pkg, 'README.md').toString('utf8').replace(/```[\s\S]*?```/g, '')
  assert.ok(prose.split(/\s+/).filter(Boolean).length >= 40, 'README has at least 40 words')
  assertStatusWording(prose, 'Claude plugin README')
  assertSkillsCopied(pkg)
})

test('ChatGPT package: portable manifest within the listing limits, mixed auth', () => {
  const pkg = 'mcp-openai'
  const manifest = committedJson(pkg, 'plugin.json')
  assert.equal(manifest.$schema, PLUGIN_SCHEMA)
  for (const key of Object.keys(manifest)) assert.ok(AGENT_PLUGIN_FIELDS.includes(key), `"${key}" is a field the Agent Plugins schema permits`)
  assert.ok(!('skills' in manifest), 'skills are discovered from skills/, not declared')
  assertPluginName(manifest.name, 'ChatGPT plugin name')
  assert.equal(manifest.version, rootVersion)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/, 'semantic version')
  assert.ok(manifest.description.length <= 1024, 'description fits the stricter of the two documented limits')
  assertStatusWording(manifest.description, 'ChatGPT description')

  assert.deepEqual(Object.keys(manifest.extensions), ['com.openai'])
  const openai = manifest.extensions['com.openai']
  assert.deepEqual(Object.keys(openai).sort(), ['interface', 'onboardingSkill'])
  assert.equal(openai.onboardingSkill, './skills/bet365-getting-started/SKILL.md')
  assert.ok(existsSync(path.join(ROOT, 'platform-packages', pkg, 'plugin', openai.onboardingSkill)), 'the setup skill is in the package')

  const ui = openai.interface
  assert.deepEqual(Object.keys(ui).sort(), ['capabilities', 'category', 'defaultPrompt', 'developerName', 'displayName', 'logo', 'longDescription', 'shortDescription', 'websiteURL'])
  assert.ok(ui.displayName.length > 0 && ui.displayName.length <= 30, 'displayName is at most 30 characters')
  assert.doesNotMatch(ui.displayName, /mcp|plugin/i, 'the display name is the name alone')
  assert.ok(ui.shortDescription.length > 0 && ui.shortDescription.length <= 30, `shortDescription is at most 30 characters (${ui.shortDescription.length})`)
  assert.ok(ui.longDescription.length > 0 && ui.longDescription.length <= 4000, 'longDescription is at most 4,000 characters')
  assertStatusWording(ui.longDescription, 'ChatGPT longDescription')
  assert.ok(ui.developerName.length > 0 && ui.developerName.length <= 80, 'developerName is at most 80 characters')
  assert.ok(CATEGORIES.includes(ui.category), `category "${ui.category}" is one of the dashboard's`)
  assert.ok(Array.isArray(ui.capabilities) && ui.capabilities.length <= 20, 'at most 20 capabilities')
  for (const c of ui.capabilities) assert.ok(typeof c === 'string' && c.length > 0 && c.length <= 120, `capability is at most 120 characters: ${c}`)
  assert.equal(new URL(ui.websiteURL).protocol, 'https:')
  assert.equal(new URL(ui.websiteURL).origin, profile(pkg).proposedCorporateDevOrigin)

  assert.ok(Array.isArray(ui.defaultPrompt) && ui.defaultPrompt.length >= 1 && ui.defaultPrompt.length <= 3, 'at most three starter prompts')
  assert.equal(new Set(ui.defaultPrompt).size, ui.defaultPrompt.length, 'starter prompts are unique')
  for (const p of ui.defaultPrompt) {
    assert.ok(p.length > 0 && p.length <= 128, `starter prompt is at most 128 characters: ${p}`)
    assert.doesNotMatch(p, /@/, 'no @mentions')
    // A neutral question a customer would ask, never an invitation to bet.
    assert.match(p, /\?$/, `starter prompt is a question: ${p}`)
    assert.doesNotMatch(p, /\b(place|put|stake|wager|bet on|back|tip|win|bonus|boost|offer|promo)/i, `starter prompt does not invite a bet: ${p}`)
  }

  // No true values exist yet for these three; the package README lists them as to fill before submission.
  for (const key of ['supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) assert.ok(!(key in ui), `${key} is left out until there is a true value`)

  assert.match(ui.logo, /^\.\/assets\/[\w.-]+\.png$/)
  const logo = committed(pkg, ui.logo)
  assert.deepEqual([...logo.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'the logo is a PNG')
  assert.ok(logo.equals(readFileSync(path.join(ROOT, 'platform-packages', pkg, 'assets', path.basename(ui.logo)))), "the logo is the package's own icon")

  const mcp = committedJson(pkg, 'mcp.json')
  assert.deepEqual(Object.keys(mcp), ['$schema', 'mcpServers'])
  assert.equal(mcp.$schema, MCP_SCHEMA)
  assert.deepEqual(mcp.mcpServers, { bet365: { type: 'streamable-http', url: expectedUrl(pkg), extensions: { 'com.openai': { auth: { type: 'mixed' } } } } })
  assert.match(expectedUrl(pkg), /^https:\/\/[^/]+\/mcp\/chatgpt$/, 'the URL is the origin and route from profile.json')

  assert.deepEqual(readdirSync(path.join(ROOT, 'platform-packages', pkg, 'plugin')).sort(), ['assets', 'mcp.json', 'plugin.json', 'skills'])
  assertSkillsCopied(pkg)
})

test('Grok package: the portable layout with nothing host-specific', () => {
  const pkg = 'mcp-grok'
  const manifest = committedJson(pkg, 'plugin.json')
  assert.deepEqual(Object.keys(manifest), ['$schema', 'name', 'version', 'description'])
  assert.equal(manifest.$schema, PLUGIN_SCHEMA)
  assertPluginName(manifest.name, 'Grok plugin name')
  assert.equal(manifest.version, rootVersion)
  assert.ok(manifest.description.length <= 1024)
  assertStatusWording(manifest.description, 'Grok description')

  // An unknown field makes a server entry invalid under the Agent Plugins schema: type and url only.
  const mcp = committedJson(pkg, 'mcp.json')
  assert.deepEqual(Object.keys(mcp), ['$schema', 'mcpServers'])
  assert.equal(mcp.$schema, MCP_SCHEMA)
  assert.deepEqual(mcp.mcpServers, { bet365: { type: 'streamable-http', url: expectedUrl(pkg) } })
  assert.match(expectedUrl(pkg), /^https:\/\/[^/]+\/mcp\/grok$/, 'the URL is the origin and route from profile.json')
  assert.doesNotMatch(committed(pkg, 'plugin.json').toString('utf8') + committed(pkg, 'mcp.json').toString('utf8'), /com\.openai/)

  assert.deepEqual(readdirSync(path.join(ROOT, 'platform-packages', pkg, 'plugin')).sort(), ['mcp.json', 'plugin.json', 'skills'])
  assertSkillsCopied(pkg)
})

test('Gemini Antigravity package: manifest, mcp_config.json with eager core sports tools, logo, README, no multi-tool files', () => {
  const pkg = 'mcp-gemini'
  const manifest = committedJson(pkg, 'plugin.json')
  assert.equal(manifest.$schema, ANTIGRAVITY_SCHEMA)
  assert.deepEqual(Object.keys(manifest), ['$schema', 'name', 'displayName', 'version', 'description', 'logo', 'suggestedPrompts', 'author', 'homepage', 'keywords'])
  assertPluginName(manifest.name, 'Antigravity plugin name')
  assert.equal(manifest.displayName, 'bet365')
  assert.doesNotMatch(manifest.displayName, /mcp|plugin|antigravity|gemini|claude|cursor/i, 'Antigravity displayName omits suffixes and host names')
  assert.equal(manifest.version, rootVersion)
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  assertStatusWording(manifest.description, 'Antigravity description')
  assert.equal(manifest.author.name, 'bet365')
  assert.equal(new URL(manifest.homepage).origin, profile(pkg).proposedCorporateDevOrigin)

  assert.ok(Array.isArray(manifest.suggestedPrompts) && manifest.suggestedPrompts.length >= 1 && manifest.suggestedPrompts.length <= 3, 'at most three starter prompts')
  assert.equal(new Set(manifest.suggestedPrompts).size, manifest.suggestedPrompts.length)
  for (const p of manifest.suggestedPrompts) {
    assert.match(p, /\?$/)
    assert.doesNotMatch(p, /\b(place|put|stake|wager|bet on|back|tip|win|bonus|boost|offer|promo)/i)
  }

  assert.match(manifest.logo, /^assets\/[\w.-]+\.png$/)
  const logo = committed(pkg, manifest.logo)
  assert.deepEqual([...logo.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'the logo is a PNG')
  assert.ok(logo.equals(readFileSync(path.join(ROOT, 'platform-packages', pkg, 'assets', path.basename(manifest.logo)))))

  const mcp = committedJson(pkg, 'mcp_config.json')
  assert.deepEqual(Object.keys(mcp), ['mcpServers'])
  assert.equal(mcp.mcpServers.bet365.url, expectedUrl(pkg))
  assert.match(expectedUrl(pkg), /^https:\/\/[^/]+\/mcp\/gemini$/)
  assert.equal(mcp.mcpServers.bet365.httpUrl, undefined, 'Antigravity rejects httpUrl')
  assert.deepEqual(Object.keys(mcp.mcpServers.bet365.tools).sort(), ['get_event_markets', 'get_live_scores', 'get_player_props', 'search_events', 'sports_lookup'])
  for (const tool of Object.keys(mcp.mcpServers.bet365.tools)) assert.deepEqual(mcp.mcpServers.bet365.tools[tool], { eager: true }, tool)

  // Clean of .mcp.json, mcp.json and gemini-extension.json so `agy plugin validate --strict` emits no multi-tool warnings.
  assert.deepEqual(readdirSync(path.join(ROOT, 'platform-packages', pkg, 'plugin')).sort(), ['README.md', 'assets', 'mcp_config.json', 'plugin.json', 'skills'])
  const prose = committed(pkg, 'README.md').toString('utf8').replace(/```[\s\S]*?```/g, '')
  assert.ok(prose.split(/\s+/).filter(Boolean).length >= 40)
  assertStatusWording(prose, 'Antigravity plugin README')
  assertSkillsCopied(pkg, 'plugin')
})

const hasGeminiCli = spawnSync('gemini', ['--version'], { stdio: 'ignore', timeout: 5000 }).status === 0

test('Gemini CLI extension: gemini-extension.json with Streamable HTTP url, oauth enabled, and all six skills', () => {
  const pkg = 'mcp-gemini'
  const manifest = committedJson(pkg, 'gemini-extension.json', 'extension')
  assert.deepEqual(Object.keys(manifest), ['name', 'version', 'description', 'mcpServers'])
  assertPluginName(manifest.name, 'Gemini CLI extension name')
  assert.equal(manifest.version, rootVersion)
  assertStatusWording(manifest.description, 'Gemini CLI extension description')
  assert.deepEqual(manifest.mcpServers, { bet365: { url: expectedUrl(pkg), type: 'http', oauth: { enabled: true } } })
  assert.deepEqual(readdirSync(path.join(ROOT, 'platform-packages', pkg, 'extension')).sort(), ['gemini-extension.json', 'skills'])
  assertSkillsCopied(pkg, 'extension')
})

test('Gemini CLI validates the committed extension', { skip: hasGeminiCli ? false : 'gemini CLI is not on PATH' }, () => {
  const check = spawnSync('gemini', ['extensions', 'validate', path.join(ROOT, 'platform-packages/mcp-gemini/extension')], { cwd: ROOT, encoding: 'utf8', timeout: 15_000 })
  assert.equal(check.status, 0, check.stderr || check.stdout)
})

test('the committed packages are exactly what the generator produces', async () => {
  const packages = await gen.generatePlugins()
  assert.deepEqual(packages.map((p) => `${p.host}:${p.dir}`), ['claude:mcp-claude/plugin', 'chatgpt:mcp-openai/plugin', 'grok:mcp-grok/plugin', 'gemini:mcp-gemini/plugin', 'gemini-cli:mcp-gemini/extension'])
  const problems = await gen.diffPlugins(packages, path.join(ROOT, 'platform-packages'))
  assert.deepEqual(problems, [], `The plugin packages are out of date. Run \`npm run plugins\` and commit the result.\n${problems.join('\n')}`)
})

test('each package README, written by hand, describes the package as it is built', async () => {
  // platform-packages/<pkg>/README.md is not generated (only plugin/ and extension/ are), so it can drift
  // from what the generator writes. It says how many skills there are, and ChatGPT/Gemini quote the starter prompts.
  const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  for (const p of await gen.generatePlugins()) {
    const readme = readFileSync(path.join(ROOT, 'platform-packages', p.pkg, 'README.md'), 'utf8')
    const built = [...p.files.keys()].filter((k) => /^skills\/[^/]+\/SKILL\.md$/.test(k)).length
    const said = new Set([...readme.matchAll(/\b([a-z]+) skills\b/g)].map((m) => m[1]).filter((w) => words.includes(w)))
    assert.deepEqual([...said], [words[built]], `${p.pkg}/README.md says the package has ${words[built]} skills, and no other number`)
    if (p.host === 'chatgpt') {
      const prompts: string[] = JSON.parse(p.files.get('plugin.json')!.toString('utf8')).extensions['com.openai'].interface.defaultPrompt
      assert.match(readme, new RegExp(`\\b${words[prompts.length]} starter prompts\\b`), `${p.pkg}/README.md counts the starter prompts`)
      for (const prompt of prompts) assert.ok(readme.includes(`"${prompt}"`), `${p.pkg}/README.md quotes the starter prompt "${prompt}"`)
    } else if (p.host === 'gemini') {
      const prompts: string[] = JSON.parse(p.files.get('plugin.json')!.toString('utf8')).suggestedPrompts
      assert.match(readme, new RegExp(`\\b${words[prompts.length]} starter prompts\\b`), `${p.pkg}/README.md counts the starter prompts`)
      for (const prompt of prompts) assert.ok(readme.includes(`"${prompt}"`), `${p.pkg}/README.md quotes the starter prompt "${prompt}"`)
    }
  }
})

test('an origin given to the generator replaces the one in profile.json', async () => {
  const packages = await gen.generatePlugins({ origin: 'https://plugins.example.test/' })
  assert.deepEqual(packages.map((p) => p.url), [
    'https://plugins.example.test/mcp/claude',
    'https://plugins.example.test/mcp/chatgpt',
    'https://plugins.example.test/mcp/grok',
    'https://plugins.example.test/mcp/gemini',
    'https://plugins.example.test/mcp/gemini',
  ])
  const mcpFile = (host: Package['host']) => (host === 'claude' ? '.mcp.json' : host === 'gemini' ? 'mcp_config.json' : host === 'gemini-cli' ? 'gemini-extension.json' : 'mcp.json')
  for (const p of packages) assert.match(p.files.get(mcpFile(p.host))!.toString('utf8'), /"(?:url|httpUrl)": "https:\/\/plugins\.example\.test\/mcp\//)
  assert.equal(gen.normalizeOrigin('http://localhost:3365'), 'http://localhost:3365', 'plain http for a local server')
  assert.throws(() => gen.normalizeOrigin('http://plugins.example.test'), /https/)
  assert.throws(() => gen.normalizeOrigin('https://plugins.example.test/mcp'), /scheme and host only/)
  assert.throws(() => gen.normalizeOrigin('plugins.example.test'), /not an origin/)
})

/** Where the central directory of a zip says its entries are: [count, names]. Read without unzip. */
function zipEntries(zip: Buffer): string[] {
  const end = zip.length - 22
  assert.equal(zip.readUInt32LE(end), 0x06054b50, 'ends with the end-of-central-directory record')
  const names: string[] = []
  let at = zip.readUInt32LE(end + 16)
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50, 'central directory entry')
    const nameLength = zip.readUInt16LE(at + 28)
    names.push(zip.subarray(at + 46, at + 46 + nameLength).toString('utf8'))
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return names
}

test('the zip writer puts the plugin folder as the single top-level entry', async () => {
  for (const p of await gen.generatePlugins()) {
    const zip = gen.zipFiles(p.files)
    assert.deepEqual(zipEntries(zip), [...p.files.keys()].map((rel) => `bet365/${rel}`), `${p.zipName} lists every file under bet365/`)
    assert.ok(zip.equals(gen.zipFiles(p.files)), 'the same files give the same bytes')
  }
})

const hasUnzip = spawnSync('unzip', ['-v'], { stdio: 'ignore' }).status === 0

test('unzip can list and verify the archives the command line writes', { skip: hasUnzip ? false : 'unzip is not on PATH' }, () => {
  const out = mkdtempSync(path.join(tmpdir(), 'bet365-plugins-'))
  // The same variable the script reads: set here to show that --origin wins over it.
  const env = { ...process.env, PLUGIN_ORIGIN: 'https://from-env.example.test' }
  const run = (...args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, env, encoding: 'utf8' })
  try {
    const built = run('--out', out, '--origin', 'https://plugins.example.test', '--zip')
    assert.equal(built.status, 0, built.stderr)
    for (const [host, dir, manifest] of [
      ['claude', 'mcp-claude/plugin', '.claude-plugin/plugin.json'],
      ['chatgpt', 'mcp-openai/plugin', 'plugin.json'],
      ['grok', 'mcp-grok/plugin', 'plugin.json'],
      ['gemini', 'mcp-gemini/plugin', 'plugin.json'],
      ['gemini-cli', 'mcp-gemini/extension', 'gemini-extension.json'],
    ]) {
      const zip = path.join(out, `bet365-${host}.zip`)
      const listing = spawnSync('unzip', ['-l', zip], { encoding: 'utf8' })
      assert.equal(listing.status, 0, listing.stderr)
      const names = listing.stdout.split('\n').map((line) => /^\s*\d+\s+\S+\s+\S+\s+(.+)$/.exec(line)?.[1]).filter((n): n is string => !!n)
      assert.ok(names.includes(`bet365/${manifest}`), `${host}: the manifest is at the plugin root`)
      assert.ok(names.includes('bet365/skills/bet365-placing-a-bet/SKILL.md'))
      assert.ok(names.every((n) => n.startsWith('bet365/')), `${host}: one top-level folder`)
      assert.equal(names.length, readdirSync(path.join(out, dir), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length, `${host}: every file is in the archive`)
      assert.equal(spawnSync('unzip', ['-tq', zip], { encoding: 'utf8' }).status, 0, `${host}: every entry passes unzip's CRC test`)
    }
    assert.match(readFileSync(path.join(out, 'mcp-grok/plugin/mcp.json'), 'utf8'), /https:\/\/plugins\.example\.test\/mcp\/grok/, '--origin wins over PLUGIN_ORIGIN')

    // --check writes nothing, passes on a fresh build, and fails once a file has been changed or added.
    assert.equal(run('--check', '--out', out, '--origin', 'https://plugins.example.test').status, 0)
    const fromEnv = run('--check', '--out', out)
    assert.equal(fromEnv.status, 1, 'PLUGIN_ORIGIN is used when --origin is not given, so this build no longer matches')
    assert.match(fromEnv.stderr, /npm run plugins/)
    writeFileSync(path.join(out, 'mcp-claude/plugin/skills/bet365-alerts/SKILL.md'), 'edited by hand\n')
    writeFileSync(path.join(out, 'mcp-claude/plugin/extra.txt'), 'stray\n')
    const drift = run('--check', '--out', out, '--origin', 'https://plugins.example.test')
    assert.equal(drift.status, 1)
    assert.match(drift.stderr, /skills\/bet365-alerts\/SKILL\.md: out of date/)
    assert.match(drift.stderr, /extra\.txt: not produced by the generator/)
    assert.equal(readFileSync(path.join(out, 'mcp-claude/plugin/extra.txt'), 'utf8'), 'stray\n', '--check changed nothing')
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})
