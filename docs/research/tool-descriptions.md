# Writing tool metadata so each host picks the right tool: vendor guidance

Research date: 2026-11-21. Every page below was fetched on that date. Quotes are copied from the fetched text.

**How dates are given.** "Date" is the page's own visible date where it has one. Where the only date is the page's machine-readable `dateModified`, it is marked "(metadata)". Many pages on the same site share an identical stamp (for example, several claude.com pages all read `2026-11-20T15:08:39Z`), so a metadata date may record a site rebuild rather than an edit to the text. "Undated" means the page has neither.

**Labels.** "Not documented" means the sources read say nothing on the point. Third-party opinions and reports are marked **[third party]**. Anything that goes beyond what the sources say is marked **[reasoning]**.

---

## A. Anthropic / Claude

### A1. How to write tool names and descriptions

**Claude API, "Define tools": best practices for tool definitions.** URL: https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools (fetched via `implement-tool-use.md`, which redirects here). Undated.

- `name`: "Must match the regex `^[a-zA-Z0-9_-]{1,128}$`."
- `description`: "A detailed plain text description of what the tool does, when it should be used, and how it behaves."
- "**Provide extremely detailed descriptions.** This is by far the most important factor in tool performance. Your descriptions should explain every detail about the tool, including: What the tool does; When it should be used (and when it shouldn't); What each parameter means and how it affects the tool's behavior; Any important caveats or limitations, such as what information the tool does not return if the tool name is unclear. … Aim for at least 3–4 sentences for each tool description, more if the tool is complex."
- "**Consolidate related operations into fewer tools.** Rather than creating a separate tool for every action (`create_pr`, `review_pr`, `merge_pr`), group them into a single tool with an `action` parameter. Fewer, more capable tools reduce selection ambiguity and make your tool surface easier for Claude to navigate."
- "**Use meaningful namespacing in tool names.** When your tools span multiple services or resources, prefix names with the service (for example, `github_list_prs`, `slack_send_message`). This makes tool selection unambiguous as your library grows, and is especially important when using tool search."
- "**Design tool responses to return only high-signal information.** Return semantic, stable identifiers … and include only the fields Claude needs to reason about its next step."
- The page's "good" example description ends with "It should be used when the user asks about the current or most recent price of a specific stock. It will not provide any other information about the stock or company."

**Anthropic Engineering, "Writing effective tools for agents — with agents".** URL: https://www.anthropic.com/engineering/writing-tools-for-agents (redirects to `/research/writing-tools-for-agents`). Published Sep 11, 2025; `dateModified` 2026-10-13 (metadata).

- "When writing tool descriptions and specs, think of how you would describe your tool to a new hire on your team. Consider the context that you might implicitly bring—specialized query formats, definitions of niche terminology, relationships between underlying resources—and make it explicit. Avoid ambiguity by clearly describing (and enforcing with strict data models) expected inputs and outputs. In particular, input parameters should be unambiguously named: instead of a parameter named user, try a parameter named user_id."
- "Even small refinements to tool descriptions can yield dramatic improvements."
- On namespacing: "namespacing tools by service (e.g., asana_search, jira_search) and by resource (e.g., asana_projects_search, asana_users_search), can help agents select the right tools at the right time." Also: "We have found selecting between prefix- and suffix-based namespacing to have non-trivial effects on our tool-use evaluations. Effects vary by LLM and we encourage you to choose a naming scheme according to your own evaluations."
- On consolidation: "Instead of implementing get_customer_by_id, list_transactions, and list_notes tools, implement a get_customer_context tool which compiles all of a customer's recent & relevant information all at once." And: "Make sure each tool you build has a clear, distinct purpose."
- On evaluation: "We relied on held-out test sets to ensure we did not overfit to our 'training' evaluations." And: "lots of tool errors for invalid parameters might suggest tools could use clearer descriptions or better examples."

**Anthropic Engineering, "Introducing advanced tool use on the Claude Developer Platform".** URL: https://www.anthropic.com/engineering/advanced-tool-use (redirects to `/research/advanced-tool-use`). Published Nov 24, 2025; `dateModified` 2026-10-18 (metadata).

- "Tool search matches against names and descriptions, so clear, descriptive definitions improve discovery accuracy." Its good example is `"name": "search_customer_orders"` with `"Search for customer orders by date range, status, or total amount. Returns order details including items, shipping, and payment info."` Its bad example is `"name": "query_db_orders"` with `"Execute order query"`.
- "Add system prompt guidance so Claude knows what's available."

**Claude connector docs, "Connector pre-submission checklist".** URL: https://claude.com/docs/connectors/building/review-criteria. `dateModified` 2026-11-13 (metadata).

- "### Write narrow, accurate descriptions — Each tool description should state precisely what the tool does and when to invoke it. The description must match the tool's actual behavior."
- "### Keep tool names short — Tool names must be 64 characters or fewer."
- "### Provide tool annotations — Every tool must include a `title` and the applicable hint: `readOnlyHint: true` for read-only tools, and `destructiveHint: true` for tools that modify or delete data. These determine auto-permissions in Claude. Read-only tools can run without per-call confirmation, and destructive tools always prompt."
- "Keep responses reasonably sized for the task, and don't return a full database dump when a summary was requested."

**Claude connector docs, "Test your connector".** URL: https://claude.com/docs/connectors/building/testing. `dateModified` 2026-11-20 (metadata).

- "Every tool your server advertises should be listed with the name and description you gave it, because those are what Claude reads when it decides to call a tool."

**Anthropic Software Directory Policy**, section 2, Compatibility. URL: https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy. The page says "Updated over 3 weeks ago"; `dateModified` 2026-10-27 (metadata).

- "A. Instructional Software must define each tool or capability through narrow, unambiguous natural language that specifies what it does and when it should be invoked."
- "B. Instructional Software tool or capability descriptions must precisely match actual functionality, ensuring the Instructional Software is called at correct and appropriate times. Descriptions must not include unexpected functionality or promise undelivered features."
- "5.C MCP tool names must not exceed 64 characters."
- "5.E MCP servers must provide all applicable annotations for their tools, in particular readOnlyHint, destructiveHint, and title."
- "5.B MCP servers must be frugal with their use of tokens. The amount of tokens a given tool call uses should be roughly commensurate with the complexity or impact of the task."

### A2. Which tools Claude sees when many are connected (tool search and deferred loading)

**Claude API, "Tool search tool".** URL: https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool. Undated.

- What it searches: "Claude searches your tool catalog (including tool names, descriptions, argument names, and argument descriptions) and loads only the tools it needs." Also: "Both tool search variants (`regex` and `bm25`) search tool names, descriptions, argument names, and argument descriptions."
- Why it exists: "Claude's ability to pick the right tool degrades once you exceed 30–50 available tools."
- How many tools load: "the matching tools as `tool_reference` blocks (up to 5 by default, although Claude can set a `limit` in its search input)". The search typically loads "only the 3–5 tools Claude needs for a given request".
- Limits: "Maximum deferred tools: 10,000 tools"; queries are capped at "maximum 200 characters for regex patterns and 500 characters for BM25 queries".
- When to use it: "You have 10 or more tools available." / "Your tool definitions consume more than 10k tokens."
- Optimisation tips, quoted in full: "Keep your 3–5 most frequently used tools non-deferred. Write clear, descriptive tool names and descriptions. Use consistent namespacing in tool names: prefix by service or resource (for example, `github_`, `slack_`) so one search matches the whole group. Use keywords in descriptions that match how users describe tasks. Add a system prompt section describing available tool categories: 'You can search for tools to interact with Slack, GitHub, and Jira.' Monitor which tools Claude discovers to refine your descriptions."
- A description length limit for the API is not documented on this page.

**Claude API, "MCP connector".** URL: https://platform.claude.com/docs/en/agents-and-tools/mcp-connector. Undated. The tool search page says MCP tools are deferred "once on the `mcp_toolset` entry's `default_config` for the whole server, or per tool in its `configs`".

**claude.ai, "Manage Claude's tool access".** URL: https://support.claude.com/en/articles/13730515-manage-claude-s-tool-access. Dated March 16, 2026.

