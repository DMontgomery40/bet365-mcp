# Google (Gemini Connected Apps, Antigravity & Gemini CLI): how Google connects to external MCP servers

Research for the bet365 MCP server. Current as of **2026-11-23**. Every vendor claim below comes from a primary page opened directly on 2026-11-23; anything not found on a primary page is marked **not documented**.

> **Surfaces covered.** As of 23 November 2026, Google's primary MCP documentation spans three developer surfaces, all served by `/mcp/gemini` (`src/platforms/gemini.ts`):
> - **Google Connected Apps Platform** (`https://developers.google.com/connected-apps`): Google's official MCP platform for connecting remote MCP servers to **the Gemini app** (`gemini.google.com`, mobile) and **Google Search**, managed via **Google Connected Console** (`https://developers.google.com/connected-apps/gpc`) and tested interactively in **Gemini Apps Developer Mode** (`https://gemini.google.com/devmode`, `https://developers.google.com/connected-apps/mcp/dev-mode`).
> - **Google Antigravity** (`https://antigravity.google/docs/mcp`, `/docs/mcp-apps`, `/docs/build-plugins`): Desktop App (`v2.34+`), Antigravity IDE, IDE extensions, and `agy` CLI; Core Maintainer of the Agent Plugins 1.0.0 standard (`https://agent-plugins.org/compatible-clients`).
> - **Gemini CLI** (`https://geminicli.com/docs/tools/mcp-server/`, `/docs/extensions/`): open-source terminal agent (`gemini` `0.67.0` verified locally) with `gemini-extension.json` extensions.
>
> Google Cloud's enterprise **Gemini Enterprise** / Vertex AI custom MCP data store docs were not opened directly on a primary page on 2026-11-23 and are therefore not stated as verified fact here.

---

## Summary

- **Streamable HTTP is required on Google Connected Apps and Antigravity.**
  - **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`): supports MCP specification up to **`2025-11-25`** (*"Newer specification releases are not yet supported"*), **Streamable HTTP only** (`2025-03-26+`; legacy HTTP+SSE `2024-11-05` is unsupported; stateless HTTP `405 Method Not Allowed` on `GET` is explicitly supported), and sends `User-Agent: Google`.
  - **Google Antigravity** (`https://antigravity.google/docs/mcp`): *"Remote MCP servers must use the Streamable HTTP transport. Set the server's endpoint in `serverUrl` (`url` also works). The legacy HTTP+SSE transport and the `httpUrl` field aren't supported."*
  - **Gemini CLI** (`https://geminicli.com/docs/tools/mcp-server/`): supports Streamable HTTP (`url` + `type: "http"`, replacing deprecated `httpUrl`), SSE (`url`), and stdio (`command`); installed `0.67.0` bundles an MCP SDK at **`2025-06-18`**.
- **OAuth 2.1 + PKCE (`S256`) + DCR across all three surfaces — with two important details.**
  - **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/oauth`): requires OAuth 2.1 + PKCE (`S256`), RFC 8414 metadata (`/.well-known/oauth-authorization-server` checked first, then `/.well-known/openid-configuration`; uses the first URL returning *any* response), a **dedicated DCR `registration_endpoint`** (*"the Gemini app ... currently requires a dedicated `registration_endpoint` to be present in the discovery JSON"* even if CIMD is supported), and six official redirect URI patterns:
    - `https://oauth-redirect.googleusercontent.com/r/*`
    - `https://oauth-redirect-sandbox.googleusercontent.com/r/*`
    - `https://oauth-redirect-test.googleusercontent.com/r/*`
    - `https://oauth-redirect.googleusercontent.com/a/*`
    - `https://oauth-redirect-sandbox.googleusercontent.com/a/*`
    - `https://oauth-redirect-test.googleusercontent.com/a/*`
  - **Persistent Linking refresh tokens:** Google's OAuth guide asks servers to **avoid rotating the refresh token** on `grant_type=refresh_token` and return the exact same refresh token. For clients whose registered redirect matches Google's six Connected Apps redirect patterns, `src/auth/devServer.ts` skips the one-time burn and returns the exact same refresh token (other public clients continue rotating refresh tokens per MCP 2026-07-28). `/oauth/token` also accepts `client_id` from either the form body or `Authorization: Basic`.
  - **Manual confidential OAuth clients:** Gemini Apps Developer Mode also offers *Manual Client Registration* (pre-registered Client ID + Client Secret). This dev auth server advertises only `token_endpoint_auth_methods_supported: ['none']` (public clients via DCR or CIMD), so use Dynamic Client Registration against the dev server.
  - **Antigravity** (`https://antigravity.google/docs/mcp`): supports CIMD (`https://antigravity.google/oauth/client-metadata.json`), DCR, manual `oauth` credentials, and `google_credentials`, with static callback `https://antigravity.google/oauth-callback`.
  - **Gemini CLI `0.67.0`** (`https://geminicli.com/docs/tools/mcp-server/` + verified against installed CLI bundle): automatic 401 OAuth discovery runs only on a connect-time `401` (not on a per-tool `401`). Setting `oauth: { enabled: true }` in `gemini-extension.json` lists `bet365` under `/mcp auth` and prints a sign-in hint while still connecting anonymously for sports/odds lookups (`http://localhost:7777/oauth/callback` / loopback).
