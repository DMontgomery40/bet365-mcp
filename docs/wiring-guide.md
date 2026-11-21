# Wiring the bet365 MCP server to bet365

The development sandbox exercises the prototype flows with synthetic accounts. Integration with
bet365 services is unfinished. Every method in `src/providers/internal/index.ts` throws
`NOT_WIRED`, and `AUTH_ISSUER` currently causes all bearer tokens to be rejected. Changes to the
provider implementations, token verifier, approval flow and possibly the canonical model will be
required after service owners confirm contracts. See [Search365 internal evidence](research/search365-internal.md).

## 1. The seams

`src/providers/types.ts` defines proposed interfaces. They do not each identify one confirmed
bet365 service:

| Interface | What it is at bet365 | Development stand-in | Stub to fill in |
|---|---|---|---|
| `OddsProvider` | Sports tree, fixtures, markets, prices (pre-match and in-play), Bet Builder pricer, teaser tables | `dev-feed` (configured development feed) | `src/providers/internal/index.ts` `InternalOdds` |
| `AccountProvider` | Customer profile, balance; assistant allowance is a proposed feature | `sandbox` | `InternalAccounts` |
| `BettingProvider` | Bet slip refresh, placement, My Bets, cash out, in-app approvals | `sandbox` | `InternalBetting` |
| `PromotionsProvider` | Offers, opt-ins, bonus bets wallet, boosts | `sandbox` | `InternalPromotions` |
| `SaferGamblingProvider` | Limits, time-outs, self-exclusion, pre-bet checks | `sandbox` | `InternalSaferGambling` |
| `LocationProvider` | Certified geolocation result for the customer's device session | `sandbox` | `InternalLocation` |
| `AlertsProvider` | Customer-set alerts, watched and sent by bet365's notifications service through the bet365 app | `sandbox` (checks on read, writes to a log) | `InternalAlerts` |

`BET365_ODDS_PROVIDER` and `BET365_ACCOUNT_PROVIDER` select implementations; selecting `internal`
before wiring them produces `NOT_WIRED` errors.

## 2. Map responses with the canonical table

Every canonical field is listed in the field table: the website's Canonical fields section, generated from
`src/canonical/fields.ts`. Each row gives the field's type, the names it goes by elsewhere, and our
source-specific bet365 name where there is evidence, plus its source and context:

- **internal:** documented in an internal bet365 service or data model. Confirm the contract and its owning service before use elsewhere.
- **confirmed:** from a public bet365 source.
- **observed:** seen in third-party material about bet365, such as odds providers or public write-ups of its web app.
- **guess:** inferred; check it before relying on it.

Use `mapFrom` (`src/canonical/map.ts`) after the owning service and source units are confirmed.
For example, ECDB `UserTotalBalance.TotalBalance` and `WithdrawableBalance` are candidates for
canonical `Balance.total` and `Balance.withdrawable`. `Balance.bonusBets` needs a separate bonus
bet wallet source, and `Balance.updatedAt` needs a verified timestamp source. The current
`Balance` schema requires those fields, so this partial mapping is not ready to execute.

Transforms cover the usual differences: major units versus cents (`money`, `minorMoney`),
fractional, American or decimal odds (`fractionalToPrice` and friends), epoch versus ISO times,
flag values (`toBool`) and code tables (`enumMap`).

**Prices are exact in one format.** Each price transform records which format is the true price
(`Price.exact`), and `src/canonical/price.ts` works out returns from that format with integer
arithmetic: £100 at 1/3 returns £133.33, not the £133.00 that the rounded 1.33 would give. The
decimal, American and fractional values shown are for display. A parlay's return is the stake
times every leg's true price, rounded down once (`parlayReturn`); its combined price is rounded and
is never used for money. Where bet365's bet slip service is wired (`priceSlip`) its figures replace
all of this. Map bet365 prices from their fractions (`fractionalToPrice`). A decimal price is
taken as given to four places, so only use `decimalToPrice` where the decimal is the price the
customer is quoted, not a rounding of something else.

## 3. Rules that are bet365's call