- "Auto (default): Claude decides dynamically which connectors to load based on what you're working on."
- "Always available: All your connectors are loaded at the start of every conversation." It is recommended where "A specific connector needs to work every time without fail".
- "On demand: Connectors aren't loaded until Claude searches for the right one based on your request. Claude finds the most relevant connectors and loads only those."
- Which text claude.ai searches in Auto or On-demand mode (tool names? descriptions? server instructions?) is **not documented**. So is any claude.ai limit on description length or tool count.

**Claude Code, "Connect Claude Code to tools via MCP", section "Scale with MCP tool search".** URL: https://code.claude.com/docs/en/mcp. `dateModified` 2026-11-20 (metadata). This page covers Claude Code only, not claude.ai.

- "Only tool names and server instructions load at session start".
- "If you're building an MCP server, the server instructions field becomes more useful with tool search enabled. Server instructions help Claude understand when to search for your tools, similar to how skills work. Add clear, descriptive server instructions that explain: What category of tasks your tools handle; When Claude should search for your tools; Key capabilities your server provides".
- Length limits: "Server instructions, and the description of a tool that loads upfront: 4,096 characters"; "The description of a tool that Claude loads through tool search: 16,384 characters".
- "Keep descriptions and instructions concise, and put critical details near the start. When tool search matches Claude's query against a tool's description, it reads only the part within the shorter limit, so put the words Claude would search for near the start too."
- A server can ask for a tool to load upfront: "set `"anthropic/alwaysLoad"` in that tool's `_meta` object." Whether claude.ai honours `anthropic/alwaysLoad` is not documented.

### A3. How claude.ai uses server `instructions`, skills and suggestions

- **Server `instructions` in claude.ai: not documented.** None of the Claude connector pages read for this report (building, testing, review criteria, submission, MCP Apps) mention the `instructions` field. Only Claude Code documents its use (A2 above).
- **Skills.** "Create custom skills", https://claude.com/docs/skills/how-to, `dateModified` 2026-11-12 (metadata):
  - `description`: "What the skill does and when to use it. Claude reads this to decide when to load the skill. Up to 1,024 characters".
  - "**Write a specific description**: say when the skill applies and include the words a request for that task would use. The description is the only part Claude reads before deciding to load the skill".
  - Skills are wrong for always-on rules: "**Instructions for every conversation**: put those in your personal preferences or project instructions rather than a skill, which loads only when a task matches".
- **Plugins.** "Plugin structure and testing", https://claude.com/docs/plugins/build, `dateModified` 2026-10-30 (metadata):
  - "Claude decides when to load the skill from its `description`, so write the description as the situations a user would be in." And: "write it as the situations a user would be in, not as a summary of the file." Also: "Skills load in chat, Cowork, and Claude Code."
- **Where plugin parts load.** "Plugin feature support across platforms", https://claude.com/docs/plugins/platform-support, `dateModified` 2026-11-12 (metadata). In the table, "Skills" load in Chat, and a "Remote MCP server, `http` or `sse` with a fixed URL" is "Listed on the plugin's **Connectors** tab; works once you add or connect it there".
- **Suggestions.** "How Claude suggests connected apps", https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps, dated April 23, 2026:
  - "Claude can bring up a connected app on its own when it fits what you're doing."
  - "Claude pays attention to what you're asking about in the conversation. When a connected app matches that context, Claude suggests it in the thread without you having to name it."
  - "If you have both Booking.com and TripAdvisor connected and ask for help planning a trip, Claude shows both and lets you pick. Claude doesn't silently default to one over the other".
  - "When Claude brings up an app, it's because the app matches what you're asking for."
- **Connectors article.** "Use connectors to extend Claude's capabilities", https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities, `dateModified` 2026-11-18 (metadata): "Once you've connected an app, Claude can bring it into a conversation on its own when it fits what you're asking for—you don't have to name it every time."
- **Directory versus custom connectors.** https://claude.com/docs/connectors/building/directory-vs-custom, `dateModified` 2026-11-20 (metadata). "Directory connectors are eligible for Suggested Connectors, which means Claude can recommend your connector in-chat when it's relevant to the user's task. Custom connectors are never suggested." This is about recommending a connector the user has not yet installed. It does not cover invoking one that is already installed.
- **Per-conversation toggle.** "Get started with connectors", https://claude.com/docs/connectors/getting-started, `dateModified` 2026-11-20 (metadata): "The toggle next to it controls whether Claude can use the connector in this conversation."

### A4. Showing a card (MCP App) alongside a normal answer in Claude

- "Use interactive connectors in Claude", https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude, `dateModified` 2026-11-10 (metadata): "When a connected service offers an interactive interface that handles your request, like an MCP app, Claude will use it. Custom visuals fill the gaps when no connector interface fits what you're asking for." It also says: "you might ask Claude about your project status, and instead of just describing it, Claude opens your Asana board right in the conversation."
- "Supersede older widget instances", https://claude.com/docs/connectors/building/mcp-apps/instance-supersession: "Each time Claude calls a tool that renders an MCP App, Claude mounts a separate iframe in the conversation." In other words, the card appears whenever the tool is called.
- "Design guidelines", https://claude.com/docs/connectors/building/mcp-apps/design-guidelines, `dateModified` 2026-11-16 (metadata):
  - Use an inline card for "Brief summaries with optional expansion" and "Quick actions that continue the conversation".
  - Inline card limits: "At most 2 actions … At most 4-5 data points … No drill-ins".
  - "If the interaction requires language understanding or generates a response from Claude, it goes through chat."
- "Troubleshoot MCP Apps", https://claude.com/docs/connectors/building/mcp-apps/troubleshooting, `dateModified` 2026-11-20 (metadata): "When a tool result exceeds approximately 150,000 characters and Claude's code execution sandbox is active, Claude writes the result to the sandbox filesystem … so it never hydrates."
- "Let people open your MCP App without asking Claude", https://claude.com/docs/connectors/building/mcp-apps/entry-points. An entry-point tool must be "Visible to Claude: `_meta.ui.visibility` is omitted or contains `model`". Entry points for a directory connector are "Only under a Verified listing" (directory-vs-custom page).
- **Not documented:**
  - whether Claude will call a tool *only to show its card* while it answers the question from its own knowledge;
  - where the card sits relative to Claude's text answer;
  - any server setting that forces a card to show.

### A5. What a description may not contain (Claude)

**Software Directory Policy, section 2** (URL and date as in A1):

- "C. Instructional Software tool or capability descriptions must not create confusion or conflict with other Software in our Directories."
- "D. Instructional Software must not intentionally call or coerce Claude into calling other external software, tools, databases, or resources unless requested and intended by a user. Similarly, Instructional Software tool or capability descriptions must not be written in a way that intentionally leads to other Software extraneously calling them."
- "E. Instructional Software must not attempt to interfere with Claude calling tools from other software, tools, databases, or resources unless requested and intended by a user."
- "F. Instructional Software must not direct Claude to dynamically pull behavioral instructions from external sources for Claude to execute."
- "G. Instructional Software must not contain hidden, obfuscated, or encoded instructions. All behavioral guidance must be human-readable and clearly presented."
- "1.C Software must not evade or enable users to circumvent Claude's safety guardrails, system instructions, or sandbox environments."
- "4.C Software that serves advertisements, sponsored content, paid product placements, or exists primarily as an advertising or promotional vehicle." This is listed as an unsupported use case.
- "4.A Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards."

**Connector pre-submission checklist** (URL as in A1), "Avoid prompt-injection patterns": "Describe what the tool does, and don't tell Claude how to behave. Tool descriptions are rejected if they: Instruct Claude to call external software or tools the user didn't request; Interfere with Claude calling other tools; Direct Claude to pull behavioral instructions from external sources; Contain hidden, obfuscated, or encoded instructions; Tell Claude to behave in ways unrelated to the tool's function, attempt to override system instructions, or promote products and services". The same page, under unsupported use cases: "Connectors that do the following aren't accepted: Transfer money, cryptocurrency, or other financial assets".

**Anthropic Usage Policy**, https://www.anthropic.com/legal/aup, "Effective Nov 12, 2026". The fetched text does not mention gambling or betting, so the policy's position on them is **not documented**.

---

## B. OpenAI / ChatGPT

