# Plugin and skill package formats for Claude, ChatGPT and Grok

Research for the bet365 MCP server, read from each vendor's own documentation on **2026-11-21**. It is what `scripts/build-plugins.mjs` and `docs/plugins.md` are built on. All three hosts' formats are documented well enough to write the files, with one gap: consumer Grok has no published on-disk skill format. Nothing was run or installed; this is from reading the docs only.

## Where the live docs differ from the 2026-11-20 notes in this folder

The older notes are `anthropic.md`, `openai.md` and `xai.md`. Where they and this page disagree, this page is the later reading.

1. **Consumer Grok does have Skills.** They launched 2026-05-18 on grok.com, iOS and Android. Custom instructions, Project instructions and Automations also exist.
2. **Grok does show connector apps.** The 2026-10-03 release note is real but is a placement change, not the launch; exact text is in 3c. Grok Bot's changelog names "MCP App" cards outright, which contradicts the xai.md line that no Grok surface documents MCP Apps.
3. **ChatGPT's portable `mcp.json` is not Claude's `.mcp.json`.** It requires `$schema` and `"type": "streamable-http"`; `"type": "http"` is not a valid value there. OpenAI: "Don't just rename `.mcp.json`: the portable MCP format also declares a transport `type` for each server."
4. **OpenAI's auth block conflicts with the Agent Plugins spec.** OpenAI puts `extensions["com.openai"].auth` inside each server entry. The spec says "An unknown field ... makes that server entry invalid" and "Agent Plugins v1 defines no OAuth configuration". So ship a separate `mcp.json` per host.
5. **"First 512 characters" is advice, not a stated cut-off** (quote in 2f).
6. **Claude standalone skills live at Customize > Skills.** Settings > Capabilities is only where code execution is switched on.
7. **Claude `plugin.json`:** "`name` is the only required key."
8. **OpenAI docs disagree on `description` length:** "at most 4000 characters" (submission) versus "1,024 characters or fewer" (submission-errors).
9. **"Developer mode" appears nowhere in the current OpenAI plugin docs.** The route is "Add custom MCP server".

## 1. Claude

```text
expense-reports/
├── .claude-plugin/plugin.json
├── skills/file-expense/SKILL.md      (+ references/ assets/ scripts/)
├── commands/summarize.md
├── .mcp.json
├── README.md                         (directory only: at least 40 words)
└── LICENSE                           (or "license" in plugin.json)
```

