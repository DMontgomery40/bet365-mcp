# Sportsbook operators and AI connectors; agent wallets and trade approvals

Research for the bet365 MCP server. Current as of **2026-11-20**. Every page cited was fetched on 2026-11-20 unless another date is given; publication dates are given where the page shows one. Anything I inferred rather than read is marked **INFERRED**. Anything I could not check is marked **NOT VERIFIED**. This document gives facts, options and trade-offs; it does not recommend a decision. Prediction markets and betting exchanges are out of scope and are left out on purpose.

**Method and coverage limits.** The session's shared web-search budget was already used up when this research started, so I could not run web searches. Everything here comes from direct fetches of known or linked pages: operator and investor sites, regulator and standards pages, iGaming Business and Sportsbook Review (both fetchable), vendor docs, and the Robinhood MCP's own tool definitions. Legal Sports Report, SBC Americas, Covers, FanDuel.com, PENN, Caesars investor relations and Mastercard all returned 403, 404 or DNS errors. So a "none found" in the operator table means "none in the sources I could reach", not "none exists". The gaps are listed in §1.4. Running a search pass on those rows would be the cheapest way to close them.

Sibling documents in this folder cover the AI platforms' policies (`openai.md`, `anthropic.md`, `xai.md`) and jurisdictional law (`legal.md`) in depth. This document quotes them where needed and doesn't repeat them.

---

## Summary

**Operators (section 1)**

