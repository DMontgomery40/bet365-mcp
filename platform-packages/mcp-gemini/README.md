# bet365 MCP — Google / Gemini adapter

This private repository owns the Google / Gemini connector profile, registration evidence and icon assets. The shared server and canonical mappings live in [mcp-core](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core). The current executable profile is still in `mcp-core/src/platforms/`; this repository is the platform release package while the source split and approved build pipeline are completed.

- MCP path: `/mcp/gemini`
- Proposed internal dev URL: `https://bet365-mcp.innovation3.dev.lb.local/mcp/gemini` (not live)
- Authentication: HTTP 401 on protected tools (OAuth 2.1 + PKCE; required DCR `registration_endpoint` + 6 `oauth-redirect*.googleusercontent.com/{r,a}/*` redirect patterns on Google Connected Apps Platform; CIMD/DCR with `https://antigravity.google/oauth-callback` on Antigravity; HTTP 401 `dynamic_discovery` + loopback on Gemini CLI)
- Cards: MCP Apps (`io.modelcontextprotocol/ui`) on Google Connected Apps (Gemini/Search) and Antigravity App `v2.34+` (`src/server.ts` includes `'data:'` in CSP `resourceDomains` for the embedded bet365 logo); pure text mode only when a `2026-07-28` client declares capabilities without MCP Apps (`cardMode: 'negotiate'`; 2025-era clients such as Gemini CLI `0.67.0` receive the cards default with main lines still in `TextContent`)
- Status: synthetic prototype only; no bet365 customer data, live wagering or external connector registration

The internal dev host is not reachable from external SaaS by assumption. Do not replace a Vercel connector URL until the private dev service is live and an authorized client has verified it. An external-facing connector needs a separate reviewed ingress and product approval. Connected Console registration and marketplace acceptance remain unverified.

Google's MCP surfaces (checked 2026-11-23 against primary docs; full detail in mcp-core's `docs/research/google.md` and `docs/per-lab.md`):

- **Google Connected Apps Platform (Gemini app, `gemini.google.com/devmode`, Search; Google Connected Console):** Streamable HTTP only (max MCP `2025-11-25`, stateless `405` on `GET` supported, `User-Agent: Google`), OAuth 2.1 + PKCE + required DCR `registration_endpoint`, ingests server `instructions` into the model system prompt, does not yet consume `structuredContent` (tools serialize facts in `TextContent`), and supports MCP Apps `ui://` cards (`text/html;profile=mcp-app`, 15 MB per resource / 100 MB cumulative, explicit `data:` in CSP). Connected Apps Policy explicitly permits age-restricted services including real-money gaming/gambling only with age-gating, verification procedures, compliance with surface policies, and `destructiveHint: true` / HITL on financial transactions.
- **Google Antigravity (Desktop App `v2.34+`, IDE, IDE extensions, `agy` CLI):** Streamable HTTP only (`url` or `serverUrl`; legacy SSE and `httpUrl` unsupported), CIMD/DCR OAuth 2.1, lazy tool loading by default with per-tool `eager: true`, server `instructions` cached to `instructions.md`, and MCP Apps inline in chat (`_meta.ui.resourceUri`, up to 800 px) with plain-text fallback on CLI and IDE.
- **Gemini CLI (`gemini` `0.67.0`):** Streamable HTTP (`url` + `type: "http"`, deprecated `httpUrl`), SSE or stdio, bundled SDK `2025-06-18`, terminal text only; `oauth: { enabled: true }` lists `bet365` under `/mcp auth` while keeping anonymous lookups working.