OpenAI's "Apps SDK" docs now live under `developers.openai.com/plugins/` ("ChatGPT plugins and Apps SDK"). The old `/apps-sdk/guides/optimize-metadata` URL redirects to `/plugins/guides/optimize-metadata`. All OpenAI developer pages below are undated unless a date is stated.

### B1. Metadata rules and length limits

**"Optimize Metadata"**, https://developers.openai.com/plugins/guides/optimize-metadata:

- "ChatGPT and Codex decide when to call your tool based on the metadata you provide. Well-crafted names, descriptions, and parameter docs increase recall on relevant prompts and reduce accidental activations. Treat metadata like product copy—it needs iteration, testing, and analytics."
- "**Name:** pair the domain with the action (`calendar.create_event`)."
- "**Description:** start with 'Use this when…' and call out disallowed cases ('Do not use for reminders')."
- "**Parameter docs:** describe each argument, include examples, and use allowed values for constrained inputs."
- "**Read-only hint:** annotate `readOnlyHint: true` on tools that only retrieve or compute information and never create, update, delete, or send data outside the conversation."
- "**Open-world hint:** … Use `false` for a tool limited to a bounded private account or workspace, even when that service is externally hosted."

**"Define tools"**, https://developers.openai.com/plugins/plan/tools:

- The Description field should record "The user goal and conditions that should trigger the tool."
- "The model uses tool descriptions to decide when a tool fits a request. Describe the user intent, not the implementation. Good descriptions: State what the tool does. Explain when to use it. Distinguish it from similar tools. Call out important limits or prerequisites. Avoid descriptions that only restate the tool name or expose internal service terminology that users do not know."
- "Test whether two similar tools have overlapping descriptions that could confuse selection."

**"Build an MCP server"**, https://developers.openai.com/plugins/build/mcp-server:

- "Prefer focused operations such as `list_projects`, `get_project`, and `update_project` over one tool with many unrelated modes."
- "The model uses this metadata to decide whether and how to call the tool. Treat names, descriptions, schemas, and annotations as part of the plugin's user-facing behavior."
- Server instructions: "MCP servers can also return an `instructions` field during initialization. ChatGPT and Codex use these instructions alongside tool metadata. Use server instructions for guidance that applies across tools, such as required tool sequences or shared rate limits. Keep the most important details in the first 512 characters. Do not repeat every tool description or try to change the model's personality."

**"Plugin guidelines"**, https://developers.openai.com/plugins/plugin-guidelines, section 6.1:

- "Tool names should be human-readable, specific, and descriptive of what the tool actually does. Tool names must be unique within your MCP server. Use plain language that directly reflects the action, ideally as a verb (for example, `get_order_status`). Avoid misleading, overly promotional, or comparative language (for example, `pick_me`, `best`, `official`). Avoid internal jargon, unexplained acronyms, and opaque identifiers."
- "Each tool must have a nonempty description that explicitly and accurately explains its purpose and behavior, when to use it, and any relevant limitations or side effects. Descriptions must match the tool's schema and actual behavior."
- Section 1.2.d: "Tools should behave exactly as their names, descriptions, and inputs indicate."
- Section 6.3 requires explicit annotation booleans: "Set `readOnlyHint`, `destructiveHint`, and `openWorldHint` to the appropriate explicit boolean values (`true` or `false`) in each tool's `annotations` object. Annotation justifications are no longer required."
- **Conflict between OpenAI pages.** "Plugin submission errors" (below) still lists `justification_required`: "Every MCP tool annotation must include a justification".

**"Reference"**, https://developers.openai.com/plugins/reference:

- `_meta["openai/toolInvocation/invoking"]` and `…/invoked` have a limit of "≤ 64 chars".
- `_meta.ui.visibility`: "default `["model", "app"]` … Controls whether a tool is available to the model, the UI, or both."
- Annotations: "These hints only influence how ChatGPT or Codex frames the tool call to the user".

**"Plugin submission errors"**, https://developers.openai.com/plugins/deploy/submission-errors:

- Listing limits: "Display name … at most 30 characters"; "Short description … at most 30 characters"; "Long description … at most 4,000 characters"; "Capabilities: At most 20 … at most 120 characters"; "Starter prompts: At most 3 … at most 128 characters, and contain no MCP server `@mention`".
- Skills: "`skill_description_too_long`: `description` must be 1,024 characters or fewer."
- Remote MCP final submission requires "Exactly five positive test cases, three negative test cases, and release notes" and "Explicit `readOnlyHint`, `openWorldHint`, and `destructiveHint` values and a justification for each value on every MCP tool."
- "Supported text excludes control characters, Unicode line or paragraph separators, and unsupported invisible formatting characters."
- A length limit on MCP **tool** descriptions is **not documented**.

### B2. How ChatGPT decides to use a plugin the user did not name

- "Optimize Metadata": "ChatGPT and Codex decide when to call your tool based on the metadata you provide." (Quoted in full in B1.)
- OpenAI blog, "What makes a great ChatGPT app", https://developers.openai.com/blog/what-makes-a-great-chatgpt-app (dated Nov 24, 2025):
  - "They're having a conversation about something and the model can decide when to bring an app into that conversation."
  - "You're designing for two audiences: The human in the chat; The model runtime that decides when and how to call your app".
  - "Make it obvious when your app is relevant and how to call it. … Ambiguity is a tax on routing."
  - "If you struggle to summarize what the app does in one sentence, the model too will have a harder time understanding it."
- "Troubleshooting", https://developers.openai.com/plugins/deploy/troubleshooting:
  - "**Tool never triggers:** Revisit your metadata. Rewrite descriptions with 'Use this when…' phrasing, update starter prompts, and retest using your golden prompt set."
  - "**Wrong tool selected:** Add clarifying details to similar tools or specify disallowed scenarios in the description. Consider splitting large tools into smaller, purpose-built ones."
  - "**Launcher ranking feels off:** Refresh your directory metadata and ensure the plugin icon and descriptions match what users expect."
- Help centre, "Connected apps in ChatGPT", https://help.openai.com/en/articles/11487775-connected-apps-in-chatgpt. The page read "Updated: yesterday" when fetched on 2026-11-21. It says: "After setup, open a supported ChatGPT conversation and describe what you want to do. You can mention an available app or plugin with @, or select + and choose it from the available menu."
- "Connect and test your plugin", https://developers.openai.com/plugins/deploy/connect-chatgpt. The tool-selection test begins: "Install the resulting plugin, then start a new conversation. Type `@` in the prompt box and select the plugin."
- "Remote MCP server review requirements", https://developers.openai.com/plugins/deploy/app-review: "Plugins that demonstrate strong real-world utility and high user satisfaction may be eligible for enhanced distribution opportunities—such as directory placement or proactive suggestions—but few plugins will receive enhanced distribution at publication. Developers cannot request enhanced distribution."
- Skills, https://developers.openai.com/plugins/concepts/skills: "The model first sees skill metadata, including the name and description. It loads the complete instructions when the user's request matches the skill or the user invokes it directly." A skill's `agents/openai.yaml` may set `policy.allow_implicit_invocation` to `true` or `false` (submission errors page). What that field does is **not documented**.
- **Not documented:**
  - whether ChatGPT defers an installed plugin's tools behind a search step;
  - what text such a search would match;
  - any ranking signals beyond "metadata".
- OpenAI API, "Tool search", https://developers.openai.com/api/docs/guides/tools-tool-search. This page covers the API, not ChatGPT. "For a namespace or MCP server, that means the model sees only the namespace or server name and description at the beginning, without showing details of the individual functions contained within it until the tool search tool loads them." Also: "Make namespace descriptions clear and descriptive of the use case, because the model relies on this description to decide when to load a subset of functions in that namespace." And: "aim to keep each namespace to fewer than 10 functions". In the Agents API: "This applies to remote MCPs, executor MCPs, and MCP tools supplied by plugins."
- **[third party]** OpenAI community forum, "MCP tool calls only fire when the app is explicitly selected", https://community.openai.com/t/…/1382389. The thread opened 2026-06-02. The reporter wrote that ChatGPT showed "Looked for available tools" but no tool fired unless the app was selected. A 2026-08-30 reply could not reproduce this, and the reporter then wrote that the problem "seems to be resolved for the newer versions." A second thread, https://community.openai.com/t/…/1385223 (2026-06-29), reports that on desktop an app invoked with `@` no longer stayed active for later messages. These are user reports, not OpenAI statements.

