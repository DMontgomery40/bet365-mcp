# bet365 MCP

bet365 for the AI assistants people already use. This is one [Model Context Protocol](https://modelcontextprotocol.io/specification/2026-07-28) server for Claude, ChatGPT and Grok. It covers:

- every bet365 sport (soccer, racing, greyhounds, tennis, cricket, darts, esports...), pre-match and in-play odds, live scores, player props, alternate lines, futures, price history, market search and racecards;
- bet slips: singles, parlays, same game parlays, round robins, teasers and system bets, with pending approvals, Edit Bet and Auto Cash Out;
- cash out;
- promotions, boosts and bonus bets;
- balance, statement, activity summary and the customer's assistant allowance;
- safer gambling tools, and a gambling-harm support tool that tells the assistant what to ask and what to do for each need.

Every bet is approved by the customer on bet365, and every capability follows the rules where the customer is.

## What's here

| | |
|---|---|
| `src/tools/` | 40 MCP tools (sports and odds, betting, account, promotions, safer gambling and gambling-harm support) with schemas, annotations, scopes and cards |
| `src/canonical/` | The canonical data model, the field table bet365 engineers map against (`fields.ts`), and the mapping helper (`map.ts`) |
| `src/providers/` | The six seams bet365 wires: odds, account, betting, promotions, safer gambling, location. Includes the development stand-ins and the `internal` stubs |
| `src/betting/` | Quoting, approval on bet365, and placement that re-checks everything at the moment of the bet |
| `src/jurisdiction/` | The capability matrix from the legal research, with counsel overrides |
| `src/platforms/` | One profile per AI platform (Claude, ChatGPT, Grok, generic), each served at its own endpoint, with alternatives kept as commented-out options |
| `src/auth/` | OAuth 2.1 resource server, plus a development authorization server (PKCE, dynamic registration, client ID metadata documents) |
| `widgets/` | MCP Apps cards: one small script, no network access |
| `src/http/router.ts` | Every HTTP route as one web-standard handler: `/mcp`, `/mcp/{claude,chatgpt,grok}`, OAuth, approvals, health |
| `api/index.js` | The Vercel Function entry; `scripts/serve.ts` runs the same router on plain Node |
| `docs/` | The wiring guide, the field table and tool list (generated from code), and the research behind every decision |

Runtime dependencies: `@modelcontextprotocol/server` and `zod`. No framework, no native binaries.

## Endpoints

| Path | For | Notes |
|---|---|---|
| `/mcp` | Any MCP host | All tools; sign-in prompted per tool (HTTP 401) |
| `/mcp/claude` | Claude | All tools; cards; designed to Anthropic's Software Directory Policy §4.A (a written exception is still needed) |
| `/mcp/chatgpt` | ChatGPT | All tools; cards; OpenAI's per-tool auth metadata. Plugin guidelines §5.2 list sportsbook wagers next to investment trades, and Robinhood's MCP trades real money in ChatGPT, so a public listing is a partner sign-off with OpenAI, not a ban |
| `/mcp/grok` | Grok | All tools; text only; sign-in first |

## How a bet happens

1. `quote_bet_slip` prices the slip and pins it on the server.
2. `place_bet(quoteId)` asks to place it. The assistant can't change it.
3. The customer approves it on bet365. The target design is a pending approval in the bet365 app, like Robinhood's trade approvals; the fallback is a signed, single-use link. Step-up sign-in and geolocation happen there.
4. At that moment the server re-checks jurisdiction, location, account status, self-exclusion, limits, the customer's assistant allowance, bet365's channel ceilings and live prices.
5. One quote becomes at most one bet, and everything goes to an audit trail. The assistant can cancel a pending bet but never approve one.

## Run it

```bash
npm install
ODDS_FEED_URL=... npm run dev     # http://localhost:3365/mcp
npm test                           # end-to-end through a real MCP client
npm run docs                       # regenerate docs/canonical-fields.md and docs/tools.md
```

To go live on bet365's systems, see [docs/wiring-guide.md](docs/wiring-guide.md).

## Research

All of it is in `docs/research/`, with sources, checked 20 November 2026:

- `openai.md`, `anthropic.md`, `xai.md`: platform rules, widget runtimes and auth.
- `legal.md` and `jurisdictions.json`: where an assistant may do what. This is not legal advice.
- `bet365-public.md` and `bet365-fields.json`: what's publicly known about bet365's field names and products.
- `operators-and-agent-wallets.md`: other operators' AI connectors, and agent-wallet designs such as Robinhood's.