`profile.json` records the intended route and status. `assets/` contains full-wordmark square icons at 192 and 512 px; the [approved internal master asset](https://gitlab.com/hillsidetech/digital-transformation/agentops/brand-assets) is still awaiting access, so the current files are provisional. The detailed size and source record is in [mcp-core's brand notes](https://gitlab.com/hillsidetech/innovation/bet365-mcp/mcp-core/-/blob/main/docs/brand-assets.md).

## Plugin and extension packages

Google uses two on-disk bundle formats across its developer tools, so `npm run plugins` generates both from the same six skills in mcp-core's `skills/` folder. Neither folder should be edited by hand.

### 1. Antigravity plugin (`plugin/`)

Kept free of `gemini-extension.json` and `mcp.json` so `agy plugin validate --strict` emits no multi-tool warnings.

| Path | What it is |
|---|---|
| `plugin/plugin.json` | The manifest (`https://antigravity.google/schemas/v1/plugin.json`): name `bet365`, displayName `bet365`, version, description, logo, three starter prompts (`suggestedPrompts`), author, homepage, keywords |
| `plugin/mcp_config.json` | The Streamable HTTP server entry (`url`: `/mcp/gemini`) with `eager: true` on the five core sports tools (`sports_lookup`, `search_events`, `get_live_scores`, `get_event_markets`, `get_player_props`); the remaining tools lazy-load on demand |
| `plugin/skills/<name>/SKILL.md` | The six skills, copied from `skills/` in mcp-core |
| `plugin/assets/bet365-icon-512.png` | The square PNG logo referenced by `plugin.json` (provisional file) |
| `plugin/README.md` | Pre-install documentation shown in the Antigravity Marketplace UI |

The three starter prompts are neutral questions: "Who plays in the Premier League this weekend?", "How have my bets gone this year?" and "What can I do with bet365 here?". None of them invites a bet. They are written in `scripts/build-plugins.mjs` (`STARTER_PROMPTS`), and a test in mcp-core fails if this README stops quoting them.

### 2. Gemini CLI extension (`extension/`)

| Path | What it is |
|---|---|
| `extension/gemini-extension.json` | The manifest: name `bet365`, version, description, and `mcpServers.bet365` (`url`, `type: "http"`, `oauth: { enabled: true }`) pointing at `/mcp/gemini` |
| `extension/skills/<name>/SKILL.md` | The six skills, copied from `skills/` in mcp-core |

**Rebuild.** Edit the skills in mcp-core's `skills/` folder, run `npm run plugins` there and commit the result. `npm run plugins -- --check` fails when either `plugin/` or `extension/` is out of date.

**Install privately.** The committed packages point at the proposed internal dev URL above, which is not live (and unreachable from Google's cloud). Build against a reachable deployment (or `http://localhost:3365` for local Antigravity CLI / Gemini CLI testing):

```bash
npm run plugins -- --origin https://<your-deployment> --out scratch/plugins --zip
```

- **Gemini Apps Developer Mode (`gemini.google.com/devmode`):** enter `https://<your-deployment>/mcp/gemini` with Dynamic Client Registration (the dev auth server only supports public clients, not Manual Client Registration's Client ID + Client Secret).
- **Antigravity:** `agy plugin validate --strict scratch/plugins/mcp-gemini/plugin` and `agy plugin install scratch/plugins/mcp-gemini/plugin` (or copy into `.agents/plugins/bet365/`).
- **Gemini CLI:** `gemini extensions validate scratch/plugins/mcp-gemini/extension` and `gemini extensions link scratch/plugins/mcp-gemini/extension` (or unpack `bet365-gemini-cli.zip` first and pass the unpacked folder).

`docs/plugins.md` in mcp-core has the detail and what is not verified.

**To fill before any submission.** There are no true values for these yet:

- A `license` field (and `LICENSE` file if required) and public `homepage` / `repository` URLs in `plugin/plugin.json`. Today `homepage` is the internal dev origin.
- The logo in `plugin/assets/bet365-icon-512.png`, replaced from the approved master asset (plus a square SVG >= 500×500 px for Connected Console OAuth consent screens).
- `agy plugin validate --strict` run in an environment with the `agy` CLI installed (not present on the build machine; `gemini extensions validate` ran locally).
- A public HTTPS endpoint reachable from Google's outbound CIDR ranges, domain verification in Google Connected Console, optional `/oauth/revoke`, and a decision on refresh-token rotation vs Google Persistent Linking.
- Legal and policy sign-off under Google's Connected Apps Policy (age-gating, verification procedures, and surface policies).

## Review sources

- https://developers.google.com/connected-apps/connected-apps-policy
- https://developers.google.com/connected-apps/mcp
- https://developers.google.com/connected-apps/mcp/oauth
- https://developers.google.com/connected-apps/mcp/server-optimization
- https://developers.google.com/connected-apps/mcp/dev-mode
- https://policies.google.com/terms/generative-ai/use-policy
- https://antigravity.google/docs/build-plugins
- https://antigravity.google/docs/mcp
- https://antigravity.google/docs/mcp-apps
- https://geminicli.com/docs/tools/mcp-server/
- https://geminicli.com/docs/extensions/