- **MCP Apps (`ui://`) are supported on Connected Apps (Gemini/Search, currently gated in beta) and Antigravity App, with explicit `data:` CSP requirement.**
  - **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`, `/mcp/guidelines`, `/gpc/perform-the-steps`): supports standard MCP Apps (`_meta.ui.resourceUri`, `text/html;profile=mcp-app`, `text/html`, `text/javascript`, `text/css`), ingested at registration/sync time, up to **15 MB** per UI resource and **100 MB** cumulative. **Beta gate:** `/connected-apps/gpc/perform-the-steps` notes: *"MCP Apps for Connected Apps is in beta and may not be available. UI resources found on your server may be ignored if detected."* **CSP caveat:** *"Applicable Google products additionally requires adding `blob:` and `data:` to CSP, if used. These will not be added by default."* `script-src` allows only `unsafe-inline` (default), `wasm-unsafe-eval`, and `data:` (if in `resourceDomains`), so inline JS bundling is recommended. Because bet365's cards embed the logo as `data:image/png;base64,...`, `src/server.ts` sends `resourceDomains: ['data:']` on `/mcp/gemini`. Display modes: Inline Card / Carousel and Fullscreen; no modals, no nested scrolling, no automatic redirects without explicit user click (`openLink`).
  - **Antigravity App `v2.34.0+`** (`https://antigravity.google/docs/mcp-apps`): renders standard `io.modelcontextprotocol/ui` cards inline in chat (auto-resizing up to 800 px) and adds optional `com.google.antigravity/ui` panel entrypoints; Antigravity CLI (`agy`) and IDE run tools as plain text.
  - **2025-era capability caveat:** Because Connected Apps Platform caps at `2025-11-25` and installed Gemini CLI `0.67.0` bundles an MCP SDK at `2025-06-18`, neither sends per-request `2026-07-28` capabilities. Under `cardMode: 'negotiate'`, both receive `/mcp/gemini`'s cards default (`widgets: 'mcp-apps'`, `cardsByDefault: true`, so `sports_lookup` includes `_meta.ui` AND still puts main lines in `TextContent`). Pure text mode (`stop_suggestions`, text offers, no `_meta.ui`) applies only when a client sends `2026-07-28` capabilities omitting `io.modelcontextprotocol/ui`.
  - **Missing `structuredContent` safety:** Because Connected Apps says `structuredContent` is not yet supported, `widgets/main.ts` falls back to displaying the tool result's own `content` text (never rendering a false empty state like "No game found" or "No bets.") if a host mounts a card without `structuredContent`.
