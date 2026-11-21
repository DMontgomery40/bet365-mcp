# Claude, ChatGPT and Grok: what is the same, what differs, and what this server does

Checked **21 November 2026**. "Lab" means the vendor whose assistant hosts the connector: Anthropic (Claude), OpenAI (ChatGPT) and xAI (Grok). Every vendor statement below is quoted from a page opened on 21 November 2026, or from an entry in `docs/research/` with the date that note gives. Where a lab documents nothing, the cell says **not documented**. Nothing here has been tried in a signed-in Claude, ChatGPT or Grok account (see section 17).

Each lab has more than one product that can call an MCP server, and they do not behave alike:

- **Claude:** the hosted apps (claude.ai on the web, Claude Desktop, the iOS and Android apps, Cowork), Claude Code, and the Messages API.
- **ChatGPT:** ChatGPT (Chat and Work, web, desktop, mobile, voice), Codex, and the Responses API.
- **Grok:** grok.com and the Grok apps, Grok Bot (a separate agent product on Cursor's platform), Grok Build (a command-line tool), and the xAI API.

This server gives each lab its own endpoint and profile: `/mcp/claude` (`src/platforms/claude.ts`), `/mcp/chatgpt` (`src/platforms/chatgpt.ts`), `/mcp/grok` (`src/platforms/grok.ts`) and the standard `/mcp` (`src/platforms/generic.ts`). Each profile sets the tools offered, how sign-in starts, what is asked for at sign-in, whether cards are served, vendor `_meta`, limits and redirect URIs (`src/platforms/types.ts`). Everything else is shared.

The older per-lab notes (`docs/research/anthropic.md`, `openai.md`, `xai.md`, 2026-11-20) each open with a dated list of what this page and the two 2026-11-21 notes (`mcp-protocol.md`, `plugin-formats.md`) correct in them.

## At a glance

| | Claude | ChatGPT | Grok | This server |
|---|---|---|---|---|
| **1. Where a custom connector works** | Web, Desktop, Cowork; mobile apps use it, adding one there is beta; voice mode uses it; Claude Code inherits claude.ai connectors | Web, desktop, mobile, voice ("Live"), Codex; adding a custom server is web only; Business/Enterprise rules differ | grok.com, iOS, Android; Grok Bot separately; voice and the X app not documented | One endpoint per lab; same tools on every surface of a lab |
| **2. A server on a private network** | MCP tunnels: research preview, Enterprise by request | Secure MCP Tunnel for private use; not for public submission | Rejected; must be public | Committed packages point at an internal host none of the three can reach |
| **3. Protocol and transport** | Streamable HTTP, legacy SSE; hosted apps document 2025 auth specs only; Claude Code v2 adds 2026-07-28 | Streamable HTTP (SSE for custom); 2026-07-28 or `initialize`; registered servers need 2026-07-28 for forms | Streamable HTTP and SSE; revision not documented | One stateless handler answers 2026-07-28 and 2025-era clients |
| **4. How sign-in starts** | HTTP 401 with `WWW-Authenticate`, per protected tool ("lazy") | Tool result `isError` with `_meta["mcp/www_authenticate"]` plus per-tool `securitySchemes` | "complete any required authentication"; nothing more documented | Claude: 401 per tool. ChatGPT: challenge in result. Grok: sign-in first |
| **5. Client registration, redirect** | DCR, or CIMD when advertised; `https://claude.ai/api/mcp/auth_callback` | CIMD preferred, DCR, or provided; `https://chatgpt.com/connector_platform_oauth_redirect` with RFC 9207 | Not documented by xAI; third-party and Cursor evidence only | Dev server advertises CIMD, `none`, `iss`; one listed callback per lab |
| **6. Scopes, step-up, refresh** | `scope` on the 401; 403 `insufficient_scope` step-up; refresh on 401 and up to 5 minutes early | Scopes in `securitySchemes`; OIDC scopes requested by default; step-up not documented | Not documented | Everything asked at first sign-in on every profile; step-up built, off |
| **7. How the model comes to call a tool** | Tool access: Auto (default), Always available, On demand (search); no need to name the app | "automatically uses your installed plugins when they're relevant", or `@` mention; metadata decides | "automatically whenever your questions relate to that service"; `@` in Automations | Same tool names and descriptions for all three |
| **8. Server `instructions`** | Hosted apps: not documented. Claude Code: loaded at start, cut at 4,096 characters | Read since 2026-05-26; "first 512 characters" | Not documented | One shared string, rules first (`src/server.ts`) |
| **9. Cards (MCP Apps)** | Web, Desktop, Cowork, iOS, Android; not Claude Code; no purchases in views | Supported ("fully compatible"); some views by surface; `openai/*` aliases | grok.com shows "connector apps", build not documented; Grok Bot shows "MCP App" cards | Cards on Claude and ChatGPT; Grok text only |
| **10. What the model sees** | Claude Code: `structuredContent` as JSON instead of `content`; hosted apps not documented | `content` and `structuredContent`; result `_meta` hidden from the model | Not documented for grok.com | Prose in `content`, data in `structuredContent`, card-only data in `_meta` |
| **11. Write actions** | Annotations drive prompts; Allow once / Always allow; directory says destructive tools always prompt | Tools without `readOnlyHint` treated as writes; four permission levels | grok.com: not documented. Grok Bot: Auto Review. API: no approval | Every tool carries all five hints; bets approved off-chat, never by these prompts |
| **12. Asking mid-call (elicitation)** | Hosted apps: not documented. Claude Code: form and URL | Form, via OpenAI's extension; URL mode not documented; not on iOS/Android | Not documented | URL mode for approvals, form for opt-ins, only when declared; else a link |
| **13. Skills and packages** | Plugin: `.claude-plugin/plugin.json`, `.mcp.json` (`"type": "http"`) | Agent Plugins `plugin.json`, `mcp.json` (`"streamable-http"`, `com.openai` auth) | grok.com Skills: no file format; Grok Bot: Agent Plugins via Cursor | Three generated packages (`platform-packages/`); none serves skills over MCP |
| **14. Over time** | Cowork scheduled tasks use connectors; Events: no | Scheduled and event-triggered tasks; Events: webhook only | Automations use connectors; Events: no | Alerts kept by bet365; Events not built |
| **15. Search beside the connector** | Web search, also in voice | Web search, also in voice | Web and X search on grok.com; filters only on the API | Team-news skill uses the host's own search |
| **16. Directory position for a sportsbook** | Policy §4.A: needs human-in-the-loop, or written permission; checklist line stricter | Guidelines §5.2 lists "sportsbook wagers"; Usage Policies list "real money gambling"; case-by-case exceptions exist | AUP: comply with regulations; no gambling term found; marketplace listing "coming soon" | Prototype everywhere; `listing` text per profile |
| **17. Tried signed in** | No | No | No | Nothing installed anywhere |

---

## 1. Surfaces, and where a custom connector works

**Claude.** "Connectors work across the Claude apps. Each app supports these kinds:" web ("remote connectors, including MCP Apps"), Desktop ("remote connectors, plus local connectors installed as desktop extensions"), mobile ("remote connectors"), Claude Code ("the connectors you add in claude.ai are available in Claude Code, in the terminal and in cloud sessions, when you sign in with your Claude account") and Cowork ("connectors and plugins") ([Get started with connectors](https://claude.com/docs/connectors/getting-started)). Custom connectors "are available on Claude, Cowork, and Claude Desktop for users on Free, Pro, Max, Ultra, Team, and Enterprise plans. Free users are limited to one custom connector." ([custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)). "Installing connectors on mobile is currently in beta—Claude Desktop and web remain the primary path for custom connectors." ([use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities), modified 2026-11-18). Voice: "In voice mode, Claude can use the tools you've connected" ([voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode)). On Team and Enterprise "an Owner adds a connector for the organization, and members then connect with their own account" (getting started). The Messages API MCP connector supports "only tool calls" (`anthropic.md` §5.2, 2026-11-20).

**ChatGPT.** "Go to Plugins on the sidebar on ChatGPT web, desktop, or mobile"; "A plugin's availability and features can vary depending on where you use it. Some tools, interactive views, or apps may be available only on desktop, web, or mobile." ([Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex), updated 2026-11-20). Adding a custom server: "**Access:** Use ChatGPT on the web." ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)). Voice: "Live can also use the plugins and connected apps available to your account." (`plugin-formats.md` 2e). Codex: "ChatGPT and Codex share one universal plugin directory." (`mcp-protocol.md` F-O1). The Responses API takes a remote MCP server as a tool ([MCP and connectors](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)).
OpenAI's pages disagree on who may add a custom server. The help article says "Custom MCP server connections and full MCP support are available for ChatGPT Business and Enterprise/Edu customers on ChatGPT web" ([custom MCP servers](https://help.openai.com/en/articles/12584461), updated about 2026-10-28); the developer quickstart shows any user creating a personal plugin from one (`plugin-formats.md` B7).

**Grok.** "Connectors are available to all Grok users" ([Connectors](https://docs.x.ai/grok/connectors)); launched on web, iOS and Android (`xai.md` §1.1). On Grok Business and Enterprise "a team admin must first provision a connector in the cloud console" (same page). Grok Bot adds a server "by URL or by a command that runs on its computer" ([Grok Bot apps](https://docs.x.ai/grok-bot/computer-and-apps)). The xAI API: "Remote MCP tools are supported in the xAI native SDK, the OpenAI compatible Responses API, and the Speech to Speech API." ([Remote MCP](https://docs.x.ai/developers/tools/remote-mcp)). Connectors in grok.com voice mode, and in Grok inside the X app: **not documented**.

**Same:** every lab calls the server from its own cloud, not from the customer's device (Claude: "Claude connects to your remote MCP server from Anthropic's cloud infrastructure" (custom connectors); ChatGPT publishes egress ranges and a client certificate (`openai.md` §3.1); Grok: `xai.md` §6). So the request's IP address never says where the customer is.

**This server:** one endpoint per lab (`src/http/mcp.ts`, `handleMcp`); the tool set is per lab (`tools` in each profile), the same for every surface of that lab. Location comes from the account and the location provider, not the request (`src/tools/define.ts`, `availabilityFor`). **Not handled yet:** a lab's surfaces cannot be told apart on one endpoint, except that the generic `/mcp` reads the client's declared card support (section 9).

## 2. A server on a private network

**Claude.** Normally the server "must be reachable over the public internet from Anthropic's IP ranges" and "on the standard HTTPS port (443)" ([custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)). "MCP tunnels are in research preview and are available to organizations on the Claude Enterprise plan by request." ([MCP tunnels](https://claude.com/docs/connectors/mcp-tunnels/overview)).

**ChatGPT.** "Secure MCP Tunnel supports private MCP connections, including custom MCP server testing. It does not support public plugin submission or distribution." ([Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)).

**Grok.** "Servers running on localhost or a private network address (such as 127.0.0.1, 10.x.x.x, 172.16.x.x, or 192.168.x.x) are not directly reachable, and Grok will reject these URLs." ([tunnelling](https://docs.x.ai/grok/connectors/custom-mcp-tunneling)). The page's answer is a public tunnelling service.

**This server:** the committed packages point at `https://bet365-mcp.innovation3.dev.lb.local` (`platform-packages/*/profile.json`). **Not handled yet:** none of the three can reach it as it stands; Claude and ChatGPT each have an outbound tunnel (Claude's for Enterprise only), Grok has none.

## 3. Protocol revision and transport

**Claude.** "Use Streamable HTTP ... Claude also supports the legacy HTTP+SSE transport, which is being deprecated in favor of Streamable HTTP." ([Build an MCP server for Claude](https://claude.com/docs/connectors/building)). The same page names only the "2025-03-26, 2025-06-18, and 2025-11-25 authorization specifications"; whether the hosted apps speak 2026-07-28 is **not documented** (`mcp-protocol.md`, Not verified 3). Claude Code: "The v2 runtime is the same code on MCP TypeScript SDK 2.0, which adds MCP protocol revision 2026-07-28." ([Claude Code MCP](https://code.claude.com/docs/en/mcp)). Not supported: "Resource subscriptions", "Sampling", "Advanced or draft capabilities" (build page).

**ChatGPT.** "Supported MCP protocols: SSE and streaming HTTP." for custom servers ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)); public submission: "Support the MCP streamable HTTP transport." (`mcp-protocol.md` F-O4). "ChatGPT supports MCP Events over Streamable HTTP using `initialize`, or over MCP 2.0 HTTP (protocol version `2026-07-28`)." ([MCP Events](https://developers.openai.com/plugins/build/mcp-events)). "OpenAI-registered MCP servers require MCP `2026-07-28` or later with multi-round-trip requests (MRTR) for form elicitation. Direct MCP connections still support legacy forms." ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md), last changed 2026-11-05).

**Grok.** "Only Streaming HTTP and SSE transports are supported." ([Remote MCP](https://docs.x.ai/developers/tools/remote-mcp)). The protocol revision grok.com or the API speaks: **not documented**. Third-party reports say Grok Bot omits `MCP-Protocol-Version` on reused sessions (`xai.md` §6).

**This server:** one stateless handler per profile serves 2026-07-28 and 2025-era clients without sessions, answers GET and DELETE with 405, and has no SSE endpoint (`src/http/mcp.ts`, `handlerFor`; `mcp-protocol.md` E5). The same for all three.

## 4. How sign-in starts

**Claude.** "Claude starts sign-in only when the HTTP request itself fails with `401 Unauthorized` and a `WWW-Authenticate` header." "A `200` with `isError: true` is an application-level tool failure." ([lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication)). Custom-connector setup offers "Sign in now," "Sign in when needed," or "No sign in." ([custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)).

**ChatGPT.** The opposite: "Triggering the tool-level OAuth flow requires both metadata (`securitySchemes` and the resource metadata document) **and** runtime errors that carry `_meta["mcp/www_authenticate"]`." "If no valid token is present, return an error result that includes `_meta["mcp/www_authenticate"]` and make sure the value contains both an `error` and an `error_description` parameter." ([Authentication](https://developers.openai.com/plugins/build/auth)). "Mixed authentication supports OAuth and no authentication. This means the initialize and list tools APIs use no auth, and tools use OAuth or no auth based on the security schemes set on their tool metadata." ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)).

**Grok.** "Enter the MCP server URL and complete any required authentication." ([Connectors](https://docs.x.ai/grok/connectors)). Mixed auth, per-tool 401: **not documented**. Release notes describe a card: "When Grok needs a connector you haven't linked, it asks right in the conversation: connect, skip, or continue without leaving the chat." (2026-09-12) and "If a connected app's sign-in has expired, the card offers Reconnect instead of failing" (2026-10-03) ([release notes](https://grok.com/release-notes#oct-03-2026)); what triggers the card is not said. The xAI API runs no OAuth: the caller passes "A token that will be set in the Authorization header" (`xai.md` §2.2).

**This server:** `auth` in each profile. Claude `'http-401-per-tool'` (`src/http/mcp.ts`, `handleMcp`, `scopesCalledFor`); ChatGPT `'result-challenge'` (`src/tools/define.ts`, `fail`; `authChallengeInResult` in `src/platforms/chatgpt.ts`); Grok `'required'` (every request without a token gets 401).

## 5. Client registration and redirect URIs

**Claude.** Hosted apps: "register exactly this redirect URI": `https://claude.ai/api/mcp/auth_callback`; Claude Code: "accept a loopback redirect on any port" ([authentication](https://claude.com/docs/connectors/building/authentication#callback-urls)). "Claude normally selects CIMD only when your authorization server metadata advertises both `"client_id_metadata_document_supported": true` and `"none"` in `token_endpoint_auth_methods_supported`, and otherwise falls back to DCR." (`mcp-protocol.md` F-A2). Also Anthropic-held client credentials, and a static header credential "in beta and available to a limited set of organizations" (authentication page).

**ChatGPT.** "Use Client ID Metadata Documents (CIMD) as the preferred client registration method" (`mcp-protocol.md` F-O3); DCR and a provided client are also accepted ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)). "ChatGPT apps can use the stable OAuth callback `https://chatgpt.com/connector_platform_oauth_redirect` when their protected resource and OAuth metadata identify the same authorization server and that server supports RFC 9207 issuer identification." Otherwise a per-connector URI ([changelog](https://developers.openai.com/plugins/changelog), 2026-08-21). "ChatGPT does **not** support machine-to-machine OAuth grants" (auth page).

**Grok.** xAI publishes **no** redirect URI or registration method (`mcp-protocol.md`, Not verified 6). Evidence outside xAI's docs: third-party pull requests report DCR with redirect `https://grok.com/connectors-oauth-exchange-code/` (`xai.md` §5.2). Cursor's client metadata document, opened today at `https://cursor.com/oauth/mcp-client.json`, lists that same grok.com URI among its `redirect_uris`, beside `https://www.cursor.com/bot/mcp/oauth/callback` for Grok Bot, with `token_endpoint_auth_method` `none`; so grok.com may also arrive as a CIMD client. Neither is an xAI statement.

**This server:** the development authorization server advertises `client_id_metadata_document_supported: true`, `token_endpoint_auth_methods_supported: ['none']` and `authorization_response_iss_parameter_supported: true` (`src/auth/devServer.ts`), which is what Claude's CIMD choice and ChatGPT's stable callback need. Each profile lists the callbacks it expects (`oauthRedirectUris`), used to pick an endpoint when a client omits `resource` (`defaultResourceFor`). **Not handled yet:** Grok Bot's Cursor callback is not in `src/platforms/grok.ts`; `https://claude.com/api/mcp/auth_callback` in `src/platforms/claude.ts` is undocumented.

## 6. Scopes, step-up and token refresh

**Claude.** "To control which scopes Claude requests, include a `scope` parameter in the `WWW-Authenticate` header on your `401` response. If you don't, Claude requests the scopes your protected resource metadata advertises in `scopes_supported`." It appends `offline_access` when listed. "Claude refreshes tokens reactively on a `401` response, and proactively up to five minutes before the stored expiry." ([authentication](https://claude.com/docs/connectors/building/authentication#token-refresh)). Step-up: "your server can ask Claude to re-authorize them instead of failing the call" with 403 `insufficient_scope` ([lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication#ask-for-more-scope-with-403)).

**ChatGPT.** "`oauth2`: The tool needs an OAuth 2.0 access token; include the scopes you will request so the consent screen is accurate." "If your provider advertises OIDC scopes (for example, `openid`, `email`, `profile`) ... ChatGPT requests those scopes by default" ([Authentication](https://developers.openai.com/plugins/build/auth)). For refresh tokens, advertise `offline_access` ([custom MCP servers](https://help.openai.com/en/articles/12584461)). Whether a second challenge with more scopes gives a step-up consent: **not documented**.

**Grok.** **Not documented.** Release notes: "MCP connectors stay available when their OAuth token expires, with clearer auth errors." (2026-04-04, `plugin-formats.md` C3).

**This server:** `consent` in each profile, `'all-at-sign-in'` on all four; `'step-up'` is built (`src/http/mcp.ts`; `FIRST_CONSENT_SCOPES` in `src/auth/scopes.ts`, advertised by `src/auth/devServer.ts`) and off until tried signed in. On ChatGPT the result challenge names the scopes (`authChallengeInResult`).

## 7. How the model comes to call a tool

**Claude.** "Once you've connected an app, Claude can bring it into a conversation on its own when it fits what you're asking for—you don't have to name it every time." ([use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)). Per conversation the customer toggles each connector on or off under "+" and picks a **Tool access** mode: "Auto (default): Claude decides dynamically which connectors to load", "Always available: All your connectors are loaded at the start of every conversation", "On demand: Connectors aren't loaded until Claude searches for the right one based on your request." ([tool access](https://support.claude.com/en/articles/13730515-manage-claude-s-tool-access), 2026-03-16). "If you have both Booking.com and TripAdvisor connected ... Claude shows both and lets you pick." ([how Claude suggests apps](https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps)). Claude Code: "Only tool names and server instructions load at session start"; descriptions are cut at 4,096 characters for tools loaded up front and 16,384 for tools found by search; `_meta["anthropic/alwaysLoad"]` loads a tool up front ([Claude Code MCP](https://code.claude.com/docs/en/mcp)). Tool names: 64 characters in the directory (`mcp-protocol.md` F-A7).

**ChatGPT.** "ChatGPT automatically uses your installed plugins when they're relevant to your request. You can also select a plugin directly with an @ mention" ([Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex)). "ChatGPT and Codex decide when to call your tool based on the metadata you provide." Descriptions should "start with 'Use this when…' and call out disallowed cases" ([Optimize Metadata](https://developers.openai.com/plugins/guides/optimize-metadata)). For a custom server OpenAI says "You may need to explore different prompting techniques to call the correct tools" ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)). Tool count or description limit in ChatGPT: **not documented** (`mcp-protocol.md`, Not verified 5). On the Responses API `defer_loading: true` keeps a server's functions out until tool search needs them (MCP and connectors guide).

**Grok.** "Once connected, Grok can use the connector's tools automatically whenever your questions relate to that service." ([Connectors](https://docs.x.ai/grok/connectors)). Automations: "type @ to mention a connector, and Grok uses it on every run" (`plugin-formats.md` 3a). API: "When you configure a Remote MCP Tool without specifying `allowed_tools`, all tool definitions exposed by the MCP server are automatically injected into the model's context." ([Remote MCP](https://docs.x.ai/developers/tools/remote-mcp)); tool caps on the API are 350 or 1000 depending on the page (`xai.md` §6). Tool search on grok.com: **not documented**.

**This server:** the same names, titles and descriptions on every endpoint (`src/tools/`), 45 tools (44 where cards are served). **Not handled yet:** no per-lab wording; Claude's and ChatGPT's search-based loading means the description's first words carry the weight. Tool descriptions are being researched separately.

## 8. Server `instructions`

**Claude.** Hosted apps: **not documented** on the claude.com connector pages opened today (build, authentication, lazy authentication, testing, troubleshooting, review criteria, getting started). Claude Code: "Server instructions help Claude understand when to search for your tools"; cut at 4,096 characters ([Claude Code MCP](https://code.claude.com/docs/en/mcp)).

**ChatGPT.** "ChatGPT now reads MCP server instructions returned during initialization" (2026-05-26, [changelog](https://developers.openai.com/plugins/changelog)). "Keep the most important details in the first 512 characters." (`mcp-protocol.md` F-O6). Refreshing a custom app pulls "new tools, descriptions, and server instructions" ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)). Review stores them (F-O4).

**Grok.** **Not documented** for grok.com or the API; the API has a separate `server_description`, "A description of what the server provides" ([Remote MCP](https://docs.x.ai/developers/tools/remote-mcp)).

**This server:** one `SERVER_INSTRUCTIONS` for all (`src/server.ts`), rules first for ChatGPT's 512 characters. Being researched separately.

## 9. Cards (MCP Apps)

**Claude.** "Interactive connectors are available for all users on Claude, Cowork, Claude Desktop, and Claude for iOS/Android. The side panel, full-site views, and opening or pinning interactive connectors from Claude's navigation are rolling out on the web and in Claude Desktop ... They aren't available on Claude Mobile yet." "No. Purchases through a connector's in-chat views aren't supported." ([interactive connectors](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)). "Claude Code calls the tool as text and doesn't render the UI." ([MCP Apps quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart)). A card's `ui/open-link` shows a confirmation modal; "Custom connectors and locally configured servers always show it." ([external links](https://claude.com/docs/connectors/building/mcp-apps/external-links)). `ui/message`: "Claude acts on a message only with the user's agreement", at most 8,000 characters, sent "when the user acts" ([send messages](https://claude.com/docs/connectors/building/mcp-apps/send-messages)). "When your view calls your own server's tools with `app.callServerTool`, the user doesn't see the prompt." ([app tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools)). Above about 150,000 characters with code execution on, the card "never hydrates" ([troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting)). Vendor keys: `_meta.ui.domain` must be `{hash}.claudemcpcontent.com` (same page).

**ChatGPT.** "ChatGPT is now fully compatible with the MCP Apps spec." (2026-02-22, [changelog](https://developers.openai.com/plugins/changelog)). Compatibility keys remain: `openai/outputTemplate`, `openai/widgetAccessible`, `openai/widgetCSP` (`redirect_domains` still needed), `openai/widgetDescription`; `_meta.ui.domain` is "required when submitting a plugin with UI" (`mcp-protocol.md` F-O2). "ChatGPT supports `inline` and `fullscreen`, but not `pip`." ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md)). Cached resources: "up to one hour" (F-O4). Commerce: "Current approval is limited to plugins for physical-goods purchases." (`openai.md` §6).

**Grok.** grok.com: "Connector apps now appear right where Grok places them in its answer" and "Interactive app cards in shared chats are view-only and can't use your connectors." (2026-10-03, [release notes](https://grok.com/release-notes#oct-03-2026)); whether these are MCP Apps, and whether a custom connector's `ui://` resource renders: **not documented**. Grok Bot: "Apps that a connector returns inside its answer show as interactive cards in the chat." (2026-11-05) and "Clicking a message button in an MCP App puts its text in the chat box" (2026-11-18) ([Grok Bot changelog](https://x.ai/changelog/bot), via `plugin-formats.md` 3c). Grok is not a row in the MCP client matrix (`mcp-protocol.md` C13).

**Same:** the standard `ui://` resource, `text/html;profile=mcp-app` and `_meta.ui.resourceUri` are what Claude and ChatGPT read.

**This server:** `widgets: 'mcp-apps'` on Claude, ChatGPT and generic; `'none'` on Grok (`src/server.ts`, `buildServer`). ChatGPT alone gets `openai/*` resource keys and `CHATGPT_UI_DOMAIN`. Cards never place bets (`widgets/main.ts`). On Grok, offers ride on text instead (`src/suggestions.ts`). **Not handled yet:** Claude Code shares `/mcp/claude` and gets card metadata it ignores, and so loses the text offers and `stop_suggestions`; Grok Bot shares `/mcp/grok` and gets no cards.

## 10. What the model sees of a result

**Claude.** Claude Code: "because the tool now returns `structuredContent`, the `tool_result` Claude receives is that JSON object as a string ... rather than your `content` text." ([MCP Apps quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart)). For tools a card registers: "Claude reads the `text` blocks in a result's `content`" and `structuredContent` "only when it receives no text at all" ([app tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools)). For server tools in the hosted apps: **not documented**. Size: "~150,000 characters" on claude.ai and Desktop; "25,000 tokens" in Claude Code ([build page](https://claude.com/docs/connectors/building)).

**ChatGPT.** `structuredContent`: "Surfaced to the model and the component." Result `_meta`: "Delivered only to the component. Hidden from the model." (`mcp-protocol.md` F-O2). Size: **not documented** (Not verified 5).

**Grok.** grok.com: **not documented**. API: output items `mcp_call` with `output` (`xai.md` §2.3). Size: **not documented**.

**This server:** prose with IDs in `content`, typed data in `structuredContent`, card-only data (`com.bet365/oddsFormat`, `com.bet365/error`) in `_meta` (`src/tools/define.ts`, `ok`, `fail`; `src/server.ts`). Result size per profile `limits.maxResultChars` (`truncate` in `src/server.ts`): Claude 150,000 (documented); ChatGPT and Grok 100,000 (the project's own choice).

## 11. Write actions: annotations and confirmation

**Claude.** "Every tool must include a `title` and the applicable hint ... These determine auto-permissions in Claude. Read-only tools can run without per-call confirmation, and destructive tools always prompt." ([review criteria](https://claude.com/docs/connectors/building/review-criteria)). The customer can still choose "**Allow once** ... or **Always allow** to skip the prompt for that tool from now on", or set **Always allow**, **Needs approval** or **Blocked** per tool ([getting started](https://claude.com/docs/connectors/getting-started)); owners can restrict org-wide ([use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)). "Before Claude books, buys, or reserves something on your behalf, it checks with you first." ([how Claude suggests apps](https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps)). Claude Code: `_meta["anthropic/requiresUserInteraction"]` forces a prompt on every call ([Claude Code MCP](https://code.claude.com/docs/en/mcp)).

**ChatGPT.** "Write actions by default require confirmation." "We respect the `readOnlyHint` tool annotation ... Tools without this hint are treated as write actions." A remembered choice lasts for that conversation ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)). Settings now offer "Always ask", "Allow read actions", "Allow low-risk actions" and "Allow all actions"; financial actions need "separate, explicit confirmation; a saved app permission is not standing permission to trade." ([connected apps](https://help.openai.com/en/articles/11487775), updated 2026-11-20). "Annotations help ChatGPT and Codex choose appropriate confirmation and safety behavior. They do not replace authorization, validation, or confirmation in your server." ("Build an MCP server" in [llms-full](https://developers.openai.com/plugins/llms-full.txt)). On voice: "spoken approval is not supported." (`plugin-formats.md` 2e). The Responses API asks before sharing data by default; `require_approval` can be `"never"` ([MCP and connectors](https://developers.openai.com/api/docs/guides/tools-connectors-mcp)).

**Grok.** grok.com: **not documented** beyond "Improved the tool permission buttons." (2026-05-16). Grok Bot: Auto Review, approval cards and per-tool "Always allow, Auto-review, Needs approval, or Blocked" (2026-11-18) (`plugin-formats.md` 3c). xAI API: "The require_approval and connector_id parameters in the OpenAI Responses API are not currently supported." ([Remote MCP](https://docs.x.ai/developers/tools/remote-mcp)).

**Same:** all three let the customer turn a prompt off, so none is a control this server can rely on.

**This server:** every tool sends `title`, `readOnlyHint`, `destructiveHint`, `idempotentHint` and `openWorldHint` (`src/tools/define.ts`, `src/server.ts`). Bets, cash outs and edits are approved by the customer outside the chat and checked by the server (`src/tools/betting.ts`); that is the same on every lab. **Not handled yet:** `anthropic/requiresUserInteraction` is not sent.

## 12. Asking the customer for input mid-call (elicitation)

**Claude.** Hosted apps: **not documented** (`mcp-protocol.md`, Not verified 3; no hit on the pages opened today). Claude Code "declares `elicitation: {form: {}, url: {}}`" on 2026-07-28 connections; on claude.ai connectors over earlier revisions it "declares the bare `elicitation: {}`, which permits elicitation requests in form mode only." ([Claude Code MCP](https://code.claude.com/docs/en/mcp)).

**ChatGPT.** "Use MCP elicitation when the server needs structured information that was not provided in the original tool call." ([llms-full](https://developers.openai.com/plugins/llms-full.txt), "Build an MCP server"). For registered servers on 2026-07-28 OpenAI's extended forms require "both `elicitation.form: {}` and `extensions["openai/elicitation"].form: {}`" and put the schema in `_meta["openai/elicitation"]`; extended forms are "Not supported" on iOS and Android ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md)). URL-mode elicitation: **not documented**.

**Grok.** **Not documented** (no hit for "elicitation" in [docs.x.ai/llms-full.txt](https://docs.x.ai/llms-full.txt)).

**This server:** `place_bet` and the other approval tools send URL-mode elicitation only when the request declares `elicitation.url`, and otherwise return the approval link in the result (`src/tools/betting.ts`, `canOpenUrl`, `approvalStep`); `opt_in_promotion` sends a standard form only when `form` is declared (`src/tools/account.ts`). The same code for all labs. **Not handled yet:** ChatGPT's own form shape.

## 13. Skills and plugin packages

**Claude.** `.claude-plugin/plugin.json` ("`name` is the only required key"), `skills/`, `.mcp.json` with `"type": "http"`; uploaded at Customize > Plugins, or by an Owner for the organization; skills load in chat, Cowork and Claude Code (`plugin-formats.md` §1). "If you have a remote MCP server, always submit it as an MCP connector, even when a plugin you're submitting already references it." (`mcp-protocol.md` F-A9).

**ChatGPT.** Agent Plugins `plugin.json` with `extensions["com.openai"]`, `mcp.json` with `"type": "streamable-http"` and an OpenAI auth block; workspace upload, local marketplace on desktop, or "Add custom MCP server" for the connector alone (`plugin-formats.md` §2). Setup runs an onboarding skill.

**Grok.** grok.com Skills exist ("Describe it in conversation, upload a file, or write one from scratch") but the upload format is **not documented**; Grok Bot takes the Agent Plugins layout through Cursor's marketplace; Grok Build reads Claude Code plugins (`plugin-formats.md` §3).

**Same:** none of the three documents loading skills from a connector over MCP (`mcp-protocol.md` H6). Every lab reads a skill's `name` and `description` first.

**This server:** five skills in `skills/`, packaged per lab by `npm run plugins` into `platform-packages/mcp-claude/plugin`, `mcp-openai/plugin` and `mcp-grok/plugin` (`docs/plugins.md`). Not served over MCP.

## 14. Things that run over time

**Claude.** "Scheduled tasks are available on all paid plans ... in Claude Cowork and in the new Claude experience." "Tasks can search Slack, query files, run web research, generate reports, and more—using any connectors and plugins you've set up in Cowork." "If you've set a connector tool to 'Always ask,' a scheduled task that uses it may wait for your answer or finish without the tool." "Scheduled tasks run remotely" ([scheduled tasks](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork)). Events extension: no mark in the client matrix (`mcp-protocol.md` D3).

**ChatGPT.** "You can ask ChatGPT to automate a task ... Some plugins also support events" ([Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex)). Event-triggered tasks run in Work; "If an action requires approval, the task pauses until you review it." ([connected apps](https://help.openai.com/en/articles/11487775)). "ChatGPT supports webhook delivery and callback verification from the draft MCP Events specification. Polling, streaming, and the draft's `gap` and `terminated` control notifications are not supported" ([MCP Events](https://developers.openai.com/plugins/build/mcp-events)).

**Grok.** Automations: "add connectors and skills"; "Schedules run once, daily, weekdays, weekly, monthly, or yearly"; "email triggers are included with SuperGrok" (`plugin-formats.md` C2). Events extension: **not documented**.

**This server:** alerts are set through the server and sent by bet365's own app (`create_alert`, `AlertsProvider`); a host learns of one only by calling `list_alerts`. The Events extension is described in `docs/wiring-guide.md` (Alerts) and **not built**. A scheduled task that calls a write tool would meet the confirmation in section 11 and the off-chat approval.

## 15. Search alongside the connector

**Claude.** Voice mode uses "web search and the tools you've connected" ([voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode)); scheduled tasks "run web research" (above). How Claude weighs search results against a connector's: **not documented**.

**ChatGPT.** Live "can use web search" and plugins (`plugin-formats.md` B8). For custom servers OpenAI suggests telling the model "Do not use built-in browsing or other tools; only use the Acme CRM app." ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)).

**Grok.** grok.com has real-time web search and live X results (`plugin-formats.md` C2); whether they run beside a connector: **not documented**. The API combines "server-side tools (web search, X search, collections, MCP)" and lets the integrator filter domains and handles (`xai.md` §6).

**This server:** prices come only from its own tools and are timestamped; the team-news skill tells the assistant to use the host's search with named, dated sources (`skills/bet365-team-news`). The same skill text for all three.

## 16. Directory, review and policy position for a sportsbook

These are the texts. None of them is quoted here as a ban where it describes approval or an exception.

**Anthropic.** "Unless otherwise expressly permitted by us in writing, we do not allow Software with certain capabilities into our Directories." Item A: "Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards." ([Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy), modified 2026-10-27). Anthropic's own pages disagree: the connector checklist still says "Connectors that do the following aren't accepted:" "Transfer money, cryptocurrency, or other financial assets" ([review criteria](https://claude.com/docs/connectors/building/review-criteria)). The submission form has a "financial transactions" acknowledgment ([submission](https://claude.com/docs/connectors/building/submission)). The Usage Policy names no gambling term (`anthropic.md` §2.1, 2026-11-20).

**OpenAI.** Plugin guidelines §5.2: plugins "may not be used to sell, promote, facilitate, or meaningfully enable" items including "Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens", and in the same list "Execution of money transfers, crypto transfers, or investment trades" ([Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)). Usage Policies (effective 2026-11-20): "you cannot use our services for:" ... "real money gambling"; and "OpenAI may grant specific partners case-by-case exceptions to certain restrictions in these Usage Policies." ([Usage Policies](https://openai.com/policies/usage-policies/)). The same §5.2 list names investment trades, and OpenAI's help centre documents plugins that make them: "Certain plugins may allow you to review and confirm supported financial transactions, such as asset trades, within ChatGPT." for "adults 18 and older with a U.S.-registered ChatGPT account" ([connected apps](https://help.openai.com/en/articles/11487775)). General audience: "Plugins must be suitable for general audiences, including users aged 13–17." (guidelines §3.2).

**xAI.** AUP (effective 2026-08-14): "Operating in a regulated industry without complying with those regulations" ([AUP](https://x.ai/legal/acceptable-use-policy)); no gambling, betting or wager term found (`xai.md` §3). Grok Bot terms: "Customer will use appropriate human review before permitting Agentic Actions, including those involving ... financial transactions" ([Grok Bot terms](https://x.ai/legal/grok-bot-terms)). Marketplace form: "Distribute your plugin or MCP server to Grok (coming soon), Grok Bot, and Cursor users." ([submit a plugin](https://x.ai/bot/marketplace/submit-a-plugin)), under Cursor's publisher terms (`xai.md` §1.3).

**This server:** every profile offers all tools to synthetic development accounts and keeps the narrower sets commented out (`tools` in each profile); the position per lab is in each profile's `listing`.

## 17. What has not been tried in a signed-in account

Nothing below has been tried; each is the next test, by lab.

- **Claude:** a custom connector on claude.ai: whether the per-tool 401 shows the Connect card and retries; 403 step-up; whether the hosted apps send 2026-07-28 or any `elicitation` capability; whether they read `instructions`; cards on iOS and Android; how Tool access "Auto" picks this connector; whether Claude Code at `/mcp/claude` behaves as a text host.
- **ChatGPT:** "Add custom MCP server" on web: the result challenge and account-linking UI; `noauth` tools before sign-in; whether a second challenge steps up scopes; card rendering on web, desktop and mobile; `openai/widgetAccessible` card calls; standard and OpenAI form elicitation; URL-mode elicitation; the permission levels on `place_bet`; the plugin ZIP upload.
- **Grok:** grok.com custom connector: which registration and redirect it uses against this server; whether it handles 401 per tool; whether a `ui://` card renders; whether it reads `instructions`; any confirmation before write tools; Grok Bot against `/mcp/grok`; a grok.com skill upload.

## Sources opened on 21 November 2026 for this page

In addition to those already listed in `docs/research/mcp-protocol.md` and `plugin-formats.md`:

- claude.com/docs: connectors/getting-started, connectors/building (index), connectors/building/authentication, lazy-authentication, review-criteria, submission, testing, troubleshooting, mcp-apps/{getting-started, quickstart, app-tools, send-messages, external-links, design-guidelines, troubleshooting}, connectors/mcp-tunnels/overview, plugins/platform-support
- code.claude.com/docs/en/mcp
- support.claude.com/en/articles: 13730515, 11176164, 11175166, 11101966, 13854387, 13454812, 14730684, 15537633, 13145358
- developers.openai.com: plugins/llms-full.txt (Optimize Metadata, Define tools, Build an MCP server, Plugin Extensions, Security & Privacy), plugins/changelog, plugins/build/mcp-events, plugins/plugin-guidelines, api/docs/guides/custom-mcp-server, api/docs/guides/tools-connectors-mcp, api/docs/guides/secure-mcp-tunnels
- github.com/openai/mcp-extensions docs/spec.md (commit of 2026-11-05)
- help.openai.com/en/articles: 20001256, 11487775, 12584461
- openai.com/policies/usage-policies
- docs.x.ai/llms-full.txt (Connectors, Remote MCP, Approvals), grok.com/release-notes (latest entry 2026-10-03), x.ai/legal/acceptable-use-policy, x.ai/legal/grok-bot-terms, x.ai/bot/marketplace/submit-a-plugin, cursor.com/oauth/mcp-client.json
