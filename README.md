# bet365 MCP

Prototype [Model Context Protocol](https://modelcontextprotocol.io/specification/2026-07-28) server for Claude, ChatGPT, Grok and Gemini. Its tools and canonical models cover:

- every bet365 sport (soccer, racing, greyhounds, tennis, cricket, darts, esports...), pre-match and in-play odds, live scores, player props, alternate lines, futures, price history, market search and racecards;
- bet slips: singles, parlays, same game parlays, round robins, teasers and system bets, with pending approvals, Edit Bet and Auto Cash Out;
- cash out;
- promotions, boosts and bonus bets;
- balance, statement, activity summary and the customer's assistant allowance;
- bet history by date, sport and result, and a betting review that adds a period up (net result, then the same by sport, market, bet type, odds, stake, month and timing);
- safer gambling tools, and a gambling-harm support tool that tells the assistant what to ask and what to do for each need.

The development sandbox demonstrates these flows with synthetic accounts. There is no live bet365 customer, wagering or approval integration. Customer data and wagering methods in the `internal` providers return `NOT_WIRED`; setting `AUTH_ISSUER` also rejects every token until verifier code is implemented. The allowance and customer approval flow are proposed designs, not existing bet365 features.

## What's here

| | |
|---|---|
| `src/tools/` | 42 MCP tools (sports questions and odds, betting, account, alerts, promotions, safer gambling and gambling-harm support) with schemas, annotations, scopes and nine cards. A request served cards lists 41 (`stop_suggestions` is only for requests served none); a request served none lists all 42. Each description is written once as parts and served in each lab's form (`docs/per-lab.md`, section 7) |
| `src/tools/lookup.ts` | `sports_lookup`, which answers a question about a sport, a team, a player, a fixture or a score with the facts and shows bet365's card for that game or player, and `stop_sports_cards`, which turns the cards off for a signed-in customer |
| `src/canonical/` | The canonical data model, the field table bet365 engineers map against (`fields.ts`), and the mapping helper (`map.ts`) |
| `src/providers/` | The seven seams bet365 wires: odds, account, betting, promotions, safer gambling, location, alerts. Includes the development stand-ins and the `internal` stubs |
| `src/betting/` | Sandbox quoting, approval and placement logic, with checks to reproduce in an owned integration |
| `src/prices.ts` | Who is shown bet365's prices: one rule for the sports card and every tool that returns a price. Prices are public information, shown to everyone signed in or not; they are withheld only where the law forbids showing odds through an assistant (a jurisdiction graded "no" for viewing odds), and then a tool still answers without them and says why |
| `src/sportsCards.ts` | When the sports card carries bet365's markets and when they are left off, the customer's switch to stop the cards, and the quiet period after `gambling_harm_support` |
| `src/suggestions.ts` | The rules for the occasional offers on hosts without cards: a betting review, and a team-news check (off unless bet365 allows it per customer) |
| `src/jurisdiction/` | Research matrix and explicit reviewed overrides required for internal wagering, cash out and promotions. Viewing odds is withheld only where graded "no" (three jurisdictions in the research); "unclear" shows prices, while betting, cash out, promotions and the account still need "yes" or "likely" |
| `src/platforms/` | One profile per AI platform (Claude, ChatGPT, Grok, Gemini, generic), each served at its own endpoint with its own auth style, vendor metadata and card setting, with alternatives kept as commented-out options |
| `src/auth/` | Development authorization server; external issuer verification is not implemented |
| `widgets/` | MCP Apps cards with an embedded logo and no network asset requests |
| `app/` | Prototype website and HTTP routes (`/mcp`, `/mcp/{claude,chatgpt,grok,gemini}`, OAuth, development approval pages) |
| `docs/` | The wiring guide and the research behind every decision |

## Two guides

Both are single self-contained HTML files (no network requests), served by the site and readable straight from disk:

- `public/briefing/overview.html` (`/briefing/overview.html`): the briefing for product, trading, marketing, compliance, legal, customer service and leadership. Why it is MCP, what a customer can and cannot do, the rules it keeps, and the decisions it needs.
- `public/briefing/engineering.html` (`/briefing/engineering.html`): the engineering guide. MCP as this server uses it, the request and money paths, sign-in, the per-host profiles, cards, the provider seams, every tool and setting, and the rules with the tests that hold them. Its reference tables are generated from the code: run `npm run guides` after changing tools, scopes, error codes or platform profiles.

## Endpoints

| Path | For | Cards | Tools listed | Notes |
|---|---|---|---|---|
| `/mcp` | Any MCP host | Follows the client: cards when it declares MCP Apps or sends no capabilities | 41 with cards, 42 without | Development sign-in prompted per tool (HTTP 401) |
| `/mcp/claude` | Claude | Follows the client: the hosted apps get cards; Claude Code, which declares no MCP Apps, gets text | 41 with cards, 42 without | Directory acceptance is unverified |
| `/mcp/chatgpt` | ChatGPT | Always | 41 | Current OpenAI policies prohibit real-money gambling without an explicit exception |
| `/mcp/grok` | Grok | Text unless the client declares MCP Apps (Grok Bot may); grok.com card rendering is not documented | 42 without cards, 41 with | Sign-in first |
| `/mcp/gemini` | Gemini & Antigravity | Follows the client: cards on Connected Apps (Gemini/Search), Antigravity App, and 2025-era clients (including Gemini CLI `0.67.0`, which gets main lines in text via `cardsByDefault`); pure text only for 2026-07-28 clients omitting MCP Apps | 41 with cards, 42 without | HTTP 401 per tool; Connected Apps Policy requires age-gating/verification for gambling and `data:` in widget CSP |

How each lab is served a sports question, and what is not known about each, is in `docs/per-lab.md`, section 17.

## How a bet happens

1. `quote_bet_slip` prices the slip and pins it on the server.
2. `place_bet(quoteId)` asks to place it. The assistant can't change it.
3. A development account approves on the prototype confirmation page. An owned bet365 approval surface and verified device location are integration work.
4. The sandbox re-checks its modeled account, limit and allowance state, and each leg's event, market, line and price as they are at that moment. Internal service equivalents must be implemented and validated.
5. The prototype uses idempotency and audit records; production persistence and reconciliation need review.

## Run it

```bash
npm ci
cp .env.example .env.local   # set ODDS_FEED_URL to an approved development feed
npm run dev                  # http://localhost:3365
npm test                     # end-to-end through a real MCP client
```

For the integration backlog and source evidence, see [docs/wiring-guide.md](docs/wiring-guide.md) and [docs/research/search365-internal.md](docs/research/search365-internal.md). Do not treat the prototype as ready for live wagering.

Production with real accounts needs a shared store (`KV_REST_API_URL`, `KV_REST_API_TOKEN`). Without one, money actions refuse, and the customer's own choices (stopping the cards or offers, the quiet period after `gambling_harm_support`) are not trusted to a store that forgets them: signed-in customers get no markets on sports answers and no offers, and the stop tools say the choice could not be saved (`docs/wiring-guide.md`, Storage).

Production mode serves routes only on exact hosts in `CORPORATE_DEV_HOSTS`; public hosts such as Vercel fail closed unless `ALLOW_PUBLIC_HOSTS=1` and the host is listed. The corporate ingress must enforce private-network access. The internal page also requires `SITE_INVITES` in production. See [docs/deployment/corporate-dev.md](docs/deployment/corporate-dev.md).

Logo sizes and the approved-asset access gap are recorded in [docs/brand-assets.md](docs/brand-assets.md).

## Research

All of it is in `docs/research/`, with sources, checked 20 November 2026:

- `openai.md`, `anthropic.md`, `xai.md` (20 November 2026), `google.md` and `apple.md` (23 November 2026): platform rules, widget runtimes, auth, and Apple iOS/macOS 27.3 Siri Shortcuts + Swift `AppIntents` blueprint.
- `mcp-protocol.md` (checked 21 November 2026): the parts of the MCP specification, its extensions and the SDK that this server uses, each with the exact quote and link. The code comments point at the same pages. Start here if MCP is new to you.
- `plugin-formats.md` (checked 21 November 2026): the plugin and skill package format of each host.
- `tool-descriptions.md` and `tool-selection-evidence.md` (21 November 2026): what each lab says about tool names, descriptions and server instructions, what their directories refuse, and what published tests show actually changes whether a model picks a tool. `test/triggering/` turns their evaluation design into an offline, per-lab proxy test.
- `../per-lab.md`: Claude, ChatGPT, Grok and Gemini side by side, with what this server does about each difference. Keep it current when a lab changes something.
- `legal.md` and `jurisdictions.json`: where an assistant may do what. This is not legal advice.
- `bet365-public.md` and `bet365-fields.json`: public field research; the curated table in `src/canonical/fieldRows.ts` supersedes guesses where internal evidence exists.
- `operators-and-agent-wallets.md`: other operators' AI connectors, and agent-wallet designs such as Robinhood's.
