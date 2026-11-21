# xAI / Grok: how Grok connects to external tools and MCP servers

Research for the bet365 MCP server. Current as of **2026-11-20**. Facts only, with options and trade-offs; decisions are the lead engineer's. Anything not read directly in a source is marked **INFERRED**.

## Corrections and additions, 21 November 2026

Checked against xAI's pages on 21 November 2026. The side-by-side view of all three labs is now `docs/per-lab.md`; protocol and package detail is in `mcp-protocol.md` and `plugin-formats.md` (both 2026-11-21), whose opening list names the first two items below.

**Corrected in this note** (each marked "corrected 2026-11-21" where it stands):

1. Summary and §4, "No MCP Apps or `ui://` support is documented for any Grok surface" and "Nothing documents iframes or cards from tools on grok.com". Grok Bot's changelog names them: "Apps that a connector returns inside its answer show as interactive cards in the chat." (2026-11-05) and "Clicking a message button in an MCP App puts its text in the chat box" (2026-11-18) ([Grok Bot changelog](https://x.ai/changelog/bot), via `plugin-formats.md` 3c). grok.com shows "connector apps" and "Interactive app cards" ([release notes](https://grok.com/release-notes#oct-03-2026), 2026-10-03, still the latest entry on 2026-11-21); how they are built, and whether a custom connector's `ui://` card renders, is still not documented. Grok is still not a row in the client matrix (`mcp-protocol.md` C13).
2. §1.2, the third-party line that "a connector cannot start work on its own". Grok Automations run connectors on a schedule: "Instructions can also point at your tools directly: type @ to mention a connector, and Grok uses it on every run." and "Scheduled automations are available to everyone; email triggers are included with SuperGrok." (2026-07-16, `plugin-formats.md` C2). The MCP Events extension is still not documented for any Grok surface.
3. §6, "How tool calls are shown to the user ... grok.com: **not documented**", and the closing research gap on the same point. Release notes describe it in part: "When Grok needs a connector you haven't linked, it asks right in the conversation: connect, skip, or continue without leaving the chat." and "When a connector tool fails, the card explains what went wrong in plain language instead of showing raw output." (2026-09-12); "Connector apps now appear right where Grok places them in its answer" (2026-10-03) ([release notes](https://grok.com/release-notes#oct-03-2026)).

**Still true when re-checked:** the AUP text (effective 2026-08-14) has no gambling, betting or wager term; Grok Bot terms still require "appropriate human review before permitting Agentic Actions, including those involving ... financial transactions"; the marketplace form still offers "Grok (coming soon)"; the xAI API still says "The require_approval and connector_id parameters in the OpenAI Responses API are not currently supported."; xAI still publishes no OAuth redirect URI, registration method, tool-name limit or elicitation support for grok.com.

**Not in this note, and now documented or observed:**

- **Consumer Skills.** "Today, we're launching Skills." (2026-05-18); "Describe it in conversation, upload a file, or write one from scratch." No upload format is documented (`plugin-formats.md` 3a).
- **Grok Bot per-tool permissions.** "Connector pages let you set each tool to Always allow, Auto-review, Needs approval, or Blocked." (2026-11-18, Grok Bot changelog). For grok.com the only line is "Improved the tool permission buttons." (2026-05-16).
- **grok.com may arrive as a CIMD client.** Cursor's client metadata document (`https://cursor.com/oauth/mcp-client.json`, opened 2026-11-21) lists `https://grok.com/connectors-oauth-exchange-code/` among its `redirect_uris`, beside Grok Bot's `https://www.cursor.com/bot/mcp/oauth/callback`. That is Cursor's document, not an xAI statement; §5.4's list should allow for either DCR or this CIMD client on grok.com.
- **How Grok picks a connector.** "Once connected, Grok can use the connector's tools automatically whenever your questions relate to that service." ([Connectors](https://docs.x.ai/grok/connectors)). Whether grok.com reads server `instructions`: not documented.

> **Naming.** xAI's own pages now say "SpaceXSI" / "SpaceX Super Intelligence LLC" (footer of every x.ai legal page, e.g. https://x.ai/legal/acceptable-use-policy, checked 2026-11-20). Some docs pages still say "SpaceXAI" (e.g. https://docs.x.ai/cookbook/examples/database-over-mcp). Press reported the SpaceX–xAI merger and the rename (https://www.engadget.com/2209300/xai-now-officially-spacexai/) and SpaceX's acquisition of Cursor maker Anysphere (https://techcrunch.com/2026/06/16/spacex-to-acquire-cursor-for-60b-in-stock-days-after-blockbuster-ipo/). This matters below: **Grok Bot runs on Cursor's agent platform, and the marketplace is Cursor's** (https://docs.x.ai/grok-bot/computer-and-apps, https://x.ai/bot/marketplace/submit-a-plugin). This document says "xAI" for the company.

## Summary

- **Consumer Grok supports remote MCP.** "Connectors" launched 2026-05-06 on web, iOS and Android, including **"Bring Your Own MCP"** (custom MCP connectors) (https://x.ai/news/grok-connectors). Users add a server at grok.com/connectors → New Connector → Custom → URL → sign in (https://docs.x.ai/grok/connectors). The server must be on the public internet; private and localhost addresses are rejected (https://docs.x.ai/grok/connectors/custom-mcp-tunneling).
- **There is a directory, but you can't self-serve into Grok's own catalog yet.** One form at https://x.ai/bot/marketplace/submit-a-plugin lists to **Grok Bot, Cursor and "Grok (coming soon)"**. It runs under **Cursor Marketplace Publisher Terms** (Anysphere, updated 2026-05-06): identity and business-legitimacy review, code review, rejection without reasons, and **listings must be free to users** (https://cursor.com/marketplace-publisher-terms).
- **The xAI API has a native `mcp` tool** on the Responses API, the xAI gRPC SDK and the Speech-to-Speech (voice) API. Fields: `server_url`, `server_label` (both required), `server_description`, `allowed_tools`, `authorization`, `headers`. Transports: **Streamable HTTP and SSE only** (https://docs.x.ai/developers/tools/remote-mcp). `require_approval` and `connector_id` are **not supported**, so the API has **no human-approval step for MCP calls**.
- **No xAI policy text mentions gambling, betting or wagering.** We found zero hits in the AUP, both Terms, the Grok Bot terms, the publisher terms or the whole docs corpus (https://docs.x.ai/llms-full.txt). The clauses that apply are general: **"Operating in a regulated industry without complying with those regulations…"**, illegal content "in the relevant jurisdiction", "Making high-stakes automated decisions…", and "Taking unauthorized actions on behalf of others" (AUP effective 2026-08-14, https://x.ai/legal/acceptable-use-policy). The consumer Terms set a **minimum age of 13** (https://x.ai/legal/terms-of-service).
- **MCP Apps:** not documented for grok.com custom connectors; Grok Bot's changelog names "MCP App" cards (2026-11-05, 2026-11-18), and grok.com shows "connector apps" and "interactive app cards" without saying how they are built (release notes 2026-10-03). Grok is not in the MCP Apps client list (https://modelcontextprotocol.io/extensions/apps/overview). Plan for text and markdown output on grok.com until tested. *(corrected 2026-11-21: this said no Grok surface documents MCP Apps)*
- **Auth.** For grok.com custom connectors, third-party server logs show **OAuth with Dynamic Client Registration** (`client_name: "Grok"`, redirect `https://grok.com/connectors-oauth-exchange-code/`, trailing slash included). Grok Bot uses Cursor's **Client ID Metadata Document** `https://cursor.com/oauth/mcp-client.json`. The xAI API has no OAuth; you pass a token in `authorization` or `headers`. xAI publishes **no** OAuth requirements for connectors.
- **Gotchas found.** Docs disagree on the per-request tool cap (350, 1000, and a 200 error seen in practice). Docs show three different prefix formats for MCP tool names. Grok Bot omits the `MCP-Protocol-Version` header on reused sessions (bug report 2026-10-07). Cloudflare quick tunnels break SSE. MCP calls come from xAI or Cursor servers, not from the end user's device.

---

## 1. Consumer Grok (grok.com, iOS/Android apps, X app)

### 1.1 What exists

| Surface | MCP / connectors? | Source |
|---|---|---|
| grok.com (web) | Yes. Built-in connectors, a catalog, and custom MCP connectors | https://docs.x.ai/grok/connectors |
| Grok iOS / Android apps | Yes. "Settings → Connectors". The launch post says connectors are "live on Grok Web, iOS, and Android" | https://x.ai/news/grok-connectors (2026-05-06) |
| Grok in the X app / x.com | **No documentation found.** The Grok FAQ says xAI "does not have operational oversight of X's service". **INFERRED:** connectors are not offered there | https://docs.x.ai/grok/faq |
| Grok Bot (separate agent product, launched Aug 2026) | Yes. Plugins, catalog apps and custom MCP servers (remote HTTPS or a local command on its cloud computer) | https://docs.x.ai/grok-bot/computer-and-apps, https://docs.x.ai/developers/release-notes |
| Grok Build (coding CLI) | Yes. `grok mcp add --transport http …`, with OAuth handled automatically. Also reads `~/.claude.json`, `.cursor/mcp.json` and `.mcp.json` | https://docs.x.ai/build/features/mcp-servers |

Three kinds of consumer connector (https://docs.x.ai/grok/connectors):
1. **Built-in** (maintained by xAI, all OAuth): Gmail & Google Calendar, Google Drive, OneDrive, Outlook, Microsoft Teams, SharePoint, Salesforce.
2. **Connector catalog**: "pre-configured OAuth connectors for many popular third-party services", e.g. Box, Canva, Gamma, GitHub, Linear, Meltwater, Notion, S&P Global, Vercel.
3. **Custom MCP connectors**: "bring your own MCP server… Enter the MCP server URL and complete any required authentication. Grok will discover the tools your MCP server exposes."

Eligibility: the docs say "Connectors are available to all Grok users" (https://docs.x.ai/grok/connectors). Third-party guides say custom MCP needs a paid tier (https://satsuma.ai/blog/grok-connector-guide, 2026-10-01; https://quickoauth.com/guides/claude-chatgpt-grok-differences/, updated 2026-08-22). **Unresolved:** we did not test with a signed-in account.

**Grok Business / Enterprise:** "a team admin must add a connector in the cloud console before team members can connect and use it" (console.x.ai → Grok Business → Connectors → + Add Connector → **Other** → MCP URL). Adding a connector needs the "Team Read-Write" permission (https://docs.x.ai/grok/connector-management).

### 1.2 Hosting requirements for consumer custom connectors

- The server must be publicly reachable. "Servers running on `localhost` or a private network address (such as `127.0.0.1`, `10.x.x.x`, `172.16.x.x`, or `192.168.x.x`) are not directly reachable, and Grok will reject these URLs" (https://docs.x.ai/grok/connectors/custom-mcp-tunneling).
- "Cloudflare quick tunnels do not support Server-Sent Events (SSE)… Servers using the newer Streamable HTTP transport work fine with Cloudflare" (same page).
- "Grok calls your server on demand during conversations" (same page). A third-party guide adds that MCP has no event mechanism here, so a connector cannot start work on its own (https://www.usecarly.com/blog/grok-mcp/, 2026-08-27). Automations do start work on their own: "type @ to mention a connector, and Grok uses it on every run" on a schedule (https://x.ai/news/grok-automations, 2026-07-16). The MCP Events extension is not documented. *(corrected 2026-11-21)*

### 1.3 Directory / store and how to get listed

- **Submission form:** https://x.ai/bot/marketplace/submit-a-plugin. Its text: "Distribute your plugin or MCP server to Grok (coming soon), Grok Bot, and Cursor users. Submit it below and we'll review it for the marketplace."
  Fields: First Name, Last Name, Work Email, Organization Name, **Organization Handle** ("no spaces or capitalization"), Website URL, **Logotype URL** ("1:1 SVG or PNG with a background plate"), **"Where do you want to be listed?"** (Grok (coming soon) / Grok Bot / Cursor), **"MCP Server URL or Public GitHub Repository"**, Brief Description, **Testing Instructions**, and a checkbox "I've tested this plugin locally and in-app". Submitting means agreeing to the **Publisher Terms** at https://cursor.com/marketplace-publisher-terms. Alpic dates the opening to 2026-10-14 and says xAI has published no review criteria or timelines (https://alpic.ai/blog/how-to-publish-mcp-server-grok, 2026-11-19).
- **Publisher Terms** (Anysphere, "Last updated May 6, 2026", https://cursor.com/marketplace-publisher-terms). Key clauses for a bookmaker:
  - 2.2: "Anysphere will review each application to verify Publisher's identity and business legitimacy. We will also review the Plugin's code. We may approve or reject any application for any reason… Anysphere does not provide reasons…"
  - 2.3: ongoing review, which can include "providing access to Plugin source code and documentation upon request."
  - 3.1: "you agree that the Plugin will be made available to Users at no cost… will not charge Users any fees, whether directly or indirectly, for access to or use of a Plugin." (**INFERRED:** a free connector to a real-money account is not obviously a "fee", but the clause is not written with wagering in mind. Worth asking.)
  - 3.3: open-source parts must use permissive licences only (MIT/BSD/Apache-2.0; no GPL, AGPL or LGPL).
  - 4.2: your ToS and privacy policy must be visible to users, and you must comply with "all applicable laws, rules, and regulations".
  - 4.7: no collecting data "beyond what is reasonably necessary"; no selling Plugin Data.
  - 6.3: "Publisher will not use Plugin Data or User Content to train any artificial intelligence or machine learning models."
  - 7.1: removal "at any time, for any reason or no reason". Removal is mandatory for "an alleged violation… of any applicable law".
  - No gambling-specific clause.
- **The grok.com catalog** has no documented self-serve path besides the "coming soon" option on the form above. Third-party advice is to ship a production remote MCP server with OAuth and approach xAI directly (https://satsuma.ai/blog/grok-connector-guide, 2026-10-01). Sales contact: sales@x.ai (https://docs.x.ai/developers/faq/general).
- **What the marketplace already contains (context, not policy):** the Cursor marketplace has approved trading plugins that handle "perpetual futures trading" (e.g. `metamask-agent-wallet`, status `PLUGIN_STATUS_APPROVED`), plus a `pubnub-live-betting-casino` skill (https://cursor.com/marketplace, fetched 2026-11-20). **INFERRED:** real-money and trading plugins are not excluded outright. We found no licensed sportsbook listed.

---

## 2. The xAI API: remote MCP and function calling

### 2.1 Where MCP works

- **Responses API** (`POST https://api.x.ai/v1/responses`, OpenAI-compatible), the **xAI native SDK** (gRPC, `xai_sdk`), and the **Speech to Speech API** (https://docs.x.ai/developers/tools/remote-mcp). Remote MCP shipped in November 2025 (https://docs.x.ai/developers/release-notes).
- **Chat Completions is "Deprecated"** and supports "Function calling only", not MCP (https://docs.x.ai/developers/model-capabilities/text/comparison).
- The current flagship is `grok-4.7` (500k context, $2 / $0.50 / $6 per 1M tokens input / cached / output below 200k). Released September 2026 (https://docs.x.ai/developers/release-notes).

### 2.2 The `mcp` tool object: exact fields

From https://docs.x.ai/developers/tools/remote-mcp and the OpenAPI schema `ModelTool` (https://docs.x.ai/openapi.json, fetched 2026-11-20):

| REST / Responses field | xAI Python SDK `mcp()` arg | Required | Meaning |
|---|---|---|---|
| `type: "mcp"` | (n/a) | yes | Tool type |
| `server_url` | `server_url` | yes | "Only Streaming HTTP and SSE transports are supported." |
| `server_label` | `server_label` | yes (REST); optional in SDK | "used for tool call prefixing" |
| `server_description` | `server_description` | no | Helps the model pick the server |
| `allowed_tools` | `allowed_tool_names` | no | Allow-list. "empty allows all" |
| `authorization` | `authorization` | no | "A token that will be set in the Authorization header on requests to the MCP server" |
| `headers` | `extra_headers` | no | Extra request headers (string→string map) |
| `require_approval` | (n/a) | (n/a) | In the schema, but "**not currently supported**" (docs) |
| `connector_id` | (n/a) | (n/a) | In the schema, but "**not currently supported**" (docs) |
| `defer_loading` | (n/a) | no | Schema only: "hidden from the model's prompt but stay callable, loaded via a `tool_search` step". **Not in any guide**; `tool_search` has zero hits in https://docs.x.ai/llms-full.txt |

SDK signature (xai-sdk-python `main`, `src/xai_sdk/tools.py`; latest release v1.21.0, 2026-10-23; https://github.com/xai-org/xai-sdk-python):
```python
def mcp(server_url: str, server_label: Optional[str] = None, server_description: Optional[str] = None,
        allowed_tool_names: Optional[list[str]] = None, authorization: Optional[str] = None,
        extra_headers: Optional[dict[str, str]] = None) -> chat_pb2.Tool
```

**What `authorization` sends.** The cookbook says "`authorization` reaches the server as `Authorization: Bearer <token>`" (https://docs.x.ai/cookbook/examples/database-over-mcp), so you pass the bare token. But the voice-API example passes `"authorization": "Bearer your-token-here"` (https://docs.x.ai/developers/model-capabilities/audio/speech-to-speech). **Unresolved.** Test against a logging server before relying on either.

### 2.3 Runtime behaviour a server author will see

- xAI's servers connect to your MCP server. "SpaceXAI connects to the server and calls the tools itself, so there's no tool loop to write. It opens one MCP session to list the tools before Grok starts and another for Grok's calls" (https://docs.x.ai/cookbook/examples/database-over-mcp).
- Without `allowed_tools`, "all tool definitions exposed by the MCP server are automatically injected into the model's context". A tool your server adds later "stays out of reach until it's listed" in `allowed_tools` (remote-mcp doc; cookbook).
- **Output items** (Responses API): type `mcp_call`, with `id`, `name`, `server_label`, `arguments` (JSON string), `output`, `error`, `status` (OpenAPI `McpCall`). MCP outputs are "Always returned in Responses API". In the xAI SDK you opt in with `include=["mcp_call_output"]` (https://docs.x.ai/developers/tools/streaming-and-sync).
- **Usage and billing:** `usage.server_side_tool_usage_details.mcp_calls` (https://docs.x.ai/developers/rest-api-reference/inference/responses). "For Remote MCP tools, you will not be charged for the tool invocation but will be charged for any tokens used" (https://docs.x.ai/developers/pricing).
- **Turn cap:** `max_turns` limits agentic turns. If unset, "the server applies a global default cap" (value not published) (https://docs.x.ai/developers/tools/tool-usage-details).
- **Voice API streaming events:** `mcp_list_tools.in_progress|completed|failed`, `response.mcp_call_arguments.delta|done`, `response.mcp_call.in_progress|completed|failed` (https://docs.x.ai/developers/model-capabilities/audio/speech-to-speech).
- **Storage:** "New responses will be stored for 30 days and then permanently deleted". `store` can be set to false (Responses API reference). Enterprise customers can choose **Zero Data Retention** (https://x.ai/legal/terms-of-service-enterprise).
- **Region:** `https://us.api.x.ai/v1` guarantees US processing, but "does not cover… server-side tools". We found no EU or UK endpoint (https://docs.x.ai/developers/advanced-api-usage/regions).

### 2.4 Minimal request examples

Documented example, verbatim (https://docs.x.ai/developers/tools/remote-mcp):
```bash
curl https://api.x.ai/v1/responses \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -d '{
  "model": "grok-4.7",
  "input": [{"role": "user", "content": "What can you do with https://github.com/xai-org/xai-sdk-python?"}],
  "tools": [{"type": "mcp", "server_url": "https://mcp.deepwiki.com/mcp", "server_label": "deepwiki"}]
}'
```

Built from the documented fields; the URL, tool names and header are placeholders:
```json
{
  "model": "grok-4.7",
  "input": [{"role": "user", "content": "Show me the match odds for Arsenal v Chelsea"}],
  "tools": [{
    "type": "mcp",
    "server_url": "https://mcp.example.com/mcp",
    "server_label": "bet365",
    "server_description": "Live and pre-match odds, bet slip and account tools",
    "allowed_tools": ["search_events", "get_odds"],
    "authorization": "<per-user access token>",
    "headers": {"X-Client-Jurisdiction": "GB"}
  }],
  "max_turns": 4,
  "safety_identifier": "<hashed user id>"
}
```

xAI Python SDK (https://docs.x.ai/developers/tools/remote-mcp):
```python
from xai_sdk import Client
from xai_sdk.chat import user
from xai_sdk.tools import mcp
chat = Client().chat.create(model="grok-4.7",
    tools=[mcp(server_url="https://mcp.example.com/mcp", server_label="bet365",
               allowed_tool_names=["get_odds"], authorization="<token>")],
    include=["verbose_streaming"])
chat.append(user("..."))
```

Voice (Speech to Speech) `session.update` (https://docs.x.ai/developers/model-capabilities/audio/speech-to-speech). The `tools` array there accepts `file_search`, `web_search`, `x_search`, `mcp` and `function`:
```json
{"type": "session.update", "session": {"tools": [{"type": "mcp", "server_url": "https://mcp.example.com/mcp",
  "server_label": "my-tools", "allowed_tools": ["lookup_order"], "authorization": "Bearer your-token-here",
  "headers": {"X-Custom-Header": "value"}}]}}
```

### 2.5 Function calling (for a non-MCP adapter)

From https://docs.x.ai/developers/tools/function-calling unless noted:
- **Tool definition (Responses API):** `{"type": "function", "name": "...", "description": "...", "parameters": {JSON Schema}}`.
- **The model's call:** output item `type: "function_call"` with `name`, `arguments` (JSON string) and `call_id`.
- **Your result:** send it in a new request as `{"type": "function_call_output", "call_id": "...", "output": "<string>"}` with `previous_response_id`.
- `tool_choice`: `"auto"` (default), `"required"`, `"none"`, or `{"type": "function", "function": {"name": "..."}}`.
- `parallel_tool_calls` defaults to on. Set it to `false` to disable.
- "With streaming, the function call is returned in whole in a single chunk."
- **Schema rules:** the root must be `"type": "object"`, or an `anyOf`/`oneOf` whose branches are all objects. Anything else gets a 400. `strict` is "Not supported. Only maintained for compatibility" (OpenAPI). The Structured Outputs page, however, says arguments "strictly conform" with "`strict` flag… implicitly always `true`" (https://docs.x.ai/developers/model-capabilities/text/structured-outputs). The OpenAPI `FunctionDefinition` says the schema "_should_" be followed but "this is not enforced at the moment". **These conflict. Validate arguments on the server.**
- **Mixing tools:** server-side tools (web/X search, MCP) "execute automatically", while client-side function tools "pause execution and return to you" (https://docs.x.ai/developers/tools/advanced-usage).
- **Pattern for irreversible actions:** a documented cookbook stops "before a function call that can't be undone", saves `response_id`, `call_id` and the arguments, waits for a human, and resumes with `previous_response_id`. It uses the `call_id` "as an idempotency key" (https://docs.x.ai/cookbook/examples/refund-agent-human-approval).

**Options for bet placement over the API** (facts above; the choice is not ours to make):

| Option | How | Trade-off |
|---|---|---|
| A. Everything over remote MCP | Include `place_bet` in `allowed_tools` | xAI runs it with no approval hook (`require_approval` unsupported). Confirmation must live in the server, e.g. a quote token that the user confirms in a separate turn |
| B. Reads over MCP, writes as client-side `function` | MCP for odds; `place_bet` and `cash_out` as function tools | The integrating app sees every write call before it runs and can show its own confirmation. Two code paths |
| C. Reads only | Leave write tools out of `allowed_tools` | Simplest and lowest risk; no betting from Grok |

---

## 3. Policy: gambling and real-money transactions

**Main finding:** no xAI, SpaceXSI or Grok legal document fetched on 2026-11-20 contains "gambl", "betting", "wager", "casino" or "sportsbook". Searched: the AUP, consumer ToS, enterprise ToS, Grok Bot Terms, third-party bot terms, consumer and enterprise FAQs, the X Subscription Grok Addendum, brand guidelines, and the full docs dump https://docs.x.ai/llms-full.txt. The custom moderation `guidelines` feature has only the categories `nsfw`, `violence` and `profanity`, so there is no gambling category (https://docs.x.ai/developers/advanced-api-usage/custom-moderation-controls). The clauses that do apply are general. Quoted exactly below.

### 3.1 Acceptable Use Policy ("Effective: August 14, 2026")
https://x.ai/legal/acceptable-use-policy. It "applies to anyone using our Service, including consumers, developers and businesses."
- "**Operating in a regulated industry without complying with those regulations**, for example, by using the Services to unlawfully buy or sell securities or to provide or receive advice about securities, commodities, derivatives, or other financial products or services, as SpaceXSI is not a broker-dealer or a registered investment adviser under the securities laws of the United States or any other jurisdiction"
- "Attempting to generate, access, distribute or make available content that is illegal or prohibited under the applicable law in the relevant jurisdiction"
- "Offering the Service in a region where we do not offer the Service"
- "Making high-stakes automated decisions that affect a person's safety, legal or material rights, or well-being (such as making financial credit, educational, employment, housing, insurance, legal, medical, or other important decisions about or for them)"
- "Taking unauthorized actions on behalf of others" (appears twice, under "Comply with the law" and "Do not harm people or property")
- "Misleading others or not being transparent regarding your use of AI, including by… providing services that appear to be from you, when they are in fact from SpaceXSI…"
- "Violating our policies could result in action against your account, up to suspension or termination."

### 3.2 Consumer Terms of Service ("Last Updated: October 27, 2026")
https://x.ai/legal/terms-of-service
- "Certain features of the Service may enable Grok to take autonomous actions on your behalf (“Agentic Actions”), including but not limited to web browsing, code execution, sending communications, modifying files, tool invocation, data processing, or interactions with third-party services, **including financial institutions**. We are not responsible for User Content or Agentic Actions. You are responsible for User Content and Agentic Actions… SpaceXSI makes no representations regarding the accuracy, safety, or legality of any Agentic Action and disclaims all liability for Agentic Actions…"
- "Connecting to Third-Party Services… you are instructing and authorizing SpaceXSI to send your User Content out of the Service."
- "**Minimum Age.** You must be at least 13 years old or the minimum age required in your country to use the Service… If you are a teenager between the ages of 13 and 17 years old, you must have your parent or legal guardian's permission…" (**INFERRED:** age-gating for gambling has to happen at the bet365 account or OAuth layer. Grok's own age floor is 13.)
- "Output from our Services is not professional advice."
- "Our Enterprise Terms of Service govern the use of our Services for developers and businesses, including SpaceXSI APIs…"

### 3.3 Enterprise Terms of Service ("Last Updated: October 27, 2026")
https://x.ai/legal/terms-of-service-enterprise. Covers the API and Grok Business. Users must be "at least 18 years old".
- Customers may "use SpaceXSI's application programming interfaces (“APIs”) to develop integrations between the Services and Customer's own products or services (each, a “Bundled Service”); and… distribute or otherwise make the Bundled Service available to Customer's end users… Customer remains fully responsible and liable for all acts and omissions of its End Users."
- "Customer will comply with SpaceXSI's Acceptable Use Policy… Customer represents, warrants, and covenants that it has and will maintain legally enforceable terms of service and an acceptable use policy with all Permitted Users and End Users that are no less protective of SpaceXSI and the Services than this Agreement and the AUP. SpaceXSI may monitor usage of the Services for compliance… may, without prior notice and in its sole discretion, throttle or block specific Inputs or Outputs…"
- "Third-Party Services… SpaceXSI will not have any liability for… any loss, damage, or claim arising from Customer's… access to or use of any Third-Party Service, even if such access or use is enabled or facilitated by the Services."
- No-training commitment: "SpaceXSI will not use any User Content to train any foundation models…". Content is deleted "no later than 30 days after the end of the interaction or session", or within one hour under ZDR.
- Related API control: `safety_identifier`, "an opaque end-user identifier… It lets SpaceXSI attribute a policy violation to one of your end users rather than to your API key" (https://docs.x.ai/developers/faq/security; release notes, September 2026).

### 3.4 Grok Bot Terms ("Last updated: October 31, 2026") and third-party bot terms (effective 2026-08-22)
https://x.ai/legal/grok-bot-terms
- 1.3: "Users must be at least 18 years old (or the age of majority where they live, if higher)…"
- 2.2: "Customer is solely responsible for ensuring those Agentic Actions are authorized, lawful, and comply with all applicable laws and third party terms, configuring appropriate permissions, approval requirements, and spending limits…"
- 2.3: "Customer will use appropriate human review before permitting Agentic Actions, including those involving external communications, **financial transactions**, data deletion, permission changes, production systems, legal commitments, or material effects on third parties."

https://x.ai/legal/bot-sharing-terms: "SpaceXSI does not verify, endorse, or guarantee the functionality or safety of third-party bots". Creators are responsible for "Complying with all applicable laws, rules, and regulations, including those about cybersecurity, commercial use, and deceptive practices".

### 3.5 Developer and partner rules
- Marketplace listings run under the Cursor Marketplace Publisher Terms (§1.3 above). No gambling clause.
- Brand guidelines (dated 2025-02-14): "Please contact us at legal@x.ai before mentioning us in your press materials." Do not use the marks in a way that would "imply our endorsement, approval, or sponsorship" (https://x.ai/legal/brand-guidelines).
- We found no separate "partner program" rules for connectors.

### 3.6 Open questions to put to xAI (facts we could not find)
1. Will a licensed sportsbook be accepted into the Grok or Grok Bot catalog? Which jurisdictions? Are write tools allowed, or read-only?
2. Does Publisher Terms §3.1 ("no cost… directly or indirectly") cover deposits and stakes?
3. Is there a regional allow-list for where consumer Grok offers connectors? (Relevant to the AUP clause "Offering the Service in a region where we do not offer the Service".)
4. Will xAI support `require_approval` for MCP on the API?

---

## 4. UI and widgets

- **MCP Apps (`ui://`, `_meta.ui.resourceUri`)**: no xAI documentation mentions it. `ui://` has zero hits in https://docs.x.ai/llms-full.txt. The official MCP Apps page lists support in "Claude, Claude Desktop, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam, and Archestra.AI", and **Grok is not in the extension client matrix** (https://modelcontextprotocol.io/extensions/apps/overview, https://modelcontextprotocol.io/extensions/client-matrix). grok.com's release notes mention "Connector apps" and "Interactive app cards in shared chats" (2026-10-03) without naming MCP Apps or `ui://`; Grok Bot's changelog does name them: "Apps that a connector returns inside its answer show as interactive cards in the chat." (2026-11-05, https://x.ai/changelog/bot). *(corrected 2026-11-21: this said nothing documents cards from tools on grok.com)*
- **What does exist:**
  - Text and markdown answers. **INFERRED:** grok.com renders markdown. Our evidence is the release note on web search image embeds: "responses can include returned images as Markdown image embeds" (https://docs.x.ai/developers/release-notes).
  - On the API, **Structured Outputs** (`response_format` / `text.format` with `json_schema`) can be combined with tools "for supported Grok 4 family models" (https://docs.x.ai/developers/model-capabilities/text/structured-outputs). An integrating app can then render its own odds cards and bet slips. **INFERRED:** this only applies where bet365 owns the front end.
  - **Grok Bot** shows its own approval cards with "the proposed operation and its inputs" and "Allow once / Always allow / Deny" (https://docs.x.ai/grok-bot/approvals-security-and-privacy). These are Grok Bot UI, not tool-supplied UI.
- **MCP Apps as progressive enhancement:** UI is optional, and tools still return text to clients without MCP Apps (https://modelcontextprotocol.io/extensions/apps/overview). **INFERRED:** one server can ship `ui://` resources for other clients and plain text or markdown `content` for Grok.

---

## 5. Auth

### 5.1 xAI API
- No OAuth brokering. The developer passes `authorization` (sent as the Authorization header) and/or `headers` per request (§2.2). **INFERRED:** the calling app must already hold the user's bet365 access token and attach it per request. A short-lived, per-user token limits exposure. The cookbook mints "its own random token" per answer, "so a token is useless once its answer is in" (https://docs.x.ai/cookbook/examples/database-over-mcp).

### 5.2 grok.com custom connectors (consumer and console.x.ai)
xAI's docs say only "complete any required authentication… If your MCP server requires OAuth or API keys, you will still complete that flow in Grok" (https://docs.x.ai/grok/connectors/custom-mcp-tunneling). xAI publishes no OAuth requirements. The following comes from third-party server logs and bug reports, so treat it as evidence, not specification:
- **Dynamic Client Registration with `client_name` "Grok" and redirect `https://grok.com/connectors-oauth-exchange-code/`** (exact, trailing slash) "seen in production logs" (https://github.com/FutureWorkshops/rails-mcp/pull/28, merged 2026-11-07). Connectors provisioned in console.x.ai use "the same path there" (https://github.com/alexanderkrauck/mailindex-mcp/pull/8, 2026-10-31). Servers that reject this URI fail at `POST /register` with `invalid_redirect_uri` before any sign-in page (same PR; https://github.com/norman-finance/norman-mcp-server/pull/136, 2026-09-23).
- One user reports that Grok's UI "only supports OAuth + PKCE + DCR. It cannot attach a static Bearer token". Their server's discovery used `WWW-Authenticate: Bearer resource_metadata=…/.well-known/oauth-protected-resource` (RFC 9728) (https://github.com/dinglebear-ai/unraid/issues/390, 2026-09-06). That issue's curl example used a different, guessed callback path. The PRs above report the exact one.
- **Conflicting guidance:** QuickOAuth says a manual client ID/secret can be entered in the connector form, and warns that Grok's redirect "has changed and may differ by surface". It advises storing whatever `redirect_uris` the client registers instead of hard-coding (https://quickoauth.com/guides/claude-chatgpt-grok-differences/, updated 2026-08-22).

### 5.3 Grok Bot (Cursor platform)
- Desktop "Add a custom connector": **Remote HTTPS** takes a "Server URL, with optional HTTP headers and an OAuth Client ID (a Client Secret field appears once you enter one)". **Command** runs a local process. A team MCP policy can block servers. "OAuth tokens are held on Cursor's connector backend" (https://docs.x.ai/grok-bot/computer-and-apps).
- Client ID Metadata Document at **`https://cursor.com/oauth/mcp-client.json`** (fetched 2026-11-20): `client_name` "Cursor"; `redirect_uris` = `https://www.cursor.com/agents/mcp/oauth/callback`, `https://www.cursor.com/bot/mcp/oauth/callback`, **`https://grok.com/connectors-oauth-exchange-code/`**, `http://localhost:8787/callback`, `http://127.0.0.1:8787/callback`; `grant_types` authorization_code and refresh_token; `token_endpoint_auth_method: none`; `client_ip_ranges_uri` → `https://cursor.com/oauth/mcp-client-ip-ranges.json`, which lists `3.209.66.12/32`, `52.44.113.131/32` and `184.73.225.134/32`.
- Cursor staff confirmed DCR flows and said "Grok Bot connectors support only OAuth, with no secure way to enter headers" (2026-09-17). That conflicts with the docs' "optional HTTP headers" field. The `cursor://` redirect broke Cloudflare Access DCR (thread 2026-09-16 to 2026-10-21) (https://forum.cursor.com/t/grok-bot-custom-mcp-oauth-fails-before-sign-in-redirect-uri-not-allowed/171877).
- Grok Bot requests carry `User-Agent: Cursor/1.0.0`, and the approval page says "Connect Cursor" (https://github.com/pingdotgg/t3code/issues/16906, 2026-10-07).

### 5.4 What a server would need to accept every Grok surface
**INFERRED**, combining §5.1–5.3:
- Protected-resource metadata (RFC 9728) and a 401 with `WWW-Authenticate: Bearer resource_metadata=…`.
- DCR (`/register`) that accepts the exact grok.com callback.
- CIMD support for `https://cursor.com/oauth/mcp-client.json` (Grok Bot).
- PKCE S256, public clients (`token_endpoint_auth_method: none`) and refresh tokens.
- Static bearer tokens for API use.
- Matching callbacks exactly rather than by wildcard, as the PRs above do.

---

## 6. Other Grok-specific points for a server author

- **Tool count cap (sources disagree):**
  - "max 350 tools per request" (https://docs.x.ai/developers/tools/function-calling)
  - "A max of 1000 tools are supported" (Responses API reference, `tools`)
  - A live error read "Maximum tools limit reached. 520 tools have been provided but the maximum is 200." (https://github.com/anomalyco/opencode/issues/20500, 2026-04-01)
  - Every tool without `allowed_tools` goes into context. Keep the tool set small.
- **Tool name and description length:** no limits documented. A missing description is "Treated as empty" (function-calling doc).
- **Tool-name prefixing (inconsistent in the docs):**
  - Usage category `SERVER_SIDE_TOOL_MCP` = "`{server_label}.{tool_name}` if `server_label` provided" (https://docs.x.ai/developers/tools/tool-usage-details)
  - The cookbook shows "`store___run_query`" (https://docs.x.ai/cookbook/examples/database-over-mcp)
  - Grok Build shows `<server>__<tool>` (https://docs.x.ai/build/features/mcp-servers)
  - **INFERRED:** keep tool names short, and don't assume a separator character.
- **Protocol version:** xAI states no supported MCP spec version for its client. Its own docs server example sends `"protocolVersion": "2025-03-26"` (https://docs.x.ai/developers/docs-mcp). The latest MCP spec is **2026-07-28** (https://modelcontextprotocol.io/specification/latest). A known Grok Bot bug: in-session POSTs omit `MCP-Protocol-Version` (examples use 2025-06-18), and strict servers return an empty 400 (https://github.com/pingdotgg/t3code/issues/16906, 2026-10-07; https://forum.cursor.com/t/grok-bot-remote-mcp-requests-omit-mcp-protocol-version-on-reused-sessions-causing-empty-http-400/174114). **INFERRED:** fall back to the version negotiated at initialize, as the 2025-06-18 transport spec suggests.
- **Transport:** Streamable HTTP or SSE, no stdio (remote-mcp doc). Cloudflare quick tunnels break SSE (tunnelling doc). The cookbook server answers each POST with plain JSON and returns 405 to GET, which "also work[s] through Cloudflare's quick tunnels" (cookbook).
- **Tool annotations and errors:** a tool error returned as `isError: true` lets Grok "read why and… fix" its call. `readOnlyHint` is "a hint for clients, and nothing relies on it" (cookbook). Nothing documents grok.com or the API honouring `destructiveHint` or prompting before write tools. Only Grok Bot has an approval layer ("Auto Review", §4). Since 2026-11-18 Grok Bot also lets each connector tool be set to "Always allow, Auto-review, Needs approval, or Blocked" (https://x.ai/changelog/bot).
- **How tool calls are shown to the user:**
  - API: streamed `mcp_call` items and events (§2.3). Developers can display them; the xAI SDK exposes `chunk.tool_calls` (https://docs.x.ai/developers/tools/tool-usage-details).
  - Grok Bot: approval cards, and a `@` mention attaches an app to a task (https://docs.x.ai/grok-bot/computer-and-apps).
  - grok.com: partly documented in release notes: an in-chat card when a connector isn't linked ("connect, skip, or continue"), a plain-language card when a connector tool fails (2026-09-12), and connector apps placed inside the answer (2026-10-03) (https://grok.com/release-notes#oct-03-2026). Whether each tool call is shown is still not documented. *(corrected 2026-11-21: this said not documented)*
- **Interplay with Grok's real-time web and X search:**
  - Built-in `web_search` and `x_search` run on xAI's servers. The API can restrict them: `web_search.filters.allowed_domains` / `excluded_domains` take at most 5 domains each and can't be combined (https://docs.x.ai/developers/tools/web-search). `x_search` takes `allowed_x_handles` / `excluded_x_handles` (max 20 each), `from_date` and `to_date` (https://docs.x.ai/developers/tools/x-search).
  - Billing: web search $5 per 1k calls; X search $5 per 1k posts and $10 per 1k profiles (https://docs.x.ai/developers/pricing).
  - On grok.com users cannot set these filters. A third-party guide notes that "naming the connector in a prompt can stop Grok from falling back to its built-in X search" (https://twitterapi.io/blog/grok-connectors).
  - **INFERRED:** in consumer Grok, web or X results (other bookmakers' prices, tipsters, stale odds) can sit next to, or contradict, prices from the bet365 server. Clear tool descriptions and timestamped odds in tool output help the model prefer them. On the API, the integrator can leave search tools out or filter them.
- **Where calls come from:** MCP calls come from xAI's servers, or from Cursor's backend for Grok Bot (the IP ranges in §5.3), not from the end user's device (cookbook; tunnelling doc). **INFERRED:** request IP cannot serve as the user's geolocation for licensing checks. Location and eligibility have to come from the authenticated account, or from data the server gets another way.
- **Context cost:** about 2,848 tokens for a 12-tool server, in one third-party estimate (https://twitterapi.io/blog/grok-connectors). Tool results also count as billed input tokens (pricing page).

---

## Key sources (all fetched 2026-11-20)

| Source | URL | Date on page |
|---|---|---|
| Remote MCP Tools (API) | https://docs.x.ai/developers/tools/remote-mcp | no date |
| Function Calling | https://docs.x.ai/developers/tools/function-calling | no date |
| Responses API reference / OpenAPI | https://docs.x.ai/developers/rest-api-reference/inference/responses, https://docs.x.ai/openapi.json | no date |
| Release notes | https://docs.x.ai/developers/release-notes | entries through Nov 2026 |
| Connectors (consumer) | https://docs.x.ai/grok/connectors | no date |
| Connectors launch | https://x.ai/news/grok-connectors | 2026-05-06 |
| Connector management (Business/Ent.) | https://docs.x.ai/grok/connector-management | no date |
| Grok Bot apps/MCP | https://docs.x.ai/grok-bot/computer-and-apps | no date |
| Plugin submission form | https://x.ai/bot/marketplace/submit-a-plugin | no date |
| Cursor Marketplace Publisher Terms | https://cursor.com/marketplace-publisher-terms | 2026-05-06 |
| Acceptable Use Policy | https://x.ai/legal/acceptable-use-policy | effective 2026-08-14 |
| Terms of Service – Consumer | https://x.ai/legal/terms-of-service | 2026-10-27 |
| Terms of Service – Enterprise | https://x.ai/legal/terms-of-service-enterprise | 2026-10-27 |
| Grok Bot Terms | https://x.ai/legal/grok-bot-terms | 2026-10-31 |
| Cursor MCP client metadata (CIMD) | https://cursor.com/oauth/mcp-client.json | live JSON |
| MCP Apps client support | https://modelcontextprotocol.io/extensions/apps/overview | no date |

Research gap: the web-search quota ran out before we could check two things. One is Grok-in-X connector support, which xAI docs don't cover. The other is whether consumer grok.com shows tool calls inline; release notes now answer part of it (§6). Both still need a signed-in test. *(corrected 2026-11-21)*
