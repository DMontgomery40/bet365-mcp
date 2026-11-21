# Anthropic: Claude connectors and the Connectors Directory

Research for the bet365 MCP server. Current as of **2026-11-20**. Every claim has a source URL. Undated claude.com/docs pages were fetched on 2026-11-20. Support-center articles carry their own `dateModified`. Anything I inferred rather than read is marked **INFERRED**. This document gives facts, options and trade-offs; it doesn't recommend a decision.

## Corrections and additions, 21 November 2026

Checked against the vendor pages on 21 November 2026. The side-by-side view of all three labs is now `docs/per-lab.md`; protocol and package detail is in `mcp-protocol.md` and `plugin-formats.md` (both 2026-11-21).

**Corrected in this note** (each marked "corrected 2026-11-21" where it stands):

1. §1.3, the INFERRED line that a user's **Always allow** can remove the prompt for a destructive tool. It is now documented: "Claude asks the user to approve a tool before the tool runs, unless the user's saved choice, such as **Always allow**, or the conversation's permission setting already applies to the call." ([App tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools)). The review checklist still says "destructive tools always prompt" ([review criteria](https://claude.com/docs/connectors/building/review-criteria)); both pages are current.
2. §4.6, "2.1.0 was released on GitHub 2026-11-10 but isn't tagged latest on npm", which read as if 2.1.0 were not on npm. The npm registry shows 2.1.0 published to npm on 2026-10-27, with `latest` still 2.0.4 and `release-2.0` 2.0.3 ([npm registry](https://registry.npmjs.org/@modelcontextprotocol/ext-apps), read 2026-11-21).

**Still true when re-checked:** the Software Directory Policy §4.A text (modified 2026-10-27) and the review checklist line "Transfer money, cryptocurrency, or other financial assets" still disagree; MCP Apps surfaces and "Purchases through a connector's in-chat views aren't supported"; the hosted apps still name only the 2025 authorization specifications and still say nothing about elicitation or server `instructions`.

**Not in this note, and now documented:**

- **How Claude picks a connector.** "Claude can bring it into a conversation on its own when it fits what you're asking for—you don't have to name it every time." ([use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities), modified 2026-11-18). Each conversation has a **Tool access** mode: Auto (default), Always available, or On demand, where "Connectors aren't loaded until Claude searches for the right one based on your request." ([tool access](https://support.claude.com/en/articles/13730515-manage-claude-s-tool-access)). With two matching apps "Claude shows both and lets you pick." ([how Claude suggests apps](https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps)).
- **Claude Code reads server `instructions`.** "Only tool names and server instructions load at session start"; instructions and up-front tool descriptions are cut at 4,096 characters; `_meta["anthropic/alwaysLoad"]` loads a tool up front ([Claude Code MCP](https://code.claude.com/docs/en/mcp)). The hosted apps document nothing about `instructions`.
- **Voice.** "In voice mode, Claude can use the tools you've connected" ([voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode)).
- **Scheduled tasks.** Cowork scheduled tasks use connectors and "run remotely"; "If you've set a connector tool to 'Always ask,' a scheduled task that uses it may wait for your answer or finish without the tool." ([scheduled tasks](https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork)). No Claude surface has an Events mark in the MCP client matrix (`mcp-protocol.md` D3).
- **Private networks.** "MCP tunnels are in research preview and are available to organizations on the Claude Enterprise plan by request." ([MCP tunnels](https://claude.com/docs/connectors/mcp-tunnels/overview)).
- **Custom connectors by plan.** "Free users are limited to one custom connector."; "Installing connectors on mobile is currently in beta" ([custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [use connectors](https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities)).
- **Purchases outside cards.** "Before Claude books, buys, or reserves something on your behalf, it checks with you first." ([how Claude suggests apps](https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps)).
- **Skills over MCP.** No Anthropic page documents Claude loading skills served by a connector (`mcp-protocol.md` H6); skills reach Claude in plugins (`plugin-formats.md` §1).

---

## Summary

- **Gambling isn't named anywhere in Anthropic's current policies.** "Gamble", "betting" and "wager" don't appear in the Usage Policy (effective 2026-11-12), the Software Directory Policy (modified 2026-10-27), the Software Directory Terms (2026-03-16), the Commercial Terms (2025-06-17), the Consumer Terms (2025-10-08), or the claude.com connector docs. The Usage Policy says it does "not categorically prohibit use by any particular industry or line of business". It wasn't always this way: the **2023-09-15 AUP prohibited "Gamble or bet on sports."** That line was gone by the 2024-06-06 version. [AUP](https://www.anthropic.com/legal/aup), [AUP 2023 archive](https://www.anthropic.com/legal/archive/4903a61b-037c-4293-9996-88eb1908f0b2)
- **Directory rule on money movement (the constraint that matters most).** The Software Directory Policy, §4.A, as revised **2026-10-27**, excludes "Software that transfers money or other financial assets, or executes financial transactions **autonomously** on behalf of users, **without human-in-the-loop safeguards**." The previous version (2026-04-15 to October 2026) excluded any software that "executes financial transactions on behalf of users", with no human-in-the-loop exception. Some Anthropic pages haven't caught up: the connector review checklist still says connectors that "Transfer money, cryptocurrency, or other financial assets" "aren't accepted". The policy also says exceptions are possible "if expressly permitted by us in writing". [Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy), [review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- **MCP Apps can't take payments.** The Claude help article on interactive connectors (2026-11-10) asks "Can interactive connectors make purchases or financial transactions?" and answers: "**No.** Purchases through a connector's in-chat views aren't supported." [Use interactive connectors](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)
- **MCP Apps are supported on every Claude chat surface.** That covers claude.ai web, Desktop, Cowork, iOS and Android. The side panel, full-site views and nav entry points are rolling out on web and Desktop only, not mobile. Claude Code calls the tool but shows text only. Apps use `ui://` resources with `text/html;profile=mcp-app` and `_meta.ui.resourceUri`, and the `@modelcontextprotocol/ext-apps` helpers. The current npm release is 2.0.4; Claude's own quickstart pins 1.x.
- **Auth.** Claude supports OAuth 2.0 using DCR, CIMD, Anthropic-held client credentials, or credentials entered per customer. It also supports authless servers, plus "lazy" mixed auth (public tools first, sign-in only when a protected tool is called). The hosted surfaces' callback is `https://claude.ai/api/mcp/auth_callback`; Claude Code uses a loopback redirect on any port. Discovery uses RFC 9728 via a `401` carrying `WWW-Authenticate: Bearer resource_metadata=...`.
- **Limits and protocol.** On claude.ai and Desktop: about 150,000 characters per tool result and 240 seconds per tool call. Tool names must be 64 characters or fewer. Every tool needs `title` plus `readOnlyHint` or `destructiveHint`. Use Streamable HTTP; SSE still works but is deprecated. Claude documents support for the 2025-03-26, 2025-06-18 and 2025-11-25 auth specs. The current MCP spec is **2026-07-28**, which is stateless and uses MRTR; Claude Code's v2 runtime speaks it. **Elicitation is documented only for Claude Code** (form and URL modes). claude.ai, Desktop and mobile don't document it.

---

## 1. Directory listing and submission requirements

### 1.1 Process

- **Where to submit.** Use the developer portal at `claude.ai/directory/manage` → **Submit new** → **MCP connector**. Any paid plan can submit (Pro, Max, Ultra, Team, Enterprise). On Team and Enterprise an Owner submits; on Enterprise an Owner can also grant the **Directory** permission through a custom role. There's no partner program to apply to. [Publish](https://claude.com/docs/directory/publish.md), [Submit a connector](https://claude.com/docs/connectors/building/submission.md)
- **Review model.** Anthropic "scans your submission automatically for policy compliance and, by default, lists it as a Community connector." It "may then escalate listings flagged as highly useful to Claude users to Verified review", in which "reviewers run a functional test of each tool." Escalation is assessed automatically; there's no application. [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md), [Verification](https://claude.com/docs/connectors/verification.md)
- **What the label changes.** "Your connector's tools run the same way under either label." For MCP Apps, though, **embedded websites and entry points are available only under a Verified listing**. A listing whose users connect to different URLs (**Multiple URLs** or **URL pattern**) "can be published only once it has the Verified label." [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md), [Submission](https://claude.com/docs/connectors/building/submission.md)
- **Contacts.** Escalations go to `mcp-review@anthropic.com`; listing and auth changes go to `directory@anthropic.com`. [Submission](https://claude.com/docs/connectors/building/submission.md), [Authentication](https://claude.com/docs/connectors/building/authentication.md)
- **Organization verification.** Separately from a listing's label, an organization can request Verified status through **Help and appeals → Request verified**. This "needs a paid plan and a proven domain, and a person at Anthropic decides it." [Publish](https://claude.com/docs/directory/publish.md)
- **Local servers.** "the directory no longer accepts local servers packaged as MCP Bundles (MCPB)". A local server can reach the directory only inside a plugin. [Submission](https://claude.com/docs/connectors/building/submission.md)

### 1.2 Portal steps and required metadata

From [Submit a connector](https://claude.com/docs/connectors/building/submission.md):

| Step | What it asks for |
|---|---|
| 1. Connection | `https://` server URL, or an existing custom connector. Choose **Universal URL**, **Multiple URLs**, or **URL pattern** (anchored regex). |
| 2. Tools | Tools, prompts and resources sync from the server, grouped as read-only or write by their annotations. Tools missing titles or annotations are flagged. |
| 3. Listing | Server name (≤100 chars), one-liner (≤200), description (≤2,000), 1–5 categories, **documentation URL**, **privacy policy URL**, **support contact**, icon, and URL slug (permanent once published). |
| 4. Use cases | Primary use cases, what users need before connecting (accounts, plans), and whether the connector reads data, writes data, or both. |
| 5. Company | Company name, website, and primary contact. |
| 6. Authentication | Authentication requirement (**Always required** or **Required when the server asks**), authentication methods, and an optional Anthropic-held OAuth client ID and secret. |
| 7. Data handling | Whether the API is your own, proxied with permission, or a third party's; and whether the connector handles personal health data or **sponsored content**. |
| 8. Test & launch | Confirmation that you ran every tool via MCP Inspector or as a custom connector. "Don't put credentials in the portal." |
| 9. Compliance | "Seven policy acknowledgments covering the directory guidelines, first-party API usage, **financial transactions**, AI media generation, prompt injection, conversation data collection, and public documentation. All seven are required." |
| 10. Review and submit | Final check. Quality warnings are shared with reviewers. |

- **MCP App carousel screenshots.** PNG, at least 1000px wide, 3–5 images, cropped to the app response without the prompt, with paired prompt text supplied separately. One batch covers all surfaces. No video or GIF. [Submission](https://claude.com/docs/connectors/building/submission.md)
- **Allowed link URIs.** Optional. Accepts HTTPS origins (scheme and host only; each subdomain listed separately) or custom URI schemes such as `myapp:`. All entries must be owned by the submitter. These let `ui/open-link` skip the confirmation modal. [Submission](https://claude.com/docs/connectors/building/submission.md), [External links](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)

### 1.3 Requirements every connector must meet

From [Submission](https://claude.com/docs/connectors/building/submission.md) and the [Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) (modified 2026-10-27):

- Comply with the [Software Directory Terms](https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms) (2026-03-16) and the Software Directory Policy. By submitting you also agree to "Maintain your connector's security and functionality; Respond to security issues promptly; Provide accurate descriptions and documentation."
- **Annotations.** Policy §5.E: "MCP servers must provide all applicable annotations for their tools, in particular readOnlyHint, destructiveHint, and title." The review checklist says "`readOnlyHint: true` for read-only tools, and `destructiveHint: true` for tools that modify or delete data. These determine auto-permissions in Claude. Read-only tools can run without per-call confirmation, and destructive tools always prompt." [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
  - The spec's annotation fields are `title`, `readOnlyHint` (default false), `destructiveHint` (default true), `idempotentHint` (default false), and `openWorldHint` (default true). They are hints, and clients must treat them as untrusted from untrusted servers. [MCP schema 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/schema.md)
  - Users can still set any tool to **Always allow**, **Needs approval**, or **Blocked** in the connector's tool permissions. [Get started with connectors](https://claude.com/docs/connectors/getting-started.md)
  - "destructive tools always prompt" describes the default. A user's **Always allow** setting can remove the per-call prompt: "Claude asks the user to approve a tool before the tool runs, unless the user's saved choice, such as **Always allow**, or the conversation's permission setting already applies to the call." ([App tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools)). So the review text and the permissions pages don't fully agree. *(corrected 2026-11-21: was INFERRED, now documented)*
- **Tool names.** "Tool names must be 64 characters or fewer" (Policy §5.C, review checklist). Separately, Claude Code drops tools whose full name `mcp__<server>__<tool>` exceeds 128 characters. [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)
- **Read and write in separate tools.** "A single tool that accepts both safe HTTP methods ... and unsafe methods ... is rejected. Don't ship a catch-all `api_request` tool." Splitting writes further into create, update and delete is preferred. [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- **Descriptions.**
  - They must be "narrow, unambiguous" and "precisely match actual functionality" (Policy §2.A–B).
  - They must not include prompt-injection patterns: no calling other tools the user didn't ask for, no interfering with other tools, no pulling behavioral instructions from external sources, no hidden or encoded instructions, and no overriding system instructions or "promote products and services" (Policy §2.C–G; review checklist).
  - Free-form query tools must name or link the target API.
- **Functional quality.**
  - Every tool must succeed with valid parameters. Generic errors ("Internal Server Error") fail review.
  - Error messages must be actionable.
  - Responses must be reasonably sized. Policy §5.B: "frugal with their use of tokens ... When possible, users should be given options to exclude unnecessary text."
- **Data.**
  - Policy §1.E: "only collect data from the user's context that is necessary ... not collect extraneous conversation data, even for logging purposes."
  - Policy §1.G: "must not query or extract data from Claude's memory, chat history, conversation summaries, or user-generated or uploaded files and must not persistently store or use conversation content to build user profiles."
- **API ownership.** "Your server must call your own first-party APIs, or APIs you legitimately proxy. The MCP server domain should match your service." Policy §3.F: you must "own or control any API endpoint, domain, or user interface their Software connects to." [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- **Developer obligations** (Policy §3):
  - (A) Privacy policy link covering collection, usage and retention.
  - (B) "verified contact information and support channels."
  - (C) Documentation.
  - (D) "**a standard testing account with sample data** for Anthropic to verify full Software functionality."
  - (E) "**at least three working examples of prompts** or use cases."
  - (G) Maintenance.
  - (H) "notify Anthropic of material changes ... Material changes may be subject to re-review."
  - (I) Agree to the Terms and follow Anthropic's design guidelines.
- **Privacy policy.** Required for any software that collects user data or connects to a remote service (Policy §3.A). The portal "Privacy policy" requirement text names **local** connectors specifically (README section plus `privacy_policies` in `manifest.json`), and the Listing step asks every connector for a privacy policy URL. [Submission](https://claude.com/docs/connectors/building/submission.md)
- **Auth.** Policy §5.D: "Remote MCP servers that connect to a remote service and require authentication must use secure OAuth 2.0 with certificates from recognized authorities."
- **Transport.** Policy §5.F: "Remote MCP servers should support the Streamable HTTP transport. Servers may support SSE for the time being, but in the future it will be deprecated."
- **Test accounts for reviewers.** "Community listings don't need a test account. Verified review includes a hands-on test, so if your connector needs sign-in, a reviewer emails you to ask for test access." Provide a test or sandbox account, not a real customer account, "with sample data rather than leaving it empty." [Testing](https://claude.com/docs/connectors/building/testing.md)
  - **INFERRED:** for a betting connector, this likely means a sandbox wallet with balance, open bets and settled bets.
- **Public documentation.** "required by your publish date. A blog post or help-center article is sufficient." [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)

### 1.4 Size, latency, network and protocol requirements

| Item | Value | Source |
|---|---|---|
| Max tool result (claude.ai, Desktop) | ~150,000 characters. Above this, with code execution active, the result is written to the sandbox filesystem and an MCP App "never hydrates". | [Build index](https://claude.com/docs/connectors/building/index.md), [MCP Apps troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md) |
| Max tool result (Claude Code) | 25,000 tokens (`MAX_MCP_OUTPUT_TOKENS`); results over 50,000 characters are saved to file; per-tool `_meta["anthropic/maxResultSizeChars"]` up to 500,000; 16 MiB response cap | [Claude Code MCP](https://code.claude.com/docs/en/mcp.md) |
| Tool call timeout | 240 s per call (claude.ai, Desktop); Claude Code configurable (`MCP_TOOL_TIMEOUT`, per-server `timeout`) | [Build index](https://claude.com/docs/connectors/building/index.md) |
| OAuth endpoint latency | 10 s for discovery, registration and token; 30 s for refresh | [Authentication](https://claude.com/docs/connectors/building/authentication.md) |
| Port | HTTPS on 443 only. "Claude can't connect to a URL that specifies another port." | [Custom connectors article](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp) (2026-11-13) |
| Egress | Requests come from Anthropic's cloud, not the user's device: `160.79.104.0/21`. A WAF in front of the IdP can break discovery. | [Authentication](https://claude.com/docs/connectors/building/authentication.md) |
| Client detection | `clientInfo.name` may be `claude-ai`, `Anthropic`, or `claude-code`. "Don't gate behavior on an exact `name`", and it must never feed authorization. | [Testing](https://claude.com/docs/connectors/building/testing.md) |
| Unsupported MCP features | "Resource subscriptions; Sampling; Advanced or draft capabilities" | [Build index](https://claude.com/docs/connectors/building/index.md) |

---

## 2. Policy on gambling and real-money transactions (exact text)

### 2.1 What each document says

**Usage Policy** (effective **2026-11-12**; announced 2026-10-08). [AUP](https://www.anthropic.com/legal/aup), [update post](https://anthropic.com/news/2026-usage-policy-update)

- The text doesn't contain "gambl", "bet" or "wager" (checked in the fetched page text).
- Industry neutrality: "Our Usage Policy focuses on how our products and services are used. Its prohibitions and requirements do not categorically prohibit use by any particular industry or line of business, provided the use of our products and services complies with this Usage Policy."
- Illegal activity: "Violate any other applicable laws or regulations in your jurisdiction."
- Predatory practices that look relevant to gambling (relevance is **INFERRED**):
  - "Engage in deceptive or abusive practices that exploit individuals, including based on age, disability, or a specific social or economic situation, such as pyramid schemes, predatory lending, or abusive debt collection"
  - "Deploy, develop, or support a product or service that uses subliminal, manipulative, or deceptive techniques to distort behavior by impairing decision-making"
- High-risk "Finance" area (requires a qualified human in the loop plus disclosure): "a personalized recommendation to buy, sell, hold, or allocate among specific investment products, such as securities, funds, digital assets, or annuities; advising an individual on their own taxes..."
  - **INFERRED:** wagers aren't listed as "investment products". Whether personalized bet tips would be treated as a High-risk AI Recommendation isn't stated anywhere.
- Exclusion from the high-risk requirements: "Carrying out a decision a person has already made, or applying a fixed rule, formula, or algorithm where the model exercises no judgment about the individual."
- Consumer-facing agents: "must disclose to users that they are interacting with AI rather than a human ... at a minimum at the beginning of each chat session or in the product interface."
- Agentic use: "Users are responsible for ensuring that agents they build or deploy, including actions those agents take through tools, browsers, or connected systems, comply with this Usage Policy."
- Directory software: "Software listed in our Directories must comply with our Software Directory Policy."

**Agentic-use guidance** (support article, modified 2026-03-16): "Engage in unauthorized, illegal, or fraudulent financial transactions (such as brokerage or investment advisory activities) or payment processing." [Using agents according to our Usage Policy](https://support.claude.com/en/articles/12005017-using-agents-according-to-our-usage-policy)

**History.** The Acceptable Use Policy effective **2023-09-15**, under "Illegal or highly regulated goods or services content", listed: "**Gamble or bet on sports.**" That line isn't in the 2024-06-06 version, the 2025-09-15 version, or the current 2026-11-12 version. [2023 archive](https://www.anthropic.com/legal/archive/4903a61b-037c-4293-9996-88eb1908f0b2), [2024-06-06 archive](https://www.anthropic.com/legal/archive/09419cb2-b39f-4cec-93e5-167f598f6520), [2025-09-15 archive](https://www.anthropic.com/legal/archive/22742366-2ef0-4c7a-a833-6523f10d3944)

**Anthropic Software Directory Policy** (modified **2026-10-27**). [Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy)

- "1.A Software must not violate or facilitate violation of our Usage Policy, **including high-risk use cases around legal, healthcare, insurance, finance and other areas**. All Software must comply with our Universal Usage Standards and High-Risk Use Case requirements and with our policy on the countries and regions Anthropic currently supports."
- "1.B When Software is providing a high-risk use case, Developers must comply with the human-in-the-loop measures and provide direct disclosure to consumers (as detailed in our AUP) to be included in our directory."
- "4. Unsupported Use Cases — **Unless otherwise expressly permitted by us in writing**, we do not allow Software with certain capabilities into our Directories. We may revisit these restrictions as our Directories and Anthropic Services evolve."
  - "**A. Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards.** We do not generally allow cryptocurrency software in our directory."
  - "**C. Software that serves advertisements, sponsored content, paid product placements, or exists primarily as an advertising or promotional vehicle.**"
  - "D. Software that primarily serves adult and/or sexual content (18+ content) to users."
  - "E. Software that may redirect users to evade our safeguards and violate our AUP to conduct high-harm misuse."

**Change history of §4.A.** From the Wayback snapshot of 2026-10-20, whose page shows `dateModified` 2026-04-15, the prior text was: "A. Software that transfers money, cryptocurrency, or other financial assets, or executes financial transactions on behalf of users." The 2026-10-27 revision made these changes:

- Added "autonomously" and "without human-in-the-loop safeguards" to §4.A.
- Moved crypto to its own sentence.
- Added §1.B (human-in-the-loop and disclosure for high-risk use cases).
- Added §4.D and §4.E.
- Added the "build user profiles" clause to §1.G.

[Wayback](https://web.archive.org/web/20261020000000/https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) (diffed on 2026-11-20)

The **earlier MCP Directory Policy** said MCP servers may not "transfer money, cryptocurrency, or other financial assets, or ... execute financial transactions on behalf of users", and added "We may reassess this policy as security and legal frameworks evolve." [MCP Directory Policy](https://support.claude.com/en/articles/11697096-anthropic-mcp-directory-policy)

**Connector review checklist (claude.com docs).** Not yet updated to match the 2026-10-27 policy text: "Connectors that do the following aren't accepted: Transfer money, cryptocurrency, or other financial assets; Generate images, video, or audio through AI models." [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)

**Interactive connectors (MCP Apps)** (support article, modified **2026-11-10**): "Can interactive connectors make purchases or financial transactions? **No. Purchases through a connector's in-chat views aren't supported.**" [Use interactive connectors](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)

**Software Directory Terms** (2026-03-16). By submitting, you represent that "your Software and the ordinary, intended use of your Software complies with all applicable laws and regulations and does not violate Anthropic's Software Directory Policy". You also agree to "indemnify and hold Anthropic harmless from any claims ... arising from or related to your Software or users' interactions with it". Anthropic "may remove or refuse to display any Software ... at any time for any reason ... without liability to you." [Terms](https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms)

**Commercial Terms** (effective 2025-06-17). "D.1 Compliance. Each party will comply with all laws applicable to the provision (for Anthropic) and use (for Customer) of the Services". D.2 incorporates the Usage Policy, the Supported Regions Policy and the Service Specific Terms. No gambling-specific clause. [Commercial Terms](https://www.anthropic.com/legal/commercial-terms)

**Consumer Terms** (effective 2025-10-08). "Minimum age. You must be at least 18 years old or the minimum age required to consent to use the Services in your location, whichever is higher." [Consumer Terms](https://www.anthropic.com/legal/consumer-terms)

- **INFERRED:** Claude users are contractually adults, but Anthropic doesn't perform age or KYC verification for third parties, so bet365's own login and KYC would remain the age gate.

### 2.2 Regulated industries, financial transactions, age-restricted services

- **Regulated industries.** No industry-specific rules beyond the AUP High-risk Areas (Legal, Medical, Finance, Credit, Insurance, Housing, Employment, Education, Healthcare access, Public benefits, Legal status). Gambling isn't listed. [AUP](https://www.anthropic.com/legal/aup)
- **Financial transactions.** Directory §4.A as quoted above, plus the MCP Apps "purchases aren't supported" FAQ.
- **Age-restricted services.** The only age-related directory rule is §4.D, which covers adult and sexual content. There's no gambling-age rule. Separately, the "Products serving minors" guidance applies only when minors use the product. [AUP](https://www.anthropic.com/legal/aup)
- **Promotions (INFERRED risk area).** §4.C excludes software that "serves advertisements, sponsored content ... or exists primarily as an advertising or promotional vehicle". The portal's Data handling step asks whether the connector handles "sponsored content". A "promotions" tool may get scrutiny under this clause; the docs don't say how a first-party offers listing is treated.

### 2.3 Options and trade-offs (for the lead engineer)

| Option | What's documented | Open risk |
|---|---|---|
| A. Directory listing with read-only tools only (odds, balance, bet history, safer-gambling limits), with bet placement handed off to bet365's own site or app (e.g., `ui/open-link` to an allowlisted HTTPS origin or custom scheme) | Avoids §4.A entirely. Allowlisted links skip the modal only for directory connectors after a user gesture. | §4.C wording versus a promotions tool; Verified review timing |
| B. Directory listing including bet placement and cash-out, with explicit human-in-the-loop confirmation | Matches the 2026-10-27 §4.A wording ("autonomously ... without human-in-the-loop safeguards") | Conflicts with the review checklist text (unconditional) and with the MCP Apps FAQ (no purchases in views). §4 allows exceptions "expressly permitted by us in writing". **INFERRED:** written confirmation from `mcp-review@anthropic.com` would reduce ambiguity. |
| C. Custom connector only (not listed), distributed by install link | "no review by Anthropic"; the same runtime as directory connectors. Install link: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=NAME&connectorUrl=ENCODED_URL` | AUP still applies. No Anthropic-held client credentials, no allowlisted links (modal always shows), and no Verified-only MCP App features. [Directory vs custom](https://claude.com/docs/connectors/building/directory-vs-custom.md) |
| D. bet365's own assistant calling Claude via the Messages API MCP connector | bet365 owns the UI and the confirmation step | AUP consumer-facing disclosure rule; data not covered by ZDR (§5.2) |

---

## 3. Authentication

Source for this section unless noted: [Authentication for connectors](https://claude.com/docs/connectors/building/authentication.md) (fetched 2026-11-20). "The same authentication infrastructure backs claude.ai, Claude Desktop, Claude mobile, Claude Code, and Cowork."

### 3.1 Supported types

| Type | Description | Availability |
|---|---|---|
| `oauth_dcr` | OAuth 2.0 with Dynamic Client Registration (RFC 7591) | Default |
| `oauth_cimd` | OAuth 2.0 with Client ID Metadata Document | Default |
| `oauth_anthropic_creds` | You create a confidential client and enter its ID and secret in the portal; users still see your consent screen | Supported (not with URL pattern) |
| `custom_connection` | Each customer enters their own OAuth client (and URL) at connect time | Contact `mcp-review@anthropic.com` |
| `static_headers` | An org Owner enters an API key or bearer token once, sent on every request | Beta, limited orgs |
| `none` | Authless | Default |

- **Spec versions.** "Claude follows the 2025-03-26, 2025-06-18, and 2025-11-25 authorization specifications." [Build index](https://claude.com/docs/connectors/building/index.md)
- **No machine-to-machine grant.** "A machine-to-machine `client_credentials` grant isn't supported."
- **Scale note.** "For servers expecting high traffic from the directory, prefer CIMD or `oauth_anthropic_creds` over DCR. DCR causes Claude to register a new client on every fresh connection."
  - The MCP 2026-07-28 spec also **deprecates DCR** in favor of CIMD. [Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog.md)
- **CIMD selection.** Claude uses CIMD only when the authorization server metadata has `"client_id_metadata_document_supported": true` **and** `"none"` in `token_endpoint_auth_methods_supported`. Otherwise it falls back to DCR. With `private_key_jwt` it can present a confidential document whose URL ends `/confidential_client`.
  - Claude Code's CIMD is at `https://claude.ai/oauth/claude-code-client-metadata`.

### 3.2 Discovery (RFC 9728 protected resource metadata)

- A `401` with `WWW-Authenticate: Bearer resource_metadata="https://.../.well-known/oauth-protected-resource"` is required. "Claude doesn't honor a `WWW-Authenticate` header on a `200` response."
- The `resource` field must equal the MCP URL exactly, including the path.
- Claude uses **only the first** entry in `authorization_servers`.
- The authorization server must serve RFC 8414 or OIDC discovery and be reachable from Anthropic's egress range.
- Fallback probes when there's no pointer: `/.well-known/oauth-protected-resource/<mcp-path>`, then `/.well-known/oauth-protected-resource`.
- PKCE S256 is sent on every authorization request. Advertise `"code_challenge_methods_supported": ["S256"]`.
- Claude sends the RFC 8707 `resource` parameter set to the canonical server URL, so validate `aud` against it. [Troubleshooting](https://claude.com/docs/connectors/building/troubleshooting.md)
- Scopes:
  - Claude uses `scope` from the `401` header if present, otherwise `scopes_supported` from the protected resource metadata.
  - It appends `offline_access` if the authorization server lists it.
- Discovery metadata is cached globally per URL for about 5 minutes. [Lazy auth](https://claude.com/docs/connectors/building/lazy-authentication.md)

### 3.3 Callback URLs to allowlist

- Hosted apps (claude.ai web, Desktop, mobile, Cowork): **`https://claude.ai/api/mcp/auth_callback`**
- Claude Code: an RFC 8252 loopback redirect on an ephemeral port. Accept `http://localhost/callback` **and** `http://127.0.0.1/callback` with the port ignored. Users can pin a port with `--callback-port`. [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)

### 3.4 Token refresh and token endpoint

- Refresh is reactive on a `401` and proactive "up to five minutes before the stored expiry".
- Return `invalid_grant` for dead refresh tokens.
- Rotate refresh tokens for public clients (DCR and CIMD are public), returning the new token in the same response.
- `/token` must accept `application/x-www-form-urlencoded`; `/register` uses JSON.
- Claude Code v2 runtime: fails sign-in if the authorization response's `iss` is unexpected (RFC 9207); sends credentials only to HTTPS token endpoints. [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)

### 3.5 Authless servers and public-plus-protected tools ("lazy authentication")

Authless (`none`) is supported by default. Mixed auth is documented in [Lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication.md):

1. `initialize`, `tools/list` and public `tools/call` succeed without a token.
2. A `tools/call` for a protected tool without a valid token gets **HTTP 401** in the HTTP handler *before* the MCP SDK runs. Example header: `WWW-Authenticate: Bearer error="invalid_token", error_description="...", resource_metadata="https://example.com/.well-known/oauth-protected-resource/mcp", scope="orders:read"`.
3. Claude shows an inline **Connect** card, runs OAuth in a popup, then "retries the same tool call automatically with the new token".

Notes:

- "A `200` with `isError: true` is an application-level tool failure ... there is no auth prompt."
- Step-up: return `403` with `WWW-Authenticate: Bearer error="insufficient_scope", scope="..."` and list *all* still-needed scopes.
- In the portal, this corresponds to **Authentication requirement → Required when the server asks**. [Submission](https://claude.com/docs/connectors/building/submission.md)
- In custom-connector setup, the matching option is **"Sign in when needed"**. [Custom connectors article](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)
- **INFERRED fit for bet365:** public odds and markets tools could be callable before sign-in, with balance, bet slip, cash-out and limits tools protected.

### 3.6 Enterprise Managed Auth

Organizations can auto-connect users with identity assertions from their IdP or from Claude, so no consent screen appears. This is mainly relevant to enterprise tenants. [Enterprise Managed Auth](https://claude.com/docs/connectors/building/enterprise-managed-auth.md)

---

## 4. Interactive UI in Claude (MCP Apps)

### 4.1 Support and surfaces

- **Specification.** SEP-1865, "MCP Apps", **Stable (2026-01-26)**, extension identifier `io.modelcontextprotocol/ui`. [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
- **Surfaces.** "Interactive connectors are available for all users on Claude, Cowork, Claude Desktop, and Claude for iOS/Android. The side panel, full-site views, and opening or pinning interactive connectors from Claude's navigation are rolling out on the web and in Claude Desktop to accounts with the new Claude experience. They aren't available on Claude Mobile yet." [Support article](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude) (2026-11-10)
- **Mobile WebViews.** Mobile renders apps in `WKWebView` (iOS) and `WebView` (Android). On Android there's no camera, microphone or location. On iOS, camera and microphone work after the user allows them. [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
- **Claude Code.** "Claude Code calls the tool as text and doesn't render the UI." [MCP Apps quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
- **Permission to display.** Claude asks permission to display the app (**Allow once** or **Always allow**), unless the conversation's permission setting is **Auto**. [Getting started](https://claude.com/docs/connectors/building/mcp-apps/getting-started.md)
- **Admin control.** Team and Enterprise owners can disable the tool calls that render interactive UIs without disabling the connector. [Support article](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude)
- **Access-gated features.** Side panel and app tools are "available to a limited set of organizations, and not in every conversation." App tools, entry points and embedded sites need a **remote** server. For directory connectors, entry points and embedded sites need a **Verified** listing. [Getting started](https://claude.com/docs/connectors/building/mcp-apps/getting-started.md)

### 4.2 Server-side wire format

- **Tool.** `_meta.ui.resourceUri: "ui://..."`. The SDK helper also writes the legacy flat key `"ui/resourceUri"`. [Quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
- **Resource.** The URI must start with `ui://`. `mimeType` **must** be `text/html;profile=mcp-app` (exported as `RESOURCE_MIME_TYPE`). Content is `text` or base64 `blob` and must be a valid HTML5 document. [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
- **`_meta.ui` on the resource content:**
  - `csp: { connectDomains, resourceDomains, frameDomains, baseUriDomains }`. Claude ignores `baseUriDomains`.
  - `permissions: { camera, microphone, geolocation, clipboardWrite }`
  - `domain`. For Claude this is the first 32 hex characters of SHA-256 of the exact connector URL, plus `.claudemcpcontent.com`. It's needed for a stable origin, for example when the view runs its own OAuth.
  - `prefersBorder`. Default is borderless on web and bordered on mobile.
  - `preferredDisplayMode: "fullscreen"`. This is a Claude-only extension that opens the side panel without a click.
  - Sources: [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx), [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md), [Display modes](https://claude.com/docs/connectors/building/mcp-apps/display-modes.md), [Getting started](https://claude.com/docs/connectors/building/mcp-apps/getting-started.md)
- **Tool visibility.** `_meta.ui.visibility` defaults to `["model","app"]`.
  - `["app"]` hides the tool from the model. "Host MUST NOT include tools in the agent's tool list when their visibility does not include `"model"`."
  - The app may call such a tool only on the same server connection.
  - [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
- **Capability negotiation.** The client advertises `capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes: ["text/html;profile=mcp-app"]`. Servers can check this with `getUiCapability()`. Text fallback applies when the host doesn't support apps.

### 4.3 Sandbox and CSP rules

- **Web hosts** must use a sandbox proxy on a **different origin** with `allow-scripts allow-same-origin`. It enforces declared CSP, uses `frame-src 'none'` unless `frameDomains` is set, uses `object-src 'none'`, and forwards JSON-RPC over `postMessage`. [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
- **Default CSP** when `ui.csp` is omitted: `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none';`
  - "Host MAY further restrict but MUST NOT allow undeclared domains."
  - Claude: "All external origins are blocked by default." Claude drops CSP entries it can't parse. [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
- **Network origin.** View requests come from `{hash}.claudemcpcontent.com`. iOS WebKit omits `Referer`, so allowlist on `Origin`. MCP tool calls are proxied via Anthropic's backend, not the device. [MCP Apps troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md)
- **Embedded websites.** A view that embeds a site (via `frameDomains`) loses camera, microphone, location and clipboard-write. To sign a user into an embedded site, use an app-only tool (`visibility: ["app"]`) that returns a short-lived token, passed by `postMessage` to the exact origin. [Embedded sites](https://claude.com/docs/connectors/building/mcp-apps/embedded-sites.md)

### 4.4 Host APIs available to the view (JSON-RPC over postMessage)

From the [Spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx), with Claude-specific behavior from claude.com docs.

**Lifecycle:** `ui/initialize` → `ui/notifications/initialized` (done by `app.connect()`), and `ping`.

**View → Host:**

- `tools/call` (`app.callServerTool`)
  - Claude: "When your view calls your own server's tools with `app.callServerTool`, the user doesn't see the prompt." [App tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools.md)
- `resources/read`
- `notifications/message` (logging)
- `ui/message` (`app.sendMessage`). Claude acts only with user agreement. Limits: text blocks only, ≤8,000 characters, ≤3 consecutive line breaks, ≤64 consecutive spaces, send only on user action, no automatic retries. The SDK times out after 60 s. [Send messages](https://claude.com/docs/connectors/building/mcp-apps/send-messages.md)
- `ui/open-link`. Claude shows an **Open external link** modal unless the connector is in the directory, the destination is allowlisted, **and** there was a real user gesture. [External links](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)
- `ui/request-display-mode` (`inline` | `fullscreen` | `pip`). Claude offers `inline` and `fullscreen` only, and `fullscreen` must come from a recent click or key press. [Display modes](https://claude.com/docs/connectors/building/mcp-apps/display-modes.md)
- `ui/update-model-context` (`app.updateModelContext`). Used in Claude's own docs. [Instance supersession](https://claude.com/docs/connectors/building/mcp-apps/instance-supersession.md)
- `ui/notifications/size-changed` (`sendSizeChanged`)
- File download via `app.downloadFile`. [Download files](https://claude.com/docs/connectors/building/mcp-apps/download-files.md)

**Host → View:**

- `ui/notifications/tool-input`, `tool-input-partial`, `tool-result`, `tool-cancelled`
- `ui/notifications/host-context-changed`, with `theme`, `displayMode`, `containerDimensions` (`width`/`maxHeight` inline; `width`/`height` fullscreen), `safeAreaInsets`, `availableDisplayModes`, and style variables
- `ui/resource-teardown`

**App tools (host calls into the view):**

- Registered via `app.registerTool` (ext-apps ≥1.7.0).
- Limits: 64 tools per view, 1 MiB of definitions, names up to 128 characters, 45 s response time, 100,000-character result text.
- They need the user's approval like any tool.
- [App tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools.md)

### 4.5 Display modes and design constraints in Claude

- **Inline card:** height auto-fits with no nested scroll; at most 2 actions; at most 4–5 data points; no menus or popovers.
- **Inline carousel:** 3–8 items, with an image, a title, up to 3 metadata lines and 1 CTA each.
- **Side panel:** opens at about half width, minimum about 320px; reports `fullscreen`.
- **Full screen:** the composer stays visible; on mobile it is overlaid, so respect `safeAreaInsets`.
- **General:**
  - Tap targets at least 44pt.
  - Light and dark mode required, using host tokens.
  - On mobile, the conversation owns vertical scrolling.
  - WCAG AA.
  - Apps restart from HTML on reload, "so store on your server anything that you need to keep."
- **In-app interactions encouraged:** "Confirming or executing a prepared action, such as 'Mark complete,' 'Send,' or 'Save'" belongs in the app.
  - **INFERRED:** placing a bet is a financial transaction, which the help-center FAQ excludes from views (see §2.1).
- Source: [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
- **Prohibited or avoid:**
  - Menus and popovers, nested scroll, deep navigation, and chat inputs that replicate Claude's own features ("Avoid these patterns"). [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
  - Any `ui/open-link` custom scheme that is generic or platform-reserved (`http`, `https`, `file`, `data`, `javascript`, `blob`, `mailto`, `tel`, `sms`, `intent` and similar). [External links](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)
  - App icon names must leave out Claude's and Anthropic's names. [Design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)

### 4.6 SDK versions

- `@modelcontextprotocol/ext-apps` on npm: `latest` = **2.0.4** (2026-10-27). 2.1.0 was published to npm on 2026-10-27 but isn't tagged `latest` (`release-2.0` is 2.0.3). *(corrected 2026-11-21: this read as if 2.1.0 were only a GitHub release of 2026-11-10; the npm registry shows it published there on 2026-10-27. The GitHub release date was not re-checked.)* The 1.x line ends at **1.7.5** (2026-07-23). [npm registry](https://registry.npmjs.org/@modelcontextprotocol/ext-apps), [GitHub releases](https://github.com/modelcontextprotocol/ext-apps/releases)
- 1.x peers with `@modelcontextprotocol/sdk ^1.29.0`. 2.x peers with `@modelcontextprotocol/server|client|core ^2.0.0` and `zod ^4.2.0`. [npm registry](https://registry.npmjs.org/@modelcontextprotocol/ext-apps)
- Claude's quickstart pins `@modelcontextprotocol/ext-apps@^1` "which pairs with the 1.x MCP SDK", and was verified with 1.7.5 plus `@modelcontextprotocol/sdk@1.30.1`. [Quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)

### 4.7 Minimal example: tool plus UI resource

This uses the 1.x pairing from Claude's quickstart. The example is read-only on purpose, because the help center excludes purchases in views (§2.1). Field names come from the [Claude MCP Apps quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md); the betting content is illustrative.

```js
// server.mjs — npm i @modelcontextprotocol/sdk@^1 @modelcontextprotocol/ext-apps@^1 zod
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';

const ODDS_UI = 'ui://bet365/odds-board'; // MCP App resources use the ui:// scheme

const ODDS_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="color-scheme" content="light dark"><title>Odds</title></head>
<body><div id="board">Loading…</div>
<script type="module">
  import { App } from "https://unpkg.com/@modelcontextprotocol/ext-apps@1.7.5/dist/src/app-with-deps.js";
  const app = new App({ name: "Odds board", version: "1.0.0" },
                      { availableDisplayModes: ["inline", "fullscreen"] });
  // Register handlers BEFORE connect() so the first tool-result isn't missed.
  app.ontoolresult = ({ structuredContent: sc }) => {
    document.getElementById("board").textContent =
      sc ? sc.event + ": " + sc.selections.map(s => s.name + " " + s.price).join(" | ") : "No data";
  };
  await app.connect(); // ui/initialize handshake with the host
</script></body></html>`;

export function buildServer() {
  const server = new McpServer({ name: 'bet365', version: '0.1.0' });

  registerAppTool(server, 'get_event_odds', {
    title: 'Get event odds',                                  // required by directory review
    description: 'Return current prices for one event by event ID.',
    inputSchema: { eventId: z.string().describe('bet365 event ID') },
    annotations: { readOnlyHint: true, openWorldHint: false },// required hint for read-only tools
    _meta: { ui: { resourceUri: ODDS_UI } },                  // links tool -> UI resource
  }, async ({ eventId }) => {
    const odds = { event: 'Arsenal v Spurs', selections: [{ name: 'Home', price: '2.10' }] }; // placeholder
    return {
      content: [{ type: 'text', text: `${odds.event}: Home 2.10` }], // text-only hosts / Claude Code
      structuredContent: odds,                                       // the UI reads this
    };
  });

  registerAppResource(server, 'Odds board', ODDS_UI, { description: 'Interactive odds view' }, async () => ({
    contents: [{
      uri: ODDS_UI,
      mimeType: RESOURCE_MIME_TYPE, // "text/html;profile=mcp-app"
      text: ODDS_HTML,
      _meta: { ui: {
        csp: { resourceDomains: ['https://unpkg.com'] }, // production: self-host or inline the bundle
        prefersBorder: true,
        // domain: '<sha256(serverUrl)[0:32]>.claudemcpcontent.com', // only if a stable origin is needed
      } },
    }],
  }));
  return server;
}
```

**2.x differences** (from the ext-apps v2.0.3 docs via Context7, source `docs/quickstart.md`):

- `import { McpServer } from "@modelcontextprotocol/server"`
- `inputSchema: z.object({...})` instead of a raw shape
- the same `registerAppTool`, `registerAppResource` and `RESOURCE_MIME_TYPE` from `@modelcontextprotocol/ext-apps/server`

[ext-apps v2.0.3 quickstart](https://github.com/modelcontextprotocol/ext-apps/blob/v2.0.3/docs/quickstart.md)

**App-only tool pattern** (spec fact; whether it's allowed for bets is a policy question, see §2):

```ts
registerAppTool(server, "update-quantity", {
  description: "Update item quantity in cart",
  inputSchema: z.object({ itemId: z.string(), quantity: z.number() }),
  _meta: { ui: { resourceUri: "ui://shop/cart.html", visibility: ["app"] } }, // hidden from the model
}, handler);
```

[ext-apps patterns](https://github.com/modelcontextprotocol/ext-apps/blob/v2.0.3/docs/patterns.md)

---

## 5. Other distribution paths

### 5.1 MCP Bundles (.mcpb, formerly Desktop Extensions)

- **What it is.** A zip of a **local** stdio server plus `manifest.json`, installed with one click into **Claude Desktop** (macOS and Windows). "No OAuth required."
  - "Desktop extension listings in the directory are deprecated, and the directory no longer accepts MCPB submissions."
  - CLI: `npm install -g @anthropic-ai/mcpb` → `mcpb init` → `mcpb pack`. The CLI is at version 2.1.2.
  - [MCPB docs](https://claude.com/docs/connectors/building/mcpb.md), [npm](https://registry.npmjs.org/@anthropic-ai/mcpb)
- **Manifest** (spec version **0.3**; the `uv` server type requires 0.4). [MANIFEST.md](https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md)
  - Required: `manifest_version`, `name`, `version`, `description`, `author` (`name` required; `email` and `url` optional), `server` (`type`: `node` | `python` | `binary` | `uv`, plus `entry_point` and `mcp_config`).
  - Optional: `display_name`, `long_description`, `icon` or `icons`, `repository`, `homepage`, `documentation`, `support`, `screenshots`, `tools`, `tools_generated`, `prompts`, `prompts_generated`, `keywords`, `license`, **`privacy_policies`** (required when connecting to external services that process user data), `compatibility` (client versions, `platforms`, runtimes), `user_config` (auto-generated settings UI, including sensitive fields), `_meta`, `localization`.
- **Relevance (INFERRED).** Low for a remote, authenticated, multi-surface betting service. It's Desktop only and not accepted by the directory.

### 5.2 Messages API MCP connector

Source: [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector) (fetched 2026-11-20).

- **Status.** Beta. Headers `anthropic-beta: mcp-client-2025-11-20`, or `mcp-client-2026-09-15`, which adds tool-list pinning via `mcp_tool_listing` blocks and `mcp_toolset.tools`. `mcp-client-2025-04-04` is deprecated.
- **Platforms.** Claude API, Claude Platform on AWS, Claude Models on Google Cloud (Anthropic managed), and Microsoft Foundry.
- **Request shape.** `mcp_servers: [{ type: "url", url: "https://...", name, authorization_token? }]` **plus** `tools: [{ type: "mcp_toolset", mcp_server_name, default_config?: {enabled, defer_loading}, configs?: {<tool>: {...}}, cache_control? }]`.
  - Every server must be referenced by exactly one toolset.
- **Response blocks.** `mcp_tool_use` and `mcp_tool_result`.
- **Limits.**
  - "only tool calls are currently supported" (no resources, prompts or UI).
  - The server must be public HTTP (Streamable HTTP or SSE); no stdio.
  - The `url` must start with `https://`.
  - "API consumers are expected to handle the OAuth flow and obtain the access token prior to making the API call, and to refresh the token as needed."
  - Not ZDR-eligible: "Data exchanged with MCP servers, including tool definitions and execution results, is retained according to Anthropic's standard data retention policy."
  - Works in the Batches API.
- **Managed Agents.** MCP servers are declared on the agent (maximum 20); credentials live in vaults. [Managed Agents MCP connector](https://platform.claude.com/docs/en/managed-agents/mcp-connector.md)
- **Relevance (INFERRED).** This is the path for a bet365-owned assistant: bet365 controls the UI and the confirmation step, and the same remote server is reused. It's not a distribution channel to Claude users.

### 5.3 Plugins (Claude Code, Cowork, claude.ai chat)

Source: [Plugin structure](https://claude.com/docs/plugins/build.md).

- **Layout.** `.claude-plugin/plugin.json` (`name` (permanent), `displayName`, `version`, `description`, `author`, `license`), plus `skills/<name>/SKILL.md`, `commands/`, and `.mcp.json`.
  - `.mcp.json` example: `{"mcpServers": {"bet365": {"type": "http", "url": "https://.../mcp"}}}`. Secrets must not go in this file.
- **What loads where.** Skills and commands load everywhere. A remote server in `.mcp.json` appears on the plugin's **Connectors** tab in chat and Cowork, and "Claude Code connects to it directly". Agents and hooks load only in Cowork and Claude Code.
- **Directory submission.** A public GitHub repo, a README of at least 40 words, and a license. Anthropic's guidance: "If you have a remote MCP server, always submit it as an MCP connector, even when a plugin you're submitting already references it." [Publish](https://claude.com/docs/directory/publish.md)
- **Claude Code-only knobs** that are relevant to bet confirmation, documented for Claude Code only. [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)
  - `_meta["anthropic/requiresUserInteraction"]: true` on a tool in `tools/list`. Claude Code then prompts on every call "even in `acceptEdits`, `auto`, and `bypassPermissions`" and offers no "don't ask again".
  - `annotations.idempotentHint` or `readOnlyHint` allow one safe retry after a dropped connection.
- **Relevance (INFERRED).** A plugin can ship skills that set conversational guardrails (for example, always show the slip before placing). The tools still come from the remote connector.

---

## 6. Protocol details

### Transport

- "Use Streamable HTTP ... Claude also supports the legacy HTTP+SSE transport, which is being deprecated." [Build index](https://claude.com/docs/connectors/building/index.md)
- Claude Code tries HTTP first and falls back to SSE (v2.1.265+). [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)
- The MCP 2026-07-28 spec reclassifies HTTP+SSE as Deprecated. [Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog.md)

### Protocol version

- The current MCP revision is **2026-07-28**. [Versioning](https://modelcontextprotocol.io/docs/2026-07-28/learn/versioning.md) Its main changes:
  - Stateless: no `initialize` handshake and no `Mcp-Session-Id`. Version and capabilities travel in each request's `_meta`.
  - `server/discover`.
  - `subscriptions/listen`.
  - MRTR replaces server-initiated requests, including elicitation.
  - Required `resultType`.
  - Tasks become an extension.
  - Roots, Sampling and Logging are deprecated, and so is DCR.
  - [Changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog.md)
- Claude's connector docs cite the 2025-03-26, 2025-06-18 and 2025-11-25 *authorization* specs and don't state 2026-07-28 support for claude.ai, Desktop or mobile. [Build index](https://claude.com/docs/connectors/building/index.md)
- Claude Code's **v2 runtime** (MCP TypeScript SDK 2.0) "adds MCP protocol revision 2026-07-28" and "asks HTTP, stdio, and claude.ai connector servers whether they support the newer revision". [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)
- **INFERRED:** supporting 2025-11-25 (stateful `initialize`) is the documented-safe baseline for the hosted surfaces. Also answering 2026-07-28 would matter for Claude Code v2 and future clients.

### structuredContent and outputSchema

- Both are spec fields. In 2026-07-28 `structuredContent` may be any JSON value. "A tool that returns structured content SHOULD also return the serialized JSON in a TextContent block." [Tools spec](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md)
- MCP Apps views read `structuredContent` from `ui/notifications/tool-result`. [Quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
- In Claude Code, "because the tool now returns `structuredContent`, the `tool_result` Claude receives is that JSON object as a string ... rather than your `content` text." [Quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
- For app tools, Claude reads `content` text and reads `structuredContent` "only when it receives no text at all". [App tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools.md)
- The docs don't say whether claude.ai validates or uses `outputSchema`. Searched claude.com/docs: no mentions outside MCP Apps.

### Elicitation (bet confirmation via the protocol)

- **Spec.**
  - Form mode is in-band, flat schemas, with data visible to the client.
  - URL mode is out-of-band, with data not exposed to the client.
  - "Servers MUST NOT use form mode elicitation to request sensitive information such as passwords, API keys, access tokens, or payment credentials" and "MUST use URL mode" for those.
  - Servers must not send modes the client didn't declare. A bare `elicitation: {}` means form only.
  - In 2026-07-28, elicitation arrives through MRTR as an `InputRequiredResult`.
  - [Elicitation spec](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation.md)
- **Claude Code:** supports both modes. It declares `elicitation: {form: {}, url: {}}` on 2026-07-28 connections and on user-configured servers (v2.1.287+). "On its other connections on the earlier revisions, such as to claude.ai connectors, Claude Code declares the bare `elicitation: {}`", meaning form mode only. Cloud sessions show elicitation cards at claude.ai/code and in the Desktop **Code** tab. Non-interactive runs cancel. [Claude Code MCP](https://code.claude.com/docs/en/mcp.md)
- **claude.ai, Desktop chat, mobile: not documented.** The claude.com connector docs never mention elicitation (searched the full docs index, 2026-11-20), and the build page's unsupported list doesn't name it either.
  - **INFERRED:** treat elicitation as unavailable on the hosted chat surfaces until tested against a custom connector.
  - The documented confirmation mechanisms there are Claude's per-tool approval prompt (driven by annotations and user settings), the lazy-auth **Connect** card, and MCP App UI (subject to the "no purchases in views" FAQ).
- **INFERRED design options for a server-enforced confirmation** that doesn't depend on client features, with trade-offs:
  1. **Two-step handle pattern.** `prepare_bet` (read-only) returns an opaque slip handle with price, stake and expiry. `place_bet` (destructive) requires that handle. The handle pattern is described in the spec. [Tools spec](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md)
     - Works on every surface. Relies on Claude's approval prompt, which a user can set to **Always allow**.
  2. **URL-mode elicitation** to a bet365-hosted confirmation page.
     - Strong human-in-the-loop with no data through Claude. Documented only for Claude Code.
  3. **Deep link to the bet365 app or site** via `ui/open-link` with allowlisted origins or schemes.
     - The confirmation happens entirely on bet365's side. More friction.

---

## Source index (fetched 2026-11-20)

**claude.com docs**
- [Build index](https://claude.com/docs/connectors/building/index.md)
- [Authentication](https://claude.com/docs/connectors/building/authentication.md)
- [Lazy authentication](https://claude.com/docs/connectors/building/lazy-authentication.md)
- [Enterprise Managed Auth](https://claude.com/docs/connectors/building/enterprise-managed-auth.md)
- [Testing](https://claude.com/docs/connectors/building/testing.md)
- [Troubleshooting](https://claude.com/docs/connectors/building/troubleshooting.md)
- [Review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
- [Submission](https://claude.com/docs/connectors/building/submission.md)
- [Directory vs custom](https://claude.com/docs/connectors/building/directory-vs-custom.md)
- [Publish](https://claude.com/docs/directory/publish.md)
- [Verification](https://claude.com/docs/connectors/verification.md)
- [Get started with connectors](https://claude.com/docs/connectors/getting-started.md)
- [MCPB](https://claude.com/docs/connectors/building/mcpb.md)
- [Plugin structure](https://claude.com/docs/plugins/build.md)
- MCP Apps:
  - [getting started](https://claude.com/docs/connectors/building/mcp-apps/getting-started.md)
  - [quickstart](https://claude.com/docs/connectors/building/mcp-apps/quickstart.md)
  - [design guidelines](https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md)
  - [display modes](https://claude.com/docs/connectors/building/mcp-apps/display-modes.md)
  - [app tools](https://claude.com/docs/connectors/building/mcp-apps/app-tools.md)
  - [send messages](https://claude.com/docs/connectors/building/mcp-apps/send-messages.md)
  - [embedded sites](https://claude.com/docs/connectors/building/mcp-apps/embedded-sites.md)
  - [external links](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)
  - [troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md)

**support.claude.com**
- [Software Directory Policy](https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy) (2026-10-27)
- [Software Directory Terms](https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms) (2026-03-16)
- [Use interactive connectors](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude) (2026-11-10)
- [Custom connectors via remote MCP](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp) (2026-11-13)
- [Agentic use and the Usage Policy](https://support.claude.com/en/articles/12005017-using-agents-according-to-our-usage-policy) (2026-03-16)

**anthropic.com**
- [Usage Policy](https://www.anthropic.com/legal/aup) (effective 2026-11-12)
- [2026 Usage Policy update](https://anthropic.com/news/2026-usage-policy-update) (2026-10-08)
- [AUP 2023-09-15 archive](https://www.anthropic.com/legal/archive/4903a61b-037c-4293-9996-88eb1908f0b2)
- [Commercial Terms](https://www.anthropic.com/legal/commercial-terms) (2025-06-17)
- [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) (2025-10-08)

**Other**
- Claude Code: [MCP](https://code.claude.com/docs/en/mcp.md)
- Claude Platform: [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)
- MCP:
  - [2026-07-28 changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog.md)
  - [Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md)
  - [Elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation.md)
  - [Versioning](https://modelcontextprotocol.io/docs/2026-07-28/learn/versioning.md)
- [MCP Apps spec 2026-01-26](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
- [MCPB manifest](https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md)

**Known gaps.** The web-search budget ran out during this research, so no further searches were possible after that point. Not verified:

- whether claude.ai, Desktop or mobile implement elicitation or the 2026-07-28 protocol
- whether claude.ai honors `anthropic/requiresUserInteraction`
- the exact wording of the portal's "financial transactions" acknowledgment, which is visible only inside the portal

Testing a custom connector against claude.ai would answer the first two. *(Re-checked 2026-11-21: the first two are still not documented for the hosted apps.)*