- **Server `instructions` ARE ingested; `structuredContent` is NOT yet supported by Connected Apps.**
  - **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`): *"optimized to ingest server instructions ... Assume this text will be added directly to the model's system prompt."* On tool responses: *"Because `structuredContent` is not yet supported in the Connected Apps Platform, manually serialize your data"* in `TextContent`. Every tool here already returns human-readable prose and IDs in `content` `TextContent`.
  - **Antigravity** (`https://antigravity.google/docs/mcp`): lazy-loads tools by default, caches tool schemas and server `instructions` to `<app-data-dir>/mcp/<serverName>/instructions.md`, and supports per-tool `tools.<name>.eager: true` in `mcp_config.json`.
- **Policy explicitly covers real-money gambling.**
  - **Connected Apps Policy** (`https://developers.google.com/connected-apps/connected-apps-policy`, fetched 2026-11-23): explicitly addresses real-money gaming and gambling under *Age restricted goods & services* (requires age-gating, verification procedures, and compliance with applicable surface policies such as Play Restricted Content and Search Content Policies), requires `destructiveHint: true` or Console HITL for financial transactions and sensitive irreversible actions, forbids tool shadowing/referencing other tools/prompt injection/third-party ads, and forbids collecting full conversation history.

---

## 1. Google's MCP surfaces

| Surface | Transport & revision | Auth | MCP Apps (`ui://`) | Skills / packaging |
|---|---|---|---|---|
| **Google Connected Apps Platform** (Gemini app, `gemini.google.com/devmode`, Search; Google Connected Console) | Streamable HTTP only (`2025-03-26+`, max **`2025-11-25`**; stateless `405` on `GET` supported); `User-Agent: Google` | OAuth 2.1 + PKCE (`S256`), RFC 8414 metadata, required DCR `registration_endpoint`, 6 `oauth-redirect*.googleusercontent.com/{r,a}/*` patterns; optional `/oauth/revoke`, App Flip; Developer Mode also supports manual Client ID/Secret | Supported (`text/html;profile=mcp-app`, <= 15 MB / 100 MB total; requires explicit `data:` / `blob:` in CSP `resourceDomains`; inline & fullscreen) | Registered in Google Connected Console or tested at `gemini.google.com/devmode` (static schema snapshot at registration / Sync schema) |
| **Google Antigravity** (App `v2.34+`, IDE, IDE extensions, `agy` CLI) | Streamable HTTP (`url` or `serverUrl`) & stdio; legacy SSE and `httpUrl` unsupported | OAuth 2.1 + PKCE, CIMD (`https://antigravity.google/oauth/client-metadata.json`), DCR, manual `oauth`, or `google_credentials`; callback `https://antigravity.google/oauth-callback` | App `v2.34+`: yes (`io.modelcontextprotocol/ui` inline up to 800 px + `com.google.antigravity/ui` panels); CLI & IDE: plain text | Native `plugin.json` + `mcp_config.json` + `skills/` (`platform-packages/mcp-gemini/plugin/`); also Agent Plugins 1.0.0 |
| **Gemini CLI** (`gemini` `0.67.0`) | Streamable HTTP (`url` + `type: "http"`, deprecated `httpUrl`), SSE, stdio; bundled SDK `2025-06-18` | Connect-time HTTP 401 OAuth discovery, or explicit `oauth: { enabled: true }` + `/mcp auth bet365` (`http://localhost:7777/oauth/callback` / loopback) | No (terminal text only; sends no `2026-07-28` capabilities so receives `/mcp/gemini` `cardsByDefault` with main lines in text) | `gemini-extension.json` + `skills/` (`platform-packages/mcp-gemini/extension/`) |

### 1.1 Network egress and private hosts

- **Google Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`): requires public HTTPS (port 443) reachable from Google's documented outbound CIDR blocks (`108.177.64.0/20`, `142.250.88.0/22`, `172.217.80.0/20`, `192.178.20.0/22`, `192.179.0.0/20`, `74.125.232.0/24`, `136.121.40.0/21`). Internal `.lb.local` hosts are unreachable from Google's cloud.
- **Antigravity & Gemini CLI:** run locally on the user's machine, so `http://localhost:3365/mcp/gemini` works directly against `npm run dev`.

---

## 2. Protocol, auth, context, errors and limits

### 2.1 Connected Apps Platform specifics (`developers.google.com/connected-apps/mcp/*`)