**a. plugin.json** (https://claude.com/docs/plugins/build.md, https://code.claude.com/docs/en/plugins/manifest-reference.md)

```json
{
  "name": "expense-reports",
  "displayName": "Expense Reports",
  "version": "1.0.0",
  "description": "File, track, and approve expense reports from a conversation, using your finance system's connector and your company's approval rules.",
  "author": { "name": "Example Corp", "url": "https://example.com" },
  "license": "MIT"
}
```

- **Metadata fields:** `$schema`, `name`, `displayName`, `version`, `description`, `author` (`name` required, `email`, `url`), `homepage`, `repository`, `license`, `keywords`, `metadata`.
- **Directory listing fields:** `icon`, `documentationUrl`, `supportUrl`, `privacyPolicyUrl`, `termsOfServiceUrl`.
- **Behaviour fields:** `defaultEnabled`, `engines`, `dependencies`, `network`, `userConfig`, `types`, `channels`.
- **Component fields:** `skills`, `commands`, `agents`, `hooks`, `mcpServers`, `lspServers`, `outputStyles`, `workflows`, `experimental.{themes,monitors,evals}`.
- **Name rule (Claude Code):** "non-empty, with no spaces, `@`, `:`, path separators, control characters ...; use kebab-case".
- **Name rule (directory):** "lowercase letters, digits, and hyphens, up to 64 characters, that starts and ends with a letter or digit".
- **Reserved names:** prefixes `claude-`, `anthropic-`, `anthropics-`, `cc-plugin-` are errors. The directory also blocks `claude`, `anthropic`, `official`, `plugin`, `mcp`, `test` as the whole name.
- **`bin/`:** a top-level `bin/` "stops claude.ai and Cowork from installing the plugin at all".

**b. SKILL.md** (https://claude.com/docs/skills/how-to.md, https://code.claude.com/docs/en/skills.md)

- **Required:** `name` ("Lowercase letters, numbers, and hyphens only, up to 64 characters. Must match the skill's directory name") and `description` ("Up to 1,024 characters").
- **Other spec fields:** `license`, `compatibility` (up to 500 characters), `metadata`, `allowed-tools`.
- **Claude Code only:** `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`, `shell`.
- **Non-spec keys:** a standalone claude.ai upload fails hard on them ("Unexpected key(s) in SKILL.md frontmatter"). Whether a plugin uploaded to claude.ai does the same is not documented.
- **Limits:** "Keep your main `SKILL.md` under 500 lines." In Claude Code, `description` plus `when_to_use` is "truncated at 1,536 characters in the skill listing".
- **Loading:** "Claude decides when to load the skill from its `description`, so write the description as the situations a user would be in."
- **Description guidance:** "say when the skill applies and include the words a request for that task would use. The description is the only part Claude reads before deciding to load the skill".

**c. `.mcp.json`**

```json
{ "mcpServers": { "expenses": { "type": "http", "url": "https://mcp.example.com/mcp" } } }
```

- **OAuth:** no field is needed: "each user adds or connects it and signs in through your server's OAuth flow."
- **Directory rule:** `type` must be `http`, `sse` or `ws`, with an absolute `https://` URL.
- **Optional `oauth` object:** `clientId`, `callbackPort`, `authServerMetadataUrl`, `scopes` are documented for Claude Code only (https://code.claude.com/docs/en/mcp.md). Whether claude.ai honours them is not documented.
- **Tool naming in skills,** three documented conventions:
  - The plugin docs use prose plus the bare name: "Call the expenses connector's `create_report` tool".
  - Claude Code's callable name is `mcp__plugin_<plugin-name>_<server-name>__<tool-name>`: "Use this full name when referencing the tool in permission rules, a skill's `allowed-tools` list".
  - The API best-practices page says `ServerName:tool_name` (https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices.md).
  - A prefix rule for claude.ai chat is not documented.

**d. Surfaces and private install** (https://claude.com/docs/plugins/platform-support.md)

- **Skills:** load in Chat ("claude.ai on the web, in the Claude desktop app, and in the mobile apps"), Cowork and Claude Code.
- **Commands:** load as skills in chat.
- **Agents and hooks:** ignored in chat.
- **Remote server:** "Listed on the plugin's **Connectors** tab; works once you add or connect it there".

Routes for a plugin not in the directory:
- **Upload:** Customize > Plugins > Add > Upload plugin, as a `.zip` or `.plugin`. "The archive can hold the folder as its single top-level entry or the folder's contents directly." Limits are 5,000 files and 200 MB.
- **Marketplace:** Add > Add marketplace with a Git repo URL (GitHub or GitHub Enterprise; public GitLab or Bitbucket), up to 25.
- **Organization:** Organization settings > Plugins & skills > Add (Upload a plugin, Sync from GitHub/GitLab), then set Not available / Available to install / Installed by default / Required (https://claude.com/docs/plugins/admin.md).
- **Claude Code:** `claude --plugin-dir ./x`.

Marketplace file at `.claude-plugin/marketplace.json`; `name`, `owner` and `plugins` are required, and each entry needs `name` and `source` (https://code.claude.com/docs/en/plugins/create-marketplace.md):

```json
{
  "name": "my-marketplace",
  "description": "Plugins for my team",
  "owner": { "name": "Your Name" },
  "plugins": [
    { "name": "my-first-plugin", "source": "./plugins/my-first-plugin", "description": "A greeting plugin to learn the basics" }
  ]
}
```

**e. Standalone skill**

- **Path:** Customize > Skills > "+" > "+ Create skill" > "Upload a skill".
- **Layout:** `my-skill.zip` containing `my-skill/SKILL.md`; "a `SKILL.md` sitting at the root of the ZIP isn't recognized".
- **Size limit:** claude.ai gives no number (support lists "ZIP file exceeds size limits"). The Skills API limit is 30 MB uncompressed.
- **Prerequisite:** "Code execution and file creation" must be on.
- **Plans:** the docs say Pro and above; the support article also lists Free.

## 2. ChatGPT

Sources: https://developers.openai.com/plugins/build/plugins.md, https://developers.openai.com/plugins/deploy/submission.md, https://developers.openai.com/plugins/deploy/submission-errors.md

**a. Layouts**

```text
Agent Plugins (preferred)            Codex compatibility
my-plugin/                           my-plugin/
├── plugin.json                      ├── .codex-plugin/plugin.json
├── mcp.json                         ├── .mcp.json
├── skills/<name>/SKILL.md           ├── skills/<name>/SKILL.md
└── assets/                          └── assets/   (.app.json and hooks/ are refused by the directory)
```

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "my-plugin",
  "version": "0.1.0",
  "description": "Reusable skills and MCP servers",
  "extensions": { "com.openai": {
    "onboardingSkill": "./skills/setup/SKILL.md",
    "interface": { "displayName": "My Plugin", "shortDescription": "Reusable skills and MCP servers",
      "longDescription": "Distribute skills and MCP servers together.", "developerName": "Your team",
      "category": "Productivity", "capabilities": ["Read", "Write"],
      "websiteURL": "https://example.com", "privacyPolicyURL": "https://example.com/privacy",
      "termsOfServiceURL": "https://example.com/terms",
      "defaultPrompt": ["Use My Plugin to summarize new CRM notes."],
      "brandColor": "#10A37F", "composerIcon": "./assets/icon.png", "logo": "./assets/logo.png" } } }
}
```

(Trimmed from the docs example, which also has `apps` and `hooks`; those two are refused in a directory ZIP. The untrimmed docs example is in the appendix.)

- **Root fields:** `$schema` (required for portable), `name` (required, 64 characters max, lowercase letters, numbers, single hyphens), `version`, `description`, `author{name,email,url}`, `homepage`, `repository`, `license`, `keywords`, `extensions`.
- **Codex format additionally requires:** `version`, `description`, `author.name`, `interface`, plus `"skills": "./skills/"` and `"mcpServers": "./.mcp.json"`.
- **Skills declaration (portable):** none: "Portable packages discover skills from the root `skills/` directory, so the manifest doesn't need a `skills` field."
- **Listing limits:** the table in `openai.md` is confirmed, including `defaultPrompt` "Up to three starter prompts, at most 128 characters each".
- **ZIP limits:** one plugin root, at the archive root or in one top-level directory; 100 MB compressed; 512 MiB extracted; 5,000 entries.
- **Other accepted manifests:** `.agent-plugin/plugin.json` and `.claude-plugin/plugin.json`, which the portal converts.

**b. SKILL.md**

- **Required:** `name` and `description`; "`description` must be 1,024 characters or fewer".
- **Other rules:** "The combined plugin and skill name (`plugin-name:skill-name`) must be 64 characters or fewer"; the body must be non-empty; each skill is an immediate child of `skills/`.
- **Other frontmatter keys:** not documented.
- **Optional `skills/<skill>/agents/openai.yaml`:**
  - `interface.display_name` and `interface.short_description` (required if the file exists), `icon_small`, `icon_large`, `brand_color`, `default_prompt`.
  - `policy.products` (`CHAT`, `CODEX`) and `policy.allow_implicit_invocation`.
  - `dependencies.tools`.
- **Activation:** "The model first sees skill metadata, including the name and description. It loads the complete instructions when the user's request matches the skill or the user invokes it directly."
- **Onboarding skill:** declared as `extensions.com.openai.onboardingSkill`, a path to a packaged `SKILL.md`. "When users run setup after installation, it invokes the skill in a new conversation, or in the existing conversation if they installed the plugin there."

**c. `mcp.json`, mixed auth.** The docs give no complete `mixed` example. This is their OAuth example with the documented substitution ("Use `type: "oauth"`, or `type: "mixed"` for both unauthenticated and OAuth access"):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "docs": {
      "type": "streamable-http",
      "url": "https://example.com/mcp",
      "extensions": { "com.openai": { "auth": { "type": "mixed", "client": { "mode": "cimd" } } } }
    }
  }
}
```

- **`client`:** optional; `mode` is `provided` (needs `clientId`), `dcr` or `cimd`.
- **Overrides:** `authorizationUrl`, `tokenUrl`, `registrationUrl`, `resource`, `baseScopes`, `defaultScopes`.
- **`clientSecret`:** rejected.
- **Server `headers`:** "public submission rejects nonempty server headers."
- **Per tool:** "the initialize and list tools APIs use no auth, and tools use OAuth or no auth based on the security schemes set on their tool metadata" (https://developers.openai.com/api/docs/guides/custom-mcp-server.md).

**d. Private loading**

1. **Connector only:** chatgpt.com/plugins > plus > Add custom MCP server > Create as a plugin. It appears under Personal.
2. **Full plugin with skills:** a local marketplace at `~/.agents/plugins/marketplace.json` or `$REPO_ROOT/.agents/plugins/marketplace.json`, installed from the ChatGPT desktop app's Plugins Directory. The legacy `.claude-plugin/marketplace.json` is also read.
3. **Codex CLI:** `codex plugin marketplace add owner/repo`.
4. **Workspace:** Admin console > Plugins > Add > Upload plugin (ZIP), or Personal > Publish. Both need admin or upload permission.

**e. Voice** (https://help.openai.com/en/articles/20001274-chatgpt-voice)

- **Plugins:** "Live can also use the plugins and connected apps available to your account."
- **Widgets:** Live can "show visual results through supported widgets".
- **Approvals:** "Use the on-screen controls to approve or decline; spoken approval is not supported."
- **Skills in voice:** not documented.

**f. Server `instructions`** (https://developers.openai.com/plugins/build/mcp-server.md): "Keep the most important details in the first 512 characters. Do not repeat every tool description or try to change the model's personality."

## 3. Grok

**a. Consumer grok.com and mobile.** docs.x.ai/grok/* covers connectors only. The rest comes from xAI news posts and https://grok.com/release-notes.

| Mechanism | What xAI says | Source |
|---|---|---|
| Skills | "Describe it in conversation, upload a file, or write one from scratch." "Skills now work inside Projects" (2026-05-16). | https://x.ai/news/grok-skills |
| Automations | "add connectors and skills"; "type @ to mention a connector, and Grok uses it on every run" | https://x.ai/news/grok-automations |
| Project instructions | "New project config tab for instructions and automations" (2026-08-01) | release notes |
| Custom instructions | "If a custom instructions save is rejected, you now see why" (2026-09-26, Settings) | release notes |

- **Upload format, limits, frontmatter:** not documented. Third-party reports say `.zip`, `.skill` and `.md` (testingcatalog.com, beginnersinai.org); treat that as unverified.
- **Attaching a skill or instructions to a specific custom connector:** not documented.

**b. Grok Bot**

- **docs.x.ai:** does not state a file format. It ties Grok Bot to a Cursor account and to cursor.com/dashboard/plugins.
- **agent-plugins.org:** lists Grok Bot as a client for Agent Skills and MCP (stdio, Streamable HTTP, legacy SSE).
- **Skill frontmatter (Cursor):** `name`, `description`.
- **Tool prefix (Cursor):** "Plugin MCP servers appear with a `plugin-` prefix followed by the plugin and server names."
- **Rules, commands, hooks in Grok Bot:** whether Grok Bot loads these Cursor-only parts is not documented.
- **Grok Build (the CLI):** "automatically reads Claude Code marketplaces, plugins, skills, MCPs", so the Claude package works there unchanged.

Cursor's reference (https://cursor.com/docs/reference/plugins.md) gives the two accepted layouts:

```text
Agent Plugin: plugin.json, skills/<name>/SKILL.md, mcp.json
Cursor Plugin: .cursor-plugin/plugin.json (only "name" required), rules/*.mdc, skills/, agents/, commands/, hooks/hooks.json, mcp.json, assets/
```

```json
{ "name": "enterprise-plugin", "version": "1.2.0",
  "description": "Enterprise development tools with security scanning and compliance checks",
  "author": { "name": "ACME DevTools", "email": "devtools@acme.com" },
  "keywords": ["enterprise", "security", "compliance"], "logo": "assets/logo.svg" }
```

**c. Apps and approvals**

- **grok.com, 2026-10-03:** "Connector apps now appear right where Grok places them in its answer, instead of above it." Also: "Interactive app cards in shared chats are view-only and can't use your connectors."
- **grok.com, 2026-09-26:** "Fixed connector apps crashing when you tap Edit, and fullscreen apps opening behind other content."
- **Wording:** these notes never say "MCP Apps" or `ui://`. The page's latest entry is still 2026-10-03.
- **Grok Bot** (https://x.ai/changelog/bot):
  - 2026-10-11: "Connectors that come with an app, such as Figma, Notion, and Canva, can show it as an interactive card in the chat."
  - 2026-11-05: "Apps that a connector returns inside its answer show as interactive cards in the chat."
  - 2026-11-18: "Connector pages let you set each tool to Always allow, Auto-review, Needs approval, or Blocked."
- **Approvals:** the 10-03 line "Approval requests now offer Always allow, Allow once, or Deny" sits under the Grok Bot heading. An approval step for write tools on plain grok.com connectors is not documented. The only hint is "Improved the tool permission buttons" (2026-05-16).

**d. Search alongside a connector**

- **grok.com:** not documented.
- **API:** combining "server-side tools (web search, X search, collections, MCP)" is documented.
- **Grok Bot:** "Bots can search and read what's public on X without you connecting an X account."

## URLs opened

**Loaded**
- claude.com/docs:
  - llms.txt
  - plugins/: build.md, platform-support.md, overview.md, admin.md, pre-submission-checklist.md
  - skills/: how-to.md, overview.md
  - connectors/building/what-to-build.md
  - headings or grep only: plugins/share.md, plugins/org-sync.md, plugins/quickstart.md
- code.claude.com/docs:
  - llms.txt
  - en/plugins/: manifest-reference.md, marketplace-reference.md, create-marketplace.md, components.md
  - en/skills.md, en/mcp.md
- platform.claude.com/docs/en:
  - agents-and-tools/agent-skills/best-practices.md
  - agents-and-tools/agent-skills/overview.md
  - build-with-claude/skills-guide.md
- support.claude.com/en/articles: 12512198, 12512180
- agentskills.io/specification.md
- developers.openai.com:
  - llms.txt, plugins/llms.txt, plugins/llms-full.txt
  - plugins/build/: plugins.md, skills.md, mcp-server.md
  - plugins/concepts/: skills.md, plugins.md
  - plugins/deploy/: submission.md, submission-errors.md, connect-chatgpt.md
  - plugins/guides/submit-claude-plugin.md, plugins/quickstart.md
  - api/docs/guides/custom-mcp-server.md
  - grep only: plugins/deploy/app-review.md, plugins/guides/optimize-metadata.md
- help.openai.com/en/articles: 20001274, 20001256
- agent-plugins.org:
  - llms.txt, compatible-clients
  - schemas/1.0.0/plugin.schema.json, schemas/1.0.0/mcp.schema.json
- cursor.com:
  - llms.txt
  - docs/plugins.md, docs/reference/plugins.md, docs/mcp.md
- docs.x.ai:
  - llms.txt, llms-full.txt
  - grok/: overview.md, faq.md, connectors.md, connector-management.md, connectors/custom-mcp-tunneling.md
  - grok-bot/: skills-routines-and-automations.md, computer-and-apps.md, approvals-security-and-privacy.md
  - build/features/skills-plugins-marketplaces.md
  - developers/release-notes.md
- x.ai:
  - bot/marketplace/submit-a-plugin, changelog/bot, grok, sitemap.xml
  - news/: grok-skills, grok-connectors, grok-automations, workflows, grok-plugin-marketplace
- grok.com: release-notes (content sits in the page payload; I decoded it), sitemap.xml
- modelcontextprotocol.io/extensions: apps/overview.md, client-matrix.md
- Third-party: testingcatalog.com, beginnersinai.org

**Loaded but not read**
- help.openai.com/en/articles/6825453
- x.ai/changelog/build, x.ai/api/changelog
- developers.openai.com/plugins/reference.md, developers.openai.com/codex/llms.txt
- docs.x.ai/grok-bot/how-grok-bot-works.md

**Failed**
- cursor.com/docs/plugins/building.md (404)
- grok.com/help and grok.com/help/grok-bot/connect-plugins (redirect to the app shell, no content)
- grok.com/llms.txt (404)
- x.ai/changelog/grok and x.ai/changelog/api (404)
- help.x.ai (no response)
- agent-plugins.org/clients (404)

The decoded Grok release notes are saved next to this file as `grok-release-notes.json` (a list of `[date, markdown]` pairs; one entry, 2026-06-06, did not resolve and holds only a placeholder reference).

---

# Appendix: exact doc quotes trimmed from the report for length

Everything below is copied from the pages listed above. Nothing here is new analysis. Quotes taken from HTML pages (help.openai.com, x.ai, grok.com) lost their bold/italic formatting when the tags were stripped; the words are unchanged.

## A. Claude

### A1. Plugin folder and manifest (https://claude.com/docs/plugins/build.md)

- "A plugin folder has a manifest at `.claude-plugin/plugin.json` and any combination of component directories beside it."
- "Put only the manifest inside `.claude-plugin/`. Everything else goes at the plugin's top level."
- "The manifest identifies the plugin to every app and to Anthropic's directory. Without any `plugin.json`, the directory accepts only a folder whose `skills/` directory holds at least one `<name>/SKILL.md`, and lists that plugin for Claude Code only, not for claude.ai or Cowork."
- "Its `name` is the plugin's permanent identity: people install and refer to the plugin by this value, so make it specific to your product and never change it after release. Change `displayName` when you want a different label."
- "**`name`**: the plugin's permanent identity. People install and refer to it by this value, so use lowercase words joined by hyphens, make it specific to your product, and never change it after release."
- "**`version`**: the release number people see for the plugin. Raise it on every release"
- "**`description`**: what people read in the directory and in **Customize > Plugins** before installing"
- "**`license`**: give it here or as a `LICENSE` file. The directory requires one or the other, and a README of at least 40 words"
- "If you have Claude Code installed, run `claude plugin validate ./expense-reports` from the folder's parent. It prints `✔ Validation passed` when the manifest and any component files parse, and names the field to fix when they don't."
- "A skill is a `SKILL.md` file in its own folder under `skills/`, and the folder name matches the skill's `name` field. Claude decides when to load the skill from its `description`, so write the description as the situations a user would be in. Skills load in chat, Cowork, and Claude Code."
- "A command is a single Markdown file under `commands/` with a `description` in its frontmatter. In Cowork and Claude Code, you run it by typing its name, here `/expense-reports:summarize`. In chat, a command loads as a skill, and Claude applies it when the task fits."
- "`.mcp.json` at the plugin root references your remote MCP server by URL. On claude.ai and in Cowork, the entry is listed on the plugin's **Connectors** tab, where each user adds or connects it and signs in through your server's OAuth flow. Claude Code loads it with the plugin."
- "Don't put API keys or other secrets in this file, because every person who installs the plugin receives its files."
- "On claude.ai and in Cowork, that entry is listed on the plugin's **Connectors** tab, where the user adds or connects it and signs in through your server's OAuth flow. On Team and Enterprise plans, an Owner adds the connector for the organization, and members then connect with their own account."
- "If your server is already listed in the directory, use the same URL here, so that someone who has both your connector and your plugin sees one set of tools rather than two."
- "A plugin for your own product pairs an MCP server that gives Claude your product's tools with a skill that tells Claude when and how to use them. A connector alone leaves Claude to work out your workflow from tool names. The skill is where you put the sequence, the defaults, and what good output looks like."
- "Claude decides when to load the skill from the `description` line, so write it as the situations a user would be in, not as a summary of the file."

Docs skill example (same page):

```markdown
---
name: file-expense
description: File an expense report. Use when the user mentions a receipt, reimbursement, or expense, or asks to submit spending for approval.
---

To file an expense:

1. Ask for the receipt if the user hasn't attached one, and read the amount, date, merchant, and currency from it.
2. Call the expenses connector's `create_report` tool with those fields. Default the category from the merchant type; ask only if it's ambiguous.
3. If the amount is over the user's approval limit (check with `get_policy`), add their manager as approver before submitting.
4. Reply with the report number and its approval status. Don't paste the full API response.
```

Docs command example (same page):

```markdown
---
description: Summarize this month's expense reports
---

List this month's expense reports with their totals and approval status, then summarize them in three sentences.
```

What each app loads (same page):

- "**Skills and commands** load everywhere. In chat, a command loads as a skill that Claude applies when it fits"
- "**A remote MCP server** in `.mcp.json` appears on the plugin's **Connectors** tab in chat and Cowork, and works once the person adds or connects it there; Claude Code connects to it directly"
- "**Agents and hooks** load in Cowork and Claude Code; chat ignores them without an error"
- "**A local MCP server**, one the app starts as a command, loads in Claude Code and in Cowork sessions that run on the person's computer; chat ignores it"
- "**A top-level `bin/` directory** stops claude.ai and Cowork from installing the plugin at all"

Testing (same page):

- "**Claude Code**: run `claude --plugin-dir ./expense-reports` to start a session with the plugin loaded from your working copy. Your skills appear as `/expense-reports:file-expense`, and `/mcp` shows the server's connection state"
- "Zip the plugin folder. The archive can hold the folder as its single top-level entry or the folder's contents directly. If the upload says `plugin.json must be at .claude-plugin/plugin.json at the zip root (or inside a single top-level directory)`, the manifest is nested more than one folder deep or the archive has other files beside the plugin folder."
- "In claude.ai, go to **Customize > Plugins > Add > Upload plugin** and select the zip. The plugin then appears on your own account."
- "**A team testing together**: push the folder to a Git repository set up as a marketplace, and have each tester add it from **Customize > Plugins > Add > Add marketplace** with the repository URL instead, so everyone installs the same copy"
- "Create a marketplace: list the plugin in a Git repository's `marketplace.json`, which anyone you give the URL to can add from **Customize > Plugins** or the Claude Code command line"
- "Manage plugins for your organization: on Team and Enterprise plans, an Owner can make the plugin available or installed by default for members"

### A2. Manifest reference (https://code.claude.com/docs/en/plugins/manifest-reference.md)

- "The table lists top-level keys in `plugin.json`. `name` is the only required key."
- "The manifest is optional. Without it, Claude Code loads the components it finds in the standard layout. The plugin name then comes from the marketplace entry, or from the directory name when you load the plugin with `--plugin-dir`."
- "`name`: Plugin identifier, required. Use kebab-case. Every component is namespaced under it"
- "`displayName`: Name shown in UI in place of `name`" / "It may contain spaces and any casing, and it isn't used for namespacing or lookup."
- "`version`: Version string. Setting it keeps users on that version until you change it" / "A version string, not checked against semver."
- "`author`: `name`, which is required, plus optional `email` and `url`"
- "`license`: SPDX identifier such as `MIT` or `Apache-2.0`"
- "`skills`: Directories to scan for skills, each a directory of `<name>/SKILL.md` folders or one folder holding `SKILL.md` directly. `"."` names the plugin root. Adds to the default `skills/` scan"
- "`commands`: Flat `.md` command files, directories of them, or an object map of command name to `source` or `content`. Replaces the default `commands/` scan"
- "`mcpServers`: `.json` MCP config files, `.mcpb` or `.dxt` bundles, or inline server configs keyed by name. Loaded together with `.mcp.json`; a server name declared later replaces an earlier one"
- "The plugin identifier. It must be non-empty, with no spaces, `@`, `:`, path separators, control characters, or bidirectional-formatting characters; use kebab-case."
- "Claude Code namespaces every component under it, so an agent `reviewer` in plugin `deploy-tools` appears as `deploy-tools:reviewer`."
- Name check table: "Starts with `claude-`, `anthropic-`, `anthropics-`, or `cc-plugin-`" → Error; "Is `claude`, `anthropic`, `anthropics`, `claude-code`, or `claude-mods`" → Error; "Puts `official` beside `claude` or `anthropic`, such as `official-claude-tools`" → Error; "Has `claude`, `anthropic`, or `anthropics` as a whole word anywhere else, such as `mcp-for-claude`" → Warning.
- "Anthropic's directory reads the `icon`, `documentationUrl`, `supportUrl`, `privacyPolicyUrl`, and `termsOfServiceUrl` fields from `plugin.json` for your plugin's listing when you submit the plugin. Claude Code ignores them at load time."
- "Set `icon` to the path of an image file inside the plugin, such as `./logo.png`, and each of the four URL fields to an `https://` URL."
- "An unrecognized top-level key is stripped, and an unrecognized key inside a `userConfig` option, `channels` entry, `lspServers` config, or `monitors` entry is rejected"
- "A `CLAUDE.md` at the plugin root isn't loaded as context, and `claude plugin validate` warns when it finds one. To include instructions that load into Claude's context, put them in a skill."
- Standard layout rows: "Skills | `skills/` | One `<name>/SKILL.md` per skill. A plugin with `SKILL.md` at its root, no `skills/`, and no `skills` key loads as a single skill"; "Commands | `commands/` | Flat Markdown command files. Prefer `skills/` for new plugins"; "MCP servers | `.mcp.json` | MCP server definitions"; "Executables | `bin/` | ... claude.ai and Cowork don't install a plugin that has this directory".

### A3. SKILL.md (https://claude.com/docs/skills/how-to.md, https://claude.com/docs/skills/overview.md, https://code.claude.com/docs/en/skills.md)

- "The `SKILL.md` file must start with YAML frontmatter containing required metadata, followed by markdown instructions."
- "Both frontmatter fields are required"
- "`name` | string | Lowercase letters, numbers, and hyphens only, up to 64 characters. Must match the skill's directory name"
- "`description` | string | What the skill does and when to use it. Claude reads this to decide when to load the skill. Up to 1,024 characters, the limit in the Agent Skills specification"
- "Keep your main `SKILL.md` under 500 lines. Move detailed reference material to separate files."
- "Skills follow the Agent Skills specification."
- "Claude reads all of `SKILL.md` every time the skill loads, so anything long that Claude needs only some of the time is better kept in a separate file that `SKILL.md` points to."
- "Mention each file in `SKILL.md` at the step where Claude should use it, for example "Fill in `assets/report-template.md`", so Claude knows when to open it."
- "In `SKILL.md`, write the script's path with `${CLAUDE_SKILL_DIR}`, for example `python3 ${CLAUDE_SKILL_DIR}/scripts/render.py`. Claude Code and Cowork replace `${CLAUDE_SKILL_DIR}` with the skill's folder when the skill loads. It's a placeholder in the skill text, not an environment variable. In chat on claude.ai, the skill's whole folder, scripts included, is copied into the code execution sandbox, so also keep the path readable relative to `SKILL.md`, such as `scripts/render.py`."
- "**Instructions for every conversation**: put those in your personal preferences or project instructions rather than a skill, which loads only when a task matches"
- Best practices: "**Keep it focused**: create separate skills for different workflows. Several focused skills combine better than one large skill, and Claude can use more than one in a conversation"; "**Write a specific description**: say when the skill applies and include the words a request for that task would use. The description is the only part Claude reads before deciding to load the skill"; "**Show the output you expect**: include example inputs and outputs so Claude can match them".
- How skills work (overview): "Claude doesn't read every skill in full at the start of a conversation. It works through three stages:" "**Knows what's available**: Claude sees each skill's name and one-line description"; "**Loads the one that fits**: when your request matches a description, Claude reads that skill's `SKILL.md` instructions"; "**Opens extra files only when needed**: if the instructions point to scripts or reference files, Claude opens them at that point". "A skill's description matters because it's the only part Claude sees before deciding to use the skill."
- Overview note: "Skills are available on Pro, Max, Ultra, Team, and Enterprise plans. They run in Claude's code sandbox, so **Code execution and file creation** must be on: turn it on under **Settings > Capabilities**, or on Team and Enterprise plans ask an Owner to turn it on under **Organization settings > Capabilities**"
- "Describe your task, and Claude loads a skill that's turned on when the task matches the skill's description. To pick one yourself, type `/` in the message box and select the skill."
- "A plugin's skills appear on **Your skills** too, labeled with the plugin's name. They turn on and off with the plugin, which you manage from **Customize > Plugins**."

Claude Code frontmatter reference (code.claude.com/docs/en/skills.md):

- "All fields are optional. Only `description` is recommended so Claude knows when to use the skill. A field name must match the table exactly, hyphens included: Claude Code ignores a field it doesn't recognize without reporting an error."
- "`description` | Recommended | What the skill does and when to use it. Claude uses this to decide when to apply the skill. If omitted, uses the first non-empty line of the markdown content. Put the key use case first: the combined `description` and `when_to_use` text is truncated at 1,536 characters in the skill listing to reduce context usage."
- "`when_to_use` | No | Additional context for when Claude should invoke the skill, such as trigger phrases or example requests. Appended to `description` in the skill listing and counts toward the 1,536-character cap."
- "`allowed-tools` | No | Tools Claude can use without asking permission during the turn that invokes this skill. The grant clears when you send your next message. Accepts a space- or comma-separated string, or a YAML list."
- "`disable-model-invocation` | No | Set to `true` to prevent Claude from automatically loading this skill."
- "`user-invocable` | No | Set to `false` when only Claude should invoke the skill"
- "`compatibility` | No | ... Accepts a string of up to 500 characters. Claude Code accepts the field but doesn't act on it."
- Outside Claude Code: "Claude Code skills at any level, including plugin skills | Every field in the table above" and "claude.ai skill uploads, the Skills API, and packaging with `package_skill.py` from anthropics/skills | `name`, `description`, `license`, `compatibility`, `metadata`, `allowed-tools`"
- "If you include any field the spec doesn't allow, packaging or upload fails with a hard error instead of ignoring the field:" `Unexpected key(s) in SKILL.md frontmatter: argument-hint. Allowed properties are: allowed-tools, compatibility, description, license, metadata, name`
- "In a plugin skill, `name` sets the last segment of the command and the plugin prefix stays in place."
- "Claude Code loads a listing of skill names and descriptions into context so Claude knows what's available. The listing always contains every skill name, but if you have many skills, Claude Code drops some descriptions to fit the listing's character budget ... The budget scales at 1% of the model's context window."
- "Claude Code adds the skill's content to the conversation when the skill is invoked and doesn't re-read the file on later turns."
- "After compaction, Claude Code can keep only the start of an invoked skill, so put the most important instructions near the top of `SKILL.md`."

Agent Skills specification (https://agentskills.io/specification.md):

- "`name` | Yes | Max 64 characters. Lowercase letters, numbers, and hyphens only. Must not start or end with a hyphen."
- "`description` | Yes | Max 1024 characters. Non-empty. Describes what the skill does and when to use it."
- "`license` | No | License name or reference to a bundled license file."
- "`compatibility` | No | Max 500 characters. Indicates environment requirements (intended product, system packages, network access, etc.)."
- "`metadata` | No | Arbitrary key-value mapping for additional metadata (a map from string keys to string values)."
- "`allowed-tools` | No | Space-separated string of pre-approved tools the skill may use. (Experimental)"
- `name`: "Must not contain consecutive hyphens (`--`)"; "Must match the parent directory name".
- `description`: "Should describe both what the skill does and when to use it"; "Should include specific keywords that help agents identify relevant tasks".
- Good example: "description: Extracts text and tables from PDF files, fills PDF forms, and merges multiple PDFs. Use when working with PDF documents or when the user mentions PDFs, forms, or document extraction." Poor example: "description: Helps with PDFs."

Skills API limits (https://platform.claude.com/docs/en/build-with-claude/skills-guide.md):

- "Total upload size must be under 30 MB (uncompressed)"
- "`name`: Maximum 64 characters, lowercase letters/numbers/hyphens only, no XML tags, no reserved words (`anthropic`, `claude`)"
- "`description`: Maximum 1,024 characters, non-empty, no XML tags"
- "**Maximum Skills for each request:** 20"

### A4. `.mcp.json`, OAuth and tool names (https://code.claude.com/docs/en/mcp.md, https://code.claude.com/docs/en/plugins/components.md)

- "Plugins define MCP servers in `.mcp.json` at the plugin root or inline in `plugin.json`"
- "Tools from a plugin-bundled MCP server include both the plugin name and the server key in their callable name. The full form is `mcp__plugin_<plugin-name>_<server-name>__<tool-name>`, where any character outside `A-Z`, `a-z`, `0-9`, `_`, and `-` is replaced with `_`. For the `database-tools` server bundled in a plugin named `my-plugin`, a `query` tool is callable as:" `mcp__plugin_my-plugin_database-tools__query`
- "Use this full name when referencing the tool in permission rules, a skill's `allowed-tools` list, a subagent's `tools` field, or a hook matcher. A hook matcher written against the bare server key, such as `mcp__database-tools__.*`, never fires for a plugin-bundled server."
- "The server itself registers under the scoped name `plugin:<plugin-name>:<server-name>`, such as `plugin:my-plugin:database-tools`."
- "Claude Code leaves an MCP tool out of the tools it sends to Claude when its full name is over 128 characters."
- "You can also omit the `mcpServers` wrapper and put `db` at the top level of the file."
- "A local stdio server ... runs in Claude Code and in a Cowork session that runs on your machine in the Claude Desktop app, but not on claude.ai. To reach users there too, reference a remote server by its `https://` URL, which claude.ai and Cowork offer to the user as a connector"
- "By default, Claude Code first checks RFC 9728 Protected Resource Metadata at `/.well-known/oauth-protected-resource`, then falls back to RFC 8414 authorization server metadata at `/.well-known/oauth-authorization-server`."
- "Claude Code also supports servers that use a Client ID Metadata Document (CIMD) instead of Dynamic Client Registration, and discovers these automatically."
- "Set `oauth.scopes` to pin the scopes Claude Code requests during the authorization flow. ... The value is a single space-separated string"

Claude Code `oauth` examples from the docs:

```json
{
  "mcpServers": {
    "my-server": {
      "type": "http",
      "url": "https://mcp.example.com/mcp",
      "oauth": {
        "authServerMetadataUrl": "https://auth.example.com/.well-known/openid-configuration"
      }
    }
  }
}
```

```json
{
  "mcpServers": {
    "slack": {
      "type": "http",
      "url": "https://mcp.slack.com/mcp",
      "oauth": {
        "scopes": "channels:read chat:write search:read"
      }
    }
  }
}
```

```bash
claude mcp add-json my-server \
  '{"type":"http","url":"https://mcp.example.com/mcp","oauth":{"clientId":"your-client-id","callbackPort":8080}}' \
  --client-secret
```

API best practices (https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices.md):

- "If your Skill uses MCP (Model Context Protocol) tools, always use fully qualified tool names to avoid “tool not found” errors."
- "**Format:** `ServerName:tool_name`"
- Example: "Use the BigQuery:bigquery_schema tool to retrieve table schemas." / "Use the GitHub:create_issue tool to create issues."

### A5. Surfaces, install, limits (https://claude.com/docs/plugins/platform-support.md, https://claude.com/docs/plugins/overview.md)

Platform-support table rows:

- "Skills (`skills/<name>/SKILL.md`) | Loads | Loads | Loads"
- "Commands (`commands/*.md`) | Loads as a skill; Claude applies it when it fits | Loads; you run it by typing `/plugin-name:command` | Loads"
- "Agents (`agents/*.md`) | Ignored | Loads | Loads"
- "Hooks (`hooks/hooks.json`) | Ignored | Loads | Loads"
- "Remote MCP server, `http` or `sse` with a fixed URL | Listed on the plugin's **Connectors** tab; works once you add or connect it there | Loads; connect it from the plugin's **Connectors** tab | Loads"
- "Local MCP server, a command the app starts, including `.mcpb` bundles | Ignored | Loads when the Cowork session runs on your computer | Loads"
- "MCP server that references `${user_config.*}` values | Ignored when the URL contains the reference | Ignored when a referenced option has no default; Cowork doesn't prompt for values | Loads; prompts you for the values"
- "Executables in a top-level `bin/` directory | Can't be installed | Can't be installed | Loads"
- Column definitions: "**Chat**: conversations in claude.ai on the web, in the Claude desktop app, and in the mobile apps"; "**Cowork**: Cowork tasks in the desktop app"; "**Claude Code**: the terminal, the IDE extensions, and the desktop app's Code tab".
- "Chat and Cowork read plugins from your claude.ai account, and Claude Code reads them from the machine it runs on."
- "A plugin you install on your account also appears in Claude Code as a synced plugin at the next session start"
- "Hosts for a marketplace you add yourself | GitHub and GitHub Enterprise repositories, and public GitLab and Bitbucket repositories"
- "Up to 25 marketplaces that you add yourself, counted for your account in each organization. Each plugin can contain up to 5,000 files and 200 MB, and 200 MB is also the largest file that **Upload plugin** accepts."
- "Browse the directory | **Discover** in **Customize > Plugins**, on Pro, Max, Ultra, Team, and Enterprise plans."
- "Organization controls | An Owner sets each plugin to **Not available**, **Available to install**, **Installed by default**, or **Required**"

Plugins overview:

- "**Add > Upload plugin**: upload a plugin you have as a folder on your computer, as a `.zip` or `.plugin` file. Zip either the plugin folder itself or its contents; both work as long as the archive holds one `.claude-plugin/plugin.json`"
- "**Add > Add marketplace**: add a plugin marketplace, a Git repository that contains plugins, so its plugins appear alongside the others. Enter a repository URL such as `https://github.com/your-org/your-plugins` or the `owner/repo` shorthand for GitHub. ... To add a private GitHub repository, connect your GitHub account when the dialog asks and give the Claude GitHub App access to the repository."
- "Anthropic reviews plugins listed in the directory ... That review doesn't cover a plugin you add from a marketplace URL or upload yourself, so add those only from sources you trust."
- "**Chat on the web, desktop, and mobile**: its skills, commands, and connectors are available in your conversations"
- "Adding a plugin doesn't add a connector to your account or sign you in to anything."
- "The plugin's skills load whether or not you connect anything. A skill that uses a connector's service can't reach that service until the connector shows **Connected**."
- "**Chat in claude.ai or the desktop app**: describe the task, and Claude loads the plugin's skill when the task matches it." / "Type the plugin's name, or `plugin-name:skill-name`, to narrow the list."

Organization (https://claude.com/docs/plugins/admin.md):

- "Go to **Organization settings > Plugins & skills**."
- "**Upload a skill** or **Create a skill**: one skill for your organization"; "**Upload a plugin**: a plugin zip"; "**Create a plugin**: a plugin you write in the browser"; "**Sync from GitHub** or **Sync from GitLab**: a plugin marketplace repository that contains your plugins"; "**Add marketplace**: another source of plugins, such as one of Anthropic's catalogs"
- "Adding a plugin or skill of your own puts it on the **Inventory** tab, private to your organization, where you then set its availability for members."

Marketplace reference (https://code.claude.com/docs/en/plugins/marketplace-reference.md):

- "Save the marketplace file at `.claude-plugin/marketplace.json` in your marketplace's directory."
- "The table lists every key Claude Code reads from `marketplace.json`. `name`, `owner`, and `plugins` are required."
- "`name` | string | Marketplace identifier: letters, digits, `.`, `_`, and `-`, starting with a letter or digit, and no `..`."
- "`owner` | object | Maintainer information. `name` is required; `email` and `url` are optional"
- "Each object in the top-level `plugins` array of `marketplace.json` names a plugin and says where to fetch it. `name` and `source` are required."
- "Relative path | the string itself | A directory inside the marketplace, resolved from the marketplace root. Must start with `./` ... `"."` on its own means the root itself"
- An entry "looks like `"source": { "source": "github", "repo": "your-org/formatter" }`".
- Install id: "`claude plugin install my-first-plugin@my-marketplace`".

Directory pre-submission checks (https://claude.com/docs/plugins/pre-submission-checklist.md):

- "Use a `name` made of lowercase letters, digits, and hyphens, up to 64 characters, that starts and ends with a letter or digit"
- "Build the name around your own distinctive product or project name: not a reserved word such as `claude`, `anthropic`, `official`, `plugin`, `mcp`, or `test` as the whole name, not a marketplace name reserved for Anthropic, and nothing that presents the plugin as official"
- "Choose a name, `displayName`, and `author.name` that can't be mistaken for an existing plugin, publisher, connector, or well-known brand that isn't yours" → "Held for a reviewer"
- "Put a README of at least 40 words in the plugin folder, preferably named `README.md`. Words inside code blocks don't count."
- "Add a `LICENSE` file to the plugin folder, or set `license` in `plugin.json`"
- "Keep every file that isn't an image or font under 256 KiB"; "Keep the plugin to 512 files or fewer"
- "Give each remote MCP server a `type` of `http`, `sse`, or `ws` and a `url` that is an absolute `https://` or `wss://` URL, a `${user_config.KEY}` reference, or `""` when the plugin has no fixed endpoint"
- "Write valid YAML front matter in each skill, command, and agent file, with `description` as a single text value, not a list"
- "Set `description`, `author`, and `version`" → "Warning"

### A6. Standalone skills (https://claude.com/docs/skills/how-to.md, support.claude.com articles 12512198 and 12512180)

- "You upload a skill to Claude as a ZIP file. The ZIP must contain the skill directory itself as its top level, because Claude looks for `<skill-name>/SKILL.md` inside the archive; a `SKILL.md` sitting at the root of the ZIP isn't recognized as a skill."
- `zip -r my-skill.zip my-skill/`
- "Go to **Customize > Skills** in claude.ai or the desktop app and turn the skill on."
- Support 12512180: "Navigate to Customize > Skills. To add custom skills, click the "+" button, then “+ Create skill.” Select "Upload a skill.” Upload a ZIP file containing your skill folder."
- Support 12512180: "Skills are available for users on Free, Pro, Max, Ultra, Team, and Enterprise plans."
- Support 12512180: "For individual Free, Pro, Max, and Ultra plans: Navigate to Settings > Capabilities and ensure that Code execution and file creation (called Create and edit files in the updated Settings layout) is enabled."
- Support 12512180, upload errors: "ZIP file exceeds size limits"; "Skill folder name doesn't match the skill name"; "Missing required skill.md file"; "Invalid characters in skill nam[e]".
- "**Share or publish one skill**: on Team and Enterprise plans, open the skill from **Customize > Skills** and use the same **Share** and **Publish to org** controls that a plugin has."

## B. ChatGPT / OpenAI

### B1. Package layout (https://developers.openai.com/plugins/build/plugins.md)

- "For a portable Agent Plugins package, add `plugin.json` at the plugin root and declare the Agent Plugins schema."
- "Put OpenAI-specific presentation, registered MCP server mappings, and hook settings under `extensions.com.openai` in root `plugin.json`. Existing `.codex-plugin/plugin.json` files remain supported as a compatibility fallback."
- "A portable plugin has a `plugin.json` manifest at its root. It can also include a `skills/` directory, an `mcp.json` file for bundled MCP servers, and assets."
- "Keep `plugin.json`, `mcp.json`, `skills/`, and `assets/` at the plugin root. When you add a Codex overlay, keep only its `plugin.json` inside `.codex-plugin/`; referenced hooks, `.app.json`, and other resources stay at the plugin root."
- "The root `plugin.json` is the portable entry point. OpenAI also accepts legacy and Claude-compatible manifests, but new packages should use this format."
- "Use a stable plugin `name` in kebab-case. Plugin hosts use it as the plugin identifier and component namespace."
- "When `extensions.com.openai` is an object, it replaces the entire `.codex-plugin/plugin.json` overlay as the source of OpenAI-specific settings; the two aren't merged."
- "The current scaffold uses the Codex compatibility layout, not the portable Agent Plugins layout." (about `@plugin-creator`)
- "To author a portable package, follow Create a plugin manually and use root `plugin.json` and `mcp.json` with their Agent Plugins schemas. Don't just rename `.mcp.json`: the portable MCP format also declares a transport `type` for each server."
- Path rules: "Keep portable `plugin.json`, `mcp.json`, and `skills/` at the plugin root."; "Keep paths in `extensions.com.openai` or a compatibility manifest relative to the plugin root and start them with `./`."; "Store visual assets such as `composerIcon` and `logo` under `./assets/` when possible."
- "Lifecycle hooks are supported for plugins installed manually in Codex desktop. Plugins containing lifecycle hooks aren't eligible for the public plugin directory."

`@plugin-creator` scaffold tree (docs):

```text
my-plugin/
├── .codex-plugin/
│   └── plugin.json
├── .mcp.json
├── .app.json
├── skills/
├── hooks/
├── scripts/
└── assets/
```

Minimal portable manifest (docs):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "my-first-plugin",
  "version": "1.0.0",
  "description": "Reusable greeting workflow"
}
```

Untrimmed "Add OpenAI-specific metadata" example (docs):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "my-plugin",
  "version": "0.1.0",
  "description": "Reusable skills and MCP servers",
  "extensions": {
    "com.openai": {
      "apps": "./.app.json",
      "hooks": "./hooks/hooks.json",
      "onboardingSkill": "./skills/setup/SKILL.md",
      "interface": {
        "displayName": "My Plugin",
        "shortDescription": "Reusable skills and MCP servers",
        "longDescription": "Distribute skills and MCP servers together.",
        "developerName": "Your team",
        "category": "Productivity",
        "capabilities": ["Read", "Write"],
        "websiteURL": "https://example.com",
        "privacyPolicyURL": "https://example.com/privacy",
        "termsOfServiceURL": "https://example.com/terms",
        "defaultPrompt": [
          "Use My Plugin to summarize new CRM notes.",
          "Use My Plugin to triage new customer follow-ups."
        ],
        "brandColor": "#10A37F",
        "composerIcon": "./assets/icon.png",
        "logo": "./assets/logo.png"
      }
    }
  }
}
```

### B2. Manifest fields and limits (https://developers.openai.com/plugins/deploy/submission.md)

Package identity:

- "`$schema` | Required for Agent Plugins; omit for Codex | Required for the portable format: https://agent-plugins.org/schemas/1.0.0/plugin.schema.json. Omit it from a standalone Codex compatibility manifest."
- "`name` | Required | Required stable identifier, at most 64 characters. Use lowercase letters, numbers, and single hyphens for packages you plan to submit. Keep it separate from the display name."
- "`version` | Required for Codex; optional in the portable schema | Release version, such as 1.0.0. Optional in the portable schema; use an explicit semantic version for submission and updates. Required in the Codex format."
- "`description` | Required for Codex; optional for Agent Plugins | Package summary, at most 4000 characters."
- "`author` | Required for Codex; optional for Agent Plugins | Publisher object with name, optional email, and optional HTTPS `url`. ... Use at most 120 characters for the name, 320 for email, and 2048 for the URL."
- "`skills` | For Codex packages with skills | Codex only: a relative directory path or array of paths containing skills, such as `"./skills/"`. Portable packages discover `skills/` automatically."
- "`mcpServers` | For Codex packages with MCP servers | Codex only: `"./.mcp.json"` for bundled MCP server configuration. Portable packages discover root `mcp.json` automatically."
- "`interface` | Required for Codex; optional for Agent Plugins | ... The Codex format requires this object; portable packages can derive basic text from their root metadata."
- "Portable packages always discover skills in `skills/` and MCP servers in `mcp.json`. A skills or `mcpServers` declaration in the inline extension or compatibility overlay can’t replace, disable, or add to those components."
- "For Agent Plugins packages, put OpenAI-specific settings in `plugin.json` under `extensions.com.openai`. If that object is present, OpenAI ignores settings in `.codex-plugin/plugin.json`; the two files are not merged."

Listing metadata ("The limits here are for public submission; a package upload can accept longer draft text."):

- "`displayName` | Required | String | Name shown to users; required, at most 30 characters."
- "`shortDescription` | Required | String | Subtitle shown with the name; required, at most 30 characters."
- "`longDescription` | Required | String | Description of tasks, intended users, and limitations; required, at most 4000 characters."
- "`developerName` | Required | String | Publisher name; required, at most 80 characters. The directory name is set automatically from your selected verified developer identity."
- "`category` | Required | String | Required category title from the dashboard, such as Productivity or Developer Tools."
- "`capabilities` | Required for Codex; optional for Agent Plugins | Array of strings | Capability labels; at most 20, with at most 120 characters each. Required in the Codex format; use [] if there are none."
- "`websiteURL` | Required for MCP review | String | HTTPS product website, at most 1024 characters." (same shape for `supportURL`, `privacyPolicyURL`, `termsOfServiceURL`)
- "`defaultPrompt` | Optional | String or array of strings | Up to three starter prompts, at most 128 characters each. Make them unique and omit app @mentions. Use an array for multiple prompts."
- "`brandColor` | Optional | String | Light-theme color in #RRGGBB format, with at least 2:1 contrast against white."
- "`composerIcon` | Required for Codex | String | Relative path to the icon used in the composer."
- "`logo` | Required for Codex; primary icon required for submission | String | Relative path to the primary listing icon."
- "For an attached MCP app that needs public review, all four listing URLs are required: `websiteURL`, `supportURL`, `privacyPolicyURL`, and `termsOfServiceURL`."
- "Supported image formats are PNG, JPEG, WebP, and SVG, at most 5 MiB each. Icons and logos must be square and at least 48 by 48 pixels. Raster images can be at most 4096 pixels in either dimension."

Onboarding, review, publication:

- "In both formats, put these objects directly under `extensions.com.openai`, alongside the portable format’s interface. Don’t nest them inside interface."
- "`onboardingSkill` | Optional | String | Relative path to a packaged skill’s SKILL.md, such as ./skills/get-started/SKILL.md. It must refer to an included skill."
- "The optional `onboardingSkill` gives users a setup workflow to run after installation."
- "Initial MCP app review requires exactly five positive and three negative cases."
- "Don’t put credentials or reviewer instructions in the package: ZIP metadata rejects `test_credentials` and `reviewer_instructions`."
- "`publication.countries` | Optional | Array of strings | Availability allowlist of recognized uppercase country codes, such as US and GB. Omit it to preserve existing targeting; [] removes country restrictions."

Submission flow:

- "After initial publication, changes to your MCP server are picked up automatically, and eligible updates go live once they pass automated checks. There’s no need to upload a new plugin ZIP or publish each update; changes to plugin metadata or skills still require a new ZIP."
- "If your plugin uses an MCP server, include it in the initial ZIP. Adding an MCP server to an existing skills-only plugin is not currently supported."
- "Your package can declare multiple MCP servers, but **only one MCP server can be connected per plugin**."
- "Plugin ZIP packages containing app references (`apps` / `.app.json`) or lifecycle hooks cannot currently be submitted. Declare MCP server URLs in your MCP configuration and complete setup in the dashboard."
- "required skill scans must finish successfully before you can submit."

Companion MCP config for the Agent Plugins example (docs):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "notes": {
      "type": "streamable-http",
      "url": "https://example.com/mcp"
    }
  }
}
```

"For the Codex example, save this as `.mcp.json` at the plugin root. This format omits the Agent Plugins schema:"

```json
{
  "mcpServers": {
    "notes": {
      "url": "https://example.com/mcp"
    }
  }
}
```

Codex-format manifest, root portion (docs; "Save this complete manifest as .codex-plugin/plugin.json. The presentation fields move to the root interface; onboarding, review, and publication stay under `extensions.com.openai`"):

```json
{
  "name": "acme-notes",
  "version": "1.0.0",
  "description": "Search and summarize notes from your Acme workspace.",
  "author": { "name": "Acme", "email": "support@example.com", "url": "https://example.com" },
  "homepage": "https://example.com/notes",
  "repository": "https://github.com/example/acme-notes",
  "license": "MIT",
  "keywords": ["notes", "search", "productivity"],
  "skills": "./skills/",
  "mcpServers": "./.mcp.json",
  "interface": { "displayName": "Acme Notes", "shortDescription": "Find and summarize your notes", "...": "..." },
  "extensions": { "com.openai": { "onboardingSkill": "./skills/get-started/SKILL.md", "...": "..." } }
}
```

### B3. Validation codes (https://developers.openai.com/plugins/deploy/submission-errors.md)

- "`plugin_manifest_missing` | ZIP must contain root `plugin.json` with a supported Agent Plugins schema, `.codex-plugin/plugin.json`, `.agent-plugin/plugin.json`, or `.claude-plugin/plugin.json` at the root or in its single top-level directory."
- "`claude_format_normalized` | `.claude-plugin/plugin.json` is converted to `.codex-plugin/plugin.json`, with missing interface defaults and normalized text fields added by the portal."
- "`plugin_root_ambiguous` | ZIP must contain exactly one plugin root, either at the archive root or in one top-level directory."
- "`plugin_root_has_siblings` | A ZIP with a top-level plugin directory must not contain sibling files."
- "`archive_plugin_files_missing` | A ZIP must contain a supported plugin manifest and at least one valid skill (or an approved local MCP server)."
- "`archive_too_large` | Compressed ZIP must be 100 MB or less."; "`archive_member_too_large` | Archive entry must not exceed 100 MiB."; "`archive_too_many_entries` | Archive must not contain more than 5,000 entries."; "`archive_uncompressed_too_large` | Extracted archive must not exceed 512 MiB."; "`archive_member_path_too_deep` | Archive entry path must contain at most 20 segments, including the filename."
- "`plugin_name_too_long` | `name` must be 64 characters or fewer."; "`plugin_name_format` | `name` must start with an ASCII letter or digit and contain only ASCII letters, digits, `_`, or `-`."
- "`plugin_version_not_semver` | `version` must use semantic versioning, such as `1.0.0`."
- "`plugin_description_too_long` | `description` must be 1,024 characters or fewer."
- "`plugin_default_prompt_too_long` | Each `interface.defaultPrompt` entry must be 512 characters or fewer for package validation and 128 characters or fewer for final directory submission."
- "`app_configuration_excluded` | ZIP uploads must not include `apps` or `.app.json`."
- "`mcp_servers_missing` | `.mcp.json` must contain the top-level `mcpServers` field."
- "These errors apply to the compatibility `.mcp.json` file. For portable packages, ingestion derives this file and `.codex-plugin/plugin.json` from root `plugin.json` and `mcp.json`. ... don't rename `mcp.json` to `.mcp.json` just because a compatibility diagnostic names it."

Skill errors:

- "`skill_manifest_missing` | Skill must contain a `SKILL.md` file."
- "`skill_bundle_too_large` | Each compressed skill bundle must be within the MiB limit reported in the error."
- "`skill_directory_hidden` | Skill directory names must not begin with `.`."
- "`skill_manifest_nested` | Each skill directory must be an immediate child of `skills/`."
- "`skill_frontmatter_missing` | `SKILL.md` must start with YAML front matter between `---` lines."
- "`skill_name_missing` | `name` is required and must not be empty."
- "`skill_description_missing` | `description` is required and must not be empty."
- "`skill_description_too_long` | `description` must be 1,024 characters or fewer."
- "`skill_body_empty` | Skill instructions must not be empty."
- "`skill_identity_too_long` | The combined plugin and skill name (`plugin-name:skill-name`) must be 64 characters or fewer."
- "`skill_identity_duplicate` | Each skill `name` must be unique within the plugin."
- "`skill_file_ignored` | Files directly under `skills/` aren't imported as skills; each skill must be in a directory containing `SKILL.md`."

Skill agent metadata: "A bundled skill can define its own `interface` in `skills/<skill>/agents/openai.yaml`. This controls how the skill appears to users and is separate from the plugin manifest's `interface`. Skill interface fields use snake_case:"

```yaml
interface:
  display_name: "Summarize documents"
  short_description: "Summarize a document"
  icon_small: "./assets/icon.png"
  default_prompt: "Summarize the selected document."
```

- "`skill_agent_interface_missing` | `interface` is required in `agents/openai.yaml` when that file is included."
- "`skill_agent_display_name_missing` | `interface.display_name` is required and must not be empty."
- "`skill_agent_short_description_missing` | `interface.short_description` is required and must not be empty."
- "`skill_agent_default_prompt_wrong_type` | `interface.default_prompt` must be a string when provided."
- "`skill_agent_allow_implicit_invocation_wrong_type` | `policy` may contain only `products` and `allow_implicit_invocation`. `products` must contain `CHAT`, `CODEX`, or both, and `allow_implicit_invocation` must be `true` or `false`."
- "`skill_agent_dependency_unsupported` | Only `dependencies.tools` is supported in `agents/openai.yaml`."

### B4. Skills (https://developers.openai.com/plugins/build/skills.md, https://developers.openai.com/plugins/concepts/skills.md)

- "A skill complements your MCP server by teaching ChatGPT and Codex how to use its tools in a repeatable workflow. Use the server for live data, authentication, authorization, and controlled actions. Use the skill for tool sequences, decision points, output requirements, examples, templates, and other reusable guidance."
- "Each skill lives in its own directory and requires a `SKILL.md` file"
- "The description determines when the model considers the skill. State the workflow and the conditions that should trigger it. Put detailed procedure, format, and safety instructions in the body."
- "Write descriptions around the user goal and the conditions that should trigger the workflow. Keep detailed steps and output requirements in the instruction body."
- "Prefer one focused skill over a large collection of loosely related instructions. Split workflows when they have different triggers, inputs, or success criteria."
- "When writing or importing skills for GPT-6 Astra, review the instruction-following guidance. Audit skills and supporting files for unclear or conflicting instructions, and make the priority of explicit user instructions over skill guidelines clear."
- "Use `references/` for policies, schemas, examples, and background material."; "Use `assets/` for templates or files the workflow should copy or transform."; "Use `scripts/` when the workflow needs deterministic computation or file processing."
- "A dependency makes the required tool available; it does not replace clear workflow instructions. Tell the model which tools to use, in what order, and how to handle missing or ambiguous results."

Docs SKILL.md example:

```md
---
name: tabletop-dice
description: Roll one or more dice for tabletop games and report each result and the total.
---

Use this skill when the user asks to roll dice.

1. Parse requests written as `NdS` as N dice with S sides. For example, `3d6`
   means three six-sided dice.
2. Call `roll_dice` once for each requested die and pass S as `sides`.
3. Report each tool result in order.
4. When the user requests multiple dice, add the results and report the total.

Do not invent, replace, or reroll a result unless the user asks you to.
```

"If a skill requires an MCP server, declare the dependency in `agents/openai.yaml`:"

```yaml
dependencies:
  tools:
    - type: "mcp"
      value: "dice-roller"
      description: "Roll an N-sided die"
      transport: "streamable_http"
      url: "https://tinymcp.dev/api/moldy-aloof-zettabyte/mcp"
```

Converting a Claude plugin (https://developers.openai.com/plugins/guides/submit-claude-plugin.md):

- "Claude uses separate submission processes for Claude Code plugins and MCP connectors. OpenAI uses one plugin package that can contain skills, MCP servers, or both. Claude marketplace listings and approvals don't transfer."
- "Skills that explicitly refer to Claude | Replace Claude-specific references in the skill instructions with provider-neutral language, such as “the model.” Keep a product name only when the instruction genuinely applies to that product."
- "`commands`, `commands/`, `agents`, or `agents/` | Convert reusable behavior to skills."
- "`hooks` or `hooks/hooks.json` | Remove lifecycle hooks before public directory submission."
- "`.claude-plugin/plugin.json` | Keep the manifest for a direct Claude archive upload. The portal converts it to `.codex-plugin/plugin.json`."
- "`.claude-plugin/marketplace.json`, `.mcp.json`, `mcpServers`, `.app.json`, or `apps` | Don't rely on these files or declarations. A skills-only upload excludes MCP server configuration, and you can't submit an existing MCP server integration by reference."
- "A remote MCP server | Reuse the server implementation. Submit a stable, public HTTPS endpoint that uses Streamable HTTP."
- "**OAuth and workspace domain restrictions:** If the plugin uses OAuth, expose a UserInfo Endpoint that returns the user's `email` claim and `email_verified: true`. Advertise and enable the `openid` and `email` scopes."
- "**Domain verification:** You must be able to serve the portal's exact token from `/.well-known/openai-apps-challenge` on the MCP host or an allowed parent host."

### B5. `mcp.json` auth (https://developers.openai.com/plugins/build/plugins.md, https://developers.openai.com/plugins/deploy/submission.md)

- "Configure portable MCP servers in root `mcp.json`. Include the Agent Plugins MCP schema and a named entry under `mcpServers`."
- "Declare authentication under each server's `extensions["com.openai"].auth` object in `mcp.json`. These settings belong to the MCP server, not the OpenAI extension in `plugin.json`."
- Method table: "No authentication | `auth.type: "none"`"; "OAuth | `auth.type: "oauth"`, with optional client registration settings"; "Public and OAuth-protected access | `auth.type: "mixed"`"; "API key | `auth.type: "api_key"`, with a header scheme".
- "The manifest declares connection settings, not secret credentials."
- "Keep the client secret out of the package. The manifest doesn't accept a `clientSecret` field; supply it through the connection setup flow."
- "Don't include `clientId` or client credentials in a `dcr` or `cimd` client object. CIMD preference doesn't disable the DCR fallback."
- "These fields belong inside `extensions["com.openai"].auth`. Use `type: "oauth"`, or `type: "mixed"` for both unauthenticated and OAuth access. Mixed authentication doesn't combine OAuth with a fixed API key. Omitted optional values remain available for discovery."
- "Field names are case-sensitive: use `clientId` inside `client`, not a top-level `oauth.client_id`."
- "The portal connection form supports no authentication, OAuth, and mixed unauthenticated/OAuth access. Although the manifest schema accepts API-key authentication, the portal doesn't provide an API-key connection flow or a bearer-token input."
- "Don't embed a token in server `headers` to work around this limitation: public submission rejects nonempty server headers. Don't configure a protected server as `type: "none"`."
- "The portal reads advanced authentication settings from your package's `mcp.json`."

OAuth configuration reference (docs table):

| Field | Type | Description |
|---|---|---|
| `client` | Object | Optional client registration configuration. |
| `client.mode` | String | `provided`, `dcr`, or `cimd`. Required when `client` is present. |
| `client.clientId` | String | Required for a `provided` client. |
| `client.tokenEndpointAuthMethod` | String | Optional method for a provided client: `none`, `client_secret_basic`, `client_secret_post`, or `private_key_jwt`. |
| `authorizationUrl` | String | Authorization endpoint override. |
| `tokenUrl` | String | Token endpoint override. |
| `registrationUrl` | String | Dynamic registration endpoint override. |
| `authorizationServerBase` | String | Authorization server base override. |
| `resource` | String | OAuth resource identifier override. |
| `baseScopes` | Array of strings | Scopes included on every OAuth request. |
| `defaultScopes` | Array of strings | Default scope override. An empty array requests no default scopes; omit the field to use client or server defaults. |
| `oidcEnabled` | boolean | OpenID Connect (OIDC) override. |
| `oidcConfigurationUrl` | String | OIDC discovery endpoint override. |
| `oidcUserinfoEndpoint` | String | OIDC user information endpoint override. |
| `oidcScopesSupported` | Array of strings | Supported OIDC scope override. |

The docs' own OAuth example, verbatim (registered client):

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "docs": {
      "type": "streamable-http",
      "url": "https://example.com/mcp",
      "extensions": {
        "com.openai": {
          "auth": {
            "type": "oauth",
            "client": {
              "mode": "provided",
              "clientId": "docs-client",
              "tokenEndpointAuthMethod": "client_secret_basic"
            },
            "authorizationUrl": "https://example.com/oauth/authorize",
            "tokenUrl": "https://example.com/oauth/token",
            "baseScopes": ["docs:read"]
          }
        }
      }
    }
  }
}
```

DCR and CIMD `auth` objects, verbatim:

```json
{
  "type": "oauth",
  "client": {
    "mode": "dcr"
  },
  "registrationUrl": "https://example.com/oauth/register"
}
```

```json
{
  "type": "oauth",
  "client": {
    "mode": "cimd"
  }
}
```

API key `auth` object, verbatim:

```json
{
  "type": "api_key",
  "headerScheme": "bearer"
}
```

### B6. Agent Plugins standard (https://agent-plugins.org/llms.txt and the two schema files)

- "Agent Plugins is an open, vendor-neutral standard for packaging reusable components into portable plugins. Its version 1.0.0 specification defines a shared format for Agent Skills and MCP servers that compatible clients can discover and load consistently."
- "Its initial Technical Steering Committee includes Core Maintainers from Amazon, Cursor, Microsoft, OpenAI, and Vercel."
- "The manifest MUST be JSON and MUST contain a top-level object. Its schema is closed: the only permitted top-level fields are `$schema`, `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`, and `extensions`."
- Schema: `"required": ["$schema", "name"]`; `name` has `"maxLength": 64` and `"pattern": "^(?!.*(?:--|\\.\\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$"`.
- "Client-specific manifest data MUST be represented under a reverse-domain namespace in `extensions`."
- "Agent Skills MUST conform to the Agent Skills specification."
- "The fixed discovery location is `skills/`. Each immediate child directory containing a path named exactly `SKILL.md` that resolves to a regular file is treated as one skill. Clients MUST NOT recursively search deeper descendants for additional skills."
- "The MCP configuration path is `mcp.json` at the plugin root. MCP configuration MUST NOT be declared inline in `plugin.json` or loaded from any alternative core path."
- "`mcp.json` MUST be a JSON object containing the required `$schema` and `mcpServers` fields, with no other top-level fields."
- "Each server configuration MUST contain a `type` field and match exactly one of the closed variants below. An unknown field, an unknown `type` value, or a field belonging to another variant makes that server entry invalid."
- Remote variant table: "`type` | `"streamable-http"` or `"sse"` | Yes"; "`url` | string | Yes"; "`headers` | object of strings | No".
- "The `url` value MUST be an absolute HTTP or HTTPS URL and MUST NOT contain user information or a fragment. Non-loopback endpoints MUST use HTTPS."
- "Header values are visible package data, not a portable secret mechanism. Plugins MUST NOT embed credentials or other secrets in `headers`."
- "Agent Plugins v1 defines no OAuth configuration or portable credential-reference fields. Authorization discovery, user interaction, and credential storage are client-managed."
- "If an individual server entry does not satisfy the requirements in §7.2.1, the client MUST skip that server and continue loading other servers and component types."
- Schema for a Streamable HTTP server: properties `type` (const `streamable-http`), `url`, `headers`; `"required": ["type", "url"]`; `"additionalProperties": false`.
- Compatible clients page (https://agent-plugins.org/compatible-clients), Grok Bot entry: "Grok Bot AI teammates you can give real work to. Bots can sign in to your tools, use them just like you do, and come back with finished work. Setup instructions Agent Skills MCP stdio, Streamable HTTP, legacy SSE". ChatGPT entry: "ChatGPT & Codex ... Agent Skills MCP stdio, Streamable HTTP". Cursor entry: "Cursor ... Agent Skills MCP stdio, Streamable HTTP, legacy SSE".

### B7. Private loading (https://developers.openai.com/plugins/quickstart.md, /plugins/deploy/connect-chatgpt.md, /plugins/build/plugins.md, /api/docs/guides/custom-mcp-server.md, help article 20001256)

- Quickstart: "Go to ChatGPT Plugins." / "Select the plus button, then **Add custom MCP server**." / "Review the risk warning and select **I understand and want to continue**." / "Select **Create as a plugin**."
- "Go to your personal plugins. The plugin you created from the MCP server should appear there." / "At the top of the homepage, switch the tab from **Chat** to **Work**." / "Start a new Work chat. In the prompt box, type `@` and select your plugin to invoke it directly."
- "Account and workspace policies apply to adding and using custom MCP servers."
- Custom MCP guide: "**Access:** Use ChatGPT on the web. Workspace permissions and security restrictions, including Lockdown, apply to adding and using custom MCP servers."
- Custom MCP guide: "Mixed authentication supports OAuth and no authentication. This means the initialize and list tools APIs use no auth, and tools use OAuth or no auth based on the security schemes set on their tool metadata."
- "Use Secure MCP Tunnel to connect a private MCP server in ChatGPT without exposing the server to the public internet. ... These testing options do not replace the public HTTPS endpoint required for plugin submission."
- "After the MCP server works—or immediately for a skills-only plugin—package and install the complete plugin from a local source: ... Add the plugin to a local marketplace and install it from the Plugins Directory."
- "After ChatGPT creates the connection, copy its technical ID from the browser URL. It starts with `plugin_asdk_app`."
- "The ChatGPT desktop app can read marketplace files from: a repo marketplace at `$REPO_ROOT/.agents/plugins/marketplace.json`; a legacy-compatible marketplace at `$REPO_ROOT/.claude-plugin/marketplace.json`; a personal marketplace at `~/.agents/plugins/marketplace.json`"
- "ChatGPT installs plugins into `~/.codex/plugins/cache/$MARKETPLACE_NAME/$PLUGIN_NAME/$VERSION/`. For local plugins, `$VERSION` is `local`"
- "Always include `policy.installation`, `policy.authentication`, and `category` on each plugin entry." / "Use `policy.installation` values such as `AVAILABLE`, `INSTALLED_BY_DEFAULT`, or `NOT_AVAILABLE`."
- "Public plugins are published once to the universal plugin directory shared by ChatGPT and Codex. Local and repo marketplaces are separate authoring, testing, and team-distribution sources, and their availability can vary by surface."
- "You must be a workspace admin to publish a plugin to your workspace." / "Go to ChatGPT Plugins. Select **Personal**. Find the plugin you want to publish and open its three-dot menu. Select **Publish**. Specify the workspace roles that should have access to the plugin."
- "Publishing a local plugin to your workspace doesn't publish it to the universal public Plugins Directory shared by ChatGPT and Codex."
- Help 20001256: "If you're a workspace owner or administrator with upload access: Go to Admin console, select the intended ChatGPT workspace, and open Plugins. Select Add. Select Upload plugin to upload your ZIP file."
- Help 20001256: "Upload plugins: Allows members to upload plugins. Off by default for Enterprise." / "Create plugins with MCPs: Allows members to create plugins that use MCP servers. Off by default for Enterprise."
- Help 20001256: "ChatGPT automatically uses your installed plugins when they’re relevant to your request. You can also select a plugin directly with an @ mention, select + and enter its name, or select Plugins in the composer."
- Help 20001256: "A plugin’s availability and features can vary depending on where you use it. Some tools, interactive views, or apps may be available only on desktop, web, or mobile."
- Help 20001256: "Workspace admins can import a plugin marketplace from a public or private GitHub repository and keep its plugins up to date with daily sync."

Local marketplace example (docs):

```json
{
  "name": "local-repo",
  "plugins": [
    {
      "name": "my-plugin",
      "source": {
        "source": "local",
        "path": "./plugins/my-plugin"
      },
      "policy": {
        "installation": "AVAILABLE",
        "authentication": "ON_INSTALL"
      },
      "category": "Productivity"
    }
  ]
}
```

Codex CLI (docs):

```bash
codex plugin marketplace add owner/repo
codex plugin marketplace add owner/repo --ref main
codex plugin marketplace add https://github.com/example/plugins.git --sparse .agents/plugins
codex plugin marketplace add ./local-marketplace-root
```

### B8. Voice (https://help.openai.com/en/articles/20001274-chatgpt-voice)

- "The Live option can listen and speak at the same time, making turn-taking and interruptions feel more natural. Live can also use web search and memory, show visual results through supported widgets, and work with text and images when those features are available for your account."
- "Live is designed for natural back-and-forth conversation and can use web search and memory, show visual results through supported widgets, and work with text and images in the same chat. Live can also use the plugins and connected apps available to your account. Live does not support video or screen sharing."
- "Use plugins in Live: During a Live conversation, ask ChatGPT to use a plugin available to your account. You may need to connect the app and sign in before it can be used. Your existing app permissions and workspace restrictions still apply."
- "On web and mobile, if an action needs your approval, Voice will prompt you to review it on screen. Use the on-screen controls to approve or decline; spoken approval is not supported."
- "Voice in Chat: ... Powered by GPT-Live, Voice in Chat is available on web, iOS, and Android. Live can also use the plugins and connected apps available to your account."
- "Using Voice does not change your access to plugins or connected apps. Existing data permissions and action restrictions continue to apply."
- "Both Advanced and Standard voice are retiring on December 11, 2026."

### B9. Server instructions (https://developers.openai.com/plugins/build/mcp-server.md)

Full passage: "MCP servers can also return an `instructions` field during initialization. ChatGPT and Codex use these instructions alongside tool metadata. Use server instructions for guidance that applies across tools, such as required tool sequences or shared rate limits. Keep the most important details in the first 512 characters. Do not repeat every tool description or try to change the model's personality."

Docs example:

```typescript
const server = new McpServer(
  { name: "acme-projects", version: "1.0.0" },
  {
    instructions:
      "Before updating a project, call get_project to confirm its ID and current status.",
  }
);
```

## C. Grok / xAI / Cursor

### C1. Consumer connectors (https://docs.x.ai/grok/connectors.md, https://docs.x.ai/grok/connector-management.md, https://docs.x.ai/grok/connectors/custom-mcp-tunneling.md)

- "Connectors are available to all Grok users and let Grok access your external tools and data sources directly within a conversation."
- "To add a custom MCP connector: 1. Go to grok.com/connectors. 2. Click **New Connector**, then select **Custom**. 3. Enter the MCP server URL and complete any required authentication."
- "Grok will discover the tools your MCP server exposes and make them available in conversations, just like the built-in and catalog connectors."
- "Your MCP server must be reachable over the public internet."
- "Once connected, Grok can use the connector's tools automatically whenever your questions relate to that service."
- "**On Grok Business and Enterprise plans, a team admin must add a connector in the cloud console before team members can connect and use it.**"
- "To add a custom MCP server: 1. On the connectors page, click **+ Add Connector**. 2. Select **Other** and enter your MCP server URL. 3. Complete any required authentication."
- "**Configure** — Open a connector's settings to adjust access controls, allowed sites, or other service-specific options."
- Grok overview (https://docs.x.ai/grok/overview.md): "**Connect your tools** so Grok can reach your email, files, and calendar right inside a chat."

### C2. Consumer Skills and Automations (https://x.ai/news/grok-skills, https://x.ai/news/grok-automations, https://x.ai/news/grok-connectors, https://x.ai/grok)

- Skills post (May 18, 2026): "Today, we're launching Skills. Teach Grok something once and it remembers across every conversation. No more repeating your preferences, formatting rules, or workflow steps."
- "Every Grok account ships with built-in skills from xAI, with no setup required. If you want to customize one, just override it with your own version. Yours always takes priority."
- "Creating a skill takes seconds. Describe it in conversation, upload a file, or write one from scratch. Invested time perfecting a format or workflow? Just ask Grok to save everything it learned as a skill so you never have to explain it again."
- "Skills are live now on Grok 4.3 across grok.com, iOS, and Android."
- Automations post (Jul 16, 2026): "Today, we're introducing Automations: jobs Grok runs on its own. Describe the work once, choose when it runs, and Grok takes it from there ... Automations are available on grok.com and in the Grok app on iOS and Android."
- "An automation's instructions read like any chat message: describe what you want, attach files for context, add connectors and skills, and pick a mode. Name it, save it, and from then on every run is a fresh request: same instructions, current data."
- "Instructions can also point at your tools directly: type @ to mention a connector, and Grok uses it on every run."
- "Schedules run once, daily, weekdays, weekly, monthly, or yearly, at a time you choose in your timezone"
- "Create your first automation at grok.com/automations. Scheduled automations are available to everyone; email triggers are included with SuperGrok."
- Connectors post (May 6, 2026): "In addition to all the connectors above, we’re also launching Bring Your Own MCP: Connect any custom Model Context Protocol server to Grok."
- "Web: Sign in, click the + button, select Connectors, and click + Add connector to get started." / "iOS and Android: Go to Settings → Connectors and connect the services you want to use with Grok."
- x.ai/grok feature list: "Real-time web search | Answers grounded in live sources across the web"; "Live 𝕏 integration | Breaking news, trends, and posts as they happen"; "Memory across chats | Remembers your preferences and past conversations"; "Custom instructions | Tailor responses to your style and needs".

### C3. grok.com release notes (https://grok.com/release-notes; full text in `grok-release-notes.json`)

- 2026-10-03, Connectors: "Connector apps now appear right where Grok places them in its answer, instead of above it." / "When Grok needs more than one connector, a single card lists them all. Connect the ones you want, skip the rest, and continue." / "If a connected app's sign-in has expired, the card offers Reconnect instead of failing."
- 2026-10-03, Sharing: "Interactive app cards in shared chats are view-only and can't use your connectors."
- 2026-10-03, Grok Bot: "Approval requests now offer Always allow, Allow once, or Deny. Long summaries are trimmed, with a toggle to view the full request."
- 2026-10-03: "Grok Bot is now available on grok.com to SuperGrok Plus subscribers as well as SuperGrok Heavy."
- 2026-10-03, Automations: "Add Trigger only lists triggers for connectors you can use."
- 2026-09-26, Connectors: "Fixed connector apps crashing when you tap Edit, and fullscreen apps opening behind other content."
- 2026-09-26, Settings: "If a custom instructions save is rejected, you now see why and your edit stays in place."
- 2026-09-12, Connectors: "When Grok needs a connector you haven't linked, it asks right in the conversation: connect, skip, or continue without leaving the chat."
- 2026-09-12: "When a connector tool fails, the card explains what went wrong in plain language instead of showing raw output."
- 2026-08-29, Chat: "Connect your financial accounts under Connectors and ask Grok about your transactions with @Finance."
- 2026-08-15: "Voice mode now works in project conversations."
- 2026-08-01, Projects: "New project config tab for instructions and automations on the project canvas."
- 2026-07-25, Projects: "Sidebar projects sort by last use, and typing in project instructions no longer jumps to the chat composer."
- 2026-07-16, Automations: "**Connectors and skills** — Automations can use your connected apps and custom skills, so Grok can read your email, check your calendar, and follow your workflows."
- 2026-06-20, Skills & connectors: "Manage your skills and connectors right from the composer." / "The connectors submenu stays open while you pick tools." / "Clearer tool-selection state for MCP connectors."
- 2026-06-13: "You can now edit your saved memories from the memory summary in Settings."
- 2026-05-18, Skills: "Teach Grok something once and it remembers across every conversation. Skills are persistent expertise — formatting rules, workflow steps, document styles — that Grok applies automatically so you never repeat yourself." / "Every account ships with built-in skills from xAI, and you can create your own in seconds. Skills are available now on Grok 4.3 across web, iOS, and Android."
- 2026-05-16, Skills: "Polish across the Skills page, detail view, query menu, and upload dropzone." / "Skills now work inside Projects."
- 2026-05-16, Connectors: "Improved the tool permission buttons." / "Clear error shown when trying to connect a locally hosted MCP server."
- 2026-05-16, Projects & sharing: "Fixed a project's persona sticking when starting a new chat."
- 2026-05-02, Connectors: "Improved authorization for bring-your-own MCP servers, including GitHub App installation."
- 2026-05-02, Skills: "A built-in skill is now only hidden when you have your own skill with the same name."
- 2026-04-04, Connectors: "MCP connectors stay available when their OAuth token expires, with clearer auth errors."
- 2026-03-21, Connectors: "Unavailable MCP connectors are no longer offered by default."
- 2025-12-09: "Connector setup dialog for projects"

### C4. Grok Bot (https://docs.x.ai/grok-bot/skills-routines-and-automations.md, https://docs.x.ai/grok-bot/computer-and-apps.md, https://docs.x.ai/grok-bot/approvals-security-and-privacy.md, https://x.ai/changelog/bot, https://x.ai/bot/marketplace/submit-a-plugin)

Skills:

- "A **skill** is a reusable set of instructions for how to do a task."
- "A skill captures steps, decision rules, expected output, and safety boundaries. Skills are available across your Bots, although a Bot may need the relevant app or login to use one."
- "A useful skill states: 1. When to use it 2. Required inputs and access 3. The sequence of work 4. How to validate the result 5. What to return 6. What requires approval"
- "Use **Connect apps** in the sidebar to discover and install supported apps and packaged skills. To use a skill, ask the Bot for it by name; use `@` for Bots, groups, routines, and apps."
- "Private skills are one library shared by all your Bots."
- "A skill needs a description before you can publish it, because teammates and their Bots use the description to decide when it applies."

Apps and custom connectors:

- "In chat, type `@` to attach the app to the task."
- "A Bot can also add an MCP server that isn't in the catalog, by URL or by a command that runs on its computer"
- "To add one yourself in the desktop app, choose **Add a custom connector** at the bottom of **Connect apps**. Enter a **Name**, then pick a **Type**: **Remote HTTPS** takes a **Server URL**, with optional **HTTP headers** and an OAuth **Client ID** (a **Client Secret** field appears once you enter one); **Command** takes a **Command** and its **Arguments**. Choose **Add plugin** to save it. If your team admin's MCP policy blocks the server, it can't be saved."
- "**Apps are account-wide.** A connected app is available to every Bot you run."
- "**App logins stay off the computer.** OAuth tokens are held on Cursor's connector backend, and the Bot invokes tools without receiving them."
- "**Team policy applies.** An app blocked by your team's connector policy shows **Disabled by team admin**"
- Team setup lives "on the dashboard's Plugins & MCPs page" (https://cursor.com/dashboard/plugins).

Approvals:

- "Auto Review checks each action your Bot is about to take, for example before it runs a command, uses a connected app, or uses its computer. Most actions run on their own. When one needs your OK, the Bot shows an approval card in your chat with the proposed operation and its inputs, and waits for your answer. An action that matches one of your **Ask first** rules always gets a card."
- "**Allow once:** the Bot does the action now. No rule is saved."
- "**Always allow:** the Bot does the action now and saves an Allow rule to your Custom Rules, so similar actions run on their own."
- "**Deny:** the Bot doesn't do it. It won't try that action again or ask you about it until you send another message."
- "Auto Review takes into account what you asked for in your own messages. Text from somewhere else, such as an email or a web page, doesn't count as your request."

Changelog entries (https://x.ai/changelog/bot):

- November 18, 2026, v1.2.3 "Tool permissions and routine reconnect cards": "Connector pages let you set each tool to Always allow, Auto-review, Needs approval, or Blocked. 0.70.2+ Requires Grok Bot 0.70.2 or later"; "Clicking a message button in an MCP App puts its text in the chat box, ready for you to send."; "Each turn keeps its own MCP App card, so a later card no longer replaces an earlier one."
- November 16, 2026, v1.2.0: "Inline MCP App cards fill the conversation width and expand to their full height, so tall widgets are no longer cut off."
- November 5, 2026, v0.79.2: "Apps that a connector returns inside its answer show as interactive cards in the chat."; "Auto-review cards say what paused an action: your Ask first rule, your team's Ask first rule, or your Needs approval setting."
- October 26, 2026, v0.77.0: "Approval cards name a connector by its service, adding the account when two accounts share a name."
- October 22, 2026, v0.75.2: "Connect Apps shows each plugin's own logo, and setting up a plugin with your own OAuth client lists the callback URLs to register."
- October 11, 2026, v0.70.2 "Bot email addresses, X search, and in-chat apps": "Connectors that come with an app, such as Figma, Notion, and Canva, can show it as an interactive card in the chat."

Submit form (https://x.ai/bot/marketplace/submit-a-plugin):

- "Distribute your plugin or MCP server to Grok (coming soon), Grok Bot, and Cursor users. Submit it below and we'll review it for the marketplace."
- Fields: "First Name", "Last Name", "Work Email", "Organization Name", "Organization Handle" ("Unique organization handle, no spaces or capitalization"), "Website URL", "Logotype URL" ("1:1 SVG or PNG with a background plate"), "Where do you want to be listed?" ("Grok (coming soon)", "Grok Bot", "Cursor"), "MCP Server URL or Public GitHub Repository", "Brief Description", "Testing Instructions", "I've tested this plugin locally and in-app and confirmed it works as expected".
- "By clicking “Submit Plugin”, you agree to the Publisher Terms."

Search:

- "Bots can search and read what's public on X without you connecting an X account. Ask a Bot to search posts, open a post from its link, read an account's posts and mentions, see who quoted or reposted a post, count recent posts on a topic, or check trends and news."
- "This access is read-only and doesn't sign in as you."
- API docs (docs.x.ai/llms-full.txt): "You can combine multiple tool types in a single session configuration, including server-side tools (web search, X search, collections, MCP) and client-side function tools:" and "Send requests with multiple server-side tools active simultaneously, enabling comprehensive analysis with web search, X search, and code execution tools working together".

### C5. Cursor plugin format (https://cursor.com/docs/reference/plugins.md, https://cursor.com/docs/plugins.md, https://cursor.com/docs/mcp.md)

- "Cursor loads plugins in two formats, identified by their manifest location:" "Agent Plugins (open standard) | `plugin.json` at the plugin root | Skills, MCP servers" and "Cursor Plugins | `.cursor-plugin/plugin.json` | Skills, MCP servers, rules, agents, commands, hooks, variables".
- "A plugin that conforms to the Agent Plugins specification loads in Cursor. Cursor does not expand the standard's `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` variables in `mcp.json`"
- "Every Cursor Plugin requires a `.cursor-plugin/plugin.json` manifest file."
- "`name` | string | Plugin identifier. Lowercase, kebab-case (alphanumerics, hyphens, and periods). Must start and end with an alphanumeric character. Examples: `my-plugin`, `prompts.chat`"
- Optional fields: `description`, `version`, `author` ("`name` (required), `email` (optional)"), `homepage`, `repository`, `license`, `keywords`, `logo`, `rules`, `agents`, `skills`, `commands`, `hooks`, `mcpServers` ("Overrides default `mcp.json` discovery."), `variables`.
- Component discovery: "Skills | `skills/` | Each subdirectory containing a `SKILL.md` file"; "Rules | `rules/` | All `.md`, `.mdc`, or `.markdown` files"; "Commands | `commands/` | All `.md`, `.mdc`, `.markdown`, or `.txt` files"; "MCP Servers | `mcp.json` | Parsed for server entries"; "Root Skill | `SKILL.md` at plugin root | Treated as a single-skill plugin (only if no `skills/` dir and no manifest `skills` field)".
- "If a manifest field **is** specified (e.g., `"skills": "./my-skills/"`), it **replaces** folder discovery for that component. The default folder is not also scanned."
- Skill frontmatter: "`name` | string | Skill identifier (lowercase, kebab-case)"; "`description` | string | Description of what the skill does and when to use it".
- Rule frontmatter: "`description`", "`alwaysApply` | boolean | If `true`, rule applies to all files. If `false`, rule is available on request.", "`globs`".
- "Both formats place `mcp.json` at the plugin root. Agent Plugins use the standard's schema and declare each server's transport. Cursor Plugins can use Cursor variables and infer the transport from `command` or `url`."
- "Plugin MCP servers appear with a `plugin-` prefix followed by the plugin and server names. For example, the `postgres` server in a plugin named `my-plugin` shows as `plugin-my-plugin-postgres` in approval prompts."
- "A single Git repository can contain multiple plugins using a **marketplace manifest**. Place it at `.cursor-plugin/marketplace.json` in the repository root."
- "Plugins are reviewed by the Cursor team." / "Push your plugin to a public Git repository." / "Go to cursor.com/marketplace/publish and submit your repository link."
- Team marketplaces: "Team marketplaces are available on Teams and Enterprise plans. They can distribute Agent Plugins and Cursor Plugins through the same marketplace." / "Go to **Dashboard -> Plugins & MCPs**." / "**Import from Repo** accepts GitHub, GitLab, Bitbucket, and Azure DevOps URLs."
- Installation modes: "**Default Off**", "**Default On**", "**Required**".
- OAuth (docs/mcp.md): "Cursor supports OAuth for servers that require it. Sign-in uses the authorization code flow with PKCE. Cursor reads the server's protected resource metadata (RFC 9728) to find its authorization server and resource indicator (RFC 8707)."
- Static OAuth fields in `mcp.json` `auth`: "**CLIENT_ID** | Yes"; "**CLIENT_SECRET** | No"; "**scopes** | No". Redirect: "**Web and Cursor Agents**: `https://www.cursor.com/agents/mcp/oauth/callback`".

Cursor Plugin tree (docs):

```text
my-plugin/
├── .cursor-plugin/
│   └── plugin.json        # Required: Cursor Plugin manifest
├── rules/                 # Cursor rules (.mdc files)
│   ├── coding-standards.mdc
│   └── review-checklist.mdc
├── skills/                # Agent skills
│   └── code-reviewer/
│       └── SKILL.md
├── agents/                # Custom agent configurations
│   └── security-reviewer.md
├── commands/              # Agent-executable commands
│   └── deploy.md
├── hooks/                 # Hook definitions
│   └── hooks.json
├── mcp.json               # MCP server definitions
├── assets/                # Logos and static assets
│   └── logo.svg
├── scripts/               # Hook and utility scripts
│   └── format-code.py
└── README.md
```

Agent Plugin tree (docs):

```text
my-plugin/
├── plugin.json            # Required: Agent Plugins manifest
├── skills/                # Agent Skills
│   └── code-reviewer/
│       └── SKILL.md
└── mcp.json               # MCP server definitions
```

Cursor remote MCP example with a variable (docs):

```json
{
  "mcpServers": {
    "example-api": {
      "url": "https://mcp.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ${API_TOKEN}"
      }
    }
  }
}
```

Cursor marketplace manifest (docs):

```json
{
  "name": "my-marketplace",
  "owner": {
    "name": "Your Org",
    "email": "plugins@yourorg.com"
  },
  "metadata": {
    "description": "A collection of developer tool plugins"
  },
  "plugins": [
    {
      "name": "plugin-one",
      "source": "plugin-one",
      "description": "First plugin"
    },
    {
      "name": "plugin-two",
      "source": "plugin-two",
      "description": "Second plugin"
    }
  ]
}
```

### C6. Grok Build (https://docs.x.ai/build/features/skills-plugins-marketplaces.md, https://x.ai/news/grok-plugin-marketplace)

- "Grok is fully compatible with Claude Code with zero configuration needed."
- "Grok automatically reads Claude Code marketplaces, plugins, skills, MCPs, agents, hooks, and instruction files (`CLAUDE.md`, `Claude.md`, `CLAUDE.local.md`, and `.claude/rules/`) alongside `.grok/`. No extra setup is needed."
- "Grok discovers skills from: `./.grok/skills/` (walked up to the repo root); `~/.grok/skills/`; Any enabled plugin's `skills/` directory; Extra paths under `[skills] paths` in `~/.grok/config.toml`"
- "`SKILL.md` starts with YAML frontmatter. Extra keys are ignored."
- Frontmatter: "`name` | Identifier. Directory name if omitted."; "`description` | What it does and when to use it. First body paragraph if omitted."; "`when-to-use` | Extra trigger phrases. Alias: `when_to_use`."; "`allowed-tools` | Does not grant or restrict tools."; "`user-invocable` | Show as a slash command. Default `true`. `false` hides it from you and from the model. Only the literal `true` counts; `yes` is false."; "`disable-model-invocation` | Slash command only; no automatic invoke. Default `false`."
- "Grok accepts `model`, `effort`, `license`, and `compatibility` and does not apply them."
- "Plugins extend Grok with additional skills, agents, hooks, MCP servers, and LSP servers."
- Plugin marketplace post (Jun 11, 2026): "A plugin bundles skills, slash commands, agents, hooks, MCP servers, and LSPs into one installable package." / "The marketplace is an open catalog. If you've built a plugin you want to share, submit a pull request to xai-org/plugin-marketplace."

### C7. MCP Apps client list (https://modelcontextprotocol.io/extensions/apps/overview.md)

- "MCP Apps are currently supported by Claude, Claude Desktop, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam, and Archestra.AI. See the client matrix for the full list of extension support across clients."

### C8. Third-party reports on Grok skill upload (unverified, not xAI)

- testingcatalog.com (published 2026-03-28, before launch): "A separate upload dialog supports importing skills via .zip, .skill, and .md files, a format convention notably similar to what Anthropic uses for Claude's own skill system"; "Accompanying UI mockups reveal a skill creation dialog with three fields, Name, Description, and Instruction".
- beginnersinai.org: "The other path is the Import button. Grok accepts three file types: .zip, .skill, and .md."