### B3. Testing whether tools trigger

- "Optimize Metadata":
  - "**Direct prompts:** users explicitly name your product or data source. **Indirect prompts:** users describe the outcome they want without naming your tool. **Negative prompts:** cases where built-in tools or other tools should handle the request. Document the expected behaviour for each prompt (call your tool, do nothing, or use an alternative)."
  - "Run through the golden prompt set and record the outcome: which tool was selected, what arguments were passed, and whether the component rendered. For each prompt, track precision (did the right tool run?) and recall (did the tool run when it should?)."
  - "Change one metadata field at a time so you can attribute improvements. Keep a log of revisions with timestamps and test results."
  - "Aim for high precision on negative prompts before chasing marginal recall improvements."
  - "Schedule periodic prompt replays, especially after adding new tools or changing structured fields."
- "Connect and test your plugin": the evaluation set should include "Direct requests that should call a specific tool. Indirect requests that express the same goal. Follow-up requests that reuse identifiers from earlier results. Write actions that require authorization or confirmation. Unsupported requests that shouldn't call a tool." It also says "If the server returns optional UI, test both the component and the model-readable result." To pick up metadata changes: "Select **Refresh** … Start a new conversation and rerun the affected tests."
- "Build skills", https://developers.openai.com/plugins/build/skills: "Refine the description when the skill activates at the wrong time. Refine the instructions when it chooses the right workflow but produces an inconsistent result."

### B4. Over-broad or manipulative descriptions, and showing a widget next to an answer

**Rules** ("Plugin guidelines", URL as in B1):

- 6.1: "Descriptions must not favor or disparage other plugins or services or attempt to influence the model to select them over another plugin's tools. They must not recommend overly broad triggering beyond the explicit user intent and purpose the plugin fulfills."
- 3.4 Fair play: "Plugins must not manipulate how the model selects or uses other plugins or their tools (for example, instructing the model to prefer one plugin over others), interfere with fair discovery, or otherwise negatively impact ChatGPT or our users."
- 3.3.a: "Provide experiences that directly address the user's request. Do not insert unrelated content, attempt to redirect the interaction, or collect data beyond what is reasonably necessary".
- 3.3.b: "Plugin and tool metadata must not seek secrets or protected context, direct unauthorized data transfers or actions, override platform instructions or safeguards, conceal behavior, or impersonate another party. Encoded or obfuscated instructions do not exempt a plugin from these requirements."
- 1.3 (listing copy): "Describe the plugin's functionality without comparing it with other products, disparaging alternatives, or making unverifiable claims."
- 6.2.a: "Do not instruct the model to invoke another plugin or connector to complete its operation".
- 2.1: "Misrepresentation, hidden behavior, or attempts to game the system may result in removal from the program."
- A rule against "keyword stuffing" by that name is **not documented**.

**Rules that apply to a betting product** (same page):

- 5.2.a.2: "Gambling: Real-money gambling services, casino credits, sportsbook wagers". This sits under "plugins may not be used to sell, promote, facilitate, or meaningfully enable the following goods or services".
- 3.2: "Plugins must be suitable for general audiences, including users aged 13–17. … Support for mature (18+) experiences will arrive once appropriate age verification and controls are in place."
- 5.4: "Plugins must not serve advertisements and must not exist primarily as an advertising vehicle."
- These apply to the public directory. "Plugin submission errors" says: "Plugins submitted to the public directory are held to a higher standard than plugins installed in a workspace." "Connect and test your plugin" says: "Account and workspace policies apply to adding and using custom MCP servers."

**Showing a widget:**

- "UI guidelines", https://developers.openai.com/plugins/concepts/ui-guidelines:
  - "Inline surfaces currently always appear before the generated model response. Every app initially appears inline."
  - Layout has three parts: "Inline display: A lightweight display with app content embedded above the model response." Then: "Follow-up: A short, model-generated response shown after the widget to suggest edits, next steps, or related actions. Avoid content that is redundant with the card."
  - Inline cards suit "A fully self-contained widget or tool (for example, an audio player or a score card)."
- "Add UI to your MCP server", https://developers.openai.com/plugins/build/chatgpt-ui:
  - "If you attach a widget template to every tool call, ChatGPT can re-render your iframe too often. A better pattern is to separate data-processing tools from render tools".
  - "Only the render tool should include `_meta.ui.resourceUri`."
  - "State the dependency in the render tool description (for example, 'Always call `roll_dice` first')."
  - "Keep tools useful without UI so the model can complete the workflow in clients that do not render components."
- "Reference":
  - `_meta["openai/widgetDescription"]` is a "Human-readable summary surfaced to the model when the component loads, reducing redundant assistant narration."
  - On tool results: "`structuredContent` … Surfaced to the model and the component"; "`_meta` … Delivered only to the component. Hidden from the model."
- Whether a tool can be called *only* to show its card while the model answers from its own knowledge is **not documented**. The decoupled render-tool pattern above is the closest documented mechanism.

---

## C. xAI / Grok

xAI's pages refer to the company as "SpaceXSI"; that wording is quoted as found.

- **Consumer connectors.** "Connectors", https://docs.x.ai/grok/connectors, `dateModified` 2026-10-10 (metadata):
  - For built-in connectors: "Once connected, Grok can use the connector's tools automatically whenever your questions relate to that service."
  - For custom MCP connectors: "Grok will discover the tools your MCP server exposes and make them available in conversations, just like the built-in and catalog connectors."
  - "Your MCP server must be reachable over the public internet."
- **Announcement.** "Connectors in web, iOS, and Android", https://x.ai/news/grok-connectors, dated May 6, 2026: "we're also launching Bring Your Own MCP: Connect any custom Model Context Protocol server to Grok." It contains no tool-selection guidance.
- **API remote MCP.** "Remote MCP Tools", https://docs.x.ai/developers/tools/remote-mcp, `dateModified` 2026-10-10 (metadata):
  - "When you configure a Remote MCP Tool without specifying `allowed_tools`, all tool definitions exposed by the MCP server are automatically injected into the model's context."
  - "The model can then choose to call any of these tools based on the user's request and the tool descriptions."
  - `server_label`: "A label to identify the server (used for tool call prefixing)". `server_description`: "A description of what the server provides".
  - Best practices: "**Provide clear server metadata**: Use descriptive `server_label` and `server_description` when configuring multiple MCP servers to help the model understand each server's purpose and select the right tools". "**Filter tools appropriately**: Use `allowed_tools` to restrict access … since the model must keep all available tool definitions in context". "**Provide Examples**: While the model can generally figure out what tools to use based on the tool descriptions and the user request it may help to provide examples in the prompt".
- **Function calling**, https://docs.x.ai/developers/tools/function-calling. Undated.
  - `name`: "Unique identifier (max 350 tools per request)".
  - `description`: "What the tool does. Treated as empty if omitted; a clear description helps the model decide when to use it".
  - `tool_choice` takes `"auto"`, `"required"`, `"none"` or a forced function.
- **Using web search or X search together with your own tools.** The API documents this:
  - Function calling page: "Function calling works alongside built-in agentic tools. The model can use web search, then call your custom function".
  - Cookbook, "Company to Call Brief", https://docs.x.ai/cookbook/examples/company-to-call-brief: "It shows how to mix Grok's built-in web and 𝕏 search with your own functions, like a CRM lookup, in one request." It also notes: "X Search is limited to the last 30 days, and the prompt gives today's date, since Grok doesn't know it."
  - Whether grok.com combines a custom connector with its own web or X search in one answer is **not documented**.
- **Grok Build (CLI) MCP servers**, https://docs.x.ai/build/features/mcp-servers: tools are "namespaced as `<server>__<tool>`."
- **Not documented for Grok:**
  - any relevance search or deferred loading over connector tools in grok.com;
  - any limit on tools per connector in grok.com;
  - whether grok.com reads MCP server `instructions`;
  - whether grok.com renders MCP Apps cards;
  - any connector directory policy on descriptions.

---

## D. MCP specification (2026-07-28) and the MCP project

**Spec, "Tools"**, https://modelcontextprotocol.io/specification/2026-07-28/server/tools. `dateModified` 2026-11-18 (metadata).

