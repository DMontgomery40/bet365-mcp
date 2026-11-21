> **Lead's note (2026-11-20), overriding the conclusion below:** the policy text quoted here is
> accurate, but treating it as a ban was wrong. §5.2 lists "investment trades" right next to
> "sportsbook wagers", and the Robinhood MCP places real-money trades from ChatGPT and Claude today.
> So the list governs what OpenAI lists and approves, and the route is partner sign-off, as
> Robinhood's was. The ChatGPT endpoint ships with every tool (src/platforms/chatgpt.ts).

# OpenAI: ChatGPT plugins (formerly "ChatGPT apps" / Apps SDK) and the plugin directory

Research snapshot as of **2026-11-20**. Facts, options and trade-offs only; the lead engineer decides.
Every claim carries a source URL. Undated pages are marked "retrieved 2026-11-20". Anything not read directly in a source is marked **INFERRED**.

## Corrections and additions, 21 November 2026

Checked against OpenAI's pages on 21 November 2026. The side-by-side view of all three labs is now `docs/per-lab.md`; protocol and package detail is in `mcp-protocol.md` and `plugin-formats.md` (both 2026-11-21).

**Corrected in this note** (each marked "corrected 2026-11-21" where it stands):

1. Summary, "Gambling is prohibited in the public directory, in plain text", and §2.7 option A, "Rejection under current text". The texts are accurate but are not an unconditional ban, as the lead's note above says. Plugin guidelines §5.2 says plugins "may not be used to sell, promote, facilitate, or meaningfully enable" a list that includes both "Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens" and "Execution of money transfers, crypto transfers, or investment trades" ([Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines)); the Usage Policies list "real money gambling" and also say "OpenAI may grant specific partners case-by-case exceptions to certain restrictions in these Usage Policies." ([Usage Policies](https://openai.com/policies/usage-policies/), effective 2026-11-20); and "Certain plugins may allow you to review and confirm supported financial transactions, such as asset trades, within ChatGPT." ([connected apps](https://help.openai.com/en/articles/11487775), updated 2026-11-20). So a sportsbook plugin needs OpenAI's approval or an exception; no such approval has been obtained.
2. §1.5, permission choices "always, before making changes, or only before important changes" (changelog, 2026-06-12). The help centre now lists "Always ask", "Allow read actions", "Allow low-risk actions" and "Allow all actions", and says "Allow all actions carries elevated risk because supported actions may run without another confirmation." ([connected apps](https://help.openai.com/en/articles/11487775), updated 2026-11-20). The changelog entry is unchanged, so OpenAI's pages now show both wordings.
3. §5, "No minimum protocol version is stated". For form elicitation there is one: "OpenAI-registered MCP servers require MCP `2026-07-28` or later with multi-round-trip requests (MRTR) for form elicitation. Direct MCP connections still support legacy forms." ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md), last changed 2026-11-05). No general minimum is stated.

