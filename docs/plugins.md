# Skills and plugin packages

The server gives an AI host the bet365 tools. This page covers the other half: the instructions that tell the host's model how to use those tools, and the three packages that carry them to Claude, ChatGPT and Grok.

Status: internal prototype with synthetic accounts, not registered with any directory. Nothing on this page has been installed in a signed-in host. See [What is not verified](#what-is-not-verified).

The format research behind this page, with the vendor quotes, is in [research/plugin-formats.md](research/plugin-formats.md) and section H of [research/mcp-protocol.md](research/mcp-protocol.md).

## What a skill is

A skill is a folder with one file, `SKILL.md`. The file starts with two lines of metadata, `name` and `description`, and then holds plain instructions for the model.

A host does not read every skill at the start of a chat. It shows the model each skill's name and description only. When the customer's request matches a description, the host loads that skill's full text. OpenAI describes it this way: "The model first sees skill metadata, including the name and description. It loads the complete instructions when the user's request matches the skill or the user invokes it directly." ([OpenAI, how skills activate](https://developers.openai.com/plugins/concepts/skills#how-skills-activate)). Claude's documentation says the same of Claude ([Claude skills overview](https://claude.com/docs/skills/overview)).

Two things follow:

- The `description` is the only part the model sees before it decides. It is written as the situations a customer would be in and the words they would use, not as a summary of the file.
- A skill costs nothing in a chat where it does not apply, so each one can be specific.

The file format is the same on every host. It is defined by the [Agent Skills specification](https://agentskills.io/specification), not by MCP.

## Why the server's `instructions` are not enough

An MCP server can return an `instructions` string when a host connects. This server does (`SERVER_INSTRUCTIONS` in `src/server.ts`). The specification calls the field "Optional natural-language guidance for LLMs on how to use this server effectively" ([MCP specification, server/discover](https://modelcontextprotocol.io/specification/2026-07-28/server/discover#discoverresult)). It does not say what a host must do with it.

In the research for this repository, only OpenAI's documentation says its host reads the field, and it adds a warning about length: "Keep the most important details in the first 512 characters." ([OpenAI, build an MCP server](https://developers.openai.com/plugins/build/mcp-server#create-the-server)). So the instructions cannot hold a full workflow, and on any host they may not reach the model at all.

Both vendors that document plugins say where the workflow belongs:

- Anthropic: "A connector alone leaves Claude to work out your workflow from tool names. The skill is where you put the sequence, the defaults, and what good output looks like." ([Claude, build a plugin](https://claude.com/docs/plugins/build))
- OpenAI: "Use the server for live data, authentication, authorization, and controlled actions. Use the skill for tool sequences, decision points, output requirements, examples, templates, and other reusable guidance." ([OpenAI, build skills](https://developers.openai.com/plugins/build/skills#create-a-skill))

A skill is guidance, not a control. Everything that must hold is enforced by the server whatever the model does: only the customer approves a bet, one quote becomes at most one bet, the allowance and the limits are checked, and what is unavailable where the customer is stays unavailable. The skills cover what the server cannot see, which is what the assistant says around the tool calls.

## The five skills

They live in `skills/<name>/SKILL.md`. Every package gets an exact copy.

| Skill | When the host loads it | The rule that matters most |
|---|---|---|
| `bet365-placing-a-bet` | The customer asks for odds, wants a slip priced, asks to place, check, cash out or edit a bet, or asks why a bet did not go through | `place_bet` only when the customer clearly asks to place that exact slip. The customer approves on bet365, and the assistant never says a bet is placed before `get_bet_status` says so. A refusal is explained, never worked around. |
| `bet365-team-news` | Only when the customer asks for news about a game, or presses the event card's team news button | Public sources with a name and a publication time, sorted into "confirmed" and "reported". Never a recommendation, and never a word about which way the news points. |
| `bet365-betting-review` | The customer asks how their betting has gone | The net result comes first and is stated plainly when it is a loss. The review describes the past and is never turned into advice to bet more or a way to win it back. |
| `bet365-alerts` | The customer asks to be told when something happens, or asks what alerts they have | Only an alert the customer asked for. It arrives as a bet365 app notification, not in the chat, and a triggered alert is never a reason to suggest a bet. |
| `bet365-getting-started` | The customer has just connected bet365, or asks what they can do here | What is available is read from tool results, not guessed, and the customer is not pushed to bet. ChatGPT also runs this skill when someone chooses setup after installing. |

### Changing a skill

Edit the file in `skills/`, then run `npm run plugins` and commit the regenerated packages with it. `test/plugins.test.ts` holds the rules every host applies:

- The frontmatter has exactly `name` and `description`. Some hosts refuse a file with any other key.
- `name` equals the folder name: lowercase letters, digits and hyphens, at most 64 characters.
- `description` is one line of at most 1,024 characters, with no `: ` in it, so every YAML parser reads it the same way.
- The file is under 500 lines.

The test also holds two writing conventions, so that a tool that is renamed or removed cannot be left behind in a skill:

- A backticked `snake_case` word in a skill is a tool name and must be in `ALL_TOOLS` (`src/platforms/tools.ts`). Write other values, such as a status, in double quotes.
- A backticked word in capitals is an error code and must be in `ERROR_CODES` (`src/canonical/errors.ts`).

Tools are named bare (`place_bet`), never with a host's prefix, because each host prefixes tool names differently.

## The three packages

`npm run plugins` writes one folder per host. The folders are committed.

| Host | Folder | Files | How the server is declared |
|---|---|---|---|
| Claude | `platform-packages/mcp-claude/plugin/` | `.claude-plugin/plugin.json`, `.mcp.json`, `skills/`, `README.md` | `"type": "http"` and the URL. No auth fields: each person connects it and signs in through the server's own sign-in page. |
| ChatGPT | `platform-packages/mcp-openai/plugin/` | `plugin.json`, `mcp.json`, `skills/`, `assets/` | `"type": "streamable-http"`, the URL, and OpenAI's auth type `"mixed"`: odds tools work signed out, account tools ask for sign-in. |
| Grok Bot and Cursor | `platform-packages/mcp-grok/plugin/` | `plugin.json`, `mcp.json`, `skills/` | `"type": "streamable-http"` and the URL, nothing else. |

The ChatGPT and Grok packages use the portable [Agent Plugins](https://agent-plugins.org/llms.txt) layout. They cannot share one `mcp.json`: OpenAI puts its auth setting inside the server entry, and the Agent Plugins specification says an unknown field makes a server entry invalid for other clients. Claude's `.mcp.json` is a different format again (OpenAI: "Don't just rename `.mcp.json`").

The Claude package has no `bin/` folder, because a top-level `bin/` stops claude.ai installing a plugin.

## Build

```bash
npm run plugins                 # write the three committed folders
npm run plugins -- --check      # write nothing; exit 1 if the folders are out of date
node --import tsx --test test/plugins.test.ts
```

The MCP URL in each package is `proposedCorporateDevOrigin` + `route` from that package's `profile.json`. The version is the one in the root `package.json`.

The committed packages point at `https://bet365-mcp.innovation3.dev.lb.local`, the proposed internal host. It is not live, and a host's cloud could not reach it if it were. To try a package, build one against a deployment the host can reach, into the git-ignored `scratch/` folder:

```bash
npm run plugins -- --origin https://<your-deployment> --out scratch/plugins --zip
```

| Option | What it does |
|---|---|
| `--origin https://host` | Replaces the origin from `profile.json`. The environment variable `PLUGIN_ORIGIN` does the same; the option wins. Plain `http` is accepted for `localhost` only. |
| `--out <dir>` | Writes `<dir>/<package>/plugin/` instead of `platform-packages/<package>/plugin/`. |
| `--zip` | Also writes `<out>/bet365-claude.zip`, `bet365-chatgpt.zip` and `bet365-grok.zip`. Each holds one top-level folder, `bet365/`. Use it with `--out`: without it the archives land in `platform-packages/`, where they should not be committed. |
| `--check` | Compares instead of writing. A file that is missing, different, or not produced by the generator fails it. |

## Install a package privately for testing

All of this is with synthetic accounts. None of it lists the plugin anywhere public.

### Claude

- **Your own account:** in claude.ai go to Customize > Plugins > Add > Upload plugin and select `bet365-claude.zip`. Then open the plugin's Connectors tab, connect the server and sign in. Installing the plugin does not connect anything by itself.
- **A whole organization:** an Owner goes to Organization settings > Plugins & skills, adds the same zip with Upload a plugin, and sets who can install it.
- **Claude Code:** `claude --plugin-dir scratch/plugins/mcp-claude/plugin`. The skills appear as `/bet365:bet365-placing-a-bet` and so on, and `/mcp` shows the connection. Claude Code runs on your machine, so a package built with `--origin http://localhost:3365` works against `npm run dev`.
- **Check the folder first:** `claude plugin validate platform-packages/mcp-claude/plugin`.

Sources: [build a plugin](https://claude.com/docs/plugins/build), [what each app loads](https://claude.com/docs/plugins/platform-support.md), [organization settings](https://claude.com/docs/plugins/admin.md).

### ChatGPT

- **A workspace:** a workspace admin opens Admin console > Plugins > Add > Upload plugin and uploads `bet365-chatgpt.zip`.
- **One machine:** list the plugin folder in a local marketplace file, `~/.agents/plugins/marketplace.json`, and install it from the Plugins Directory in the ChatGPT desktop app. OpenAI's page gives the file's shape.
- **The connector alone, without the skills:** on chatgpt.com/plugins choose the plus button, then Add custom MCP server, and enter the `/mcp/chatgpt` URL.

ChatGPT calls the server from OpenAI's cloud, so the URL must be one it can reach. OpenAI's current policy on real-money gambling is recorded in `platform-packages/mcp-openai/README.md`; testing with synthetic accounts does not change it.

Sources: [build plugins](https://developers.openai.com/plugins/build/plugins.md), [quickstart](https://developers.openai.com/plugins/quickstart), [submission fields and limits](https://developers.openai.com/plugins/deploy/submission.md).

### Grok

- **grok.com:** add the `/mcp/grok` URL as a custom connector (grok.com/connectors > New Connector > Custom). Then add each skill by hand under Skills. xAI's launch post says a skill can be made by describing it, uploading a file or writing it from scratch, but xAI documents no upload format, so the dependable route is to paste the text of each `SKILL.md`. The server must be reachable from the public internet.
- **Grok Bot and Cursor:** the package is the Agent Plugins layout. Cursor's reference says it loads that layout, and agent-plugins.org lists Grok Bot as a client. Distribution is through xAI's marketplace form, which is a submission and needs the approvals in `platform-packages/mcp-grok/README.md` first.
- **Grok Build, xAI's command line tool:** xAI says it reads Claude Code plugins with no changes, so the Claude package is the one to try there.

Sources: [custom connectors](https://docs.x.ai/grok/connectors#custom-mcp-connectors), [Skills launch post](https://x.ai/news/grok-skills), [marketplace form](https://x.ai/bot/marketplace/submit-a-plugin), [Cursor plugin reference](https://cursor.com/docs/reference/plugins.md), [clients of Agent Plugins](https://agent-plugins.org/compatible-clients), [Grok Build skills and plugins](https://docs.x.ai/build/features/skills-plugins-marketplaces.md).

## What is not verified

Checked on 2026-11-21:

- `test/plugins.test.ts` passes: frontmatter, limits, tool names and error codes, the three manifests, and that the committed folders match the generator.
- `claude plugin validate` (Claude Code 2.1.330) passes on the Claude package and finds all five skills and the server entry.
- `unzip` lists and verifies the three archives.

Not checked:

- **Nothing has been installed in a signed-in host.** Not claude.ai, ChatGPT, grok.com, Grok Bot or Cursor. The packages are built from the vendors' documentation.
- Whether each host loads the right skill at the right moment. That depends on how its model reads the descriptions, and it needs trying with real requests.
- ChatGPT's `"mixed"` auth block. OpenAI documents the value but shows no complete example of it. Ours is their OAuth example with the type replaced and no `client` settings.
- Whether a ChatGPT upload accepts the package without `supportURL`, `privacyPolicyURL` and `termsOfServiceURL`. They are required for directory review and are left out because there are no true values yet.
- OpenAI's pages give two limits for a manifest `description`, 4,000 and 1,024 characters. Ours is under the lower one.
- Any way to upload a skill file to grok.com. Third-party reports name `.zip`, `.skill` and `.md`; xAI has published nothing.
- The team news skill uses the host's own search tool. What each host's search returns, and whether it is available next to a connector, was not tried.

## The MCP Skills extension

MCP has an extension for a server to serve skills itself, so that a connector could bring its own skills with no package: [Skills extension overview](https://modelcontextprotocol.io/extensions/skills/overview). Its proposal, [SEP-2640](https://modelcontextprotocol.io/seps/2640-skills-extension), is Final. The extension is at the Beta stage, which means it is usable and can still change ([ext-skills repository](https://github.com/modelcontextprotocol/ext-skills)). The TypeScript SDK this server uses has it as `@modelcontextprotocol/server/ext/skills` ([SDK guide](https://ts.sdk.modelcontextprotocol.io/v2/servers/skills)).

No host loads skills from a connector today. In the [client support matrix](https://modelcontextprotocol.io/extensions/client-matrix) Claude has no mark for Skills and Grok has no row. ChatGPT is marked partial, but the working group's own list says "Skill import at plugin submission was rolled back in November 2026 until support ships across ChatGPT and Codex" ([implementations list](https://github.com/modelcontextprotocol/ext-skills/blob/92eca3c51d8ccb2200d573c26634350436f70a00/docs/implementations.md#L110)).

That is why the skills ship in packages for now. The `skills/` folder is already in the layout the SDK reads, so serving it from this server later is a small change in `buildServer` (`src/server.ts`). Doing it today would change nothing in any of the three hosts.

## Before any submission

Each package is missing things a directory requires and that have no true value yet: a licence, support, privacy and terms URLs, an approved icon. The list for each host is in the "Plugin package" section of its README:

- `platform-packages/mcp-claude/README.md`
- `platform-packages/mcp-openai/README.md`
- `platform-packages/mcp-grok/README.md`