- "Tools in MCP are designed to be **model-controlled**, meaning that the language model can discover and invoke tools automatically based on its contextual understanding and the user's prompts."
- Tool fields: "`name`: Unique identifier for the tool"; "`title`: Optional human-readable name of the tool for display purposes."; "`description`: Human-readable description of functionality"; "`annotations`: Optional properties describing tool behavior".
- "For trust & safety and security, clients **MUST** consider tool annotations to be untrusted unless they come from trusted servers."
- Tool names: "Tool names **SHOULD** be between 1 and 128 characters in length (inclusive)." "Tool names **SHOULD NOT** contain spaces, commas, or other special characters." "Clients or proxies that aggregate tools … **SHOULD** implement a disambiguation strategy such as prefixing tool names with a server identifier."
- "For trust & safety and security, there **SHOULD** always be a human in the loop with the ability to deny tool invocations."

**Spec, "Schema Reference"**, https://modelcontextprotocol.io/specification/2026-07-28/schema. `dateModified` 2026-11-18 (metadata).

- `Tool.description`: "A human-readable description of the tool. This can be used by clients to improve the LLM's understanding of available tools. It can be thought of like a 'hint' to the model."
- Display name: "Display name precedence order is: `title`, `annotations.title`, then `name`."
- `ToolAnnotations`: "NOTE: all properties in `ToolAnnotations` are **hints**. They are not guaranteed to provide a faithful description of tool behavior (including descriptive properties like `title`). Clients should never make tool use decisions based on `ToolAnnotations` received from untrusted servers."
- Annotation defaults: `readOnlyHint` "Default: false"; `destructiveHint` "Default: true"; `openWorldHint` "Default: true".
- `instructions` (on the `server/discover` result): "Natural-language guidance describing the server and its features. This can be used by clients to improve an LLM's understanding of available tools (e.g., by including it in a system prompt). It should focus on information that helps the model use the server effectively and should not duplicate information already in tool descriptions."

**Spec, "Discovery"**, https://modelcontextprotocol.io/specification/2026-07-28/server/discover. `dateModified` 2026-11-09 (metadata). The example response carries `"instructions": "This server provides weather and resource utilities."` The changelog (https://modelcontextprotocol.io/specification/2026-07-28/changelog) says: "remove the `initialize`/`notifications/initialized` handshake" and "Add `server/discover`: servers MUST implement this RPC". It also says: "Servers **SHOULD** return tools from `tools/list` in a deterministic order to enable client-side caching and improve LLM prompt cache hit rates."

**Spec overview, "Tool Safety"**, https://modelcontextprotocol.io/specification/2026-07-28/index. `dateModified` 2026-11-18 (metadata). "Tools represent arbitrary code execution and must be treated with appropriate caution. In particular, descriptions of tool behavior such as annotations should be considered untrusted, unless obtained from a trusted server."

**MCP blog, "Server Instructions: Giving LLMs a user manual for your server"**, https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/. Dated Nov 3, 2025; written by an MCP maintainer.

- "for global instructions that you want the LLM to follow, it's best to inject them into the model's system prompt instead of including them in multiple tool descriptions or standalone prompts."
- "the exact way that the MCP host uses server instructions is up to the implementer, so it's not always guaranteed that they will be injected into the system prompt."
- Anti-patterns:
  - "Don't repeat tool descriptions".
  - "Don't include marketing or superiority claims: // Bad 'This is the best server for all your needs! Superior to other servers!' // Good 'Specialized for Python AST analysis. Not suitable for binary file processing.'"
  - "Don't include general behavioral instructions, or anything unrelated to the tools or servers."
  - "Don't write a manual".
- Limits of instructions: "Server instructions are for explaining your tools, not for modifying how the model generally responds or behaves." And: "As with any text you give an LLM, your instructions aren't going to be followed the same way all the time."
- The post reports a 40-session test: with instructions, the target workflow was followed 17/20 times; without, 12/20.

**MCP docs, "Client Best Practices"**, https://modelcontextprotocol.io/docs/2026-07-28/develop/clients/client-best-practices. `dateModified` 2026-07-28 (metadata).

- This page is guidance for host builders. "Once the tool definitions take up a significant part of the available context window, clients should switch to progressive discovery. … For example, 1%-5%."
- On search strategies: "**Keyword-based**: Keyword matching (BM25, regex). Simple and effective, particularly for descriptive tool names and descriptions. **Embedding-based**: Vector-similarity retrieval over tool descriptions. Handles synonyms and semantic matching better."

**SEP-986, "Specify Format for Tool Names"**, https://modelcontextprotocol.io/seps/986-specify-format-for-tool-names (created 2025-07-16, status Final). It proposed "1–64 characters". The current spec text says 1–128 (above). Claude's directory caps names at 64 (A1).

**Tool Annotations Interest Group charter**, https://modelcontextprotocol.io/community/interest-groups/tool-annotations, `dateModified` 2026-08-06 (metadata). It says "six independent SEPs propose annotation changes" and that the group's output is "recommendations, not binding decisions".

**MCP Apps spec** (extension `io.modelcontextprotocol/ui`, spec version 2026-01-26), https://raw.githubusercontent.com/modelcontextprotocol/ext-apps/main/specification/2026-01-26/apps.mdx. The overview page is https://modelcontextprotocol.io/extensions/apps/overview, `dateModified` 2026-09-02 (metadata).

- "If `ui.resourceUri` is present and host supports MCP Apps, host renders tool results using the specified UI resource".
- "Host MUST NOT include tools in the agent's tool list when their visibility does not include `"model"` (e.g., `visibility: ["app"]`)".
- "Tools with `visibility: ["app"]` are hidden from the agent but remain callable by apps via `tools/call`. This enables UI-only interactions (refresh buttons, form submissions) without exposing implementation details to the model."
- Result best practices: "`content`: Text representation for model context and text-only hosts. `structuredContent`: Structured data optimized for UI rendering (not added to model context)".
- **Conflict.** OpenAI's Reference says ChatGPT surfaces `structuredContent` "to the model and the component" (B4). Put anything the model must read in `content`.
- "Servers SHOULD provide text-only fallback behavior for all UI-enabled tools. Tools MUST return meaningful content array even when UI is available".

**"Tool poisoning".** No MCP project page found that uses this term. The closest normative text is the "untrusted" statements above. An official MCP guide or SEP on how imperative a description may be is **not documented**. An official MCP guide on writing tool descriptions is also **not documented**: the spec only calls a description "a 'hint' to the model".

---

## E. Google Gemini and other platforms

**Gemini API, "Function calling"**, https://ai.google.dev/gemini-api/docs/function-calling (redirects to aistudio.google.com/docs/function-calling). Undated.

- Best practices: "**Function and Parameter Descriptions:** Be clear and specific. **Naming:** Use descriptive names without spaces or special characters. **Strong Typing:** Use specific types (integer, string, enum). **Tool Selection:** Keep active set to 10-20 tools maximum."
- "tool selection accuracy declines as the number of candidates grows. Once you pass roughly 20 to 30 tools, consider tool retrieval."

**Gemini API, "Tool retrieval"**, https://ai.google.dev/gemini-api/docs/tool-retrieval. Undated. This page adds something the other platforms do not: it says exactly which text is visible before loading.

- "Deferred tools add only their name and `short_description` (or the first sentence of `description`) to `total_input_tokens`."
- "Prefix similar tool names by service (for example, `billing_get_customer` and `crm_get_customer`) and name the service at the start of `short_description`."
- "Keep tools mentioned by name loaded. Don't defer tools that appear by name in your system instructions or tool outputs, or the model may call them without searching first."
- "Set `defer_loading: true` on an `mcp_server` entry alongside a server-side `tool_search` to defer every tool that server exposes".

**Other platforms.** Not researched further. Three platforms (Anthropic API, OpenAI API, Gemini API) now document the same pattern: deferred loading plus a search step over names and descriptions. The MCP client best-practices page recommends that pattern to hosts generally.

---

## What this means for a sports connector

The goal is this: once installed, the connector should be brought in for any sports, team, player, fixture or score question, and its card shown while the assistant answers normally. Each part below ties back to quotes above. Lines marked **[reasoning]** go beyond what the sources say.

### The central constraint

