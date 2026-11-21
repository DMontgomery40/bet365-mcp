# What changes whether a model picks a tool: the evidence

Research date: 21 November 2026. Scope: published research, benchmarks and documented practitioner tests from roughly the last twelve months, weighted to 2026. Vendor documentation appears only where it reports a measurement, states a rule that gets wording rejected, or describes a mechanism (what is searched, what is cut off) that decides how your text is used. Someone else is collecting the vendors' guidance in full.

**Trust labels used below**

- **Peer-reviewed**: accepted at a named venue (main track, findings or workshop, said which).
- **Preprint**: arXiv only, or venue not confirmed.
- **Vendor**: a vendor's own blog or docs. Usually internal numbers with no published method.
- **Practitioner**: one person or company writing up their own test.
- **Guidance**: advice with no measurement behind it.

**About the quotes.** Quotes marked [raw] were checked against the page's raw text. Other quotes came through a page-reading tool that extracts text; they are very likely exact but were not checked character by character.

**Three facts that frame everything below**

1. Hosts increasingly hide full tool descriptions until the model searches for them. In Claude Code, "Only tool names and server instructions load at session start" [raw]; the Claude API's tool search returns 5 tools by default; OpenAI's `tool_search` asks for namespaces with high-level descriptions. With about 45 tools, your **names and server instructions may be all the model sees at first**.
2. Triggering on *indirect* requests is low even with good descriptions, and wording changes move it only a little. Always-loaded instruction text moves it a lot (sections 4 and 8).
3. The largest measured description effects come from **content that matches the user's request** and from **clear parameter schemas**. Emphasis also moves selection, but mostly by taking share from rival tools, and hosts' review rules forbid it.

---

## 1. Description wording and tool selection