- **No sportsbook operator I could find has shipped or announced an MCP server, a ChatGPT/Claude/Grok app, or an API that lets a customer's AI agent place bets.** That holds for DraftKings, FanDuel and the rest of Flutter, BetMGM and Entain, theScore Bet (PENN), Hard Rock, bet365 and evoke. Caesars, Fanatics and Stake could not be checked (§1.4).
- **The one operator-built customer assistant found is FanDuel's AceAI.** It is in-app and helps customers "research markets and build bets through conversation". "Customers still place their own bets." Sportsbet uses an equivalent assistant built on code shared by FanDuel. (iGaming Business, 24 Sep 2026.) bet365 runs an AI agent on its help site for customer service (`legal.md` §2.2).
- **The only sportsbook with a public bet-placing API, Pinnacle, closed it to the general public on 23 July 2025.** Access is now limited to select high-value bettors and commercial partners, by application.
- **Suppliers ship MCPs for data and risk, not for wagering.** The OpticOdds "AI Connector (MCP)" for Claude Desktop covers odds, props, line movement, outlier detection and bet grading, behind an API key, with no bet placement. GeoComply MCP (29 Sep 2026) serves operators' risk and compliance teams. Sportradar's developer portal publishes `llms.txt` indexes but no MCP. Kambi uses AI for trading (more than 70% of bets) and to set a live delay per bet, with no customer-facing agent.
- **When operators talk publicly about AI, they mean internal efficiency.** Flutter's Q3 2026 release (4 Nov 2026) says it will save "$500 million ... by 2029. By using AI, removing layers and duplication ...". evoke's 2025 Annual Report describes an "AI-First" organisation: 60+ AI and automation solutions are in production, and in 2026 it plans to turn "all our workflows into agentic workflows". Coverage of DraftKings' Q3 2026 earnings mentions no AI.
- **Why not, per the public record:**
  1. *AI platform policy.* OpenAI bans "real money gambling" and plugins for "sportsbook wagers". For the financial-trade plugins it does allow, "each transaction requires separate, explicit confirmation; a saved app permission is not standing permission to trade". Anthropic's directory excludes financial transactions made "autonomously ... without human-in-the-loop safeguards".
  2. *Gambling rules.* The draft GLI-33 v2.0 (30 Jun 2026) says wagers "shall not be automatically placed on behalf of the player without the player's consent/authorization", and players must be able to "review and confirm". Bots and account sharing are banned (NJ; bet365's own T&Cs ban "artificial intelligence, automated players (bots)"). Location must come from the player's device at bet time. GeoComply (19 Nov 2026): a hosted agent's IP "does not establish the customer's location", and "a sign-in approval is different from permission to make a payment".
  3. *Regulators' AI attention is on operators' own AI*, mainly promotional targeting: the Massachusetts letter of 9 Oct 2026, the New York proposed rule of Oct 2026, and ACMA in Apr 2026. No regulator has issued rules or guidance on customer AI agents placing bets (`legal.md` §2.1).
  4. *Federal law.* UIGEA says "intermediate routing ... shall not determine the location" of a bet. The Wire Act has no such clause (**INFERRED** risk when a wager instruction transits an AI provider's out-of-state servers).

**Robinhood and agent wallets (section 2)**

- **Robinhood has two agent products.** *Robinhood Agents* is a built-in agent in the app. The *Robinhood Trading MCP* (`https://agent.robinhood.com/mcp/trading`) serves external agents: Claude Code and Desktop, ChatGPT in Developer Mode, Codex, Cursor, Grok, Perplexity and others. Robinhood announced Agents on 29 Sep 2026.
- **Separate funded account: yes.** An external agent must use a "dedicated Robinhood MCP account", a separate self-directed brokerage account. "Your agent can only trade with funds you deposit into this account." The agent can *read* all the customer's Robinhood accounts but can *trade* only in that one. The MCP's own `get_accounts` tool says "Exactly one account is tradable by you."
- **Per-agent limits: the funded balance is the main cap.** No per-order or daily dollar caps are published. Instrument scope: long equities, options (needs option level 2/3), crypto (agents "can't transfer, stake, or lend it") and OCO orders. The MCP exposes no deposit, withdrawal or transfer tools.
- **Trade approvals.** One setting, "Trade approvals". It is **on by default for built-in agents and off by default for MCP accounts**. The customer toggles it in the app; for an MCP account it sits under "Safety Controls". "Only the customer can change this setting, in the Robinhood app; no tool here turns it on or off." When approval is required, the agent's place-order call "does not place the order: it goes to the customer to approve or decline in the Robinhood app". The agent can list and decline approvals but cannot approve one. Approvals expire. One approval state is "auto-approved", and "certain trades may still require your approval even when trade approvals are turned off". The rules for which trades are not published. **In California and Connecticut, approvals must stay on for built-in agents' crypto trades.**
- **The pattern across fintech is a ring-fenced agent wallet plus caps plus first-party-app approval.**
  - Robinhood Agentic Credit Card: approve each purchase, or set monthly limits, which are required if you don't approve each purchase.
  - Stripe Link Agent Wallet: every spend request is approved on the Link website or app, with a 30-minute window. Agent-wallet limits are `per_transaction`, `daily` and `thirty_day`. OAuth scope `payment_methods.agentic`.
  - Coinbase Wallet MCP: "approval mode" means approving in Coinbase Wallet. "Autonomous" mode is bounded by "saved spending controls and an expiring grant" on a "bound agent wallet".
  - Google AP2: signed mandates carry the user's "budget, allowed instruments", with a "non-repudiable, cryptographic audit trail".
- **For a bet365 "assistant balance".**
  - *Against:*
    - NJ allows "only one ... account" per patron, so an assistant balance would have to be a sub-balance inside the one account rather than a second account (**INFERRED**). Robinhood, by contrast, uses a second account.
    - Per-wager consent and review (GLI-33 draft) plus device geolocation make auto-approve in US states hard (**INFERRED**).
    - ChatGPT rules out standing permission for financial actions.
    - Responsible-gambling optics: a second bankroll.
  - *For:*
    - Fintech precedent.
    - UKGC RTS 12B guidance already allows limits "across individual products or channels" in addition to account-level limits, with a 24-hour cooling-off before increases and immediate decreases.

---

## 1. Operators, suppliers and the "why not"

### 1.1 Operator-by-operator

Key: **MCP/AI app** = MCP server or ChatGPT/Claude/Grok app or plugin. **In-app AI** = assistant inside the operator's own app. **API** = public or partner API for customers.

| Operator (brands) | MCP / AI-platform app | In-app AI assistant | Public / partner API | What it does | Auth, confirmation, jurisdiction | Sources (accessed 2026-11-20) |
|---|---|---|---|---|---|---|
| **FanDuel** (Flutter US) | None found | **AceAI**: shipped (launch date not found) | None found | Helps customers "research markets and build bets through conversation". "Customers still place their own bets" (iGB). Not an agent: the customer places the bet | Inside the logged-in FanDuel app, so the app's normal auth, geolocation and bet-slip confirmation apply (**INFERRED**) | iGB, T. Waterhouse, "How operators can leverage agentic AI in sports betting", 24 Sep 2026, https://igamingbusiness.com/tech-innovation/artificial-intelligence/leveraging-ai-agent-opportunity-sports-betting/ . Flutter press releases (no AceAI release found), https://www.flutter.com/news-and-insights/press-releases/ . fanduel.com/press and /aceai returned 403 |
| **Sportsbet** (Flutter AU) | None found | Yes: "an equivalent assistant built on code shared by FanDuel" (iGB) | None found | As AceAI (**INFERRED**) | Australia bans online in-play betting (`legal.md`) | iGB, 24 Sep 2026 (above) |
| **Sky Bet, Paddy Power** (Flutter UKI) | None found | None found | None found | — | — | Flutter press releases; Flutter Q4 2025, Q1, Q2, Q3 2026 earnings releases (no product AI mentions) https://www.flutter.com/investors/results-reports-and-presentations/ |
| **Flutter group** (AI on earnings) | — | — | — | AI is presented as cost and efficiency. Q2 2026 (5 Aug 2026): phase-two cost programme "leveraging AI", "$500m ... savings by 2029". Q3 2026 (4 Nov 2026): "By using AI, removing layers and duplication, and simplifying our technology infrastructure, we can make decisions faster". Tech costs up partly from "AI software development". The Q3 deck lists "AI: Product development and further process efficiencies through automation" | — | Q2 release https://www.flutter.com/media/g23an0ae/flutter-q2-2026-earnings-release.pdf ; Q3 release https://www.flutter.com/media/tc3jkeh1/flutter-q3-2026-earnings-release.pdf ; Q3 deck https://www.flutter.com/media/xohi124w/flutter-q3-2026-presentation.pdf |
| **Betfair Sportsbook** (Flutter) | None found | None found | None found for the sportsbook. (The Betfair *Exchange* API exists and is out of scope.) | — | — | Flutter press releases; iGB 24 Sep 2026 notes Betfair "supports automated betting through its Exchange API" |
| **DraftKings** | None found | None found | None found | Q3 2026 earnings coverage contains no AI mentions. On AI targeting, a DraftKings spokesperson told WBUR: "DraftKings does not use AI to target customers based on losses" | — | iGB, 6 Nov 2026, https://igamingbusiness.com/sports-betting/draftkings-2026-q3-earnings/ ; SBR, 10 Nov 2026, https://www.sportsbookreview.com/news/draftkings-q3-2026-earnings-prediction-market-spending-nov-10-2026/ ; SBR, 15 Oct 2026, https://www.sportsbookreview.com/news/massachusetts-asks-sportsbooks-how-ai-targets-bettors-oct-15-2026/ . DraftKings IR site did not resolve (DNS) |
| **BetMGM / Entain** (Ladbrokes, Coral) | None found | None found | None found | Entain's homepage strategy summary says value is "enabled by people, product, AI and governance". No customer AI product found | — | https://www.entaingroup.com/ ; https://www.betmgminc.com/ ; iGB Entain tag (no AI headlines), https://igamingbusiness.com/tag/entain/ |
| **Caesars Sportsbook** | **NOT VERIFIED** | **NOT VERIFIED** | **NOT VERIFIED** | — | — | investor.caesars.com returned 403 |
| **Fanatics Sportsbook** | **NOT VERIFIED** | **NOT VERIFIED** | **NOT VERIFIED** | — | — | Not reached |
| **theScore Bet / ESPN Bet** (PENN) | None found | None found | None found | PENN CEO Jay Snowden used AI chatbots as a prop in a conference talk (ECGC, Apr 2026). No product. **NOT VERIFIED** here: the ESPN Bet to theScore Bet rebrand date | — | iGB, 20 Apr 2026, https://igamingbusiness.com/casino/gaming-in-transition-east-coast-gaming-congress-takes-on-ai-prediction-markets-new-competition/ ; SBR, 6 Oct 2026 (theScore Bet, no AI), https://www.sportsbookreview.com/news/thescore-bet-signs-multiyear-canadian-marketing-partnership-with-nfl-oct-6-2026/ . pennentertainment.com returned 403 |
| **Hard Rock Bet** | None found | None found | None found | — | — | https://www.hardrockdigital.com/ (no news content) |
| **bet365** | None (this project would be the first) | Help-site AI agent for customer service ("This service is provided by our AI Agent") | None | — | T&Cs currently prohibit "the use of artificial intelligence, automated players (bots) and/or player assistance software" designed to give an unfair advantage, and use "on behalf of a third party" | `legal.md` §2.2, citing https://help.bet365.com/s/en/terms-and-conditions and others; iGB bet365 tag (no AI items), https://igamingbusiness.com/tag/bet365/ |
| **William Hill / evoke** (888) | None found | None found (customer-facing AI is described only as personalisation and segmentation) | None found | 2025 Annual Report: "AI-First organisation"; "Over 60 AI and automation solutions were deployed into production", "primarily across Customer Operations, Risk and Trading"; 4.4m tasks executed. Governance: an "AI System Impact Assessment (AI-SIA)" before deployment, aligned with the EU AI Act. In 2026 it will prioritise "the transformation of all our workflows into agentic workflows" | Internal only | evoke Annual Report and Accounts 2025, https://www.evokeplc.com/application/files/6517/7852/9517/Annual_Report_and_Accounts_2025_Hyperlink.pdf (text extracted locally; spacing reconstructed) |
| **Stake** | **NOT VERIFIED** | **NOT VERIFIED** | **NOT VERIFIED** | — | — | Not reached |
| **Pinnacle** | None found | None found | **Had a public bet-placing API; closed to the public since 23 Jul 2025** | Lines API v2 (odds), Bets API v4 ("supports bet placement with automatic deduplication"), Customer API v1 | HTTP Basic auth (username:password); funded account required; two IPs per client; odds rate limit one request per two minutes per endpoint per sport. Now "bespoke data services for select high-value bettors and commercial partnerships", apply via email | https://github.com/pinnacleapi/pinnacleapi-documentation ("Access to Pinnacle API suite has been closed for the general public since July 23rd, 2025") |
| **Cloudbet** | — | — | **NOT VERIFIED**: an API is known to exist, but its docs page was empty and returned 404 | — | — | https://www.cloudbet.com/api/ |

### 1.2 Suppliers, data vendors and adjacent products

| Company | MCP or agent product | What it does | Auth / scope | Bet placement? | Source |
|---|---|---|---|---|---|
| **OpticOdds** | "OpticOdds AI Connector (MCP)" for Claude Desktop | Live fixtures and odds, player props, line-movement history, cross-book comparison, outlier detection, futures comparison, "Check the result of any settled market" | "You'll need an OpticOdds API key" | No. Data and grading only | https://opticodds.com/sportsbook-ai (no launch date shown) |
| **GeoComply** | GeoComply MCP (29 Sep 2026) | "unified access to GeoComply's risk signals, compliance statuses and location intelligence" for operators' risk and compliance analysts; "the analyst still makes the call" | Operator/B2B | No | https://www.geocomply.com/blog/geocomply-mcp-brings-risk-intelligence-and-decisioning-to-existing-ai-systems-2/ |
| **Sportradar** | No MCP found. The developer portal publishes per-product `llms.txt` indexes and lists "AI Researcher" (Broadcast) and "GenAI Automated Content" | Odds Comparison (prematch, live, props, futures), Probabilities, Betting Splits | API keys (B2B) | No | https://developer.sportradar.com/ |
| **Genius Sports** | No MCP found; AI marketing ("GeniusIQ", "Empower with AI") | Data, trading, media | B2B | No | https://www.geniussports.com/ |
| **Kambi** | No MCP or customer agent found | AI trades "more than 70% of bets across Kambi's network"; AI sets "a bespoke delay for each individual bet" in live play; "human-assisted machine trading" | B2B | Platform (operators place) | iGB advertising feature, 28 Sep 2026, https://igamingbusiness.com/sports-betting/product-technology-sports-betting/trading-transformed-kambi-first-fully-ai-powered-fifa-world-cup/ ; https://www.kambi.com/news-insights/ |
| **The Odds API** | No MCP mentioned on site | Odds data only | API key | No | https://the-odds-api.com/ |
| **SportsDataIO** | No MCP mentioned; AI content products | Data | API key | No | https://sportsdata.io/ |
| **OpenBet** | **NOT VERIFIED** | — | — | — | Not reached |
| **Bron** (PlayVision Inc.) | AI betting *research* app (not MCP) | "odds comparisons, player statistics, betting trends, and wager tracking"; "does not accept wagers or handle real-money betting transactions" | App | No. Users bet elsewhere | SBR, 18 Nov 2026, https://www.sportsbookreview.com/news/lebron-james-bron-ai-betting-app-lawsuit-nov-18-2026/ |
| ChatGPT directory listing "Find sports data & odds APIs" | Possibly a sports-data plugin | Unknown | — | Unknown | **NOT VERIFIED** (sign-in wall); see `openai.md` §2.6 |

### 1.3 Why operators haven't shipped bet-placing assistant connectors

No operator has published its reasons. What follows is the public record of the constraints, grouped. Where I connect a constraint to the "why", that is marked **INFERRED**.

**R1. The AI platforms prohibit it, or require a human in the loop for every transaction.**
- OpenAI. The Usage Policies (effective 20 Nov 2026) prohibit "real money gambling". The plugin guidelines §5.2 bar plugins that "sell, promote, facilitate, or meaningfully enable ... Gambling — Real-money gambling services, casino credits, sportsbook wagers". The same list bars "Execution of money transfers, crypto transfers, or investment trades". Sources: `legal.md` §3.1; https://openai.com/policies/usage-policies/ ; https://developers.openai.com/plugins/plugin-guidelines .
- OpenAI does allow some partner plugins to make financial trades: "Certain plugins may allow you to review and confirm supported financial transactions, such as asset trades ... **Each transaction requires separate, explicit confirmation; a saved app permission is not standing permission to trade.** ... intended for adults 18 and older with a U.S.-registered ChatGPT account". Help article "Connected apps in ChatGPT", https://help.openai.com/en/articles/11487775 (shown as "Updated: 17 hours ago" on 2026-11-20). So even the approved financial path in ChatGPT rules out standing authority.
- Anthropic. Software Directory Policy §4.A (revised 2026-10-27) excludes "Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards". The Claude help article on interactive connectors (2026-11-10) says purchases through in-chat views "aren't supported". Sources: `anthropic.md` Summary; https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy .
- xAI. No gambling clause and no public directory policy; custom MCP connectors are allowed (`legal.md` §3.3; https://docs.x.ai/grok/connectors).
- **INFERRED:** ChatGPT is the largest consumer AI distribution channel, and it is closed to wagering. That alone removes most of the commercial case for an operator to build a betting connector.

**R2. Gambling rules require per-wager consent and ban bots, account sharing and third-party access.**
- GLI-33 v2.0 public-comment draft (30 Jun 2026), §6.4. Wagers "shall not be automatically placed on behalf of the player without the player's consent/authorization", and "Players shall have an opportunity to review and confirm their selections before the wager is submitted". Chatbot users must be told they are "interacting with a chatbot or virtual assistant, not a human". The draft allows condition-based wagers only "Where allowed by the regulatory body". Quoted in `legal.md` §2.1 and §2.8 from https://gaminglabs.com/wp-content/uploads/2026/06/EN-GLI-33-v2.0-DRAFT-2026-06-30.pdf (I fetched the PDF but could not extract its text; I rely on `legal.md`'s quotes).
- New Jersey. Terms must prohibit "allowing any other person to access or use" the account and "utilizing automated computerized software or other equivalent mechanism, such as a 'bot'". "A patron shall have only one Internet or mobile gaming account for each Internet gaming intermediary" (N.J.A.C. 13:69O-1.3(c)). A system "shall associate a patron's account with a single client terminal during each patron session" unless the Division approves otherwise (13:69O-1.4(e)). Sources: `legal.md` §2.3; https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-3 .
- UKGC RTS 16B: operators must say "whether the use of third party software is permitted and if so which types" (`legal.md` §2.3).
- bet365's own T&Cs ban AI, bots and use "for the benefit or on behalf of a third party" (`legal.md` §2.2).

**R3. Location and identity must come from the human's device, and an AI platform's server is a relay.**
- GLI-33 v2.0 draft §4.5: location must come from "authenticated location data from the Remote Player Device". The system must detect "relay technologies" and "'headless' clients" (`legal.md` §2.5).
- GeoComply, "Know Your Human (KYH): AI agents need a policy, not a blanket pass" (19 Nov 2026), https://www.geocomply.com/blog/ai-agent-verification-human-evidence/ :
  - A hosted agent's IP address does not establish the customer's location.
  - A device check records location at approval time, not during later agent activity.
  - "A successful sign-in or device check alone doesn't establish consent."
  - "A sign-in approval is different from permission to make a payment."
  - It recommends scoping permission to "the agent and purpose the customer approved", letting customers withdraw it, and keeping evidence of "who approved which agent and what it can do".
- **INFERRED:** a bet-placing connector needs either a confirm-on-device step in the operator's own app or a regulator-approved way to bind fresh device location to a server-side request. No operator has disclosed either.

**R4. US federal law (analysis, not settled law).**
- UIGEA, 31 U.S.C. §5362(10)(E): "The intermediate routing of electronic data shall not determine the location or locations in which a bet or wager is initiated, received, or otherwise made." §5362(10)(B) exempts intrastate bets "expressly authorized by and placed in accordance with the laws of such State", where state law includes "age and location verification requirements". https://www.law.cornell.edu/uscode/text/31/5362
- Wire Act, 18 U.S.C. §1084(a) covers anyone "engaged in the business of betting or wagering" who "knowingly uses a wire communication facility for the transmission in interstate or foreign commerce of bets or wagers or information assisting in the placing of bets or wagers on any sporting event or contest". The §1084(b) safe harbour covers only information "from a State or foreign country where betting on that sporting event or contest is legal into a State or foreign country in which such betting is legal". https://www.law.cornell.edu/uscode/text/18/1084
- **INFERRED:** the Wire Act has no routing clause of its own. A wager instruction that leaves a customer in New Jersey, passes through an AI provider's servers in a state without legal sports betting, and returns to the operator is a new fact pattern that US operators have so far avoided with intrastate architectures. The confirm-on-device pattern (`legal.md` §2.5) sends the wager itself device-to-operator, so only "information" crosses state lines via the AI hop. Whether that information falls under §1084(a) when the AI provider is not "engaged in the business of betting" is a question for counsel. I found no published legal analysis that addresses AI agents specifically.

**R5. Regulators' current AI attention is on operators' own AI, and it is sceptical.**
- Massachusetts Gaming Commission letter of 9 Oct 2026 (voluntary, responses due 3 Nov 2026). It asks whether customer losses feed promotions, whether AI decides who gets offers, whether harm signals trigger promotions, and whether "employees can override automated decisions and reconstruct why a customer received an offer". SBR, 15 Oct 2026, https://www.sportsbookreview.com/news/massachusetts-asks-sportsbooks-how-ai-targets-bettors-oct-15-2026/ .
- New York State Gaming Commission proposed rule (Oct 2026). It would bar licensees from using AI to personalise promotions, odds or limits, and from "suggesting specific wagers, wager types and amounts", with an exemption for customers who consent. CDC Gaming, 11 Oct 2026, https://cdcgaming.com/new-york-regulators-seek-to-close-problem-gambling-gaps-establish-ai-regulations/ (via `legal.md` §2.1).
- ACMA (Australia), "AI and interactive gambling" (April 2026), as reported by iGB on 22 Apr 2026, https://igamingbusiness.com/tech-innovation/australian-regulator-ai-adoption-gambling/ :
  - Agentic systems that "chain predictive and generative capabilities together without human oversight" are "perhaps the most consequential development".
  - "The question of accountability remains unanswered when a system operates autonomously throughout the entire customer journey."
  - "commercial priorities might favour increasing player engagement and revenue rather than strictly minimising harm".
  - The same iGB piece reports an Investigate Europe finding: general chatbots such as ChatGPT and Grok "often pointed users to unlicensed offshore betting sites", and in some cases explained how to get around age checks and self-exclusion. I could not find the Investigate Europe original (**NOT VERIFIED** at source).
- UKGC: AI page (updated 5 Jan 2026) only says it is "understanding how the industry ... is using AI" (`legal.md` §2.1).
- EU: Maltese MEP David Casa urged operators not to replace staff with AI. iGB, 5 Nov 2026, https://igamingbusiness.com/strategy/mep-david-casa-urges-gambling-operators-not-to-replace-staff-with-ai-as-job-fears-grow/ .
- Responsible-gambling advocates. NCPG's 2026 news page has no AI items (latest 20 Nov 2026), https://www.ncpgambling.org/news/ . I found no advocate statement aimed specifically at AI agents placing bets; that may be a search gap.

**R6. Operators' stated AI priorities are internal.** Flutter: cost and automation (§1.1, "Flutter group" row). evoke: an "AI-First" operating model and "agentic workflows" internally. Entain: "people, product, AI and governance". DraftKings: no AI in Q3 2026 coverage. **INFERRED:** with US operators' attention on other product priorities and the UK on tax and cost-cutting (Flutter UKI restructure, 20 Oct 2026; bet365 cutting 340 jobs, iGB 9 Sep 2026, https://igamingbusiness.com/strategy/bet365-to-cut-340-jobs-tax-headwinds/), customer agent connectors have not been funded.

**R7. Commercial and integrity reasons (mostly INFERRED).**
- Pinnacle, the one sportsbook with a public bet API, closed it to the public in July 2025 and kept it for selected partners. The source gives no reason.
- Operators' anti-bot T&Cs target "unfair advantage" (bet365 16.2). Agents could scan for stale prices at scale.
- An industry commentator lists other concerns: "If many AI agents pursue the same bets, their orders can move prices against later customers". Customers "may want to approve individual trades before granting more discretion". Software can enforce "agreed staking and spending limits". (Waterhouse, iGB, 24 Sep 2026, above.)
- Kambi now sets live delay per bet with AI. **INFERRED:** an agent hop adds latency and price-change re-quotes, which makes in-play betting through a connector harder.

**R8. Age gating on the AI platforms.** ChatGPT and Grok allow users from age 13; OpenAI's guidelines say 18+ experiences "will arrive once appropriate age verification and controls are in place" (`legal.md` §3). Claude requires 18+.

**Reasons at a glance**

| # | Reason | Strongest source | Type |
|---|---|---|---|
| R1 | Platform bans or human-in-the-loop requirements | OpenAI Usage Policies and plugin guidelines; OpenAI help 11487775; Anthropic Directory Policy §4.A | Published policy |
| R2 | Per-wager consent; bot and account-sharing bans; one account | GLI-33 v2.0 draft §6.4; N.J.A.C. 13:69O-1.2/1.3/1.4; bet365 T&Cs | Standard (draft) / regulation / contract |
| R3 | Device geolocation; sign-in is not consent | GLI-33 v2.0 draft §4.5; GeoComply KYH (19 Nov 2026) | Standard (draft) / vendor analysis |
| R4 | Wire Act exposure of the AI hop | 18 U.S.C. §1084; 31 U.S.C. §5362(10)(E) | Statute + **INFERRED** analysis |
| R5 | Regulators sceptical of operator AI | MGC letter (9 Oct 2026); NYSGC proposal (Oct 2026); ACMA (Apr 2026) | Regulator |
| R6 | Operators' AI focus is internal | Flutter Q2/Q3 2026; evoke AR 2025 | Company filings |
| R7 | Integrity, latency, commercial | Pinnacle closure; Waterhouse (iGB); bet365 T&Cs | Mixed, partly **INFERRED** |
| R8 | Under-18 users on AI platforms | OpenAI guidelines §3.2 | Published policy |

### 1.4 Coverage gaps (for a follow-up search pass)

- **Caesars, Fanatics, Stake, OpenBet:** not reached.
- **FanDuel AceAI:** need the primary launch announcement (date, states, whether bets can be placed from the AceAI flow) and FanDuel's help-centre description.
- **DraftKings, Entain, BetMGM earnings-call transcripts:** need the AI remarks in the calls themselves, not just coverage.
- **Conference talks** (SBC Summit, G2E 2026, iGB Live 2026) on AI agents and betting copilots.
- **Advocates** (GambleAware, Gambling with Lives, Clean Up Gambling, NCPG) on AI agents.
- **Published legal commentary** on agentic betting under the Wire Act, KYC and geolocation (law-firm client alerts).
- **ESPN Bet to theScore Bet rebrand date;** any ESPN or DraftKings AI integrations.

---

## 2. Robinhood's MCP and agentic trading, and other agent wallets

### 2.1 Robinhood: what exists

**Products and dates**
- **Robinhood Agents**, the built-in agent. In the app, you "create your own AI agent ... powered by large language models (LLMs) from third-party providers". You "Choose your model, set your controls". Planned "Agent Loops" ("Coming soon") would let the agent "research and trade continuously or on a schedule". You can have one built-in agent. Sources: https://robinhood.com/us/en/agents/robinhood-agents/ ; https://robinhood.com/us/en/support/articles/robinhood-agents-overview/ ; https://robinhood.com/us/en/support/articles/setting-up-an-agent/ .
- **Robinhood Trading MCP**, for external agents. "Connect to the Robinhood trading MCP so that you can use your external agent to trade on Robinhood." The endpoint is `https://agent.robinhood.com/mcp/trading`. Listed clients: Claude Code, Claude Desktop, ChatGPT (Developer Mode plugin), Codex, Codex CLI, Cursor, Grok; also Perplexity, OpenClaw, Replit, AWS Quick, Poke, "and any localhost platform". Sources: https://robinhood.com/us/en/support/articles/agentic-trading-overview/ ; https://robinhood.com/us/en/support/articles/onboarding-an-external-agent/ .
- **Announcement.** The Robinhood newsroom lists "Robinhood Puts the Power of Hedge Funds in Every Trader's Pocket" (29 Sep 2026), whose summary says "Robinhood introduces Robinhood Agents" (https://robinhood.com/newsroom/). I could not open the article itself (404 on the guessed slug). The Agents page requires app version 2026.39.0. The overview says the feature is "still rolling out" and "Not all customers have access". The MCP's own launch date is **NOT VERIFIED**.
- **Note on ChatGPT.** Robinhood lists ChatGPT via **Developer Mode**, not the plugin directory. That is consistent with the directory's ban on "investment trades" (`openai.md` §2.5) (**INFERRED**).

**Primary-source note.** Besides the help pages, I read the Robinhood Trading MCP's live tool definitions (names, descriptions, parameter schemas). They were loaded into this research session through a connected Claude client on 2026-11-20. I loaded the definitions only and called no account tools. Quotes marked "(tool def.)" come from there.

**(a) Separate agent account or balance: yes, a separate funded brokerage account**
- "To trade with an external agent, you must open a dedicated Robinhood MCP account." "Your agent can only trade with funds you deposit into this account" (which lets you track its P&L separately). The MCP account is "a type of self-directed individual investing account" that "counts toward the limit of 10 self-directed individual investing accounts you can have". Eligibility: "you must have a primary individual investing account in good standing". You are "prompted to open an MCP account" during agent authentication. (onboarding-an-external-agent)
- For built-in agents, the account is a "dedicated Agentic account". You "choose how much to fund that account". Money comes in by "deposit money from a bank or another supported funding source", from another Robinhood account, or by transferring assets in. During setup you can choose a cash or limited-margin account. (setting-up-an-agent; robinhood-agents-overview)
- **Read everything, trade in one account.** The agent "will have read access to" "All your Robinhood accounts, including your Robinhood account numbers", "All details about your positions and balances", and order history (onboarding). `get_accounts` (tool def.): "Each account includes an agentic_allowed field indicating whether it's tradable by you — accounts where it's false are read-only to you ... Exactly one account is tradable by you." Trading tools reject non-agentic accounts.
- A separate prepaid **token balance** pays for the built-in agent's LLM usage (robinhood-agents-overview). This is unrelated to trading funds.

**(b) Per-agent limits**
- **Capital cap = the agentic account's balance and buying power.** `place_equity_order` (tool def.): "A buy is limited by the account's buying power ... What one order can use can be lower than the figures shown there."
- **No published per-order, daily or loss caps.** The Agents page says customers "set the instructions and limits that apply" but describes no numeric controls. **NOT VERIFIED** whether hidden server-side caps exist.
- **Instruments.** "Agents can place long equities, options, and crypto orders"; market, limit, stop limit and stop market (trading-with-your-agent). Options need option level 2 or 3 (tool def.). Crypto: "Your agent can trade crypto, but it can't transfer, stake, or lend it", and agents cannot open a crypto account. OCO "advanced orders" are available (tool def.).
- The help article says "Agents cannot place multi-leg options orders", but the tool definitions describe multi-leg orders of 2–4 legs. One of the two is out of date.
- **No money-movement tools.** The MCP's tool list (tool def.) has read-only banking tools (`get_bank_accounts`, `get_banking_transactions`) but no deposit, withdrawal or transfer tool, and no tool that changes approval settings or limits.
- **Jurisdiction.** "For built-in agents only: In California and Connecticut, trade approvals must stay on for crypto trades." "If you move to a restricted state, your agent will lose the ability to place new crypto trades"; open orders aren't cancelled; access returns 45 days after moving to a supported state. (trading-with-your-agent)

**(c) Trade approvals**
- **Definition and defaults** (trading-with-your-agent):
  - "Trade approvals is a safety control for agentic trading."
  - "If you turn the setting on, your agent can propose trades, but you must review and manually place the proposed orders in the Robinhood app."
  - "With trade approvals off, your agent can place eligible trades for you without your manual confirmation of each order."
  - "Trade approvals are turned on by default for Robinhood Agents (built-in agents), and are turned off by default for MCP accounts (external agents)."
- **Where the setting lives:** built-in agents under Agent settings, then Trade approvals; MCP accounts under "your MCP tab", then the connected agent, then "Safety Controls". "Only the customer can change this setting, in the Robinhood app; no tool here turns it on or off" (`get_trade_approval_setting`, tool def.).
- **Where approval is given: the Robinhood app.** `place_equity_order` (tool def.): when review returns `customer_approval_required` true, "call this tool straight away with no confirmation step in the conversation, because this call does not place the order: it goes to the customer to approve or decline in the Robinhood app." The same wording appears on the option, crypto and OCO tools. So when approvals are on, Robinhood moves the confirmation *out of the chat* and into its own app, and tells the model *not* to ask a second time in chat.
- **The agent cannot approve.** `decline_trade_approval` (tool def.): "The agent can only decline; approving a trade is done by the customer in the Robinhood app." It also says "Confirm with the user before calling."
- **Expiry and states.** `get_trade_approvals` (tool def.): "pending approvals expire on their own". Approval states are "pending, approved, declined, expired, or auto-approved".
- **Auto-approve rules.** With approvals off, eligible trades proceed. "Certain trades may still require your approval even when trade approvals are turned off" (help). The criteria are **not published**; the help article says it depends on the trade and the model. The "auto-approved" state suggests every order still gets an approval record, auto-resolved when the setting allows (**INFERRED**).
- **Agent-side autonomy caveat.** "If you've asked your agent to take action without asking your approval, it can place trades without your confirmation." (onboarding)

**(d) Review-then-place order flow**
- Every order type has a dry run:
  - `review_equity_order`, `review_option_order` and `review_advanced_order`: "Simulate ... without placing it. Returns the current quote plus pre-trade alerts (buying power, PDT, instrument halt, etc.)".
  - `preview_crypto_order`: returns estimated cost and fees.
  - Each says: "Call this by default before place_... unless the user has very explicitly asked to skip review" (tool def.).
- Parameter discipline:
  - "take the value from the user — if they did not say how much, ask. Never substitute a default such as 1 share or $100."
  - The account "Must come from the user or be clearly implied — never default from get_accounts."
  - "Surface order_checks alerts verbatim".
  - Option exercise: "The user's original request to exercise is NOT itself sufficient confirmation." (tool def.)
- **Idempotency:** `ref_id` is unique per logical order and re-sent on retry so "a retry can't place twice". "The order is placed under its approval id." (tool def.)

**(e) Auth, scopes, audit**
- **Auth.** The help pages say only "authenticate" and "follow the authentication steps", without naming OAuth or scopes. Disconnect and reconnect "on your AI platform" for troubleshooting. No revocation procedure is documented beyond that. **NOT VERIFIED:** OAuth scopes. Robinhood describes no per-scope consent beyond "read access" to all accounts plus trading in the MCP account.
- **Audit.** "All agent orders appear in the Activity section of your agentic account and in your Robinhood history" (trading-with-your-agent). Approval IDs, approval states and `ref_id` give a per-order trail (tool def.). The built-in agent lets you "pause your agent's automations or disconnect it at any time".

**(f) Regulatory framing**
- Brokerage is through Robinhood Financial LLC, "a registered broker-dealer" and SIPC member; clearing through Robinhood Securities, LLC; crypto through Robinhood Crypto, LLC (NMLS 1702840), which is "not FDIC insured or SIPC protected". Robinhood Labs, LLC provides the agent technology and "is not a broker-dealer or investment adviser". (Agents page; overview)
- **The responsibility is placed on the customer:**
  - "By creating an Agentic Account, you authorize third-party agents to view account data and execute trades for you."
  - "Robinhood does not control, supervise, monitor, recommend, or audit these AI agents."
  - "You assume all risk for trades executed by AI agents and for any use of your data by third-party AI providers."
  - Trades "may be executed by an AI agent without your direct input on each transaction."
  - "Robinhood Agentic Trading is a new type of brokerage product that allows you to connect a third-party AI agent to a dedicated Robinhood account."
  
  (Agents page; agentic-trading-overview)
- No FINRA or SEC statement about Robinhood's agentic accounts was found (not searched; budget). FINRA's general position is in §2.3.

**(g) Robinhood Agentic Credit Card (spending, not trading)**
- It is a virtual card on the Robinhood Gold Card that you "create ... for any AI agent" and "assign it to your agent", connected via MCP. It works with Claude, Cursor, OpenClaw, Codex "or any agent that supports MCP".
- **Controls:** "approve each purchase, or set monthly limits. Monthly limits are required if you don't approve each purchase", editable in the Robinhood Banking app. Per-purchase approval happens in the Robinhood Banking app. "Change or revoke access any time."
- Liability: transactions "initiated by the AI assistant in accordance with your active settings and authorizations" are treated as authorised by you. Issued by Coastal Community Bank under a Visa licence.
- Sources: https://robinhood.com/us/en/agentic-credit-card/ ; https://robinhood.com/us/en/support/articles/agentic-credit-card/ .
- **Design note:** this is the clearest public example of the rule "no per-transaction approval unless a hard cap exists".

### 2.2 Other brokers and fintechs with agent wallets or limits

| Product | Separate agent balance / wallet | Per-agent limits | Approval: where, and auto rules | Auth | Audit / other | Source |
|---|---|---|---|---|---|---|
| **Robinhood Trading MCP** | Yes: separate funded "MCP account" | Balance and buying power; instrument rules; no published caps | Setting off by default for MCP accounts; when on, customer approves in the Robinhood app; agent can only decline; approvals expire; some trades always need approval | "authenticate" (scopes not published) | Activity tab; approval IDs; `ref_id` idempotency | §2.1 |
| **Robinhood Agentic Credit Card** | Virtual card per agent authorisation | Monthly limit, **mandatory** if per-purchase approval is off | Per purchase in the Robinhood Banking app | MCP URL in client config | — | §2.1(g) |
| **Stripe Link Agent Wallet** | Agent gets one-time (or recurring, capped) credentials, never the real card | `agent_wallet_spend_limits` with `per_transaction`, `daily`, `thirty_day` (`limit`, `used`, `remaining`; `null` = unlimited). Recurring cards: "the amount is the spending limit per period" | Each spend request: "The customer approves it on the Link website or in the mobile app." "Customers have 30 minutes ... after which the status becomes expired." Raising an amount "requires the customer to approve again" | OAuth access token "that represents one customer", scope `payment_methods.agentic`, issued by `login.link.com` | Statuses: `pending_approval`, `approved`, `denied`, `expired`…; idempotency keys; `--context` (≥100 chars) shown to the customer at approval | https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet.md ; https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online.md |
| **Coinbase Wallet MCP** ("Coinbase for Agents") | "the bound agent wallet" | "saved spending controls and an expiring grant" (spending policy; the parameters are not described on the pages fetched) | Approval mode: "The user opens the URL, approves the action in Coinbase Wallet, and then the agent polls". Write and payment workflows "require approval mode". Autonomous mode only for "transaction shapes the saved spending policy can bound". "An autonomous refusal is not automatic approval-mode fallback" | Not described on the pages fetched | "signed or accepted is not confirmed" | https://docs.cdp.coinbase.com/coinbase-for-agents/wallet-mcp/skill.md ; …/references/execution-modes.md ; …/references/approval-mode.md |
| **Google AP2** (Agent Payments Protocol, announced 16 Sep 2025; standardisation work donated to the FIDO Alliance) | No (protocol) | The open Payment Mandate captures "the user's constraints on payment (e.g., budget, allowed instruments)"; the closed mandate authorises a specific amount | Human-present and "human-not-present" flows ("the agent acts without human presence") | Signed verifiable credentials | "a non-repudiable, cryptographic audit trail for every transaction" | https://ap2-protocol.org/ |
| **Visa Intelligent Commerce** | Agentic token per agent (Visa Token Service) | "consumer-approved purchase instructions" (no detail on page) | Visa Payment Passkeys "to verify device and cardholder identities"; step-up such as OTP | Agents onboard to the Trusted Agent Protocol; MCP at `sandbox.mcp.visa.com` | — | https://developer.visa.com/capabilities/visa-intelligent-commerce |
| **Alpaca MCP server** (v2) | No (uses the account's keys) | Toolset filtering (`ALPACA_TOOLSETS`); otherwise none | None built in: "Review all actions proposed by the LLM carefully" | API key and secret; "This package does not configure MCP OAuth" | **Paper trading is the default** (`ALPACA_PAPER_TRADE=true`); Alpaca Securities LLC (FINRA/SIPC) | https://github.com/alpacahq/alpaca-mcp-server |
| **PayPal MCP server** | No: merchant tools (e.g. invoices) | — | — | Access token or OAuth login | Merchant-side only | https://developer.paypal.com/tools/mcp-server/ |
| **OpenAI "financial actions" plugins** (policy, not a product) | n/a | n/a | "Each transaction requires separate, explicit confirmation; a saved app permission is not standing permission to trade"; 18+, US accounts | Provider OAuth | "The financial provider processes and executes the transaction" | https://help.openai.com/en/articles/11487775 |
| **Mastercard Agent Pay** | **NOT VERIFIED** (page returned 403) | — | — | — | — | https://www.mastercard.com/us/en/business/artificial-intelligence/mastercard-agent-pay.html |

**Patterns across these products**
1. **Ring-fencing:** a dedicated account, wallet, card or token per agent (Robinhood, Coinbase, Stripe, Visa).
2. **Caps:** a balance, plus per-transaction, daily or 30-day, or monthly limits. Robinhood's card makes a cap mandatory when per-transaction approval is off.
3. **Approval happens in the provider's own app or site**, never in the AI chat: Robinhood app, Robinhood Banking app, Link app or site, Coinbase Wallet.
4. **The agent can request, read and decline, but cannot approve,** and cannot change its own limits or approval settings (Robinhood tool definitions).
5. **Approvals expire:** Stripe after 30 minutes; Robinhood expiry exists but its length isn't published.
6. **Idempotency keys and approval IDs** on every money-moving request (Robinhood, Stripe).
7. **The defaults differ.** Robinhood's built-in agent starts with approvals on; Robinhood's external MCP starts with approvals off; Stripe requests approval by default; Coinbase write workflows require approval mode.
8. **Regulators force it in places:** CA and CT force approvals for built-in agents' crypto trades.
9. **ChatGPT forbids standing authority for financial transactions** whatever the provider's own settings.

### 2.3 Financial-regulator framing (FINRA)

FINRA 2026 Annual Regulatory Oversight Report, GenAI section ("AI agents"), https://www.finra.org/rules-guidance/guidance/reports/2026-finra-annual-regulatory-oversight-report/gen-ai (report published Dec 2025, per its download folder):
- Definition: "AI agents are systems or programs that are capable of autonomously performing and completing tasks on behalf of a user."
- Risks:
  - "AI agents acting autonomously without human validation and approval."
  - "Agents may act beyond the user's actual or intended scope and authority."
  - "Complicated, multi-step agent reasoning tasks can make outcomes difficult to trace or explain, complicating auditability."
  - Data sensitivity, domain knowledge, and misaligned rewards.
- Considerations for firms:
  - "how to monitor agent system access and data handling"
  - "where to have 'human in the loop' agent oversight protocols or practices"
  - "how to track agent actions and decisions"
  - "how to establish guardrails or control mechanisms to limit or restrict agent behaviors, actions or decisions"

**INFERRED:** Robinhood's design maps onto these four points: scoped data access (read-all, trade-one), an approval setting, an Activity trail with approval IDs, and a ring-fenced balance. Its disclosures make clear that Robinhood does not supervise the third-party agent itself.

### 2.4 Applying this to bet365: a customer balance plus a separate "assistant" balance and limits

The question: should the bet365 MCP have the normal customer balance and limits, plus an "assistant" balance and limits (a ring-fenced amount and caps the assistant can use, set by the customer in the bet365 app), where regulation allows?

**Evidence for**
- **It is the emerging fintech norm** (§2.2 patterns 1–3). Robinhood: "Your agent can only trade with funds you deposit into this account." Coinbase: a "bound agent wallet" under "saved spending controls". Stripe: per-transaction, daily and 30-day agent limits. A ring-fence caps the damage from model error or prompt injection to the ring-fenced amount (**INFERRED**).
- **UK RG rules already allow channel-level limits on top of account limits.** RTS 12B guidance: limits "could be implemented across individual products or channels" in addition to account-level limits ("As a minimum, limits must be applied at the account level"). Operators must make clear "whether those limits apply at the account or product/channel level". RTS 12D: increases only "at the customer's request", "only after a cooling-off period of at least 24 hours", with "positive action" to confirm; decreases "must be implemented immediately". UKGC RTS 12, last updated 30 Sep 2026, https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits . **INFERRED:** "assistant limits" fit this framework if they can only be equal to or stricter than the account limits.
- **Separate tracking.** Robinhood cites the ability to track the agent's P&L separately. In gambling, separate assistant-channel reporting could feed customer-interaction monitoring (**INFERRED**).
- **It matches what regulators and vendors ask for.** FINRA: "guardrails or control mechanisms to limit or restrict agent behaviors". GeoComply: scope permission to "the agent and purpose the customer approved" and let customers withdraw it. Massachusetts asks whether firms can "reconstruct why" an automated decision happened.
- **Industry commentary** (Waterhouse, iGB, 24 Sep 2026): software can enforce "agreed staking and spending limits", and customers "may want to approve individual trades before granting more discretion".

**Evidence against, or complications**
- **One account per patron (NJ).** "A patron shall have only one Internet or mobile gaming account for each Internet gaming intermediary" (N.J.A.C. 13:69O-1.3(c)). **INFERRED:** Robinhood's model (a second account) does not carry over to NJ, and probably not to other states with similar rules. A bet365 version would be a *sub-balance or limit set inside the one account*. Then it has to be decided how transfers between the main and assistant balances count against deposit and loss limits.
- **Per-wager consent and review.** GLI-33 v2.0 draft §6.4(c)/(d). **INFERRED:** a ring-fenced balance by itself does not satisfy "review and confirm" for each wager. It caps exposure but doesn't replace per-bet confirmation. Pre-authorised betting exists in the draft only as condition-based wagers "Where allowed by the regulatory body" and one-click betting opted into by the player (`legal.md` §2.8).
- **Geolocation at wager time.** Location must come from the device, at the time of the wager (GLI-33 draft §4.5; N.J.A.C. 13:69N-1.2(g)). GeoComply: a device check proves location only at approval time. **INFERRED:** an "auto-approve within the assistant balance" mode (Robinhood MCP default) has no device location for each bet, so it looks unworkable in US states and Ontario. It might be arguable where geolocation isn't per-wager (see the `legal.md` matrix).
- **AI platform rules.** ChatGPT requires per-transaction confirmation and allows no standing permission, and lists real-money gambling among the things it does not allow without a case-by-case exception from OpenAI (`docs/per-lab.md` section 16). Anthropic's directory requires "human-in-the-loop safeguards". **INFERRED:** whether a customer-set cap counts as a human-in-the-loop safeguard is untested. Robinhood's MCP defaults to approvals off yet is offered to Claude clients, but whether it is in Anthropic's directory or only connected by URL is **NOT VERIFIED**.
- **Responsible-gambling optics.**
  - A second, assistant-only bankroll could read as encouraging extra spend (**INFERRED**).
  - ACMA: "commercial priorities might favour increasing player engagement".
  - The NY proposal would bar operators "suggesting specific wagers ... and amounts"; an assistant with its own budget may invite exactly that (**INFERRED**).
  - Self-exclusion, cooling-off and affordability checks must still cover both balances (`legal.md` §2.9).
- **Responsibility cannot be disclaimed the way Robinhood does it.** Robinhood: "You assume all risk"; Robinhood "does not ... supervise ... these AI agents". **INFERRED:** gambling licence conditions (UK LCCP social-responsibility code, customer-interaction duties) put duties on the operator that a customer disclaimer can't move.
- **bet365's own T&Cs** currently prohibit AI and third-party access and would need amending first (`legal.md` §2.2).

**Options (facts and trade-offs, no recommendation)**

| Option | Precedent | Gambling-rule fit | AI-platform fit | RG considerations | Build cost |
|---|---|---|---|---|---|
| **A. No assistant balance.** The assistant uses the normal balance; every bet and cash out is confirmed in the bet365 app (device geolocation + tap) | Robinhood approvals-on flow; Stripe and Coinbase approval mode | Best fit: per-wager consent, device location, single terminal (`legal.md` §2.5) | Meets OpenAI's per-transaction rule (still banned there for gambling) and Anthropic HITL | Existing limits apply unchanged | Lowest |
| **B. Assistant caps on the normal balance.** Customer sets per-bet stake cap, daily/weekly assistant stake cap, allowed sports/markets, pre-match only, in the bet365 app. Still per-bet confirmation | Stripe `per_transaction`/`daily`/`thirty_day`; Robinhood card monthly cap | Fits RTS 12B channel-level limits; caps can only tighten; 24h cooling-off on increases (RTS 12D) | Same as A | Cap is a budgeting tool; no second bankroll | Medium |
| **C. Ring-fenced assistant sub-balance + caps + per-bet confirmation.** Customer moves money from main to assistant balance in the app; assistant sees all balances, bets only from the sub-balance | Robinhood MCP account (but as a sub-balance, not a second account); Coinbase bound wallet | NJ one-account rule → must be a sub-balance (**INFERRED**); transfers must count against deposit/loss limits; per-bet confirmation still needed | Same as A | "Second bankroll" optics; harder to explain; must be covered by self-exclusion and affordability | Higher (wallet and ledger changes) |
| **D. Ring-fenced balance + caps + auto-approve within caps** (no per-bet tap) | Robinhood MCP default (approvals off); Robinhood card "monthly limits ... required if you don't approve each purchase"; Coinbase autonomous mode | Conflicts with GLI-33 draft §6.4(c)/(d) unless a regulator treats a standing authorisation as consent; no per-bet device geolocation (**INFERRED**: not viable in US/Ontario); condition-based wagers only "where allowed" | ChatGPT: no standing permission; Anthropic: untested whether caps = HITL | Highest RG and regulator scrutiny | Highest |

**What would likely make it acceptable to regulators** (each item is tied to an existing rule or precedent; whether any regulator would accept the whole package is untested):
1. **Stricter-only:** assistant limits can be equal to or lower than account-level limits, never higher. Account limits stay the minimum (RTS 12B).
2. **Set only in the bet365 app, never by the assistant.** Increases need the request, 24 hours of cooling-off, and positive confirmation (RTS 12D). Decreases take effect immediately and may also be requested through the assistant (`legal.md` checklist §F). Robinhood precedent: "Only the customer can change this setting, in the Robinhood app".
3. **Per-bet confirmation in the bet365 app by default,** with device geolocation at that moment (GLI-33 §6.4, §4.5; GeoComply). The assistant can propose, read and cancel a pending proposal, but cannot approve (Robinhood pattern). Proposals expire quickly (Stripe: 30 minutes; for in-play, the price-change re-quote).
4. **Jurisdiction gate:** approvals locked on wherever a regulator requires it (Robinhood CA/CT crypto precedent). Any auto-approve only where a regulator has expressly allowed pre-authorised or condition-based wagers (GLI-33 §6.4(h)).
5. **One account:** a sub-balance or limit set inside the existing account, with no second account (N.J.A.C. 13:69O-1.3(c)). Main-to-assistant transfers treated consistently with deposit and loss limits (**INFERRED**).
6. **No money movement, limit increases or account changes through the assistant** (Robinhood's tool list has no transfer tools; `legal.md` §K).
7. **Audit trail per bet:** proposal ID, approval ID, approver device and location evidence, idempotency key, and timestamps. Limit history goes on statements (N.J.A.C. 13:69O-1.3(j)(5) requires "Self-imposed responsible gaming limit history"). This answers Massachusetts' "reconstruct why" question and FINRA's "track agent actions" (by analogy).
8. **Full RG coverage of both balances:** self-exclusion, time-outs, affordability and markers of harm (`legal.md` §2.9). Transparency that the user is dealing with an AI (GLI-33 chatbot disclosure; EU AI Act Art. 50).
9. **Declared in the T&Cs** as permitted third-party software (UKGC RTS 16B), with bet365's AI and bot clauses amended (`legal.md` §2.2).
10. **Regulator engagement before launch.** No regulator has issued rules on customer AI agents (`legal.md` §2.1). The first operator to file will set the precedent.

### 2.5 Open questions this research could not settle

- Robinhood: the OAuth scopes and consent screen; the expiry length of approvals; which trades "still require your approval" when approvals are off; whether any numeric per-agent caps exist server-side; the MCP's launch date; whether the Claude connector is a directory listing.
- Whether any gambling regulator would treat a customer-set assistant cap plus a standing authorisation as "consent/authorization" under GLI-33 §6.4(c).
- How deposit-limit and loss-limit accounting should treat transfers into an assistant sub-balance (UK, NJ, Ontario).
- Whether FanDuel's AceAI hands off to the normal bet slip or has its own confirmation, and what FanDuel told regulators about it.

---

## Sources (all accessed 2026-11-20 unless stated)

**Robinhood**
- Robinhood Agents product page: https://robinhood.com/us/en/agents/robinhood-agents/
- Agentic trading overview (MCP): https://robinhood.com/us/en/support/articles/agentic-trading-overview/
- Onboarding an external agent: https://robinhood.com/us/en/support/articles/onboarding-an-external-agent/
- Trading with your agent: https://robinhood.com/us/en/support/articles/trading-with-your-agent/
- Robinhood Agents overview: https://robinhood.com/us/en/support/articles/robinhood-agents-overview/
- Setting up an agent: https://robinhood.com/us/en/support/articles/setting-up-an-agent/
- Agentic Credit Card: https://robinhood.com/us/en/agentic-credit-card/ and https://robinhood.com/us/en/support/articles/agentic-credit-card/
- Newsroom listing (29 Sep 2026 item): https://robinhood.com/newsroom/
- Robinhood Trading MCP tool definitions, endpoint https://agent.robinhood.com/mcp/trading, as loaded in a connected Claude client on 2026-11-20 (definitions only; no account calls)

**Other agent payments and brokers**
- Stripe: https://docs.stripe.com/agents ; https://docs.stripe.com/agentic-commerce.md ; https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet.md ; https://docs.stripe.com/agentic-commerce/agents/link-agent-wallet/use-link-wallet-pay-online.md
- Coinbase: https://docs.cdp.coinbase.com/llms.txt ; https://docs.cdp.coinbase.com/coinbase-for-agents/wallet-mcp/skill.md ; https://docs.cdp.coinbase.com/coinbase-for-agents/wallet-mcp/references/execution-modes.md ; https://docs.cdp.coinbase.com/coinbase-for-agents/wallet-mcp/references/approval-mode.md
- Google AP2: https://ap2-protocol.org/
- Visa Intelligent Commerce: https://developer.visa.com/capabilities/visa-intelligent-commerce
- Alpaca MCP server: https://github.com/alpacahq/alpaca-mcp-server
- PayPal MCP server: https://developer.paypal.com/tools/mcp-server/
- OpenAI, Connected apps in ChatGPT: https://help.openai.com/en/articles/11487775
- FINRA 2026 Oversight Report, GenAI: https://www.finra.org/rules-guidance/guidance/reports/2026-finra-annual-regulatory-oversight-report/gen-ai

**Operators, suppliers, industry press**
- iGB, Waterhouse, agentic AI in sports betting (24 Sep 2026): https://igamingbusiness.com/tech-innovation/artificial-intelligence/leveraging-ai-agent-opportunity-sports-betting/
- iGB, ACMA AI report (22 Apr 2026): https://igamingbusiness.com/tech-innovation/australian-regulator-ai-adoption-gambling/
- iGB, Kambi AI World Cup (28 Sep 2026): https://igamingbusiness.com/sports-betting/product-technology-sports-betting/trading-transformed-kambi-first-fully-ai-powered-fifa-world-cup/
- iGB, DraftKings Q3 2026 (6 Nov 2026): https://igamingbusiness.com/sports-betting/draftkings-2026-q3-earnings/
- iGB, ECGC 2026 (20 Apr 2026): https://igamingbusiness.com/casino/gaming-in-transition-east-coast-gaming-congress-takes-on-ai-prediction-markets-new-competition/
- iGB, MEP Casa on AI (5 Nov 2026): https://igamingbusiness.com/strategy/mep-david-casa-urges-gambling-operators-not-to-replace-staff-with-ai-as-job-fears-grow/
- iGB, bet365 job cuts (9 Sep 2026): https://igamingbusiness.com/strategy/bet365-to-cut-340-jobs-tax-headwinds/
- iGB tag pages (FanDuel, DraftKings, Entain, bet365): https://igamingbusiness.com/tag/fanduel/ etc.
- SBR, Massachusetts AI letter (15 Oct 2026): https://www.sportsbookreview.com/news/massachusetts-asks-sportsbooks-how-ai-targets-bettors-oct-15-2026/
- SBR, DraftKings Q3 2026 (10 Nov 2026): https://www.sportsbookreview.com/news/draftkings-q3-2026-earnings-prediction-market-spending-nov-10-2026/
- SBR, Bron AI app lawsuit (18 Nov 2026): https://www.sportsbookreview.com/news/lebron-james-bron-ai-betting-app-lawsuit-nov-18-2026/
- Flutter results: https://www.flutter.com/investors/results-reports-and-presentations/ (Q4 2025 release 26 Feb 2026; Q1 2026 6 May 2026; Q2 2026 5 Aug 2026; Q3 2026 4 Nov 2026)
- Flutter press releases: https://www.flutter.com/news-and-insights/press-releases/
- evoke Annual Report 2025: https://www.evokeplc.com/application/files/6517/7852/9517/Annual_Report_and_Accounts_2025_Hyperlink.pdf
- Entain: https://www.entaingroup.com/ ; BetMGM: https://www.betmgminc.com/ ; Hard Rock Digital: https://www.hardrockdigital.com/
- Pinnacle API docs: https://github.com/pinnacleapi/pinnacleapi-documentation
- OpticOdds AI Connector: https://opticodds.com/sportsbook-ai
- GeoComply MCP (29 Sep 2026): https://www.geocomply.com/blog/geocomply-mcp-brings-risk-intelligence-and-decisioning-to-existing-ai-systems-2/
- GeoComply, Know Your Human (19 Nov 2026): https://www.geocomply.com/blog/ai-agent-verification-human-evidence/
- Sportradar developer portal: https://developer.sportradar.com/ ; Genius Sports: https://www.geniussports.com/ ; Kambi: https://www.kambi.com/news-insights/ ; The Odds API: https://the-odds-api.com/ ; SportsDataIO: https://sportsdata.io/
- NCPG news: https://www.ncpgambling.org/news/

**Law and standards**
- 31 U.S.C. §5362 (UIGEA definitions): https://www.law.cornell.edu/uscode/text/31/5362
- 18 U.S.C. §1084 (Wire Act): https://www.law.cornell.edu/uscode/text/18/1084
- N.J.A.C. 13:69O-1.3: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-3
- UKGC RTS 12 Financial limits (updated 30 Sep 2026): https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits
- GLI-33 v2.0 draft (30 Jun 2026): https://gaminglabs.com/wp-content/uploads/2026/06/EN-GLI-33-v2.0-DRAFT-2026-06-30.pdf (quotes via `legal.md`)
- Sibling docs: `legal.md`, `openai.md`, `anthropic.md`, `xai.md` in this folder