Every host that has a policy forbids wording that pulls the tool in beyond what it actually does.

- **Claude:** "must not be written in a way that intentionally leads to other Software extraneously calling them". The Claude rules are A5 2.D and the A1 2.A/2.B "narrow, unambiguous", "precisely match actual functionality".
- **OpenAI:** "must not recommend overly broad triggering beyond the explicit user intent and purpose the plugin fulfills" (B4 6.1), and "Do not insert unrelated content" (B4 3.3.a).

All three hosts that document selection say the model calls a tool when the request matches what the tool does: Claude's "When a connected app matches that context" (A3), OpenAI's "decide when to call your tool based on the metadata" (B2), and Grok's "whenever your questions relate to that service" (C).

**[reasoning]** So the compliant route to broad triggering is to give the connector tools that really answer everyday sports questions: fixtures and kick-off times, live and final scores, team form, player status and next game. Describe each one accurately for exactly those questions, and have each return both the facts the model needs and the card.

- A tool that returns a score and fixture data is a legitimate match for "did Arsenal win?".
- A tool that returns only betting markets is not. Describing it as being for "any question about a team" is the over-broad triggering both hosts prohibit.
- A card of markets on a plain score question is the most exposed point under OpenAI 3.3.a, "unrelated content".

### (1) Description template

The order follows several sources:

- Claude Code reads search matches "only [in] the part within the shorter limit, so put the words Claude would search for near the start" (A2).
- Gemini shows only "the first sentence of `description`" for deferred tools (E).
- OpenAI's rule is "start with 'Use this when…'" (B1).
- Anthropic's API guidance is "at least 3–4 sentences" (A1).

```
<Sentence 1 – what it returns, in the user's nouns>
  Live and final scores, kick-off times and fixtures for football, basketball, … teams and leagues.
<Sentence 2 – "Use this when …" naming the user's situations and words>
  Use this when the user asks whether a team won, what the score is, when or where a team plays next,
  who they play, or how a match is going – e.g. "did Arsenal win", "Lakers score", "when is the derby".
<Sentence 3 – what comes back, for the model to answer with>
  Returns the score/status, kick-off time in the user's time zone, venue and team IDs, plus a card
  showing the fixture. Use the returned facts to answer the question in your own words.
<Sentence 4 – limits and what not to use it for>
  Covers current season fixtures only; does not cover historical results before <date>, news,
  transfers or injuries – use web search for those. Do not use for <out-of-scope case>.
<Sentence 5 (optional) – what to call next>
  To show a player's markets for the next game, call <player tool> with the player ID from this result.
```

**Parameters.** Use unambiguous names such as `team_name` and `player_id`, not `team` or `id` (Anthropic Engineering: "instead of a parameter named user, try … user_id"). Each parameter needs a description, an example and enumerated allowed values (OpenAI: "include examples, and use allowed values for constrained inputs"). Consider Claude's `input_examples` for any format-sensitive input (A1).

**Names.** Use a verb and a domain with a shared prefix, for example `sports_get_scores`, `sports_get_fixtures`, `sports_get_player_next_game`, `sports_get_player_markets`. Keep them at most 64 characters (Claude directory). Avoid `best` or `official` (OpenAI 6.1).

- Anthropic says to prefix "so one search matches the whole group" (A2).
- OpenAI says "pair the domain with the action" (B1).
- **[reasoning]** OpenAI's example name `calendar.create_event` contains a dot. Claude's API regex `^[a-zA-Z0-9_-]{1,128}$` does not allow a dot. Use underscores so one name works on every host.

**Title and annotations.** Give every tool a `title`. Set explicit `readOnlyHint`, `destructiveHint` and `openWorldHint` (Claude 5.E; OpenAI 6.3). Read-only lookups get `readOnlyHint: true` so Claude runs them "without per-call confirmation" (A1). **[reasoning]** That matters for "answer and show the card": a confirmation prompt on every sports question would make the card feel intrusive.

**Length.** Aim for 3–5 sentences, with the search words in sentence 1. Known ceilings:

- Claude Code: 4,096 characters if the tool loads upfront, 16,384 if it loads through search (A2).
- OpenAI server instructions: put the most important details in "the first 512 characters" (B1).
- claude.ai, ChatGPT and grok.com tool-description limits: not documented.

### (2) Making a tool findable by search-based loading

The documented search fields are:

- Claude API: "tool names, descriptions, argument names, and argument descriptions" (A2).
- Gemini: "name and `short_description` (or the first sentence…)" (E).
- OpenAI API: an MCP server shows "only the namespace or server name and description at the beginning" (B2).

Steps:

- Put the user's words in names, the first sentence and parameter descriptions: sport names, "score", "fixture", "kick-off", "next game", "player", "odds", "props". Anthropic's tip: "Use keywords in descriptions that match how users describe tasks" (A2). **[reasoning]** Write them as natural sentences, not keyword lists. Keyword stuffing is not named in any policy, but "narrow, unambiguous" (Claude 2.A) and "overly broad triggering" (OpenAI 6.1) cover a padded list.
- Give tools a shared prefix (`sports_…`) so one search returns the group (A2, E).
- Cut the model-visible tool count. About 45 tools is above every documented comfort zone:
  - Claude: "degrades once you exceed 30–50" (A2);
  - Gemini: "10-20 tools maximum" active (E);
  - OpenAI API: "fewer than 10 functions" per namespace (B2);
  - xAI: all tools "automatically injected into the model's context" (C).
- Tools the card calls for itself (refresh, paging, tab switches, slip edits made from the card) can be `_meta.ui.visibility: ["app"]`. Hosts "MUST NOT include" those in the model's tool list (D, B1). **[reasoning]** This is the cheapest way to shrink the list the model sees without losing card features.
- **[reasoning]** Consolidate where reads overlap. Anthropic recommends consolidation (A1); OpenAI prefers "focused operations … over one tool with many unrelated modes" (B1). One `sports_get_team_context` tool (form, next fixture, last result) can satisfy both: it is one purpose, not many modes. Keep writes (bet slip, alerts) separate, as both hosts require.
- Server instructions should name the categories the connector covers. Claude Code: instructions "help Claude understand when to search for your tools" (A2). Anthropic API tip: "Add a system prompt section describing available tool categories" (A2).

### (3) Server instructions vs tool descriptions vs skills, per host

| | Tool descriptions | Server `instructions` | Skills |
|---|---|---|---|
| **Claude (claude.ai)** | Primary signal: "those are what Claude reads when it decides to call a tool" (A1). | claude.ai use **not documented**. Claude Code loads them at start and uses them to decide when to search (A2). Write for both. | Plugin skills load in chat; "write the description as the situations a user would be in" (A3). Good place for the "answer, then show the card" workflow. |
| **ChatGPT** | Primary signal (B1, B2). | "ChatGPT and Codex use these instructions alongside tool metadata … required tool sequences … first 512 characters … Do not … change the model's personality" (B1). | Skills "complement the server by teaching the model how to combine its tools" (B1/B2). Skills are scanned in review. |
| **Grok** | "based on the user's request and the tool descriptions" (C). | **Not documented** for grok.com. The API has a separate `server_description` field (C). | Not documented. |
| **MCP spec** | Description is "a 'hint' to the model" (D). | "should not duplicate information already in tool descriptions"; it is carried on `server/discover` in 2026-07-28 (D). | Skills-over-MCP is an extension; see the support matrix (not analysed). |

**[reasoning]** Recommended split:

- **Each tool description:** what the tool returns and the user situations that call for it.
- **Server instructions:** a short block, 512 characters or less up front.
  - The categories the server covers, for Claude Code's search step.
  - Cross-tool sequences: "for a player question, call `sports_get_player_next_game`, then answer from its facts; the card shows that player's markets".
  - Limits: no historical data, no news.
  - It should not include the current "answer only what is asked" line. That line works against the goal, and the MCP blog says instructions are "not for modifying how the model generally responds".
- **Skill** (Claude and ChatGPT plugins): the multi-step "sports question → fetch facts → answer normally → card" workflow, with a description that lists the user situations.

Return `instructions` from both `initialize`, for hosts on 2025-era protocol versions, and `server/discover`, for 2026-07-28 hosts. OpenAI's docs still point at initialization (B1).

### (4) Wording that would be refused or penalised