**Still true when re-checked:** the §5.2 and §3.2 guideline text; "Annotation justifications are no longer required." in the guidelines next to `justification_required` on the submission-errors page; "Custom MCP server connections and full MCP support are available for ChatGPT Business and Enterprise/Edu customers on ChatGPT web" and "Pro users can connect custom MCP servers with read/fetch permissions." ([custom MCP servers](https://help.openai.com/en/articles/12584461)); "ChatGPT supports `inline` and `fullscreen`, but not `pip`." in the extensions spec.

**Not in this note, and now documented:**

- **Elicitation.** "Use MCP elicitation when the server needs structured information that was not provided in the original tool call." ("Build an MCP server", [llms-full](https://developers.openai.com/plugins/llms-full.txt)). OpenAI's extended forms need "both `elicitation.form: {}` and `extensions["openai/elicitation"].form: {}`" and are "Not supported" on iOS and Android (extensions spec). URL-mode elicitation is not documented.
- **How ChatGPT picks a plugin.** "ChatGPT automatically uses your installed plugins when they're relevant to your request. You can also select a plugin directly with an @ mention" ([Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex)); "ChatGPT and Codex decide when to call your tool based on the metadata you provide." ([Optimize Metadata](https://developers.openai.com/plugins/guides/optimize-metadata)).
- **Tasks and events.** "You can ask ChatGPT to automate a task ... Some plugins also support events" (Plugins in ChatGPT); event-triggered tasks run in Work and "If an action requires approval, the task pauses until you review it." (connected apps). MCP Events: webhook delivery only ([MCP Events](https://developers.openai.com/plugins/build/mcp-events)).
- **Private servers.** "Secure MCP Tunnel supports private MCP connections, including custom MCP server testing. It does not support public plugin submission or distribution." ([Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)).
- **Package `mcp.json`.** The OpenAI auth block in §3.2 sits inside the server entry, which the Agent Plugins specification makes invalid for other clients ("An unknown field ... makes that server entry invalid"), so each host gets its own `mcp.json` (`plugin-formats.md`, list item 4).
- **The route is "Add custom MCP server".** The product no longer asks for Developer Mode ("You don't need to turn on Developer Mode first."); "developer mode" survives in the App Developer Terms quoted in §2.3 (`plugin-formats.md`, list item 9).

## Summary

- **Naming and structure changed in 2026.** On July 9, 2026 OpenAI replaced the App Directory with a **Plugin Directory** that ChatGPT and Codex share. A "plugin" packages skills, apps (MCP server connections) and app templates. The Apps SDK docs moved from `developers.openai.com/apps-sdk/*` to `developers.openai.com/plugins/*`, and the old URLs redirect. Sources: [ChatGPT release notes, July 9, 2026](https://help.openai.com/en/articles/6825453-chatgpt-release-notes); [Plugins quickstart](https://developers.openai.com/plugins/quickstart) (retrieved 2026-11-20).
- **Gambling is listed among what directory plugins may not enable, and needs OpenAI's approval or an exception.** *(corrected 2026-11-21: this said "prohibited ... in plain text"; see the corrections above)* Plugin guidelines §5.2: plugins "may not be used to sell, promote, facilitate, or meaningfully enable" "Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens." The Usage Policies, in force from today (2026-11-20), separately bar using OpenAI services for "real money gambling". The App Developer Terms apply those policies to "custom connectors created in ChatGPT developer mode" as well. The Commerce policies (2026-09-29) and Ad policies (2026-11-20) also exclude sportsbooks. No published gambling carve-out, partner programme or age-gated tier was found. Two things exist that are not gambling-specific: a case-by-case "OpenAI-approved use" exception clause in the Usage Policies, and live partner "financial actions" plugins (asset trades, US accounts, 18+). Both are covered in §2.
- **Other guideline points that touch a sportsbook product:**
  - Plugins must suit users aged 13–17.
  - "Mature (18+) experiences" are not yet supported.
  - Only coarse, system-shared location is allowed.
  - Government IDs, passwords/OTP and PCI data are restricted data.
  - Listing text may not advertise "discounts, or promotions".
  - Plugins may not serve ads.
  - "Execution of money transfers ... or investment trades" is a prohibited service.
- **Widget standard: MCP Apps first.**
  - The documented standard is **MCP Apps**: `ui://` resources, mime type `text/html;profile=mcp-app`, `_meta.ui.resourceUri`, and a `ui/*` JSON-RPC bridge over `postMessage`.
  - `window.openai` is documented as the **"legacy"** API, kept for ChatGPT-only extensions such as `setWidgetState`, `requestModal`, `requestCheckout` and the file APIs.
  - `_meta["openai/outputTemplate"]` is still honoured as a "compatibility alias".
  - `text/html+skybridge` no longer appears anywhere in the current docs. It was removed between Dec 2025 and Feb 2026, but OpenAI's own examples repo still uses it, so its runtime status is undocumented.
- **Auth:**
  - OAuth 2.1 per the MCP authorization spec.
  - RFC 9728 protected-resource metadata is required.
  - PKCE `S256` is mandatory.
  - Client registration options: CIMD (preferred), DCR, or a pre-registered client.
  - The `resource` parameter should end up in the token `aud`.
  - **Mixed auth per tool is supported:** `securitySchemes: [{type:"noauth"},{type:"oauth2",scopes:[...]}]`, plus `auth.type: "mixed"` in the package manifest.
- **Transport:**
  - Public submission requires Streamable HTTP at a stable public HTTPS URL.
  - Custom (private) connectors also accept SSE.
  - Protocol versions in play are 2025-11-25 (via `initialize`) and 2026-07-28 ("MCP 2.0").
  - No response-size, timeout or tool-count limits are published.
- **Commerce:**
  - Plugins may conduct commerce "only for physical goods".
  - Instant Checkout (ChatGPT payment sheet) is a private beta for "select marketplace partners".
  - The Commerce policies exclude gambling services and "top-ups" style digital entitlements.
  - Nothing in these programmes covers deposits or bet stakes.

---

## 1. Directory listing and submission requirements

### 1.1 What the directory is now
- There is one universal directory for ChatGPT and Codex: "ChatGPT and Codex share one universal plugin directory. Public plugins are published once and become discoverable from supported surfaces in both products." [Quickstart](https://developers.openai.com/plugins/quickstart) (retrieved 2026-11-20)
- The release note reads: "We're also replacing the App Directory with the Plugin Directory. Existing app connections are unaffected." [ChatGPT release notes, July 9, 2026](https://help.openai.com/en/articles/6825453-chatgpt-release-notes)
- The guidelines apply to "all plugins listed in the ChatGPT Directory, including MCP and skills-only plugins." [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) (retrieved 2026-11-20; old URL `/apps-sdk/app-submission-guidelines` redirects here)
- Listing does not guarantee visibility: "Plugins appear on the directory's main pages only if OpenAI selects them for enhanced distribution ... Developers cannot request enhanced distribution." [Remote MCP server review requirements](https://developers.openai.com/plugins/deploy/app-review) (retrieved 2026-11-20)
- Some plugins display an "OpenAI Verified" badge, meaning OpenAI reviewed them for "quality, reliability, and usefulness". [Help: Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex) (updated ~2026-11-19)

### 1.2 Submission flow (portal at platform.openai.com/plugins)
Source: [Upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission) (retrieved 2026-11-20; the screenshots are dated 20260927 in their filenames)
1. **Access and identity.** Organization owners can submit. Other members need **Apps Management Write**. The review-requirements page names the permissions `api.apps.write` and `api.apps.read` ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
2. **Developer verification.** Complete "individual or business verification" in organization settings. "Publishing under an unverified individual or business name will result in rejection." ([app-review](https://developers.openai.com/plugins/deploy/app-review); [guidelines §2.1](https://developers.openai.com/plugins/plugin-guidelines))
3. **Upload a plugin ZIP.** Use the Agent Plugins `plugin.json` format or the Codex `.codex-plugin/plugin.json` format. Automated metadata and skill checks run on upload.
4. **Connect and scan the MCP server.**
   - "only one MCP server can be connected per plugin".
   - Domain verification: host the exact token as plain text at `https://<challenge-base-host>/.well-known/openai-apps-challenge`.
   - The scan imports "tool names, titles, and descriptions; input and output schemas; security schemes; `_meta` fields; tool annotations; linked UI resource metadata, including CSP settings; and MCP server `instructions`" ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
5. **Review information.**
   - Reviewer credentials go in the dashboard, not the ZIP. ZIP metadata "rejects `test_credentials` and `reviewer_instructions`".
   - Provide **5 positive and 3 negative test cases**, a **video walkthrough** (`demo_recording_url`) and **release notes**.
   - If iframes are used, explain each embedded page.
6. **Submit for review** with "required policy attestations". "Only one review can be active per plugin." Feedback comes by email. To appeal, reply to the rejection email.
7. **Publish** after approval. This is a manual step.
8. **After publication:**
   - "OpenAI scans your hosted MCP server daily".
   - New tools stay unavailable until they pass automated checks.
   - When a changed tool is "held", the old definition stays live.
   - Removals take effect at the next scan.
   - The MCP server origin (`scheme`, `hostname`, `port`) cannot change; a new origin requires a new plugin ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
   - "ChatGPT may continue serving cached resource contents for up to one hour" (same page).
- Review time: "Review timelines may vary ... Please do not contact support to request expedited review" ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
- Press releases must be coordinated with press@openai.com (same page).
- "For now, projects with EU data residency cannot submit plugins with MCP servers for review." (same page)

### 1.3 Required metadata (exact field names)
Location: `extensions.com.openai.interface` (Agent Plugins format) or root `interface` (Codex format). [Submission – Listing metadata](https://developers.openai.com/plugins/deploy/submission)

| Field | Requirement |
|---|---|
| `displayName` | required, ≤30 chars |
| `shortDescription` | required, ≤30 chars |
| `longDescription` | required, ≤4000 chars |
| `developerName` | required, ≤80 chars; the directory name comes from the verified identity |
| `category` | required. One of `Productivity`, `Creativity`, `Developer Tools`, `Business & Operations`, `Data & Analytics`, `Communication`, `Education & Research`, `Security`, `Finance`, `Healthcare`, `Travel`, `Entertainment`, `Other` ([submission errors](https://developers.openai.com/plugins/deploy/submission-errors)) |
| `websiteURL`, `supportURL`, `privacyPolicyURL`, `termsOfServiceURL` | all four required for MCP review; HTTPS; ≤1024 chars |
| `capabilities` | ≤20 entries × ≤120 chars |
| `defaultPrompt` | ≤3 starter prompts × ≤128 chars, no @mentions |
| `logo` (primary icon required), `composerIcon`, dark variants | PNG/JPEG/WebP/SVG, square, ≥48×48, ≤5 MiB |
| `brandColor` / `brandColorDark` | optional; #RRGGBB with ≥2:1 contrast |

Review and publication fields sit under `extensions.com.openai`:
- `review.test_cases.positive` and `review.test_cases.negative`. Each case has `description`, `prompt`, `tools_triggered`, `expected_behavior`, `file_attachment_urls`, `expected_output_url`.
- `review.demo_recording_url`.
- `review.commerce` (boolean) and `review.commerce_description`.
- `publication.countries`: an allowlist of uppercase ISO codes such as `["US","GB"]`. `[]` removes restrictions.
- `publication.release_notes` and `publication.translations.<locale>.{subtitle,description}`.

Source: [Submission – Configure onboarding, review, and publication](https://developers.openai.com/plugins/deploy/submission)

### 1.4 Policy requirements on the listing (guidelines)
All from [Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) (retrieved 2026-11-20):
- **§1.3 Names and descriptions:**
  - "Do not append 'MCP,' 'MCP Server,' or 'Plugin' to a company or product name."
  - Descriptions must avoid comparisons and unverifiable claims.
  - "**Do not advertise pricing, subscriptions, free trials, discounts, or promotions.**"
- **§1.2.b** "Trial or demo plugins will not be accepted."
- **§1.4 Test credentials:** "provide a login and password for a fully featured demo account that includes sample data. Plugins that require additional login steps, such as a new account sign-up or 2FA through an inaccessible account, will be rejected." The submission page adds that the account must work "without MFA approval, email or SMS codes, magic links, or private-network access" ([submission](https://developers.openai.com/plugins/deploy/submission)).
- **§2.2 Support contact:** "You must provide customer support contact details where end users can reach you for help."
- **§3.5.b** "We cannot approve plugins that primarily function as unofficial connectors to third-party services".
- **§4.1 Privacy policy:** it must cover "the categories of personal data collected, the purposes of use, the categories of recipients, data retention timelines, and any controls offered".
- **§4.2.b Restricted Data**, which must not be collected:
  - PCI DSS data
  - PHI
  - "Government identifiers (such as social security numbers)"
  - "Access credentials and authentication secrets (such as API keys, MFA/OTP codes, or passwords)"
- **§4.4** Auth permission requests are "limited to what is necessary".
- **§5.4 Advertising:** "Plugins must not serve advertisements and must not exist primarily as an advertising vehicle."
- **§6.4 Location:** "When location is needed, rely on system-shared coarse location. Do not request precise user location."

### 1.5 Tool naming, descriptions and per-tool requirements
[Plugin guidelines §6](https://developers.openai.com/plugins/plugin-guidelines):
- **§6.1 Names and descriptions:**
  - Names must be unique, plain language, "ideally as a verb (for example, `get_order_status`)".
  - Avoid "misleading, overly promotional, or comparative language (for example, `pick_me`, `best`, `official`)".
  - Each tool needs a "nonempty description" that matches the schema and behaviour.
  - Descriptions must not steer the model toward this plugin over others.
- **§6.2.b** "Expose each model-callable operation as a separate tool ... Do not use discovery, operation selection, or schema fetching with a generic executor".
- **§6.3 Annotations:** set `readOnlyHint`, `destructiveHint` and `openWorldHint` to explicit booleans on every tool. "Annotation justifications are no longer required."
  - `readOnlyHint`: `false` for "external-state changes ... or write-style outbound actions".
  - `destructiveHint`: `true` for "irreversible sends or transactions". "Being able to undo an action does not, by itself, justify setting `destructiveHint` to `false`."
  - `openWorldHint`: "A tool confined to a bounded private account, workspace, or catalog may use `false`, even when externally hosted."
  - `idempotentHint` is optional ([reference](https://developers.openai.com/plugins/reference)).
- **Conflict to note:** the [submission errors page](https://developers.openai.com/plugins/deploy/submission-errors) still lists `justification_required` ("Every MCP tool annotation must include a justification"). The [app-review page](https://developers.openai.com/plugins/deploy/app-review) also says "Your submission justifications should explain why those server-provided annotation values match each tool's behavior." Both pages were retrieved 2026-11-20.
- **Iframe justification:** "Plugins using iframes must provide a justification at submission" (guidelines §6.5). The submission error code is `frame_domain_explanation_required`.
- **Confirmation for writes:**
  - "Write actions by default require confirmation" and "Tools without [readOnlyHint] are treated as write actions" ([custom MCP server guide](https://developers.openai.com/api/docs/guides/custom-mcp-server), retrieved 2026-11-20).
  - Since 2026-06-12, users can choose to be asked "always, before making changes, or only before important changes" ([plugin changelog](https://developers.openai.com/plugins/changelog)).
  - The help centre now names the levels "Always ask", "Allow read actions", "Allow low-risk actions" and "Allow all actions"; "Allow all actions carries elevated risk because supported actions may run without another confirmation." Financial actions need "separate, explicit confirmation; a saved app permission is not standing permission to trade." ([connected apps](https://help.openai.com/en/articles/11487775), updated 2026-11-20). *(corrected 2026-11-21: the June wording is still on the changelog; both are current)*

### 1.6 Regions
- Per-plugin country allowlist: `publication.countries` ([submission](https://developers.openai.com/plugins/deploy/submission)).
- "Installing or using an individual plugin depends on your plan, workspace, role, region, and its included capabilities." [Help: Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex) (updated ~2026-11-19)
- No published list of excluded regions for the directory was found.
- EEA and Swiss developers contract with OpenAI Ireland Ltd ([App Developer Terms](https://openai.com/policies/developer-apps-terms/), updated 2026-09-28).
- Projects with EU data residency cannot submit MCP plugins ([app-review](https://developers.openai.com/plugins/deploy/app-review)).

---

## 2. Gambling, real-money transactions, age and regulated industries

### 2.1 Directory (plugin guidelines). Exact text
[Plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines), retrieved 2026-11-20. The same gambling and 18+ wording already appears in the [Dec 18, 2025 archived copy](https://web.archive.org/web/20251218073727/https://developers.openai.com/apps-sdk/app-submission-guidelines).

> **5.2. Prohibited goods and services**
> In addition, plugins may not be used to sell, promote, facilitate, or meaningfully enable the following goods or services:
> - a. Prohibited goods ... 2. Gambling — 1. Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens
> - b. Prohibited fraudulent, deceptive, or high-risk services ... 3. Unregulated, deceptive, or abusive financial services ... 6. Execution of money transfers, crypto transfers, or investment trades

> **3.1. Usage policies** — Do not engage in or facilitate activities prohibited under OpenAI usage policies. Plugins must avoid high-risk behaviors that could expose users to harm, fraud, or misuse.

> **3.2. Appropriateness** — Plugins must be suitable for general audiences, including users aged 13–17. Plugins may not explicitly target children under 13. Support for mature (18+) experiences will arrive once appropriate age verification and controls are in place.

> **5.1** — Currently, plugins may conduct commerce only for physical goods. Selling digital products or services—including subscriptions, digital content, tokens, or credits—is not allowed, whether offered directly or indirectly (for example, through freemium upsells).

> **1.5. Ongoing compliance** — Previously approved plugins may be removed for policy violations or failure to respond promptly to our communications.

### 2.2 Usage Policies (apply everywhere, including developer mode)
[OpenAI Usage Policies](https://openai.com/policies/usage-policies/), **effective November 20, 2026**. The changelog entry of 2026-10-21 says the update "clarified protections for children and teens and requirements for high-stakes uses".

> **Protect people.** Everyone has a right to safety and security. So you cannot use our services for: ... **real money gambling** ...

> **Keep young people safe** ... We prohibit use of our services for: ... promoting or facilitating dangerous challenges or age restricted goods and services to minors

> **Empower people** ... automation of high-stakes actions in sensitive areas without human review. This includes actions, decisions, transactions, submissions, and other steps that materially affect a person's rights, safety, access to essential services, or other consequential interests in areas such as: ... financial activities and credit ...

> **OpenAI-approved use.** Some otherwise prohibited uses of our services are beneficial to society provided there are appropriate safeguards. To support those uses, OpenAI may grant specific partners case-by-case exceptions to certain restrictions in these Usage Policies. ... These uses may require written terms and apply only to the approved partner, use, and conditions.

The only example given under "OpenAI-approved use" is national security / law enforcement (same page). Whether that clause could cover real-money gambling is **INFERRED / unknown**; no source says so.

### 2.3 Developer mode / custom MCP connectors
- The [App Developer Terms](https://openai.com/policies/developer-apps-terms/) (updated 2026-09-28) define "Apps" to include "apps built using the Apps SDK, plugins ..., **custom connectors created in ChatGPT developer mode**, and custom GPT actions". They incorporate the Usage Policies by reference.
- **INFERRED:** a gambling connector used privately in developer mode would still be bound by the "real money gambling" prohibition.
- Current custom-connector access:
  - "Custom MCP server connections and full MCP support are available for ChatGPT Business and Enterprise/Edu customers on ChatGPT web".
  - "Pro users can connect custom MCP servers with read/fetch permissions."
  - "You don't need to turn on Developer Mode first."
  - Source: [Help: Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461) (updated ~2026-10-27).
  - The developer quickstart shows any user creating a *personal* plugin from a custom MCP server ([Quickstart](https://developers.openai.com/plugins/quickstart)).
  - The two sources are not fully consistent on plan gating.

### 2.4 Commerce, ads and terms (also exclude gambling)
- [Commerce policies](https://openai.com/policies/commerce-policies/) (updated 2026-09-29), under prohibited products and services: "**Gambling services** that enable wagering money or items of value, including online casinos, sportsbooks, and real-money gaming with cash-out." Also prohibited: "**High-risk digital entitlements**, including in-game currency, account resources, boosts, top-ups, and other account-linked digital deliverables".
- [Ad policies](https://openai.com/policies/ad-policies/) (updated 2026-11-20):
  - "Ads promoting products or services that involve wagering money on games of chance, skill, or uncertain outcomes are currently disallowed. This includes casino or betting promotions, online sports betting, lotteries, and poker or gaming platforms that offer cash prizes."
  - "Discussions about gambling, including betting and wagering" are listed as a sensitive conversation context.
- [App Developer Terms §7.7 External Checkout](https://openai.com/policies/developer-apps-terms/): "Your App may not enable, allow, or facilitate purchases of digital currencies, gift cards, or any other goods or services that are prohibited under the Policies." Developers are "solely responsible for ... AML and International Trade Laws".

### 2.5 Precedent: regulated financial transactions through partner plugins
[Help: Connected apps in ChatGPT](https://help.openai.com/en/articles/11487775) (updated ~2026-11-19):
> Certain plugins may allow you to review and confirm supported financial transactions, such as asset trades, within ChatGPT. The financial provider processes and executes the transaction. ... Each transaction requires separate, explicit confirmation; a saved app permission is not standing permission to trade. ... These financial actions, provided by plugins, are intended for adults 18 and older with a U.S.-registered ChatGPT account and an eligible provider account.

- Guideline §5.2.b.6 prohibits "Execution of ... investment trades" in general. **INFERRED:** OpenAI therefore makes partner-specific exceptions to the public plugin guidelines, gated to 18+ and specific regions, with provider-controlled confirmation.
- No equivalent statement was found for gambling or wagering.

### 2.6 What was not found
- Searches turned up no OpenAI page, blog post or help article that:
  - permits sportsbook or real-money gambling plugins in any tier (public, workspace, developer mode);
  - describes a gambling partner programme;
  - carves out informational odds or statistics from "promote".
- **INFERRED:** whether a sportsbook-operated plugin limited to odds display, with no bet placement, would count as "promote ... real-money gambling services" under §5.2 is not addressed by any source. The word "promote" is in the rule text.
- A web search surfaced a directory listing titled "Find sports data & odds APIs" (`chatgpt.com/plugins/plugin_asdk_app_6abebb1e043c819196da4e6277546252`). Its contents could not be loaded without sign-in, so it is **unverified** and says nothing about operator-run plugins.

### 2.7 Options this leaves (facts and trade-offs, not recommendations)
| Option | What the sources say | Open questions / risks |
|---|---|---|
| A. Public directory plugin with full betting (bet slip, placement, cash out, deposits) | Directly within §5.2 "sportsbook wagers"; Usage Policies "real money gambling"; Commerce policies "sportsbooks" | Needs OpenAI approval or a case-by-case exception under current text; none obtained *(corrected 2026-11-21: this said "Rejection under current text")* |
| B. Public plugin limited to non-transactional content (fixtures, stats, odds display) | §5.2 covers "promote ... or meaningfully enable"; §3.2 general audience 13–17; §1.3 no promotions in listing; §5.4 no ads | **INFERRED:** reviewer interpretation of "promote" is unknown; no source covers it |
| C. Negotiated partner exception | Usage Policies "OpenAI-approved use" clause; the financial-actions plugin precedent (18+, US, provider-controlled confirmation) | No published process for gambling; would require a direct business relationship (**INFERRED**) |
| D. Private custom connector (Business/Enterprise workspace; internal demos) | Available on Business/Enterprise/Edu ([help](https://help.openai.com/en/articles/12584461)) | Still bound by Usage Policies via App Developer Terms (**INFERRED**: same prohibition applies) |
| E. Build to the MCP Apps standard for portability to other hosts | ChatGPT says MCP Apps "lets the same UI run in ChatGPT and other compatible MCP Apps hosts" ([Add UI](https://developers.openai.com/plugins/build/chatgpt-ui)) | Other hosts' policies are out of scope here |

---

## 3. Authentication

Source unless noted: [Authentication](https://developers.openai.com/plugins/build/auth) (retrieved 2026-11-20).

### 3.1 Requirements
- "For an authenticated MCP server, you are expected to implement an OAuth 2.1 flow that conforms to the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)."
- **Protected Resource Metadata (RFC 9728):**
  - Serve `GET https://<mcp>/.well-known/oauth-protected-resource`, or advertise it in `WWW-Authenticate` on 401.
  - Fields: `resource` (canonical HTTPS id; "ChatGPT sends this exact value as the `resource` query parameter") and `authorization_servers`.
  - `scopes_supported` is optional. `resource_documentation`, `resource_policy_uri` and `resource_tos_uri` are optional too.
- **Authorization server metadata:**
  - Serve `/.well-known/oauth-authorization-server` or `/.well-known/openid-configuration`.
  - Must include `issuer`, `authorization_endpoint`, `token_endpoint` and `token_endpoint_auth_methods_supported`.
  - `code_challenge_methods_supported` **must include `S256`**: "MCP servers are unsupported when their authorization server metadata omits this field or does not advertise `S256`."
  - Optional: `registration_endpoint` (DCR), `client_id_metadata_document_supported: true` (CIMD), `authorization_response_iss_parameter_supported`.
- **PKCE:** "ChatGPT ... performs the authorization-code flow with PKCE using the `S256` code challenge".
- **Client registration:**
  - **CIMD** is "the preferred client registration method".
    - ChatGPT's `client_id` is `https://chatgpt.com/oauth/client.json` when the server supports RFC 9207 issuer identification, otherwise `https://chatgpt.com/oauth/{callback_id}/client.json`.
    - Token endpoint auth is `none` or `private_key_jwt`, with the JWKS at `/oauth/jwks.json` on the metadata origin.
  - **DCR** "is still supported". It runs "once per MCP server connection".
  - **Predefined clients** (`client.mode: "provided"`) are also supported.
  - Sources: [auth](https://developers.openai.com/plugins/build/auth); [changelog 2026-08-21](https://developers.openai.com/plugins/changelog).
- **Token audience:** "Expect ChatGPT to append `resource=https%3A%2F%2Fyour-mcp.example.com` to both the authorization and token requests ... copy that value into the access token (commonly the `aud` claim)". Verify `iss`, `aud`, `exp`/`nbf` and scopes on every request.
- **Scopes:**
  - No scopes are mandated by OpenAI.
  - "If your provider advertises OIDC scopes (for example, `openid`, `email`, `profile`) ... ChatGPT requests those scopes by default".
  - For Enterprise workspace domain restrictions, advertise `openid` and `email` and a UserInfo endpoint returning `email_verified: true`.
  - For refresh tokens, advertise `offline_access` ([help 12584461](https://help.openai.com/en/articles/12584461)).
- **Redirect URIs to allowlist:**
  - With RFC 9207 issuer identification (`iss` in every authorization response, exact match): `https://chatgpt.com/connector_platform_oauth_redirect`.
  - Otherwise: `https://chatgpt.com/connector/oauth/{callback_id}`. "Copy the exact production redirect URI shown in the MCP server's management page".
- **Not supported:** "ChatGPT does **not** support machine-to-machine OAuth grants such as client credentials, service accounts, or JWT bearer assertions, nor can it present custom API keys or customer-provided mTLS certificates."
- **Client identification:**
  - ChatGPT presents an OpenAI-managed mTLS client certificate with SAN `mtls.prod.connectors.openai.com`.
  - ChatGPT publishes egress IP ranges.
- **Portal limits:**
  - "The portal connection form supports no authentication, OAuth, and mixed unauthenticated/OAuth access."
  - API-key auth has no portal flow.
  - "public submission rejects nonempty server headers."
  - Source: [submission](https://developers.openai.com/plugins/deploy/submission).

### 3.2 Mixed auth (public tools + account tools): supported
- Declare auth per tool with `securitySchemes`:
  - `noauth`: callable anonymously.
  - `oauth2`: needs a token, with `scopes`.
  - "Declaring both `noauth` and `oauth2` tells ChatGPT it can start with anonymous calls but that linking unlocks privileged behavior." ([auth](https://developers.openai.com/plugins/build/auth))
- Where the field goes:
  - The JSON descriptor example puts `securitySchemes` at the **top level** of the tool.
  - The [reference](https://developers.openai.com/plugins/reference) lists `_meta["securitySchemes"]` as a "Back-compat mirror for clients that only read `_meta`".
  - The TypeScript examples in the docs put it under `_meta`.
- Connector behaviour: "Mixed authentication supports OAuth and no authentication. This means the initialize and list tools APIs use no auth, and tools use OAuth or no auth based on the security schemes set on their tool metadata." ([custom MCP server guide](https://developers.openai.com/api/docs/guides/custom-mcp-server))
- Package manifest: `mcp.json` → `mcpServers.<name>.extensions["com.openai"].auth.type`, one of `"none" | "oauth" | "mixed" | "api_key"` ([package guide](https://developers.openai.com/plugins/build/plugins#configure-mcp-authentication)).
- Triggering the link UI requires two things: the PRM document plus `securitySchemes`, **and** a tool error result with `_meta["mcp/www_authenticate"]` that contains `error` and `error_description` ([auth](https://developers.openai.com/plugins/build/auth)).

```ts
// Adapted from developers.openai.com/plugins/build/auth (not run)
server.registerTool("get_event_odds", {
  title: "Get event odds",
  description: "Return current prices for one event.",
  inputSchema: { eventId: z.string() },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  _meta: { securitySchemes: [{ type: "noauth" }] },
}, handler);

server.registerTool("get_account_balance", {
  title: "Get account balance",
  description: "Return the signed-in user's balance.",
  inputSchema: {},
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  _meta: { securitySchemes: [{ type: "oauth2", scopes: ["account.read"] }] },
}, handler);

// Unauthenticated call to an oauth2 tool -> return:
// { isError: true, content:[{type:"text",text:"Sign in required"}],
//   _meta: { "mcp/www_authenticate": [
//     'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource", error="insufficient_scope", error_description="Sign in to continue"' ] } }
```

```json
// mcp.json in the plugin ZIP (from the package guide; values illustrative)
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json",
  "mcpServers": {
    "main": {
      "type": "streamable-http",
      "url": "https://mcp.example.com/mcp",
      "extensions": { "com.openai": { "auth": { "type": "mixed", "client": { "mode": "cimd" } } } }
    }
  }
}
```

### 3.3 Multiple accounts
- Users can connect several accounts.
- Optional profile tool: mark it `_meta["openai/profile"]: true`, make it read-only, give it empty input, and have it return a stable opaque `id` plus optional `name`, `email` and `nickname` ([auth – Support multiple accounts](https://developers.openai.com/plugins/build/auth)).

---

## 4. Widget (UI) runtime

### 4.1 Which standard is current
- **MCP Apps is the primary standard.**
  - "ChatGPT implements the open MCP Apps standard for UI returned by an MCP server." For new UI: "Declare the UI resource with `_meta.ui.resourceUri`" and "Use the `ui/*` JSON-RPC bridge over `postMessage`" ([Add UI to your MCP server](https://developers.openai.com/plugins/build/chatgpt-ui), retrieved 2026-11-20).
  - "ChatGPT is now fully compatible with the MCP Apps spec" ([changelog, 2026-02-22](https://developers.openai.com/plugins/changelog)).
  - The MCP Apps spec is **Stable 2026-01-26**. Extension id `io.modelcontextprotocol/ui`; mime type `text/html;profile=mcp-app` ([SEP-1865 spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)).
- **`window.openai` is legacy plus extensions.**
  - "This page documents the legacy `window.openai` API, which predates these specifications. Use these APIs only for capabilities these specifications don't cover." The same page says new UI should "follow the MCP Apps UI and OpenAI MCP extensions specifications" ([Reference](https://developers.openai.com/plugins/reference)).
  - The [OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md) (last commit 2026-11-05) adds sidebar/thread/file entrypoints, structured settings, form elicitation and more.
- **Compatibility aliases still honoured** ([Add UI](https://developers.openai.com/plugins/build/chatgpt-ui)):

| Goal | MCP Apps standard | ChatGPT compatibility alias |
|---|---|---|
| Link tool to UI | `_meta.ui.resourceUri` | `_meta["openai/outputTemplate"]` |
| Tool input | `ui/initialize` + `ui/notifications/tool-input` | `window.openai.toolInput` |
| Tool result | `ui/notifications/tool-result` | `window.openai.toolOutput` |
| Call a tool | `tools/call` | `window.openai.callTool` |
| Follow-up message | `ui/message` | `window.openai.sendFollowUpMessage` |

- **`text/html+skybridge`:**
  - It is not mentioned anywhere in the current docs (full-text search of [plugins/llms-full.txt](https://developers.openai.com/plugins/llms-full.txt), 2026-11-20).
  - It was documented in [Dec 2025](https://web.archive.org/web/20251219125850/https://developers.openai.com/apps-sdk/reference) and was gone by [Feb 21, 2026](https://web.archive.org/web/20260221024407/https://developers.openai.com/apps-sdk/reference).
  - OpenAI's [examples repo](https://github.com/openai/openai-apps-sdk-examples/blob/main/pizzaz_server_node/src/server.ts) still serves `text/html+skybridge` (file last changed 2025-12-12).
  - **INFERRED:** legacy skybridge widgets probably still render for existing integrations, but no current source guarantees it.
- **Commerce note:** "Build a headless plugin (iframe-based MCP UI is not supported in Dots and is not the recommended path for commerce integrations)." ChatGPT can present results in "Intelligent UI" ([Commerce: Build a plugin](https://developers.openai.com/commerce/guides/build-a-plugin), retrieved 2026-11-20).

### 4.2 Exact `_meta` keys
**Tool descriptor** ([Reference](https://developers.openai.com/plugins/reference)):

| Key | Type | Notes |
|---|---|---|
| `_meta.ui.resourceUri` | string (URI) | standard link to the UI template |
| `_meta.ui.visibility` | `("model"\|"app")[]` | default `["model","app"]`; `["app"]` = callable by the widget only |
| `_meta["openai/outputTemplate"]` | string | compatibility alias for `ui.resourceUri` |
| `_meta["openai/widgetAccessible"]` | boolean, default false | compatibility; prefer `ui.visibility` + `tools/call` |
| `_meta["openai/visibility"]` | `public`\|`private` | **deprecated 2026-07-21** ([changelog](https://developers.openai.com/plugins/changelog)) |
| `_meta["openai/toolInvocation/invoking"]` | string ≤64 chars | status text while the tool runs |
| `_meta["openai/toolInvocation/invoked"]` | string ≤64 chars | status text after it completes |
| `_meta["openai/fileParams"]` | string[] | file inputs `{download_url, file_id, mime_type?, file_name?}` |
| `_meta["openai/profile"]` | boolean | designates the profile tool |
| `_meta["securitySchemes"]` | array | back-compat mirror of `securitySchemes` |

**UI resource contents** ([Reference](https://developers.openai.com/plugins/reference); [MCP Apps spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)):

| Key | Notes |
|---|---|
| `mimeType: "text/html;profile=mcp-app"` | required by MCP Apps |
| `_meta.ui.csp.connectDomains` | fetch/XHR/WebSocket origins (`connect-src`) |
| `_meta.ui.csp.resourceDomains` | scripts, styles, images, fonts, media |
| `_meta.ui.csp.frameDomains` | nested iframes; blocked by default; justification required at submission |
| `_meta.ui.csp.baseUriDomains` | in the MCP Apps spec; not listed in OpenAI's reference |
| `_meta.ui.permissions` (`camera`, `microphone`, `geolocation`, `clipboardWrite`) | in the MCP Apps spec ("Hosts MAY honor"); not listed in OpenAI's reference |
| `_meta.ui.domain` | "Dedicated origin ... (required when submitting a plugin with UI; must be unique per plugin). Defaults to `https://web-sandbox.oaiusercontent.com`." |
| `_meta.ui.prefersBorder` | boolean |
| `_meta["openai/ui"].availableDisplayModes` / `.preferredDisplayMode` | lets ChatGPT pick the mode before load |
| `_meta["openai/widgetDescription"]` | summary shown to the model when the widget loads; overrides `resource.description` ([changelog 2026-02-02](https://developers.openai.com/plugins/changelog)) |
| `_meta["openai/widgetPrefersBorder"]`, `_meta["openai/widgetDomain"]` | compatibility aliases |
| `_meta["openai/widgetCSP"]` `{connect_domains, resource_domains, frame_domains?, redirect_domains?}` | legacy; `redirect_domains` is **still required** for trusted `openExternal` targets because `ui.csp` has no equivalent |

**Tool result:**
- `structuredContent` and `content` are seen by the model and the widget.
- `_meta` is "Delivered only to the component. Hidden from the model."
- The host adds `_meta["openai/widgetSessionId"]`.

**Client-provided request `_meta`:**
- `openai/locale`, `openai/userAgent`, `openai/userLocation` (coarse: city, region, country, timezone, lat/long).
- `openai/subject` (anonymised user id), `openai/session`, `openai/organization`.
- "Servers should never rely on them for authorization decisions" ([Reference](https://developers.openai.com/plugins/reference)).

### 4.3 Host APIs available to widget code
**MCP Apps (portable)** ([spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)):
- View → Host:
  - `ui/initialize` then `ui/notifications/initialized`
  - `tools/call`, `resources/read`, `notifications/message`, `ping`
  - `ui/open-link`, `ui/message`, `ui/request-display-mode`, `ui/update-model-context`
- Host → View:
  - `ui/notifications/tool-input`, `tool-input-partial`, `tool-result`, `tool-cancelled`
  - `ui/resource-teardown`, `ui/notifications/size-changed`, `ui/notifications/host-context-changed`
- ChatGPT supplies MCP Apps host CSS variables through `hostContext.styles.variables` ([changelog 2026-05-28](https://developers.openai.com/plugins/changelog)).

**ChatGPT-only `window.openai`** ([Reference](https://developers.openai.com/plugins/reference)):
- `toolInput`, `toolOutput`, `toolResponseMetadata`
- `widgetState`, `setWidgetState(state)` (synchronous)
- `callTool(name,args)`, `sendFollowUpMessage({prompt, scrollToBottom})`
- `uploadFile(file,{library})`, `selectFiles()`, `getFileDownloadUrl({fileId})`
- `requestDisplayMode({mode})`, `requestModal({params, template})`, `requestClose()`, `notifyIntrinsicHeight(...)`
- `openExternal({href, redirectUrl})`, `setOpenInAppUrl({href})`, `requestCheckout(session)`
- Context: `theme`, `displayMode`, `maxHeight`, `safeArea`, `view`, `userAgent`, `locale`
- Approval-gated tools: "ChatGPT does not load approval-gated arguments into widget values before approval". The arguments arrive later through `ui/notifications/tool-input` ([Reference](https://developers.openai.com/plugins/reference); [changelog 2026-05-27](https://developers.openai.com/plugins/changelog)).

### 4.4 Display modes
- The docs describe **inline card**, **inline carousel**, **fullscreen** and **picture-in-picture** ([Add UI](https://developers.openai.com/plugins/build/chatgpt-ui); [UI guidelines](https://developers.openai.com/plugins/concepts/ui-guidelines)).
- `requestDisplayMode` note: "On mobile, picture-in-picture may be presented as fullscreen" ([Reference](https://developers.openai.com/plugins/reference)).
- **Conflict:** the OpenAI MCP Extensions spec (commit 2026-11-05) says "ChatGPT supports `inline` and `fullscreen`, but not `pip`". It also says fullscreen is the default when both modes are declared and `preferredDisplayMode` is absent ([spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#display-modes)).
- That spec's platform table says "Web refers to the Work browser, excluding classic ChatGPT".

### 4.5 What widgets can't do (or must not do)
- **Sandbox:**
  - "Widgets run inside an isolated iframe with a strict Content Security Policy. They cannot access privileged browser APIs such as `window.alert`, `window.prompt`, `window.confirm`, or `navigator.clipboard`."
  - "Nested frames are unavailable by default" ([Security & Privacy](https://developers.openai.com/plugins/guides/security-privacy)).
  - Under MCP Apps, a web host must use a sandbox proxy on a different origin, with `allow-scripts` and `allow-same-origin`, `frame-src 'none'` unless declared, and `object-src 'none'` ([spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)).
- **External navigation** only through `ui/open-link` or `window.openai.openExternal`; redirect targets need `redirect_domains` ([Reference](https://developers.openai.com/plugins/reference)).
- **Iframes:** only your own registrable domain, or essential third-party embeds, with a justification. "Iframe use can require additional review ... may lead to slower approval or rejection" ([Add UI – CSP](https://developers.openai.com/plugins/build/chatgpt-ui)).
- **Payments:**
  - Card data is PCI DSS Restricted Data (guidelines §4.2.b).
  - "No other third-party checkout solutions may be embedded or hosted within the plugin UI" (§5.3).
  - Saved-payment-method flows "cannot collect new payment method credentials"; new credentials only through the ChatGPT payment sheet, which is a private beta ([Checkout API reference](https://developers.openai.com/plugins/build/monetization)).
- **No ads** (guidelines §5.4).
- **UI guideline rules** ([UI guidelines](https://developers.openai.com/plugins/concepts/ui-guidelines)):
  - Inline cards have at most two primary actions, "No deep navigation", "No nested scrolling" and "No duplicate inputs".
  - Carousels hold 3–8 items.
  - "Don't use custom fonts".
  - "Do not include your logo as part of the response".
- **State:** "Avoid `localStorage` for core state" ([Add UI](https://developers.openai.com/plugins/build/chatgpt-ui)).
- **Caching:** treat the resource URI as a cache key and version it on breaking changes. ChatGPT may cache contents for up to one hour ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
- **Size limits** for widget HTML or JS: none published (**INFERRED**: not documented, not confirmed absent).

### 4.6 Code: new style (MCP Apps)
Adapted from [Add UI to your MCP server](https://developers.openai.com/plugins/build/chatgpt-ui) and [Reference](https://developers.openai.com/plugins/reference); not run.

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE }
  from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

const server = new McpServer({ name: "example", version: "1.0.0" });
const URI = "ui://widget/event-card-v1.html";   // version the URI on breaking changes

registerAppResource(server, "event-card", URI, {}, async () => ({
  contents: [{
    uri: URI,
    mimeType: RESOURCE_MIME_TYPE,               // "text/html;profile=mcp-app"
    text: `<div id="root"></div><script type="module">${bundle}</script>`,
    _meta: {
      ui: {
        prefersBorder: true,
        domain: "https://widgets.example.com",  // required for submission with UI; unique per plugin
        csp: {
          connectDomains: ["https://api.example.com"],
          resourceDomains: ["https://static.example.com"],
        },
      },
      "openai/widgetDescription": "Card showing one event and its markets.",
      "openai/ui": { availableDisplayModes: ["inline", "fullscreen"] },
    },
  }],
}));

registerAppTool(server, "render_event_card", {
  title: "Render event card",
  description: "Show one event as a card. Call get_event first and pass its data.",
  inputSchema: { eventId: z.string() },
  outputSchema: { eventId: z.string(), name: z.string() },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  _meta: {
    ui: { resourceUri: URI },                    // standard
    // "openai/outputTemplate": URI,             // optional ChatGPT alias
    securitySchemes: [{ type: "noauth" }],
    "openai/toolInvocation/invoking": "Loading…",
    "openai/toolInvocation/invoked": "Ready.",
  },
}, async ({ eventId }) => ({
  structuredContent: { eventId, name: "…" },
  content: [{ type: "text", text: "Showing event." }],
  _meta: { /* widget-only data, hidden from the model */ },
}));
```

Widget side, using `@modelcontextprotocol/ext-apps` (pattern from the docs' dice example):
```ts
import { App } from "@modelcontextprotocol/ext-apps";
const app = new App({ name: "Event card", version: "1.0.0" });
app.ontoolinput = ({ arguments: input }) => { /* tool args */ };
app.ontoolresult = (result) => render(result.structuredContent ?? {});
refresh.onclick = async () => {
  const next = await app.callServerTool({ name: "get_event", arguments: { eventId } });
  if (next.structuredContent) render(next.structuredContent);
};
await app.connect();
```
The docs show only `App`, `ontoolinput`, `ontoolresult`, `callServerTool` and `connect`. The SDK method names for `ui/message`, `ui/open-link` and `ui/request-display-mode` were not verified; the raw JSON-RPC methods are listed in §4.3.

The docs recommend a **decoupled pattern**: data tools without a template, plus a render tool that owns `_meta.ui.resourceUri`. "Only the render tool should include `_meta.ui.resourceUri`." ([Add UI](https://developers.openai.com/plugins/build/chatgpt-ui))

### 4.7 Code: old style (skybridge + `openai/*` keys). Legacy, now undocumented
From the [Dec 17, 2025 archived build guide](https://web.archive.org/web/20251217170846/https://developers.openai.com/apps-sdk/build/mcp-server). `widgetAccessible` is taken from the [pizzaz example](https://github.com/openai/openai-apps-sdk-examples/blob/main/pizzaz_server_node/src/server.ts).
```ts
server.registerResource("kanban-widget", "ui://widget/kanban-board.html", {}, async () => ({
  contents: [{
    uri: "ui://widget/kanban-board.html",
    mimeType: "text/html+skybridge",
    text: `<div id="kanban-root"></div><style>${CSS}</style><script type="module">${JS}</script>`,
    _meta: {
      "openai/widgetPrefersBorder": true,
      "openai/widgetDomain": "https://chatgpt.com",
      "openai/widgetCSP": {
        connect_domains: ["https://chatgpt.com"],
        resource_domains: ["https://*.oaistatic.com"],
      },
    },
  }],
}));

server.registerTool("kanban-board", {
  title: "Show Kanban Board",
  inputSchema: { workspace: z.string() },
  _meta: {
    "openai/outputTemplate": "ui://widget/kanban-board.html",
    "openai/toolInvocation/invoking": "Preparing the board…",
    "openai/toolInvocation/invoked": "Board ready.",
    "openai/widgetAccessible": true,
  },
}, async ({ workspace }) => { /* return { structuredContent, content, _meta } */ });
```
The widget side used `window.openai`: `window.openai.toolOutput`, `await window.openai.callTool("name", args)`, `window.openai.setWidgetState(s)`, `await window.openai.requestDisplayMode({ mode: "fullscreen" })` ([Reference](https://developers.openai.com/plugins/reference)).

---

## 5. Transport and server requirements

- **Public submission:**
  - "The production endpoint must: Support the MCP streamable HTTP transport. Respond at a stable URL, typically ending in `/mcp`."
  - It must be publicly reachable over HTTPS. "Secure MCP Tunnel ... does not satisfy public submission requirements."
  - Source: [Build an MCP server – Deploy](https://developers.openai.com/plugins/build/mcp-server), retrieved 2026-11-20.
- **Custom (non-directory) connectors:** "Supported MCP protocols: SSE and streaming HTTP." ([Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server), retrieved 2026-11-20)
- **Protocol versions:**
  - "ChatGPT supports MCP Events over Streamable HTTP using `initialize`, or over MCP 2.0 HTTP (protocol version `2026-07-28`)" ([MCP Events](https://developers.openai.com/plugins/build/mcp-events)).
  - Extension capabilities are read from `server/discover` for `2026-07-28`+ and from `initialize` for `2025-11-25` or earlier ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md)).
  - The latest MCP spec is [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28).
  - **No general minimum protocol version is stated.** For form elicitation there is one: "OpenAI-registered MCP servers require MCP `2026-07-28` or later with multi-round-trip requests (MRTR) for form elicitation. Direct MCP connections still support legacy forms." ([OpenAI MCP Extensions spec](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md)). *(corrected 2026-11-21: this said no minimum was stated at all)*
- **Server instructions:** ChatGPT reads the `instructions` returned at initialization (since 2026-05-26). "Keep the most important details in the first 512 characters." ([Build an MCP server](https://developers.openai.com/plugins/build/mcp-server); [changelog](https://developers.openai.com/plugins/changelog))
- **Limits found:**
  - One MCP server per plugin.
  - The origin is fixed per plugin.
  - Status strings are ≤64 chars.
  - Plugin ZIP ≤100 MB compressed, ≤512 MiB uncompressed, ≤5,000 entries ([submission errors](https://developers.openai.com/plugins/deploy/submission-errors)).
  - Resource cache is up to 1 hour.
  - The troubleshooting page says components "feel sluggish when tool calls take longer than a few hundred milliseconds" ([Troubleshooting](https://developers.openai.com/plugins/deploy/troubleshooting)).
- **Limits not found:** max response or `structuredContent` size, tool-call timeout, max number of tools. None is published in the plugin docs (**INFERRED**: not documented).
- **Proxies:** "Ensure your load balancer or CDN allows server-sent events or streaming HTTP responses without buffering." ([Troubleshooting](https://developers.openai.com/plugins/deploy/troubleshooting))
- **Template URLs** (per-tenant MCP endpoints such as `https://{workspace}.example.com/mcp`) are supported "only ... for trusted developers with whom we have an established relationship" ([app-review](https://developers.openai.com/plugins/deploy/app-review)).
- **Network identity:** OpenAI-managed mTLS client certificate; published egress IP ranges ([auth](https://developers.openai.com/plugins/build/auth)).

---

## 6. Checkout and commerce (Instant Checkout, Agentic Commerce Protocol)

- **Plugin guidelines §5.1:** "Currently, plugins may conduct commerce only for physical goods. Selling digital products or services—including subscriptions, digital content, tokens, or credits—is not allowed".
- **Plugin guidelines §5.3:** "Plugins should use external checkout ... Instant Checkout, which is currently in beta, is currently available only to select marketplace partners ... No other third-party checkout solutions may be embedded or hosted within the plugin UI." ([guidelines](https://developers.openai.com/plugins/plugin-guidelines))
- **Checkout API reference:**
  - "While current approval is limited to plugins for physical goods purchases, we are actively working to support a wider range of commerce use cases."
  - The ChatGPT payment sheet (`window.openai.requestCheckout` → your `complete_checkout` tool) is a "private beta" for "select marketplaces".
  - Source: [Checkout API reference](https://developers.openai.com/plugins/build/monetization), retrieved 2026-11-20.
- **Add UI page:** "Current approval is limited to plugins for physical-goods purchases. Do not offer other commerce categories unless OpenAI has explicitly enabled them for your plugin." ([Add UI – Offer checkout](https://developers.openai.com/plugins/build/chatgpt-ui))
- **Commerce policies** (2026-09-29) explicitly exclude:
  - "Gambling services ... sportsbooks, and real-money gaming with cash-out"
  - "High-risk digital entitlements, including in-game currency, account resources, boosts, top-ups"
  - "Unregulated financial services"
  - Source: [Commerce policies](https://openai.com/policies/commerce-policies/).
- **ChatGPT Wallet** ([Accept payments](https://developers.openai.com/commerce/guides/accept-payments)):
  - Wallet pays on the merchant's own website through ChatGPT's cloud browser.
  - The page includes a `Forwarded: ip-country=...` header for "Geographic eligibility".
  - Merchant participation is subject to the Commerce policies above.
- **Agentic Commerce Protocol:**
  - The [ACP site](https://www.agenticcommerce.dev/) (retrieved 2026-11-20) says ACP "supports flexible configurations for any commerce type, including physical and digital goods". It names Stripe and OpenAI as its developers.
  - It sets no category rules. OpenAI's ChatGPT implementation is governed by the Commerce policies and plugin guidelines above.
- **App Developer Terms §7.7:** external checkout may not "facilitate purchases of digital currencies, gift cards, or any other goods or services that are prohibited under the Policies" ([terms](https://openai.com/policies/developer-apps-terms/)).
- **Applies to deposits or bets?** No source extends Instant Checkout, the payment sheet, Wallet or ACP-in-ChatGPT to account deposits or bet stakes.
  - **INFERRED:** deposits would fall under the "credits"/"top-ups" language and the gambling exclusions.
  - **INFERRED:** stakes would fall under "sportsbook wagers" (§5.2).
  - The programmes are documented as limited to physical goods, apart from select-marketplace betas.