- **Static schema snapshots:** Connected Console captures tool schemas and UI resources at registration time; dynamic schema changes can disable the app. Google recommends path versioning (e.g. `/mcp/v1`) and clicking **Sync schema** in Developer Mode after updates.
- **Tool Context API:** Optionally passes `_meta.current_user_location_fine` (Gemini only, permitted verticals), `_meta.current_user_location_coarse`, and `_meta.user_locale` in tool calls when enabled in Connected Console.
- **Custom JSON-RPC error codes:** `-32300` (`USER_RATE_LIMITED`), `-32301` (`MISSING_REQUIRED_INFORMATION`), `-32302` (`USER_PERMISSION_DENIED`), `-32400` (`RUNTIME_ERROR`), `-32500` (`DEADLINE_EXCEEDED`), `-32502` (`SERVICE_UNAVAILABLE`). Standard MCP `isError: true` tool results remain recommended for model-recoverable errors.
- **OAuth discovery order:** Checks `/.well-known/oauth-authorization-server` first, then `/.well-known/openid-configuration`, and stops on the first URL that returns *any* response (including errors). Both metadata and RFC 8707 `resource` audience must match the exact host/subdomain.
- **Consent screen branding:** Square SVG logo >= 500×500 px recommended for Connected Console OAuth consent screens; optional `/oauth/revoke` endpoint for account unlinking; App Flip for native Android/iOS linking.
- **Step-up consent (HTTP 403 `insufficient_scope`):** **Not documented** on Connected Apps Platform, Antigravity, or Gemini CLI as of 2026-11-23. Keep `consent: 'all-at-sign-in'`.

### 2.2 Limits and timeouts

- **Connected Apps Platform:** MCP Apps UI resources capped at **15 MB** single resource / **100 MB** cumulative. No tool-result text character cap published.
- **Antigravity:** default timeouts are **5 minutes (300 s)** to connect and list tools and **3 minutes (180 s)** per tool call, overridable via `timeoutSeconds` in `mcp_config.json` (`https://antigravity.google/docs/mcp`).
- **Tool-name length & result character limit:** **Not documented** by Google as of 2026-11-23. Every tool name here is <= 64 characters; `limits.maxResultChars` is `100_000` (matching ChatGPT and Grok).
- **MCP Extension Support Matrix:** Checked `https://modelcontextprotocol.io/extensions/client-matrix` on 2026-11-23. Google/Gemini/Antigravity are not yet listed as rows in that matrix despite both Connected Apps Platform and Antigravity documenting MCP Apps support.

---

## 3. Tool discovery, server `instructions`, and MCP Apps

### 3.1 Tool loading and `instructions`

- **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`): ingests MCP server `instructions` directly into the model's system prompt. Tool descriptions must be declarative, truthful, free of prompt injection, free of tool shadowing/hijacking, and must not reference other apps' tools or mirror agent internal state parameters (`system_prompt`, `conversation_history`, etc.) — all rules already enforced by `test/descriptions.test.ts`.
- **Antigravity** (`https://antigravity.google/docs/mcp`): lazy-loads MCP tools by default, caches schemas to `<app-data-dir>/mcp/<serverName>/<toolName>.json` and `instructions` to `instructions.md`, and exposes `"tools": { "<toolName>": { "eager": true } }` in `mcp_config.json`. Our Antigravity plugin marks the five core sports tools (`sports_lookup`, `search_events`, `get_live_scores`, `get_event_markets`, `get_player_props`) as `eager: true`.
- **Gemini CLI:** whether server `instructions` are injected into the model's prompt is **not documented**; extensions carry on-demand Agent Skills in `skills/<name>/SKILL.md` (and optional `GEMINI.md`).

### 3.2 MCP Apps (`ui://`)