- **Approval surface.** The sandbox confirmation page is only for synthetic accounts. Obtain an approved bet365 customer approval contract and enforce identity, step-up, device location, consent and idempotency there. `requestApproval` is a stub; setting `CONFIRM_URL_TEMPLATE` alone does not create such a contract.
- **Assistant allowance.** This is a proposed feature modeled in the sandbox. No bet365 customer setting, storage owner or API for it has been verified. Decide whether to build it with product and regulatory owners before using it as a control.
- **Ceilings.** `ASSISTANT_MAX_STAKE` and `ASSISTANT_DAILY_STAKE` cap the whole channel. They must be plain amounts (`1000`, not `1,000` or `£1000`): a value that doesn't read as one stops betting through the server and is reported by `/api/health`, so a typo can never remove a cap. The per-slip caps (`ASSISTANT_MAX_STAKE` and the customer's per-slip allowance) apply to the size of a slip whether it is staked in cash or with a bonus bet; the daily budgets (`ASSISTANT_DAILY_STAKE` and the allowance's `perDay`) and the customer's own wager limits count cash only. Both are checked when the slip is quoted and again at approval.
- **Edit Bet.** `edit_bet` needs `BettingProvider.editBet`, and that method must be one operation: close the bet at its value and stake that value on the remaining legs, or do nothing. The server does not cash out and re-stake in two steps, because the first can succeed and the second fail. bet365 values the bet and prices the kept legs as it edits, so check them at that moment against every bound the server sends, and refuse rather than re-stake on worse terms than the customer approved (the server then asks them again): `minValue` (the value they approved), `keptLegs` (each kept leg at the price they were shown or better, on the same line; a line that has gone counts as moved), `minReturn` (the return they were shown: the kept legs priced as a new slip of their kind would be, so legs from one game by the same game parlay pricer; legs that can't be priced that way stop the edit) and `maxValue` (the most the assistant may stake on one slip, already lowered to what is left of the customer's own wager limits). Refuse with `PRICE_CHANGED` for the first three and `STAKE_TOO_HIGH` for the last. An edit is treated as a slip of the bet's current value: the assistant allowance must be on, and the per-slip allowance, the per-slip ceiling, the in-play and bet-type rules and the customer's own limits apply. It does not need or use the day's allowance, because no new money is staked. That last rule is a product decision for bet365 to confirm.
- **At approval.** `executeQuote` re-reads the event, market, line and price for every leg. A game that has kicked off since the quote (by the feed's status or by the clock), a suspended market or a moved line stops the bet even at an unchanged price. A slip of several bets is only placed at the quoted prices. A same game parlay is priced again through the path its quote took (`priceSameGameParlay`, then `priceSlip` where wired) and the price-change policy is applied to that combined price: worse stops it, better is placed at the new price only under `accept_better`, and one that can't be priced again stops. The policy can be changed by asking again until the customer first tries to approve; `place_bet` returns the one in force.
- **Idempotency and lost answers.** `placeBet`, `cashOut` and `editBet` must be idempotent on the key they are given: a second call with the same key returns what the first did and does not act again. The server depends on it. Before it asks bet365 to act it records that it is about to; if the answer is then lost it never guesses. For a bet or an edit it looks the result up (`findByIdempotencyKey`, which must find bets made by `placeBet` and by `editBet`); for a cash out it repeats the same call with the same key and offer. Until the outcome is known, the customer is told to check My Bets, never that nothing happened. Once bet365 has acted, nothing afterwards (saving the request, the audit entry) can turn the result into a failure.
- **Bet history.** `listBets` takes dates, a sport, a result, a settled-since time and an `after` cursor (`BetHistoryQuery`). Bets can share a `placedAt`, so order ties by bet id and page on both. `get_betting_review` reads settled bets through it a page at a time and does the adding up itself, so there is nothing else to wire for the review. For it to be useful, settled bets need each leg's `sport`, `league`, `marketType` and `line`, the bet's `originalStake` after a partial cash out, and `closingPrice` where bet365 keeps one. The sandbox gives development accounts a synthetic season (`src/providers/sandbox/history.ts`) so this can be seen working.
- **The occasional offers.** On hosts that show no cards, a result may now and then carry an offer of extra help (`src/suggestions.ts` lists the rules): a review of the customer's past bets, on a result about their bets or activity; or a check of the latest team news, on a game starting within two days that they have just looked up, never on a bet slip. Either appears only when `AccountProvider.suggestionsAllowed` returns true. Wire that to the customer's marketing consent for this channel and to whatever flags stop marketing to a customer; the internal stub returns false, so nothing is offered until it is wired. The customer can stop every offer from the chat (`stop_suggestions`); nothing in the assistant can turn them back on. `ASSISTANT_SUGGESTIONS` chooses the kinds (`on`, `off`, or a list), so the team-news offer can be left out on its own; that one is the closer of the two to prompting a bet, and whether to make it at all is a compliance decision. On hosts with cards there is no offer: the bets card has a "Review my season" button and the event card a "Check team news" button, which only put the request in the customer's message box. The team-news check itself is done by the assistant with its own search, under the rules in `skills/bet365-team-news`; this server looks nothing up and passes on no news.
- **Sports questions and the card.** `sports_lookup` (`src/tools/lookup.ts`) answers a question about a sport, a team, a player, a fixture or a score with the facts (fixtures, start times in the customer's time zone or UTC when not signed in, live scores, a player's live or next game) and shows bet365's card for that game or player: a player's markets for their next game, a game's main markets, a league's headline market per game, and for a live game the score and the in-play prices where `OddsProvider.capabilities.inPlayPrices` is true. Where a request is served no cards (decided per request from what the client declares, `cardsFor` in `src/platforms/index.ts`), a few main lines go in the result text instead. A line on a game is public information, so the prices are shown to everyone, signed in or not, with no age, sign-in or marketing-consent gate. The markets are left off, and the question is still answered with the facts only, when: the signed-in account is self-excluded, on a time-out, restricted or closed (`getAccount`'s `status`, checked in `gate` in `src/tools/lookup.ts`); the customer has told the assistant gambling is harming them (`gambling_harm_support` in `src/tools/support.ts` starts a 90-day quiet period with `quietSportsCards`); the customer has turned the cards off (`stop_sports_cards`; both read by `sportsCardsHeld` in `src/sportsCards.ts`); viewing odds through an assistant is not available where a signed-in customer is (`availability.can.view_odds`, from `availabilityFor` in `src/tools/define.ts`); or the account, availability or the store cannot be read (fails closed). Where the feed lists no markets for the game, or it is live and the odds service has no in-play prices, there are none to show. The result's `markets.reason` names which case applies. `stop_sports_cards` is one-way from the assistant: no tool turns the cards back on. bet365's own surfaces call `allowSportsCardsAgain(userId)` (`src/sportsCards.ts`) when the customer asks there; a quiet period after `gambling_harm_support` still runs its course. `getAccount` must report exclusions and time-outs in `status` for the first case to hold. The rule about promotions is unchanged: the card and the text never carry promotions, boosts or bonus bets.
- **What the customer agrees to at sign-in.** Each platform profile has `consent`. `all-at-sign-in` (today's setting everywhere) shows one consent screen with every scope, including placing bets. `step-up` asks only for the read scopes and display preferences first; the first call that needs more gets HTTP 403 `insufficient_scope` naming the scope, and the host sends the customer back to agree to that one thing. Step-up is the better design and Claude documents both halves of it, but it has not been tried with this server in a signed-in host: test it there, then switch the profile. Your authorization server has to honour the `scope` a host then asks for.
- **Odds format.** Every price in tool text, in the read-back, on the approval page and on cards is shown in the account's `oddsFormat` (`showPrice` in `src/canonical/price.ts`); someone not signed in sees decimal. `getAccount` must return the customer's real setting, and bet365's own approval surface must show the same format the assistant read out.
- **Rate limits.** Each signed-in customer has two budgets a minute through the assistant: `RATE_LIMIT_READS_PER_MINUTE` for read-only tools (default 120) and `RATE_LIMIT_WRITES_PER_MINUTE` for everything else (default 20). Over budget, the tool does not run and the model is told how many seconds to wait. Set the numbers with the teams that run the services behind the providers; they are not a substitute for those services' own limits. Calls with no signed-in customer are not counted, because they all arrive from the AI host's servers. If the store fails while counting, the call goes through.
- **Storage.** Production needs a shared store that survives restarts: quotes, pending approvals, idempotency records, rate-limit counters and locks live there (`KV_REST_API_URL` and `KV_REST_API_TOKEN`, Redis over REST, or another `Store` in `src/store/index.ts` with the same atomic operations). With real accounts and no shared store, `/api/health` answers 503 and `place_bet`, `cash_out`, `edit_bet` and `set_auto_cash_out` refuse, because an idempotency record lost in a restart could place a bet twice.
- **Browser origins.** The MCP endpoints refuse a request whose `Origin` header is not this site or a hostname in `MCP_ALLOWED_ORIGINS` (the MCP transport requires this check). AI hosts call from their own servers and send no `Origin`, so they are unaffected; a browser-based MCP client needs its hostname listed.
- **Alerts.** `create_alert`, `list_alerts` and `delete_alert` let a customer ask to be told when a bet settles, a cash out value is reached, an event is about to start or a price is reached. bet365 does the watching and the telling, through its own app. Without the Events extension an MCP server only answers requests, so an assistant only learns that something triggered by calling `list_alerts` (a host's own scheduled task can do that when the customer sets one up). Four things are yours to decide and to enforce in the service behind `AlertsProvider`:
  - *Which kinds each customer may set* (`kindsFor`). `price` and `event_start` are messages about something to bet on, so they belong with the customer's contact preferences; the stub returns none, so nothing can be set until this is wired.
  - *What a notification says.* It states what happened, with no link to a bet slip and no suggestion to bet. The server writes each alert's wording when it is set; the model never does.
  - *Self-exclusion and time-outs.* Self-exclusion or closing the account deletes the customer's alerts. A time-out holds them. Nothing may start arriving again when an exclusion ends.
  - *The cap* (`maxActive`), and how long an alert lasts. The server sets each alert's `expiresAt`: a price or event alert lasts until its event starts, however far off; an alert on a bet lasts until the bet settles, with a backstop a year after it was set so nothing waits for ever. The customer is told that date when an alert is set and whenever it is listed, so the service must not end one sooner.
  The service behind `AlertsProvider` must enforce the cap and reject or merge duplicate alerts itself, because alerts set in bet365's own app never pass through this server's lock.
  The server refuses to set an alert on an account that is not active, on a condition that has already happened or cannot happen, or for a connection without the `account:preferences` scope (and `bets:read` for alerts about bets).
  MCP now has an [Events extension](https://modelcontextprotocol.io/extensions/events/overview) (SEP-3415: `events/list`, `events/poll`, `events/stream`, `events/subscribe`) that could carry these to a host instead of the host polling. It is in beta, the SDK does not implement it, and of the three hosts only ChatGPT supports it, with webhook delivery only. When it is worth adding, the mapping is direct: each alert kind is an event type, `events/poll` reads the same log `getAlertLog` reads, and `events/subscribe` has bet365's notifications service call the host's webhook. The push through the bet365 app stays either way, because it reaches the customer when no assistant is open.
- **Jurisdictions.** `src/jurisdiction/data.ts` is public research, not an approval. Internal wagering, cash out and promotions require an explicit reviewed `yes` override for each capability. Have the appropriate owners review the jurisdiction and product flow. `JURISDICTION_OVERRIDES` must be an object of capability grades by jurisdiction code (`{"GB":{"place_in_play":"no"}}`). A value that is set and doesn't read as one fails closed: `/api/health` answers 503 and names it, and until it is fixed everything an override could restrict (the account, betting, cash out, promotions) is off through assistants everywhere, with only odds left on. An override meant to tighten a rule can never be lost without a sound.
- **Tokens and endpoints.** A token is for exactly one endpoint (`/mcp`, `/mcp/claude`, `/mcp/chatgpt` or `/mcp/grok`), named by the client's `resource` parameter. A client that sends none gets a token for the platform endpoint whose profile lists the exact callback it uses (`defaultResourceFor`), or `/mcp` for any other callback, including other callbacks on the same site. That is a stopgap: such a client pointed at a different endpoint from the one its callback implies gets 401. The clean fix is an issuer path per endpoint, which is a structural change for the owning team to decide.
- **Auth.** The current customer sign-in estate is session and cookie based; there is no verified OAuth issuer for this MCP. Design a scoped token exchange with the authentication owner and implement verification in `src/auth/verify.ts` before setting `AUTH_ISSUER`. Keep deposits, withdrawals and raising limits out of tool scopes.

## 4. Check it

`npm test` runs the prototype suite when the required packages are available. With them installed it
passed in full (147 tests) on 21 November 2026; where the configured registry blocks dependency
resolution, it cannot run.

`npm run test:contract` checks providers against the promises in `src/providers/types.ts` and the ones
the server relies on (`test/contract/suite.ts`, one test per clause): canonical shapes, money in whole
minor units of the account's currency, price formats that agree; `resolveSelections` returning exactly
what was asked; `placeBet`, `cashOut` and `editBet` idempotent on their key, and `findByIdempotencyKey`
finding what they made; `listBets` order, ties, paging and filters; refusals with the documented error
codes; tighten-only allowance and limits; `assertCanBet` in each safer-gambling state; one-shot alerts,
held by a time-out and deleted by self-exclusion; and no customer seeing another's bets, money,
settings or alerts.

It runs against the sandbox and the fixture odds in `test/contract/sandbox.test.ts`, in under a
second. The sandbox keeps every clause; a clause an implementation does not keep yet can be listed
in its `knownGaps`, and reports as todo. The
internal stubs are not run through it; `test/contract/internal.test.ts` checks that each one throws
`NOT_WIRED` or answers no. To check your implementation, copy the commented template at the bottom of
that file: your providers, fresh test customers, open selections on test events, and hooks into your
test tools to settle a bet, move or suspend a price, start an event, and withdraw consent or
self-exclude a customer. A clause whose hook is missing reports as skipped. Run it only against a test
environment, because it places, cashes out and edits bets.

It cannot check what sits outside these interfaces: bet365's approval surface, certified
geolocation, real settlement, the notifications alerts send through the bet365 app, or the alert cap
and duplicate check across channels. Those need system tests against approved development services.