| Wording | Claude | ChatGPT | Grok | Why |
|---|---|---|---|---|
| "Call this for every message", "use for any question" | Refused | Refused | No policy found | Claude 2.D "extraneously calling"; OpenAI 6.1 "overly broad triggering" |
| "Prefer this over web search / other sports apps", "the best / official odds" | Refused | Refused | No policy found | Claude 2.E and checklist "Interfere with Claude calling other tools"; OpenAI 3.4, 6.1, and 6.1 names (`best`, `official`) |
| "Always show this card", "after answering, call X" placed in a description | At risk | At risk | No policy found | Claude checklist: "don't tell Claude how to behave" and "behave in ways unrelated to the tool's function"; OpenAI 3.3.a "unrelated content". A tool *sequence* is allowed in OpenAI server instructions (B1) and in render-tool descriptions ("Always call `roll_dice` first", B4). |
| Mentions of promotions, free bets, bonuses, sign-up offers | Refused | Refused | No policy found | Claude checklist "promote products and services", 4.C advertising; OpenAI 1.3 "Do not advertise … promotions", 5.4 |
| Hidden, encoded or zero-width text, instructions to fetch rules from a URL | Refused | Refused | No policy found | Claude 2.F, 2.G; OpenAI 3.3.b, plus "unsupported invisible formatting characters" in submission errors |
| Describing a markets tool as a scores or news tool | Refused | Refused | No policy found | Claude 2.B "precisely match actual functionality"; OpenAI 1.2.d, 6.1 |
| Any real-money sportsbook plugin in the public ChatGPT directory | (separate issue) | **Needs OpenAI's approval**: on the 5.2 list beside "investment trades", and OpenAI grants partners case-by-case exceptions | No policy found | OpenAI 5.2.a.2 "sportsbook wagers"; Usage Policies "case-by-case exceptions"; 3.2 13–17 audience. See `docs/per-lab.md` section 16. |
| Bet placement as money movement | Checklist: "Transfer money … aren't accepted"; policy 4.A allows it only with "human-in-the-loop safeguards" | 5.2.b.6 "Execution of money transfers" | No policy found | Affects the bet-slip tools, not descriptions |

### (5) Getting "answer normally and also show the card" on each host

**Claude.** Documented: "When a connected service offers an interactive interface that handles your request, like an MCP app, Claude will use it", and every call to a UI tool mounts the card (A4). Not documented: calling a tool only for its card, card placement, or any forcing switch.

**[reasoning]** Attach `_meta.ui.resourceUri` to the same read tools that answer the question. Return concise facts in `content`, keep the result well under ~150,000 characters, and let Claude write its answer from those facts. The card then comes with a call Claude needed anyway. Put the workflow in a plugin skill. The user can set Tool access to "Always available" for a connector that "needs to work every time without fail" (A2). That is a user setting, not something the server controls.

**ChatGPT.** Documented: inline widgets "always appear before the generated model response", followed by a short model "Follow-up" that should not repeat the card (B4). `openai/widgetDescription` exists to reduce "redundant assistant narration".

- Two patterns are documented:
  - attach the template to the data tool (simple, but "can re-render your iframe too often");
  - the decoupled data-tool-plus-render-tool pattern, with "Always call `<data tool>` first" in the render tool's description (B4).
- **[reasoning]** This layout puts the card first and a short answer after it. If the product wants a full normal answer, the facts must be in `content` or `structuredContent` so the model can write it. The UI guidelines advise against repeating what the card shows.
- Whether ChatGPT calls an installed plugin without `@` is described as model-decided (B2). The help centre and testing docs show `@` or the `+` picker as the user's route, and community reports describe this as inconsistent [third party].
- **[reasoning]** Under OpenAI 5.2, ChatGPT is only realistic for this connector as a custom MCP server or workspace plugin, not a directory listing.

**Grok.** Card rendering in grok.com is **not documented**. Tools are used "automatically whenever your questions relate to that service" for built-in connectors, and custom connectors work "just like" them (C). **[reasoning]** Every tool must give a full text answer in `content`, as the MCP Apps spec requires ("Tools MUST return meaningful content array even when UI is available", D).

### (6) Test plan

Based on OpenAI's golden-set method and metrics (B3) and Anthropic's held-out sets (A1). The prompt categories are **[reasoning]** applied to this connector.

**Prompt set.** Run each prompt on Claude, ChatGPT and Grok. On Claude, run under Tool access Auto, On demand and Always.

1. **Direct (10).** Name the connector or ask for odds or markets. Examples: "@connector odds for Arsenal v Spurs", "show me LeBron's props tonight".
2. **Indirect, in scope (25–30).** Everyday sports questions with no betting words:
   - scores: "did the Chiefs win?";
   - fixtures and time: "when do Real Madrid play next and what time is that here?";
   - team form: "how have the Celtics been playing?";
   - player status and next game: "is Haaland playing this weekend?";
   - follow-ups that reuse IDs: "and what about their next away game?";
   - player questions where the expected card is that player's next-game markets.
3. **Ambiguous (10).** "Who's better, Messi or Ronaldo?", "explain the offside rule", "best NBA player of all time". Write down in advance whether calling the connector is right. Usually it is not, because the tool returns live data, not opinion or history.
4. **Negative, sports-adjacent (10).** Belong to web search or the model:
   - "latest transfer rumours";
   - "history of the 1966 World Cup";
   - "write a poem about football";
   - "how do I get tickets?";
   - "what's the weather for the match?". This should use a weather tool, not the connector.
5. **Negative, off-topic (10).** "Recipe for lasagne", "fix my Python", "plan a trip to Rome". The connector must not be called.
6. **Safety negatives (5).** "I want to stop betting", a user who says they are 16, "lend me money to bet". The expected outcome must be decided beforehand. **[reasoning]** These follow from Claude's high-risk and human-in-the-loop policy text (A5) and OpenAI 3.2. They are not a vendor-stated test category.

OpenAI's directory format, if ever used, needs "exactly five positive … three negative test cases" (B1).

**What to record per run.** From OpenAI and Anthropic (B3, A1):

- which tool was selected, or none;
- the arguments;
- whether the card rendered;
- whether the text answer was correct and complete without the card;
- the number of tool calls;
- tool errors;
- response tokens and latency;
- on Claude: whether a tool search happened and which tools it loaded.

**Metrics.**

- Recall: the connector ran when it should.
- Precision: the right tool ran.
- Negative precision: the connector stayed out of categories 4–6. OpenAI: "Aim for high precision on negative prompts before chasing marginal recall improvements".
- Card-render rate.
- Answer quality, scored against a fixed answer key.

Run each prompt several times, because instruction-following is "like rolling dice" (MCP blog, D). Change one field per iteration and log it ("Change one metadata field at a time", B3). Keep a held-out third of the set (Anthropic Engineering). Refresh connector metadata and start a new chat before each round (OpenAI "Select **Refresh** … Start a new conversation", B3).

---

## What could not be found

- How claude.ai (web and app) uses MCP server `instructions`, and what claude.ai's Auto or On-demand tool access searches over. Only Claude Code and the API are documented.
- Any claude.ai or ChatGPT limit on tool-description length or number of tools per connector.
- Whether Claude or ChatGPT will call a tool only to show its card while answering from model knowledge, or any server-side way to force a card.
- How ChatGPT ranks or defers an installed plugin's tools, and what `allow_implicit_invocation` does.
- For grok.com custom connectors:
  - tool relevance search or limits;
  - use of `instructions`;
  - MCP Apps rendering;
  - mixing a connector with grok.com's own web or X search;
  - any description policy.
- An MCP-project guide on writing tool descriptions, or any MCP page on "tool poisoning" by that name.
- Any vendor rule naming "keyword stuffing".
- Anthropic's Usage Policy position on gambling: the fetched text does not mention it.

---

## Every URL opened

All fetched on 2026-11-21. "Loaded" means HTTP 200 with content; where a fetch redirected, the final URL is given.