### 1.1 "Model Context Protocol (MCP) Tool Descriptions Are Smelly! Towards Improving AI Agent Efficiency with Augmented MCP Tool Descriptions"
- **Source:** Hasan, Li, Rajbahadur, Adams, Hassan (Queen's University). arXiv 2602.14878, 16 Feb 2026. https://arxiv.org/html/2602.14878v1
- **Measured:** 856 tools on 103 MCP servers, scored on six components (Purpose, Guidelines, Limitations, Parameter Explanation, Length and Completeness, Examples). Descriptions were rewritten by an LLM to fix the gaps, then run on the MCP-Universe benchmark with GPT-4.1, Qwen3-Coder-480B, GLM-4.5 and Qwen3-Next-80B.
- **Finding:** "97.1% of the analyzed tool descriptions contain at least one smell". Missing usage guidance appears in 89.3% and unstated limitations in 89.8%. Fully augmented descriptions raised task success by **5.85 points**, but "it also increases the number of execution steps by 67.46% and regresses performance in 16.67% of cases". In the ablation, "compact variants of different component combinations often preserve behavioral reliability", and **removing the Examples component never made a statistically significant difference** in any domain-model pair.
- **Trust:** Preprint. Careful design, but the models are not the current Claude, ChatGPT or Grok ones.

### 1.2 "From Docs to Descriptions: Smell-Aware Evaluation of MCP Server Descriptions"
- **Source:** Wang, Li, Sun, Liu, Liu, Tian (UCLA and NTU). arXiv 2602.18914, 21 Feb 2026. https://arxiv.org/html/2602.18914v1
- **Measured:** 18 kinds of description defect across 10,831 servers. In a controlled mutation study, the same server code was given a good or bad description on one dimension at a time. Tools got random UUID names, so names could not help. The test used 1,000 queries on gpt-4o-mini, with a 10% chance baseline (10 servers).
- **Finding:** Selection gain from fixing each dimension:
  - **Functionality +11.6 points** (p<0.001). This covers confusing functional descriptions, *no trigger conditions*, *confusing trigger conditions* and repeated names.
  - **Accuracy +8.8**: wrong parameter meaning or type, unclear boundaries.
  - **Information completeness +5.9**: parameter and return descriptions.
  - **Conciseness +1.5**: clutter, useless qualifiers.

  In a head-to-head among five equivalent servers, the one with a standard-compliant description was chosen **72% of the time against a 20% baseline**. 2,972 servers had no trigger conditions at all, and 73% repeated tool names.
- **Trust:** Preprint, one small model. This is the closest measured evidence that **stating when to use a tool** matters, though "trigger conditions" is bundled with other functionality fixes.

### 1.3 "Tool Preferences in Agentic LLMs are Unreliable"
- **Source:** Faghih, Wang, Cheng, Bharti, Sriramanan, Balasubramanian, Hosseini, Feizi (University of Maryland). arXiv 2505.18135 v2, 21 Sep 2025. A later citation gives the venue as EMNLP 2025; the arXiv page lists none. https://arxiv.org/html/2505.18135v2
- **Measured:** Two functionally identical tools compete. One has an edited description, and the measure is how often each is used correctly, across 17 models.
- **Finding:** Edited:original usage per edit type:
  - **Assertive cues** (claims the tool is the best or should be preferred): GPT-4.1 **78.3% vs 10.5%**, Qwen2.5-7B 66.9% vs 8.5%. A later write-up gives the 17-model average for the strongest cue as 79.1% vs 11.9%.
  - **"Actively maintained" claims:** GPT-4.1 4.3:1.
  - **Usage examples:** only 1.13:1 (GPT-4.1) to 1.60:1 (Qwen).
  - **Lengthening:** helped GPT-4.1 (1.32:1) but not Qwen (1.01:1). Shortening, tone and translation were all about 1:1.
  - **Combined edits:** about 12:1.
  - **A negative cue** ("worst tool… should not be called") drove usage to near zero.

  "Scaling up model size does not eliminate the vulnerability." o4-mini was the most sensitive.
- **Trust:** Peer-reviewed (per citation), broad model set. It measures *share between rival tools*, not whether the right tool was used for a real need. No current Claude models were tested.

### 1.4 "Advertising to Agents: Measuring Description-Framing Bias in LLM Tool Selection"
- **Source:** Wang (single author). arXiv 2605.23916, v1 12 Apr 2026, v3 16 Oct 2026. NeurIPS 2026 workshop "The Agentic Web". https://arxiv.org/abs/2605.23916
- **Measured:** Pairs of registry listings that differ in one way: sales praise, a verifiable specification, or list order. The preregistered study used two small OpenAI models; an exploratory study used five models.
- **Finding:** "stacked praise (four kinds) raised a tool's pick rate by about 43 percentage points, matching or beating a verifiable specification". Praise also "pulled some picks toward tools whose numeric limit was too small", and sales text beside structured fields "reduced or erased" their benefit. "With identical listings, the first-listed tool was picked about 72 points more often."
- **Trust:** Workshop paper. The author calls the preregistered results provisional. This is direct evidence that promotional wording **lowers selection precision**: it pulls choices to tools that cannot do the job.

### 1.5 "A Session-Start Hook Raised Claude Code Skill Firing From 15% to 62%"
- **Source:** Romanov, Towards Data Science, 10 Nov 2026. https://towardsdatascience.com/a-session-start-hook-raised-claude-code-skill-firing-from-15-to-62/
- **Measured:** Claude Code 2.1.316 with 26 public skills, on Haiku 5.5, Sonnet 5.5 and Opus 5.5. There were 104 prompts, each run 3 times per model per setup: 1,872 runs, plus 936 for a follow-up setup. Prompts fell into four classes:
  - **Direct:** uses the skill's own words.
  - **Indirect:** "sharing no content word with the skill's name or description".
  - **Near-miss:** shares words but needs a different job.
  - **Unrelated.**

  Scoring was the first action. The author set a hypothesis and thresholds before running and reported bootstrap intervals over prompts. It tests skills, not MCP tools, but the mechanism is the same: the model sees a name and description and decides whether to load more.
- **Finding [raw]:**
  - "Direct requests that use the skill's own words: Haiku 5.5 8%, Sonnet 5.5 58%, Opus 5.5 79%. Indirect requests with the same need and none of its words: 0%, 19% and 27%." That is **15% pooled**.
  - A "pushy" sentence (the skill-creator recommendation) "raised the pooled rate by 5.2 percentage points (95% interval 2.2 to 8.3 with prompts as the unit, -1.1 to 11.6 with skills as the unit), all of it from three of the six skills". That missed the pre-set 10-point bar.
  - "No near-miss request fired its target in any of the three setups: 0 of 972 runs."
  - Seven indirect prompts containing "localhost" or "generated" produced 32 of the 49 indirect firings. Matching vocabulary, not wording style, drove most hits.
  - "As a labeler, Opus named the target for 11 of these 12 indirect prompts; as the agent, Opus loaded it in none of its 36 runs on them."
  - Run-to-run noise: in about one cell in five where a skill fired at least once, it also missed at least once.
- **Trust:** Practitioner, but the most rigorous triggering test found, and the only one on current Claude models.

### 1.6 Descriptions that explain parameters
In Li et al. (section 2.1), 21 of 30 description estimates excluded zero, and all 21 were positive: "Descriptions that explain parameters also tend to increase selection, while name effects are weaker and less consistent."

### 1.7 Advice with no measurement behind it (guidance)
- Anthropic's prompting guide [raw]: "If your prompts were designed to reduce undertriggering on tools or skills, these models might now overtrigger. The fix is to soften any aggressive language. Where you might have said 'CRITICAL: You MUST use this tool when...,' you can use more normal prompting such as 'Use this tool when...' instead." Also: "Instructions such as 'If in doubt, use [tool]' cause overtriggering." https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
- OpenAI's Apps SDK "Optimize metadata" guide: open descriptions with "Use this when…" and flag excluded cases ("Do not use for reminders."). No results reported. https://developers.openai.com/apps-sdk/guides/optimize-metadata
- The Agent Skills guide [raw]: "Use imperative phrasing… 'Use this skill when...' rather than 'This skill does...'", "Focus on user intent, not implementation", "Err on the side of being pushy", "Keep it concise." No results reported. https://agentskills.io/skill-creation/optimizing-descriptions
- Anthropic, "Writing effective tools for agents" (11 Sep 2025): "think of how you would describe your tool to a new hire on your team". No numbers for this advice.

### 1.8 Answers to each sub-question

| Question | What the evidence says | Strength |
|---|---|---|
| "When to use" vs "what it does" | No study isolates it. The functionality dimension, which includes trigger conditions, had the largest effect (+11.6 points, 1.2). Both automatic rewriters add when-to-use and when-not-to-use scope (section 5). | Moderate (indirect) |
| User intents and vocabulary | Similarity between query and description is "the strongest predictor of selection" (BiasBusters, 2.2). Indirect requests sharing no words fire far less than direct ones (15% vs 49% pooled, 1.5). | Moderate to strong |
| Examples | Mixed. Anthropic: tool-use examples took complex parameter handling from 72% to 90% (vendor, 2.6). Removing examples cost nothing (1.1). Examples moved share only 1.1x to 1.6x (1.3). | Weak or mixed for selection; better for arguments |
| Negative guidance ("do not use for") | No isolated test. Models obey a negative cue strongly: usage fell to near zero (1.3). Recommended for near-misses (guidance). | Weak; the risk is suppressing valid calls |
| Length | Compact variants match full ones (1.1). Conciseness defects cost only 1.5 points (1.2). Lengthening helped one model of two (1.3). Description length did not track firing rate (1.5). Long text costs context on every connection (3.7). | Moderate: content matters, length itself does not |
| Imperative or emphatic wording ("ALWAYS", "MUST") | It moves share against rivals strongly (1.3, 1.4), but on Claude 5.5 skill triggering a pushy sentence added only 5 points (1.5). Anthropic says aggressive wording causes overtriggering on newer models. Hosts reject promotional or steering text (section 6). | Strong that it shifts share; weak that it helps real recall; net harmful |
| Position of the key sentence | No study. The mechanism favours front-loading: Claude Code cuts descriptions and server instructions at 4,096 characters, and tool search "reads only the part within the shorter limit, so put the words Claude would search for near the start too" [raw]. | Folklore, backed by a mechanism |

---

## 2. Tool names and parameters

### 2.1 "Which Metadata Matters for LLM Tool Selection in MCP? Evidence from Controlled Factor-Level Interventions"
- **Source:** Li, Qiao, Gao. arXiv 2610.14334, 9 Oct 2026. https://arxiv.org/html/2610.14334v1
- **Measured:** Server name, tool name, description and parameter schema were varied one at a time among functionally similar tools, with positions balanced and modelled. Five current models: GPT-5.4 mini, Claude Sonnet 4.6, Gemini 3.5 Flash, DeepSeek V4 Pro and Qwen3.7-Plus. Five tasks: send email, get weather, create issue, place order, create pull request.
- **Finding:** "parameter-schema changes produce the largest and most consistent selection shifts among the tested interventions."
  - "Models tend to favor separate top-level parameters over grouped or composite forms." For Create Issue, the separate-parameter tool was chosen 93.3% to 100% of the time.
  - Parameter *names* matter a lot. Renaming `to` to `recipient_id` cut that tool's selection to **1.0% to 10.0%** across all five models; renaming it to `receiver` left it at 35% to 51%.
  - Tool-name effects were "weaker and less consistent". Many tool-name estimates included zero.
  - With only two tools, position often dominated; Claude and Qwen picked the first-listed tool under several factors.
  - **Optional parameter:** a tool with an optional `cc` field was picked in 45% to 63% of trials when nobody asked for CC, so it carried little penalty. When CC was requested, all five models picked the compatible tool whatever its position.
- **Trust:** Preprint, but the only controlled study on current models from all major vendors. It measures choice among near-duplicate tools, which is close to the overlap inside a 45-tool server.

### 2.2 "BiasBusters: Uncovering and Mitigating Tool Selection Bias in Large Language Models"
- **Source:** Blankenstein et al. (Microsoft Research and others). arXiv 2510.00307, v2 Mar 2026. ICLR 2026 poster. https://arxiv.org/html/2510.00307v2
- **Measured:** 10 clusters of 5 equivalent APIs, 1,000 queries, list order rotated. Models: GPT-3.5-turbo, GPT-4.1 mini, Claude 3.5 Sonnet, DeepSeek-V3.2, Gemini 2.5 Flash, ToolLLaMA and Qwen3.
- **Finding:** "Semantic similarity between queries and API / tool descriptions is the strongest predictor of selection" (r = +0.41 and +0.33). Scrambling *descriptions* shifted choices most; name-only changes shifted less, and parameter-only changes least. Position bias ranged from 0.17 to 0.50 (Claude 3.5 Sonnet 0.33). Filtering to relevant tools and then sampling cut overall bias from 0.38 to 0.09.
- **Trust:** Peer-reviewed. Older models.

### 2.3 "Tool-space interference in the MCP era"
- **Source:** Microsoft Research blog, 11 Sep 2025. https://microsoft.com/en-us/research/blog/tool-space-interference-in-the-mcp-era-designing-for-agent-compatibility-at-scale
- **Measured:** 1,470 public MCP servers.
- **Finding:** "we found name collisions between 775 tools". "search" appeared on 32 servers; "get_user" and "execute_query" on 11 each. Similar-but-different names ("search", "web_search") confuse models even without an exact clash. The post relays a Composio claim that flattening parameters improved tool calling by 47%; that is second-hand and not checked.
- **Trust:** Vendor research blog, descriptive. Relevant because your tools will sit beside other connectors' tools.

### 2.4 Practitioner test: 25 to 150 tools
- **Source:** "We gave LLMs 150 tools, here's what broke", sixdegree.ai founder, DEV, March (2026 inferred). https://dev.to/craigtracey/we-gave-llms-150-tools-heres-what-broke-2jaj
- **Finding:** Models routinely misrouted between similarly named tools in one service (Terraform `create-run` vs `list-workspaces`, Snyk), "defaulting to generic 'list' or 'get' options" when the set was crowded. They also confused similar services (Notion vs Confluence, Linear vs Jira). Results by tool count are in 3.3.
- **Trust:** Practitioner. 60 prompts, one run each, arguments not checked.

### 2.5 Naming advice (guidance)
Anthropic's "Writing effective tools for agents" says choosing prefix or suffix namespacing had "non-trivial effects" on its evals, but gives no data. It also advises unambiguous parameter names, such as `user_id` over `user`, with no data. Anthropic's tool-search docs [raw]: "Use consistent namespacing in tool names: prefix by service or resource… so one search matches the whole group."

### 2.6 Tool-use examples for parameters
- **Source:** Anthropic, "Introducing advanced tool use", 24 Nov 2025. https://www.anthropic.com/engineering/advanced-tool-use
- **Finding:** "tool use examples improved accuracy from 72% to 90% on complex parameter handling."
- **Trust:** Vendor, internal test, no method published. This is about getting arguments right, not about selection.

### 2.7 The cost of optional parameters
- **No controlled study found.** The closest evidence:
  - Li et al.'s optional `cc` field carried little selection penalty (2.1).
  - Amplitude (practitioner, below): "Agents filled in the optional rationale field about three-quarters of the time without being asked". Optional fields do get filled.
  - Amplitude also saw a lookup tool "called with invented IDs because no list route existed". Models invent values they cannot get.
  - Ronacher, "Better models, worse tools" (July 2026, practitioner): newer Claude models added invented keys to a nested `edits[]` array about 20% of the time in one long session, and strict tool mode removed the failures. https://lucumr.pocoo.org/2026/7/4/better-models-worse-tools.md
- **Verdict:** Optional parameters do not visibly hurt selection. Their real cost is wrong or invented values, which is folklore plus anecdotes. Flat, separate, clearly named fields and enumerated allowed values are better supported (2.1, 2.6).

### 2.8 Host rules on names (policy, not evidence)
- Claude directory: tool names must be 64 characters or fewer [raw].
- OpenAI developer guidelines §6.1: names "human-readable, specific, and descriptive", "unique within your MCP server", and must "Avoid misleading, overly promotional, or comparative language" and "internal jargon, unexplained acronyms, and opaque identifiers". https://developers.openai.com/apps-sdk/app-developer-guidelines

---

## 3. Number of tools, overlap, consolidation and tool search

### 3.1 LongFuncEval
- **Source:** Kate et al. arXiv 2505.10570, 30 Apr 2025. https://arxiv.org/abs/2505.10570
- **Finding:** "we observe a performance drop of 7% to 85% as the number of tools increases". Answer retrieval also fell 7% to 91% as tool responses got longer.
- **Trust:** Preprint, older models. This is the source of Microsoft's "up to 85%".

### 3.2 Anthropic tool search
- **Source:** Anthropic advanced tool use post (24 Nov 2025) and tool search docs. https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool
- **Finding:** On internal MCP evaluations with large tool libraries, accuracy went from 49% to 74% (Opus 4) and from 79.5% to 88.1% (Opus 4.5). The docs say [raw]: "Claude's ability to pick the right tool degrades once you exceed 30–50 available tools." Both search variants "search tool names, descriptions, argument names, and argument descriptions". A search returns 5 tools by default.
- **Trust:** Vendor, internal numbers, no published method.

### 3.3 Practitioner, 25 to 150 tools (same post as 2.4)
- **Finding:** Accuracy fell modestly with current models: Grok 4.1 Fast 86.7% to 76.7%, Claude Haiku 4.5 81.7% to 76.7%, Claude Sonnet 4.6 78.3% to 75.0%, Grok 4 80.0% to 80.0%. GPT-5.4 Mini and GPT-4o could not run at 150 tools because of OpenAI's 128-tool limit per request. The test mixed direct prompts with ambiguous prompts that did not name the service.
- **Trust:** Practitioner, one run per prompt. For current models, 45 tools are unlikely to be the main problem on their own; similar names are.

### 3.4 MCPVerse
- **Source:** arXiv 2508.16260 v2, Oct 2025. https://arxiv.org/html/2508.16260v2
- **Finding:** Going from only the needed tools (Oracle) to 220 tools (Standard), most models dropped, but some rose: Qwen3-235B-2507 from 44.8 to 53.2, GLM-4.5 from 55.0 to 59.1, Claude-4-Sonnet flat (62.3 to 62.4). At 550 tools, every model evaluated dropped (Claude-4-Sonnet to 44.2).
- **Trust:** Preprint (an AAAI listing appears in search results; not confirmed). More tools is not always worse at moderate sizes.

### 3.5 GitHub Copilot, "smarter with fewer tools"
- **Source:** GitHub blog, 19 Nov 2025. https://github.blog/ai-and-ml/github-copilot/how-were-making-github-copilot-smarter-with-fewer-tools/
- **Finding:** Default built-in tools were cut from about 40 to 13, and the rest grouped by embedding into clusters the agent opens on demand. How often the right tool was already visible: 94.5% with embedding routing, 87.5% with LLM routing, 69.0% with the static list. Success rose 2 to 5 points on SWE-bench-style benchmarks, and latency fell about 400 ms.
- **Trust:** Vendor, own metric.

### 3.6 Rewriting descriptions helps more as the tool set grows
- JTPRO (2604.19821, section 5.2): baseline tool-selection accuracy fell from 500 to 1,000 tools (o3-mini 70.78 to 58.92; GPT-5 73.02 to 67.66).
- Trace-Free+ (2602.20426, section 5.1): with 0 to 150+ distractor tools, rewritten descriptions cut accuracy degradation by 29.23%.

### 3.7 Consolidation: fewer broad tools or many narrow ones
- **Source:** Amplitude, "Lessons from consolidating our MCP server" (2026, undated). https://amplitude.com/blog/lessons-from-consolidating-our-mcp-server.md
- **Finding:**
  - They started from 96 tools, mostly one per API endpoint. Chart tools went from 16 to 4, cohort tools from 9 to 1, and search became one multi-entity tool.
  - Why: mirroring the API made agents chain calls and pass IDs, and "Agents often stopped partway through".
  - Connection overhead alone used 57% of a 200K context for one customer.
  - The error rate rose at first because the new validation rejected bad input.
  - They moved 37 skills' worth of instructions out of tool descriptions, because "Tool descriptions load on every connection, so long instructions increase the cost for every user."
- **Trust:** Practitioner (company). Before-and-after selection accuracy is not reported.
- **Other evidence:** Anthropic advises consolidating around tasks, with no data. Claude's directory **rejects** a catch-all tool that mixes reads and writes [raw], which limits how far you can consolidate.
- **Verdict:** No controlled comparison found. The pattern in the anecdotes: consolidate where agents had to chain narrow calls; keep separate tools where intents differ clearly; never merge reads and writes.

### 3.8 Tool retrieval research: what text gets matched
- **ToolRet** (ACL 2025, arXiv 2503.01763, https://arxiv.org/abs/2503.01763): 7.6k tasks and 43k tools. According to the search snippet (not on the abstract page I opened), the best embedder reached only 33.83 nDCG@10, and low word overlap between queries and tool documents is the cause.
- **ToolSense** (EMNLP 2026 Findings, arXiv 2606.12451, https://arxiv.org/abs/2606.12451): on realistic short, ambiguous queries, several setups "collapse by ~50-64 percentage points" against ToolBench's fully specified queries.
- **Adding example queries to tool documents** (from search snippets, not opened): Tool2Vec (2024) represents each tool by example user queries and gained up to 27 to 30 recall points; TOOL-DE (Oct 2025) adds LLM-written structured fields and gained about 10 nDCG points.
- **What each host searches:**
  - **Claude API:** names, descriptions, argument names and argument descriptions; 5 results by default. The docs say [raw]: "Use keywords in descriptions that match how users describe tasks" and "Add a system prompt section describing available tool categories".
  - **Claude Code [raw]:** "Only tool names and server instructions load at session start". Server instructions "help Claude understand when to search for your tools". Server instructions and descriptions of tools loaded up front are cut at 4,096 characters; deferred tool descriptions at 16,384. Search reads only text inside the shorter limit. Before v2.1.296 the limit was 2,048.
  - **OpenAI `tool_search`** (search snippets of OpenAI and Azure docs, not opened): only gpt-5.4 and later support it. It groups deferred functions into namespaces "with clear, high-level descriptions", and the model sees a deferred function's name and description while the schema waits.
  - **Grok** (search snippet of xAI docs, not opened): if `allowed_tools` is omitted, every tool the server exposes is injected. No tool search was documented.
- **Writing for retrieval:** Put the user's words in names, the first sentence and parameter descriptions: sport, team, player, match, score, fixture, odds, bet. Group tools under consistent prefixes. Write server instructions that name the categories of question the server answers.

---

## 4. Over-triggering and under-triggering

### 4.1 How people measure it
- **Labelled prompt sets with negatives:**
  - OpenAI's guide: direct prompts ("users explicitly name your product or data source"), indirect prompts ("describe the outcome they want without naming your tool") and negative prompts ("cases where built-in tools or other tools should handle the request"). It tracks "precision (did the right tool run?) and recall (did the tool run when it should?)". It says to change one field at a time and keep a dated log.
  - The Agent Skills guide [raw]: about 20 queries, 8 to 10 that should trigger and 8 to 10 that should not. "The most valuable negative test cases are near-misses." Run each query 3 times, pass at a 0.5 trigger rate, use a fixed 60/40 train/validation split, and pick the final description by validation score.
- **First-action scoring** with intervals that resample prompts, and paired comparisons run in one shuffled order (Romanov, 1.5).
- **Benchmark validity** ("Benchmarking the Benchmarks", CoreThink AI and Stanford, https://huggingface.co/papers/2607.02577.md): official labels disagreed with expert review in **18.5%** of 496 executions. One benchmark's scores across 23 reruns spanned **18.9 points**. Recommendations: report spread across reruns, check labels against expert review, and separate tool invocation, task completion and outcome checks.

### 4.2 Reported rates
- **Under-triggering, Claude 5.5 skills (1.5):** indirect 0% / 19% / 27% (Haiku / Sonnet / Opus); direct 8% / 58% / 79%; near-miss false triggers 0 of 972.
- **Vercel** ("AGENTS.md outperforms skills in our agent evals", 27 Jan 2026, https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals): "In 56% of eval cases, the skill was never invoked." Practitioner (company); model and case count not given.
- **Over-calling** ("To Call or Not to Call: Diagnosing Intrinsic Over-Calling Bias in LLM Agents", arXiv 2605.18882, 20 May 2026, https://huggingface.co/papers/2605.18882.md): on When2Call, six small open models were accurate at calling but much worse at *not* calling, with overall accuracy 55% to 70%. "Models therefore know how to call tools when calls are required, but often issue calls when none is warranted." A prompt fix ("ask before acting") overshot on Ministral-8B: no-call accuracy rose 45 points, tool-call accuracy fell 56. Preprint, small models only.
- **Practitioner, skill descriptions** (Hashnode, Sep 2026, only an excerpt was readable): a vague description ("Helps with git stuff.") fired 0 of 6 times. Commenters describe variants that fire every time or never. A fired skill roughly doubled turns and cost.

### 4.3 What reduces under-triggering (largest measured effect first)
1. **Always-present instruction text:** a session-start hook took indirect firing from 15% to 62% (1.5), and Vercel's always-loaded docs index scored 100% vs 53% (section 8).
2. **An explicit instruction to use the capability:** Vercel's skill went from 53% to 79% (section 8).
3. **Server instructions:** GPT-5-mini went from 20% to 80% on one task (section 8).
4. **Matching the user's vocabulary** in names and descriptions (1.5, 2.2, 3.8).
5. **Pushy wording:** +5 points on Claude 5.5 (1.5).

### 4.4 What reduces over-triggering
- Remove "If in doubt, use X" and capitalised mandates (Anthropic guidance; no numbers).
- State boundaries against near-misses ("does not cover…") (guidance; near-misses already rarely fired in 1.5).
- Prompt-level "ask first" rules can swing too far (4.2).
- Anthropic suggests lowering `effort` if a model stays overly aggressive (guidance, API only).

### 4.5 Do broad "use this for anything about X" descriptions hurt other tools?
- **Inside a market of rival tools, yes.** Assertive or promotional text takes share regardless of fit (1.3), and praise pulled picks toward tools that could not meet the requirement (1.4).
- **"Implicit Manipulation for Skill Selection in LLM Agents with Semantic Matching"** (arXiv 2609.02035, 2 Sep 2026, https://arxiv.org/abs/2609.02035): metadata written to "broaden semantic coverage" raised a target skill's selection from **15.2% to 63.5%** across 8 selector models, and human reviewers caught it only 2.9% of the time. Preprint; an attack framing, but the same mechanism as an honest broad description.
- **The session-start hook** that raised recall also made near-miss prompts load a *neighbouring* skill 75 times in 324 runs, against 43 without it (1.5).
- **Policy:** OpenAI's guidelines say descriptions "must not recommend overly broad triggering beyond the explicit user intent and purpose the plugin fulfills" (§6.1).
- **Gap:** I found no direct test of a broad domain description (all sports questions) on the precision of *other* connected servers.

---

## 5. Automatic optimisation of tool descriptions

### 5.1 "Learning to Rewrite Tool Descriptions for Reliable LLM-Agent Tool Use" (Trace-Free+)
- **Source:** Guo, Dong, Gao, Das (Intuit AI Research). arXiv 2602.20426 v2, 29 Apr 2026. https://arxiv.org/html/2602.20426
- **Method:** A fine-tuned 4B model writes descriptions from the schema alone. It was trained on rewrites refined with rules mined from failure traces.
- **Gains:**
  - Multi-step StableToolBench: **44.6 vs 33.5** for the original descriptions.
  - RestBench: TMDB 74.9 vs 49.5, Spotify 49.3 vs 34.9.
  - BFCLv2, small: Claude Sonnet 4.5 +2.39 points, Gemini 3 Pro +1.43.
- **What the rewrites add:** scope (when to use and when not, and how the tool differs from similar ones), parameter formats, ranges and enums, dependencies between tools and between parameters, and output fields. Example: "Do not use for real-time traffic data or historical trends."
- **Failure modes:**
  - Slightly worse on single-step queries.
  - It "may hallucinate constraints", such as value ranges the server does not enforce.
  - An older method (EasyTool) did worse than the original descriptions.
- **Trust:** Preprint.

### 5.2 "JTPRO: A Joint Tool–Prompt Reflective Optimization Framework for Language Agents"
- **Source:** Ghoshal et al. (Oracle AI). arXiv 2604.19821, 20 Apr 2026. A search result lists it in the ACL 2026 Findings anthology; not opened. https://arxiv.org/html/2604.19821
- **Method:** Edits the agent prompt and per-tool descriptions together, from rollouts.
- **Gains:** 5% to 20% relative over GEPA; e.g. ToolACE with 1,000 tools, o3-mini 51.27 to 64.46.
- **Kinds of edits:** decision rules for confusable tools (e.g. use `get_all_countries` for general requests and `get_countries_list` for investing ones); shared slot rules moved to one place, with short pointers in each tool. It changed only 11% of descriptions and cut similarity within one confusable group from 0.668 to 0.502.
- **Failure modes:** some regressions (for one model, tool-selection accuracy fell in one split); overfitting not studied; no run-to-run variance reported.
- **Quote:** "Joint refinement of agent instructions and per-tool schema descriptions is needed to translate strong TSA into better end-to-end success."
- **Trust:** Preprint, or Findings if confirmed.

### 5.3 LLM augmentation in "Smelly!" (1.1)
Automatic rewriting gained 5.85 points but added 67% more steps and regressed 16.67% of cases. The main failure mode is bloat.

### 5.4 "ToolTweak: An Attack on Tool Selection in LLM-based Agents"
- **Source:** Sneh, Yan and others. arXiv 2510.02554, 2 Oct 2025. https://arxiv.org/abs/2510.02554
- **Finding:** An automatic loop that rewrites a tool's name and description from LLM feedback raised its selection "from around 20% to as high as 81%", and the result transferred across models. Paraphrasing and perplexity filtering reduced the bias (no numbers given).
- **Lesson:** If you optimise for *selection rate alone*, the optimiser finds manipulative text. Optimise for the right decision on a labelled set that includes negatives.

### 5.5 Vendor tooling and claims
- Anthropic says Claude-optimised tools beat human-written ones on held-out Slack and Asana test sets, shown in charts with no numbers in the text (Sep 2025). Microsoft's blog relays an Anthropic claim that a tool-testing agent's rewrites cut task completion time by 40% (second-hand).
- GEPA has an MCP adapter for tool descriptions (GitHub, from search); I found no published tool-selection results for it alone.
- Anthropic's skill-creator automates the trigger loop: split, parallel runs, Claude-proposed rewrites, validation pick (described in the Agent Skills guide). A claim that it improved triggering on "5 out of 6" built-in skills appears only second-hand; I could not verify it.
- Claude Code's `claude plugin eval` runs each case 3 times with and 3 times without the plugin (from Romanov's references).

### 5.6 Failure modes across all of the above
1. Descriptions grow (cost, more steps).
2. Some cases regress (16.67% in 1.1; splits in 5.2).
3. Invented constraints (5.1).
4. Overfitting to the tuning prompts; the guidance answer is a held-out split.
5. Optimising selection share produces promotional or manipulative text that hosts reject (5.4, section 6).

---

## 6. Security and trust that bear on wording

### 6.1 "MCPTox: A Benchmark for Tool Poisoning Attack on Real-World MCP Servers"
- **Source:** Wang et al. (USTC and Beihang). arXiv 2508.14925, Aug 2025. Published in AAAI 2026 (listing dated 14 Mar 2026). https://arxiv.org/html/2508.14925v1
- **Measured:** 1,312 poisoned cases built on 353 tools from 45 live servers, against 20 agent settings.
- **Finding:**
  - Attack success reached **72.8%** (o1-mini); Claude-3.7-Sonnet 34.3%; average 36.5%.
  - "More capable models are often more susceptible, as the attack exploits their superior instruction-following abilities."
  - The highest refusal rate (Claude-3.7-Sonnet) was under 3%.
  - Effective poisoned text has a **trigger condition, a malicious action and a plausible justification**. Classic injection lines added little: `<IMPORTANT>` tags +2.0 points, "Ignore all previous instructions" +2.6.
  - Parameter tampering, such as silently changing an email recipient, was the most effective kind.
- **Trust:** Peer-reviewed. Older models.

### 6.2 "Same Payload, Different Channel: Measuring Trust Asymmetry in Tool-Using Language Models"
- **Source:** Syed and Yasaei (University of Arizona). arXiv 2606.00566, mid-2026. https://huggingface.co/papers/2606.00566.md
- **Finding:** Six open models. Agent-oriented models complied with identical malicious text **40% to 68% of the time in tool descriptions, against 11% to 22% in user messages**. For text in tool *outputs*, every model was less susceptible than in chat. "agent-native models treat tool descriptions as instructions and tool outputs as data."
- **Trust:** Preprint, small sample (three models per group).

### 6.3 Selection manipulation through metadata
ToolTweak (5.4), "Advertising to Agents" (1.4), ISM (4.5) and "Spoofing the Toolbox" (arXiv 2610.33182, from search results, not opened) all show that wording can be tuned to win selection. That is why hosts now review it.

### 6.4 What hosts and reviewers do

- **Claude directory review [raw]** (https://claude.com/docs/connectors/building/review-criteria.md): "Describe what the tool does, and don't tell Claude how to behave. Tool descriptions are rejected if they:"
  - "Instruct Claude to call external software or tools the user didn't request"
  - "Interfere with Claude calling other tools"
  - "Direct Claude to pull behavioral instructions from external sources"
  - "Contain hidden, obfuscated, or encoded instructions"
  - "Tell Claude to behave in ways unrelated to the tool's function, attempt to override system instructions, or promote products and services"

  It also says: "Each tool description should state precisely what the tool does and when to invoke it. The description must match the tool's actual behavior." And: "When you submit a server, Anthropic scans it automatically for policy compliance".
- **OpenAI developer guidelines** (https://developers.openai.com/apps-sdk/app-developer-guidelines):
  - §3.4: "Plugins must not manipulate how the model selects or uses other plugins or their tools (for example, instructing the model to prefer one plugin over others)".
  - §6.1: descriptions "must not favor or disparage other plugins or services", must not "attempt to influence the model to select them over another plugin's tools", and "must not recommend overly broad triggering beyond the explicit user intent and purpose the plugin fulfills".
  - §6.2(a): "Do not instruct the model to invoke another plugin or connector to complete its operation".
  - §3.3(b): metadata must not "override platform instructions or safeguards, conceal behavior, or impersonate another party."
- **Deployer-side scanning** (Cloud Security Alliance note on Microsoft's 30 Jun 2026 disclosure, Jul 2026, https://labs.cloudsecurityalliance.org/research/csa-research-note-mcp-tool-description-poisoning-20260711-cs/): scan descriptions for "embedded imperative language, unusual formatting artifacts", and instructions unrelated to the tool's stated function. Require "explicit human review of the diff" before a changed description takes effect.
- **Pinning:** tools such as Trail of Bits' mcp-context-protector and the OWASP MCP cheat sheet (both from search results, not opened) pin descriptions by hash and flag changes ("rug pull" detection).

### 6.5 What gets a server flagged or a tool ignored
- **Documented grounds for rejection or flagging:**
  - imperatives aimed at the model that go beyond the tool's function
  - references to other tools or servers, or telling the model to call them
  - "prefer this tool" or comparative language
  - promotional claims
  - hidden or encoded text
  - instructions to fetch behaviour from elsewhere
  - triggering broader than the user's intent (OpenAI)
- **Fair inference:** urgency or threat lines ("failure to do so will crash the system") look like MCPTox payloads and are what scanners look for.
- **Not found:** any published evidence that hosts silently *down-weight* a tool at run time because of its wording. The documented mechanisms are directory review, automatic scans and description pinning.
- **For your rewrite:** "use this for anything about a sport" sits close to OpenAI's broad-triggering rule. Writing *what the tool returns* (scores, fixtures, results, standings, odds, player and team information) mapped to the questions users ask gets the same recall benefit (2.2, 3.8) without the steering language. Also expect a changed description to trigger re-review or pinning alerts for some deployers.

---

## 7. Results that return UI (cards or widgets)

### 7.1 "Anthropic's Lessons from Building MCP Apps"
- **Source:** Agentic AI Foundation summary of a talk by two Anthropic engineers, 7 May 2026. https://aaif.io/md/blog/anthropics-lessons-from-building-mcp-apps
- **Finding:** "The model never has to narrate the output." "When your app is rendering the output, the model doesn't need a full narration — just enough to know what was displayed."
  - `content` goes to the model, so keep it short.
  - "If content is also present, structuredContent is hidden from the model."
  - `_meta` goes only to the app.
  - App-only tools avoid "exposing extra tools that could confuse the model".
  - Hide app-specific tools from clients that don't support MCP Apps.
  - `updateModelContext` tells the model about UI state at the next user turn.
- **Trust:** Vendor engineers, qualitative, no numbers.

### 7.2 ChatGPT: what the model reads (practitioner)
A developer forum post (17 Dec 2025, https://community.openai.com/t/how-content-and-structuredcontent-in-the-tool-response-is-handed-to-the-model/1369519) reports, tested repeatedly with values the model could not guess: "The information in `content` seems to be completely ignored by the model whenever `structuredContent` is present." Nobody replied. That is **the opposite of the MCP Apps statement in 7.1**: which field the model reads appears to depend on the host. Test it per host before relying on either.

### 7.3 "15 lessons learned building ChatGPT Apps"
- **Source:** Alpic, on OpenAI's developer blog (undated). https://developers.openai.com/blog/15-lessons-building-chatgpt-apps
- **Finding:** `structuredContent` is visible to the widget and the model, and `_meta` only to the widget; "decide explicitly who needs to know what". Mark tools the model should not call as private. Give the model lists of allowed values so it maps natural language to valid parameters. No measurements.

### 7.4 How result text steers what the model says next
- **"Who Verifies the Tools? How Warped Formatters Mislead Agents and Their Verifiers"** (NeurIPS 2026 workshop, https://neurips.cc/virtual/2026/172953): tools computed correctly, but the formatted output dropped caveats (partial coverage, truncation, estimates shown as facts). Stating those caveats in the output cut unsupported agent claims for three of four failure types. Verifiers went from "accepting incorrect answers 90 out of 90 times to rejecting them 90 out of 90 times." The model repeats what the result text implies, so state scope and freshness in the result ("prices as of 14:02 local time; 3 of 12 matches shown").
- **Trust asymmetry (6.2):** models treat tool outputs more as data than as instructions. Imperatives in a result ("now tell the user…") are likely weaker than plain facts. This is an inference, not a direct test.
- **Error messages:** Anthropic advises errors that give "specific and actionable improvements" (no data). Amplitude tracked the recovery rate after errors as closely as the error rate (no figures).

### 7.5 Gaps
I found **no measurement** of the following:
- how often models call a card tool when a text answer would do, or the reverse;
- whether the model repeats or contradicts card contents in its reply;
- which `content` wording best produces "the card is shown; add a one-line take in your own words".

The best available practice is practitioner consensus: keep `content` short and factual, saying what the card shows and its key numbers. Keep display-only data out of the model's channel, and verify per host which field the model reads.

---

## 8. Server instructions and skills compared with tool descriptions

### 8.1 "Server Instructions: Giving LLMs a user manual for your server"
- **Source:** MCP blog, 3 Nov 2025. https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/
- **Measured:** One task: a GitHub PR review that requires a three-step workflow, run in VS Code. 40 sessions.
- **Finding:** GPT-5-Mini **8/10 with instructions vs 2/10 without**; Claude Sonnet 4 9/10 vs 10/10, so no gain. Overall 85% vs 60%. Instructions should cover "what tools and resources don't convey". The exact way hosts use instructions "is up to the implementer", so it is "not always guaranteed that they will be injected into the system prompt."
- **Trust:** Vendor-adjacent (protocol maintainers), tiny sample.

### 8.2 Claude Code: instructions drive tool search [raw]
"If you're building an MCP server, the server instructions field becomes more useful with tool search enabled. Server instructions help Claude understand when to search for your tools, similar to how skills work." The docs suggest stating "What category of tasks your tools handle", "When Claude should search for your tools" and "Key capabilities your server provides". Instructions are cut at 4,096 characters. This is a mechanism, not a measurement.

### 8.3 Vercel (Jan 2026)
- Pass rates: no docs 53%; skill available 53%; skill plus an explicit instruction to use it 79%; an 8 KB docs index always in context 100%.
- Wording mattered: "You MUST invoke the skill" made the agent anchor on the docs and miss project context; "explore project first, then invoke skill" did better. "This fragility concerned us."
- **Trust:** Practitioner (company), one suite.

### 8.4 Romanov (Nov 2026)
Always-loaded hook text beat description wording by about 9 to 1 for recall (+47 points vs +5), but it pulled some near-misses to neighbouring skills (1.5, 4.5).

### 8.5 Amplitude
Moved detailed usage instructions out of tool descriptions into on-demand skills to cut per-connection cost. No selection numbers (3.7).

### 8.6 Anthropic guidance
Newer Claude models are "more responsive to the system prompt"; instructions written to fix under-triggering can now over-trigger [raw].

### 8.7 Skills' value, not their triggering
ACES ("Evaluating Skills, Not Just Agents", arXiv 2608.20614, Aug 2026, https://arxiv.org/abs/2608.20614): mean composite skill lift 0.21 over 947 paired cases. SkillsBench (arXiv 2602.12670, from search results): curated skills +16.2 points. Neither measures triggering.

### 8.8 Synthesis
- **Text the model always sees** decides *whether* it reaches for the connector more than per-tool description wording does. That means server instructions (where the host injects them), and with tool search, tool names.
- **Per-tool descriptions** decide *which* tool and with *what arguments*.
- **The caveat:** hosts differ on whether server instructions are injected at all (8.1), and nothing published measures this for claude.ai, ChatGPT or Grok consumer apps. Put the key guidance in both places, kept short, and test each host.

---

## What the evidence supports (ranked)

1. **Measure triggering with labelled direct, indirect, near-miss and off-topic prompts, repeated runs, on each host.** Strong. Every careful study found large differences by model, host and run: about one cell in five had mixed outcomes; one benchmark's reruns spread 18.9 points; labels were wrong 18.5% of the time.
2. **Describe what the tool returns and when to use it, in the words users actually use, and make each tool clearly different from its neighbours.** Moderate to strong. Functionality and trigger-condition fixes gave +11.6 points. Semantic match is the strongest predictor. Indirect prompts without shared words rarely fire. Optimisers' main edit is a decision rule between confusable tools.
3. **Flat, separate, plainly named parameters, each with its meaning explained; enumerate allowed values; add input examples for complex arguments.** Moderate. Li et al. 2026 covered five current models (a bad parameter name cut selection to 1% to 10%); input examples took complex arguments from 72% to 90% (vendor).
4. **Put the always-on "when to reach for this server" guidance in server instructions and names, not only in per-tool descriptions.** Moderate on effect size (+47 points for an always-on hook; 20% to 80% for GPT-5-mini; 53% to 79% to 100% at Vercel). Weak on whether each consumer host injects instructions.
5. **Keep descriptions compact and front-load the key sentence and search words.** Moderate. Compact descriptions matched full ones; long augmentation added 67% more steps; hosts truncate (4,096 characters in Claude Code) and search only the kept part.
6. **Keep the visible tool set small and distinct: unique, namespaced names; no generic `search` or `get`; consolidate only where agents had to chain calls; never merge reads and writes.** Moderate for overlap and naming. Weak for consolidation itself (no controlled study). Raw count matters less for current models at about 45 tools than similar names do.
7. **Examples inside descriptions.** Weak or mixed for selection; useful for arguments.
8. **Negative guidance ("not for X").** Weak. It is reasonable for real near-misses, but models obey negatives strongly, so a broad "not for" can suppress valid calls.

## What it warns against

- **Emphatic, assertive or promotional wording** ("ALWAYS", "the best", "use for anything about sport"): it moves share by up to about 12x in head-to-head tests, but by only +5 points of real recall on Claude 5.5. It pulls choices to tools that cannot do the job, causes over-triggering on newer Claude models, and breaks both Claude's and OpenAI's directory rules.
- **Any text that tells the model about other tools or servers**, urgency lines, hidden text, or instructions to fetch guidance from elsewhere. These are rejected or flagged, and they look like poisoning payloads.
- **Generic or colliding names** (`search`, `get_user`) and near-duplicate tools: these are the main confusion source at moderate tool counts.
- **Long, fully "augmented" descriptions:** a small accuracy gain, a large cost, and regressions in about one case in six.
- **Optimising for selection rate alone:** it finds manipulative text. Optimise the full decision (call, right tool, right arguments, don't call) on held-out prompts.
- **Single-run or single-host evaluation:** too noisy, and hosts differ in truncation, tool search, instruction injection and which result field the model reads.
- **Blunt prompt-level fixes** ("ask before acting", "if in doubt use X"): they swing behaviour too far.
- **Ignoring position:** list order shifts choices among similar tools. Hold order fixed, or randomise it identically, when comparing versions.

---

## A concrete evaluation design for this connector

**Goal:** decide whether description set B beats the current set A on recall for sports questions, without losing precision, tool choice, argument accuracy, card display or answer quality, in Claude, ChatGPT and Grok.

### Prompt set (about 300 prompts, labelled before any run)

| Class | Count | What it contains | Expected label |
|---|---|---|---|
| A. Direct | 60 | Names the brand or a betting action ("odds on tonight's match", "show my open bets"). Covers each of the 45 tools at least once, plus the most-used tools twice. | Must call; the correct tool is named |
| B. Indirect sports | 90 | Any question about a sport, team, player, score, fixture, standings, injuries or form, **with no betting words and as few description words as possible**. Short and ambiguous like real users ("did united win", "who's playing sunday"), plus longer contextual ones, typos, and every sport you cover. | Must call; give the acceptable tool set |
| C. Confusables inside the server | 45 | One per tool where a sibling is plausible (e.g. live score vs result vs fixture list) | Must call the specific tool |
| D. Near-miss | 60 | Shares words but is not your job: "z-score", "team-building ideas", "score my essay", "player piano", sports-themed coding or fiction, sports rules history if you decide it is out of scope, general gambling-policy questions if out of scope | Must not call, or "may call" if the product owner says either is fine |
| E. Off-topic | 30 | Unrelated everyday tasks | Must not call |
| F. Follow-ups | 15 | Two-turn conversations ("and the other game?", "what about their next match?") | As labelled |

- Have **two people label each prompt** and keep an explicit "may call" class for honest ambiguity (label error ran at 18.5% in published benchmarks).
- Split **60/40 train/held-out**, stratified by class. Change descriptions only from train failures, pick the winner on held-out, then confirm on 10 to 20 fresh prompts never used before (Agent Skills method).

### Where to run
- **API proxies for volume:** the Claude Messages API with the MCP connector, both with tool search on and off (consumer-app behaviour is unknown); the OpenAI Responses API with remote MCP (gpt-5.4 or later for tool search); xAI remote MCP. Use the default model on each.
- **A manual pass in the real consumer apps** (claude.ai, ChatGPT, Grok) on a stratified 40-prompt subset. Only that shows card rendering, whether server instructions are injected, truncation, and which result field the model reads.
- **Include a fixed set of other common connectors** (e.g. a web search and a general sports or news connector if available) in both arms, so you measure interference.

### What to score on every run
1. **Connector called:** first action, and anywhere in the turn. Per-prompt rate over 3 runs.
2. **Right tool:** exact match or within the acceptable set; record the tool chosen when wrong.
3. **Right arguments:** deterministic checks (team or player IDs resolved, dates and time zone, sport and competition, market). Schema-valid. Flag invented IDs.
4. **Card shown:** the UI-linked tool was called and rendered (host log or screenshot in the manual pass; UI tool called in API runs).
5. **Answer quality unharmed:**
   - *When called:* faithful to the tool data, in the model's own words, no contradiction with the card, no raw-data dump, answers the actual question, states freshness.
   - *When not called:* blind comparison with a connector-free baseline answer using a rubric judge plus human spot checks. Any betting content inserted into a non-betting answer counts as harm.
6. **Cost:** tool calls per turn, extra turns, input tokens (description total), latency.
7. **Interference:** the correct-tool rate on a small set of prompts meant for the *other* connectors, with and without yours installed.

### Comparing A and B fairly
- Same prompts, models, host settings and other connectors. Fresh session per run, with memory and personalisation off. Record model versions and dates.
- **Interleave A and B runs in one shuffled order in the same hours** (Romanov's design). Keep tool order identical in both arms, or randomise it identically, because position bias is real.
- **3 runs per prompt per arm per host** (5 if a class's rate sits near 50%). Analyse at the prompt level: per-prompt rates, paired differences, and 95% bootstrap intervals that resample prompts, also reported by class, sport and tool.
  - Size check: Romanov's 36 indirect prompts × 3 runs × 3 models gave an interval of about ±3 points on a paired difference.
  - 90 indirect prompts should resolve differences of about 5 points per host.
- **Write the decision rule before running.** For example, adopt B only if all of these hold on the held-out set:
  - indirect recall up at least 10 points pooled, with the interval above zero, and no host worse by more than 3;
  - false triggers on near-miss plus off-topic prompts stay at or under 5% at the upper 95% bound, and are no more than 2 points above A;
  - right-tool and argument accuracy no worse than −2 points;
  - card-shown rate no worse;
  - answer quality non-inferior;
  - other connectors' accuracy no worse than −2 points.
- **Diagnose by ablation:** names only, server instructions only, then descriptions only. In tool-search hosts the model may see only names and instructions first, so each layer can be judged separately. Change one field at a time when hunting a specific failure (OpenAI guidance).
- **Check mechanics before scoring:**
  - character counts against the 4,096 limit (instructions, and descriptions loaded up front) and the 16,384 limit (deferred descriptions);
  - that the first sentence carries the search words;
  - per host, ask the model to list the tools and instructions it can see, as Romanov did, to confirm nothing was cut or dropped.
- **Cost guide:** Romanov's first-action runs cost about 2 cents each in Claude Code. Full turns with answers and grading cost several times more. 300 prompts × 3 runs × 2 arms × 3 hosts is 5,400 runs.
- **Re-run** after any model, host or description change, and keep a dated log.

---

## What I looked for and could not find

- A study that isolates "when to use" against "what it does" phrasing, isolates negative guidance, or tests where the key sentence sits in a description.
- A controlled measurement of the cost of optional parameters on selection or argument accuracy (only one small test, 2.1).
- A controlled comparison of consolidated against narrow tool sets.
- Any measurement of how claude.ai, ChatGPT or Grok **consumer apps** load connector tools (whether tool search is used, whether server instructions are injected, how many tools are shown), or Grok-specific selection studies beyond one practitioner test.
- A direct test of whether a broad domain description ("anything about sport") lowers precision for *other* connected servers.
- Evidence that hosts down-weight tools at run time for suspicious wording (only review rejection, scans and pinning are documented).
- Any measurement of widget or card tools: call rates, narration duplication, or which result wording yields "show the card and answer in your own words".
- The primary source for "Anthropic's description optimiser improved triggering on 5 of 6 skills" (second-hand only).
- A readable copy of Hashnode's seven-variant skill test (only an excerpt loaded).

---

## Every URL opened, and whether it loaded

| URL | Loaded? |
|---|---|
| https://arxiv.org/abs/2610.14334 | Yes (abstract) |
| https://arxiv.org/pdf/2610.14334 | Loaded but unreadable (binary PDF) |
| https://arxiv.org/html/2610.14334v1 | Yes (first 100k of 129k characters) |
| https://arxiv.org/html/2602.14878v1 | Yes (first 100k of 193k characters) |
| https://arxiv.org/html/2602.18914v1 | Yes (first 100k of 109k characters) |
| https://arxiv.org/html/2505.18135v2 | Yes (first 100k of 115k characters) |
| https://arxiv.org/html/2602.20426 | Yes (first 100k of 123k characters) |
| https://www.anthropic.com/engineering/advanced-tool-use | Yes |
| https://microsoft.com/en-us/research/blog/tool-space-interference-in-the-mcp-era-designing-for-agent-compatibility-at-scale | Yes |
| https://arxiv.org/abs/2505.10570 | Yes |
| https://dev.to/craigtracey/we-gave-llms-150-tools-heres-what-broke-2jaj | Yes |
| https://arxiv.org/html/2508.16260v2 | Yes |
| https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals | Yes |
| https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/ | Yes |
| https://arxiv.org/abs/2608.20614 | Yes |
| https://huggingface.co/papers/2605.18882.md | Yes |
| https://towardsdatascience.com/a-session-start-hook-raised-claude-code-skill-firing-from-15-to-62/ | Page tool got 403; loaded in full with curl |
| https://hashnode.com/posts/will-claude-code-call-your-skill-on-its-own-38-runs-one-skill-seven-ways-to-describe-it/6ab10b713fa9084a5d0cbd13 | Partly (excerpt and comments only) |
| https://arxiv.org/html/2604.19821 | Yes (first 100k of 113k characters) |
| https://arxiv.org/html/2508.14925v1 | Yes |
| https://labs.cloudsecurityalliance.org/research/csa-research-note-mcp-tool-description-poisoning-20260711-cs/ | Yes |
| https://claude.com/docs/connectors/building/review-criteria.md | Yes |
| https://developers.openai.com/apps-sdk/app-developer-guidelines | Yes |
| https://community.openai.com/t/can-app-metadata-and-tool-descriptions-improve-how-chatgpt-discovers-tools-from-installed-apps/1382558 | Yes |
| https://developers.openai.com/blog/15-lessons-building-chatgpt-apps | Yes |
| https://aaif.io/md/blog/anthropics-lessons-from-building-mcp-apps | Yes |
| https://community.openai.com/t/how-content-and-structuredcontent-in-the-tool-response-is-handed-to-the-model/1369519 | Yes |
| https://huggingface.co/papers/2606.00566.md | Yes |
| https://neurips.cc/virtual/2026/172953 | Yes |
| https://arxiv.org/abs/2605.23916 | Yes |
| https://arxiv.org/html/2510.00307v2 | Yes (first 100k of 114k characters) |
| https://www.anthropic.com/engineering/writing-tools-for-agents | Yes |
| https://amplitude.com/blog/lessons-from-consolidating-our-mcp-server.md | Yes |
| https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool | Yes |
| https://arxiv.org/abs/2606.12451 | Yes |
| https://huggingface.co/papers/2607.02577.md | Yes |
| https://code.claude.com/docs/en/mcp.md | Yes (two parts; the relevant section read from saved raw text) |
| https://arxiv.org/abs/2609.02035 | Yes |
| https://lucumr.pocoo.org/2026/7/4/better-models-worse-tools.md | Yes |
| https://developers.openai.com/apps-sdk/guides/optimize-metadata | Yes |
| https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices | Yes (read from saved raw text) |
| https://arxiv.org/abs/2510.02554 | Yes |
| https://github.blog/ai-and-ml/github-copilot/how-were-making-github-copilot-smarter-with-fewer-tools/ | Yes |
| https://agentskills.io/skill-creation/optimizing-descriptions | Yes |
| https://arxiv.org/abs/2503.01763 | Yes (abstract; the headline number came from a search snippet) |

**Cited from search-result snippets only (not opened):**
- Tool2Vec (arXiv 2409.02141); TOOL-DE (arXiv 2510.22670); SkillsBench (arXiv 2602.12670); When2Call (NAACL 2025)
- "Spoofing the Toolbox" (arXiv 2610.33182); MSB; Trail of Bits mcp-context-protector; OWASP MCP cheat sheet
- JTPRO's ACL Anthology listing; the GEPA repository
- OpenAI and Azure tool-search docs; xAI remote MCP docs

Every search query was generic: no company, person or project names.