- **Connected Apps Platform** (`https://developers.google.com/connected-apps/mcp/server-optimization`, `/mcp/guidelines`): supports `_meta.ui.resourceUri` with `text/html;profile=mcp-app`. Because `data:` and `blob:` are NOT added to CSP by default, `src/server.ts` explicitly sets `_meta.ui.csp.resourceDomains: ['data:']` on `/mcp/gemini` so our embedded bet365 PNG logo renders without CSP violations. All widget JS/CSS is already bundled inline (matching Google's Option 1 recommendation).
- **Antigravity App (`v2.34.0+`)** (`https://antigravity.google/docs/mcp-apps`): renders standard `_meta.ui.resourceUri` cards inline in chat (auto-resizing up to 800 px; 150 px fallback), plus optional `com.google.antigravity/ui` entrypoints (`aux_pane`, `global`, `file`) not needed here.
- **Write confirmations:** Connected Apps Policy requires `destructiveHint: true` (or Console HITL) on financial transactions and irreversible actions (`https://developers.google.com/connected-apps/connected-apps-policy`); Gemini CLI prompts unless `trust: true` is set; Antigravity uses permission modes and hooks. Bet365's off-chat approval remains the sole approval boundary.

---

## 4. Plugin and extension packaging

### 4.1 Google Antigravity plugin (`platform-packages/mcp-gemini/plugin/`)

From `https://antigravity.google/docs/build-plugins` (checked 2026-11-23):

- **Manifest:** `plugin.json` (`$schema: "https://antigravity.google/schemas/v1/plugin.json"`), `name` kebab-case, `displayName` without `"Plugin"` / `"MCP"` suffixes or host-brand prefixes, `logo` (square >= 128×128 px), `suggestedPrompts` (up to 3), `author`, `homepage`, `keywords`, `README.md`.
- **MCP config:** `mcp_config.json` with Streamable HTTP `url` and per-tool `tools.<name>.eager: true`. Kept free of `mcp.json`, `.mcp.json`, and `gemini-extension.json` to avoid `agy plugin validate --strict` multi-tool warnings.

### 4.2 Gemini CLI extension (`platform-packages/mcp-gemini/extension/`)

From `https://geminicli.com/docs/extensions/writing-extensions` and `https://geminicli.com/docs/tools/mcp-server/` (checked 2026-11-23):

- **Manifest:** `gemini-extension.json` with `name`, `version`, `description`, and `mcpServers.<name>` (`url`, `type: "http"`, `oauth: { enabled: true }`) + `skills/<name>/SKILL.md`.
- **Validation & install:** `gemini extensions validate <path>`, `gemini extensions link <path>`, `gemini extensions install <url-or-path>`.

---

## 5. Policy and directory position

Checked 2026-11-23:

- **Google Connected Apps Policy** (`https://developers.google.com/connected-apps/connected-apps-policy`):
  - **Age-restricted goods & services (gambling explicitly named):** *"Connected Apps selling age restricted goods (e.g., alcohol, tobacco) or that allow age-restricted activities (i.e. real-money gaming and gambling) must maintain age-gating and verification procedures."* Must also comply with applicable surface policies (such as Google Play Restricted Content and Google Search Content Policies).
  - **HITL / financial transactions:** tools executing financial transactions or sensitive irreversible actions must set `destructiveHint: true` or be marked HITL in Google Connected Console. Every betting/cash-out/edit tool here already sets `destructiveHint: true` and requires off-chat customer approval on bet365.
  - **Tool integrity & privacy:** prohibits deceptive descriptions, tool shadowing, referencing other tools, returning system instructions in tool responses, collecting full conversation history, and third-party ads (own brand elements permitted).
- **Generative AI Prohibited Use Policy** (`https://policies.google.com/terms/generative-ai/use-policy`):
  - Names no gambling term; prohibits illegal activities/violations of applicable law and *"automated decisions that have a material detrimental impact on individual rights without human supervision in high-risk domains -- for example, in employment, healthcare, finance, legal, housing, insurance, or social welfare."*
- **Antigravity Marketplace:** no separate gambling-specific marketplace policy published as of 2026-11-23; any public listing or real-money wagering connector requires legal review and explicit Google approval.

---

## 6. Sources opened on 2026-11-23 and what is not verified

Primary pages opened directly on **2026-11-23**:
- `https://developers.google.com/connected-apps`
- `https://developers.google.com/connected-apps/connected-apps-policy`
- `https://developers.google.com/connected-apps/mcp`
- `https://developers.google.com/connected-apps/mcp/oauth`
- `https://developers.google.com/connected-apps/mcp/mcp-flow`
- `https://developers.google.com/connected-apps/mcp/guidelines`
- `https://developers.google.com/connected-apps/mcp/quality`
- `https://developers.google.com/connected-apps/mcp/server-optimization`
- `https://developers.google.com/connected-apps/mcp/dev-mode`
- `https://developers.google.com/connected-apps/mcp/dev-mode/usage`
- `https://developers.google.com/connected-apps/gpc`
- `https://developers.google.com/connected-apps/gpc/perform-the-steps`
- `https://developers.google.com/connected-apps/gpc/troubleshooting`
- `https://antigravity.google/docs/{plugins,build-plugins,mcp,mcp-apps}`
- `https://geminicli.com/docs/{tools/mcp-server/,extensions/,extensions/writing-extensions,extensions/reference}`
- `https://policies.google.com/terms/generative-ai/use-policy`
- `https://agent-plugins.org/compatible-clients`
- `https://modelcontextprotocol.io/extensions/client-matrix`

Verified live on **2026-11-23** against `https://bet365-mcp.vercel.app/mcp/gemini`:
- **Gemini Apps Developer Mode (`gemini.google.com/devmode`):** full OAuth 2.1 DCR (`POST /oauth/register` 201 with all six `oauth-redirect*.googleusercontent.com/{r,a}/*` patterns, `S256` PKCE, RFC 8707 `resource` binding), Persistent Linking token refresh (`POST /oauth/token` 200 ~8 min after linking), 41/41 tools ingested (`Read-only`, `Destructive`, `Auth-required` badges) and hot-reloaded via `Sync schema`, live tool execution (`search_events`, `sports_lookup`, `get_account`, `get_event_markets`, `quote_bet_slip` all 200 OK in `Auto` mode via `@bet365`), and native HITL confirmation cards triggered by `place_bet`'s `destructiveHint: true` followed by our server-side assistant-betting-off guard. Production CDN logs confirmed Google's custom MCP ingestion and `Sync schema` sent only `initialize` + `tools/list` (zero `resources/list` or `resources/read` calls), matching Google's beta gate note on `/gpc/perform-the-steps`; `/mcp/gemini`'s `cardsByDefault` text fallback ensured Gemini still presented live fixtures and odds cleanly.
- **MCP Inspector `2.16.0` (`MCP 2025-11-25`, sandboxed MCP Apps host):** connected directly to `https://bet365-mcp.vercel.app/mcp/gemini`, detected all 22 UI-enabled tools, fetched `ui://bet365/sports.html` and `ui://bet365/event.html` (`text/html;profile=mcp-app`, `_meta.ui.csp.resourceDomains: ['data:']`), and rendered live bet365 cards in both dark and light mode (`ui/notifications/host-context-changed`, `ui/notifications/size-changed`, embedded `data:` PNG logo) with zero console or CSP errors.
- **Gemini CLI `0.67.0`:** `gemini extensions validate` passed, `gemini extensions link` installed the extension, and `gemini mcp list` connected over Streamable HTTP to `https://bet365-mcp.vercel.app/mcp/gemini` (`Connected`, with `/mcp auth bet365` hint); interactive prompt runs were blocked on the test machine by Google's free-tier Code Assist shutdown (`IneligibleTierError`).

Not verified locally:
- Google Connected Console registration/review and live MCP Apps beta iframe rendering inside `scf.usercontent.goog` once enabled on a Console app.
- `agy plugin validate --strict` and Antigravity App (`v2.34+`) inline card rendering (`agy` / Antigravity Desktop are not installed on this machine; manifest fields and schema compliance are checked by `test/plugins.test.ts` against `https://antigravity.google/docs/build-plugins`).
- Google Cloud Gemini Enterprise custom MCP data store pages were not opened directly.
- Whether Connected Apps Platform handles rotating refresh tokens cleanly (vs its Persistent Linking guidance not to rotate), or whether Antigravity / Connected Apps act on HTTP 403 `insufficient_scope` step-up consent or MCP elicitation (`url` or `form`).