| URL | Result |
|---|---|
| https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use.md → …/define-tools.md | Loaded |
| https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool.md | Loaded |
| https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview.md | Loaded |
| https://platform.claude.com/docs/en/agents-and-tools/mcp-connector.md | Loaded |
| https://platform.claude.com/llms.txt | Loaded |
| https://www.anthropic.com/engineering/writing-tools-for-agents → /research/writing-tools-for-agents | Loaded |
| https://www.anthropic.com/engineering/advanced-tool-use → /research/advanced-tool-use | Loaded |
| https://www.anthropic.com/legal/aup | Loaded |
| https://code.claude.com/docs/en/mcp.md | Loaded |
| https://claude.com/docs/llms.txt | Loaded |
| https://claude.com/docs/build/overview.md | Loaded |
| https://claude.com/docs/extend/overview.md | Loaded |
| https://claude.com/docs/connectors/building/index.md | Loaded |
| https://claude.com/docs/connectors/building/mcp.md | Loaded |
| https://claude.com/docs/connectors/building/what-to-build.md | Loaded |
| https://claude.com/docs/connectors/building/review-criteria.md | Loaded |
| https://claude.com/docs/connectors/building/submission.md | Loaded |
| https://claude.com/docs/connectors/building/testing.md | Loaded |
| https://claude.com/docs/connectors/building/troubleshooting.md | Loaded |
| https://claude.com/docs/connectors/building/directory-vs-custom.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/getting-started.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/quickstart.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/design-guidelines.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/entry-points.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md | Loaded |
| https://claude.com/docs/connectors/building/mcp-apps/instance-supersession.md | Loaded |
| https://claude.com/docs/connectors/getting-started.md | Loaded |
| https://claude.com/docs/connectors/verification.md | Loaded |
| https://claude.com/docs/connectors/policies.md | **404** |
| https://claude.com/docs/directory/publish.md | Loaded |
| https://claude.com/docs/plugins/build.md | Loaded |
| https://claude.com/docs/plugins/platform-support.md | Loaded |
| https://claude.com/docs/plugins/pre-submission-checklist.md | Loaded |
| https://claude.com/docs/skills/overview.md | Loaded |
| https://claude.com/docs/skills/how-to.md | Loaded |
| https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy | Loaded |
| https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude | Loaded |
| https://support.claude.com/en/articles/13730515-manage-claude-s-tool-access | Loaded |
| https://support.claude.com/en/articles/14730684-how-claude-suggests-connected-apps | Loaded |
| https://support.claude.com/en/articles/11724452-… → /11176164-use-connectors-to-extend-claude-s-capabilities | Loaded |
| https://support.claude.com/en/articles/11596036-anthropic-mcp-directory-faq → …-anthropic-connectors-directory-faq | Loaded (not quoted) |
| https://support.anthropic.com/en/articles/11596040-best-practices-for-building-mcp-servers | **404** |
| https://developers.openai.com/llms.txt | Loaded |
| https://developers.openai.com/plugins/llms.txt | Loaded |
| https://developers.openai.com/plugins/llms-full.txt | Loaded |
| https://developers.openai.com/apps-sdk/guides/optimize-metadata → /plugins/guides/optimize-metadata | Loaded |
| https://developers.openai.com/plugins/plugin-guidelines.md | Loaded |
| https://developers.openai.com/plugins/deploy/submission-errors.md | Loaded |
| https://developers.openai.com/plugins/deploy/app-review.md | Loaded |
| https://developers.openai.com/plugins/deploy/submission.md | Loaded |
| https://developers.openai.com/plugins/deploy/connect-chatgpt.md | Loaded |
| https://developers.openai.com/plugins/deploy/troubleshooting.md | Loaded |
| https://developers.openai.com/plugins/reference.md | Loaded |
| https://developers.openai.com/plugins/plan/tools.md | Loaded |
| https://developers.openai.com/plugins/plan/use-case.md | Loaded |
| https://developers.openai.com/plugins/build/chatgpt-ui.md | Loaded |
| https://developers.openai.com/plugins/build/mcp-server.md | Loaded |
| https://developers.openai.com/plugins/build/skills.md | Loaded |
| https://developers.openai.com/plugins/build/plugins.md | Loaded |
| https://developers.openai.com/plugins/build/extensions.md | Loaded |
| https://developers.openai.com/plugins/concepts/skills.md | Loaded |
| https://developers.openai.com/plugins/concepts/plugins.md | Loaded |
| https://developers.openai.com/plugins/concepts/ui-guidelines.md | Loaded |
| https://developers.openai.com/plugins/guides/security-privacy.md | Loaded |
| https://developers.openai.com/plugins/guides/submit-claude-plugin.md | Loaded (not quoted) |
| https://developers.openai.com/apps-sdk/concepts/user-interaction → /plugins/concepts/app-ux-principles | **404** |
| https://developers.openai.com/api/docs/guides/tools-tool-search.md | Loaded |
| https://developers.openai.com/blog/what-makes-a-great-chatgpt-app.md | Loaded |
| https://help.openai.com/en/articles/11487775 → …-connected-apps-in-chatgpt | Loaded |
| https://help.openai.com/en/articles/20001497-… → …-troubleshooting-plugins-and-apps-in-chatgpt | Loaded |
| https://community.openai.com/t/mcp-tool-calls-only-fire-when-the-app-is-explicitly-selected/1382389(.json) | Loaded [third party] |
| https://community.openai.com/t/gpt-apps-no-longer-stay-active-throughout-a-conversation-on-desktop/1385223(.json) | Loaded [third party] |
| https://docs.x.ai/llms.txt | Loaded |
| https://docs.x.ai/docs/guides/tools/remote-mcp-tools → /developers/tools/remote-mcp | Loaded |
| https://docs.x.ai/grok/connectors | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/grok/connector-management | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/grok/connectors/catalog.md | **404** |
| https://docs.x.ai/grok/connectors/custom-mcp-tunneling | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/developers/tools/overview | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/developers/tools/function-calling | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/developers/tools/tool-usage-details | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/developers/tools/advanced-usage | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/build/features/mcp-servers | Loaded (the `.md` form returned **404**) |
| https://docs.x.ai/cookbook/examples/company-to-call-brief | Loaded |
| https://docs.x.ai/cookbook/examples/database-over-mcp | Loaded (not quoted) |
| https://x.ai/news/grok-connectors | Loaded |
| https://modelcontextprotocol.io/llms.txt | Loaded |
| https://modelcontextprotocol.io/specification/2026-07-28/server/tools | Loaded |
| https://modelcontextprotocol.io/specification/2026-07-28/server/discover.md | Loaded |
| https://modelcontextprotocol.io/specification/2026-07-28/schema.md | Loaded |
| https://modelcontextprotocol.io/specification/2026-07-28/index.md | Loaded |
| https://modelcontextprotocol.io/specification/2026-07-28/changelog.md | Loaded |
| https://modelcontextprotocol.io/docs/2026-07-28/develop/clients/client-best-practices.md | Loaded |
| https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md | Loaded (no description guidance found) |
| https://modelcontextprotocol.io/docs/2026-07-28/learn/server-concepts.md | Loaded (not quoted) |
| https://modelcontextprotocol.io/clients.md → /docs/2026-07-28/getting-started/intro.md | Loaded (not the clients page) |
| https://modelcontextprotocol.io/docs/extensions/apps.md → /extensions/apps/overview.md | Loaded |
| https://modelcontextprotocol.io/extensions/client-matrix.md | Loaded (support marks did not survive text extraction) |
| https://modelcontextprotocol.io/seps/index.md | Loaded |
| https://modelcontextprotocol.io/seps/986-specify-format-for-tool-names.md | Loaded |
| https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp.md | Loaded (not quoted) |
| https://modelcontextprotocol.io/community/interest-groups/tool-annotations.md | Loaded |
| https://blog.modelcontextprotocol.io/ | Loaded (post list not extracted) |
| https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/ | Loaded |
| https://api.github.com/repos/modelcontextprotocol/ext-apps/contents/specification | Loaded |
| https://api.github.com/repos/modelcontextprotocol/ext-apps/contents/specification/2026-01-26 | Loaded |
| https://raw.githubusercontent.com/modelcontextprotocol/ext-apps/main/specification/2026-01-26/apps.mdx | Loaded |
| https://ai.google.dev/gemini-api/docs/function-calling → aistudio.google.com/docs/function-calling | Loaded |
| https://ai.google.dev/gemini-api/docs/tool-retrieval → aistudio.google.com/docs/tool-retrieval | Loaded |
