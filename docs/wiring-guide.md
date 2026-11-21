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

`BET365_ODDS_PROVIDER` and `BET365_ACCOUNT_PROVIDER` select implementations; selecting `internal`
before wiring them produces `NOT_WIRED` errors.

## 2. Map responses with the canonical table

Every canonical field is listed in the field table: the website's Wiring kit section, generated from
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
- **Ceilings.** `ASSISTANT_MAX_STAKE` and `ASSISTANT_DAILY_STAKE` cap the whole channel. They must be plain amounts (`1000`, not `1,000` or `£1000`): a value that doesn't read as one stops betting through the server and is reported by `/api/health`, so a typo can never remove a cap.
- **Edit Bet.** `edit_bet` needs `BettingProvider.editBet`, and that method must be one operation: close the bet at its value and stake that value on the remaining legs, or do nothing. The server does not cash out and re-stake in two steps, because the first can succeed and the second fail. bet365 values the bet as it edits, so honour both bounds the server sends: `minValue` (what the customer approved) and `maxValue` (the most the assistant may stake on one slip). An edit is treated as a slip of the bet's current value: the assistant allowance must be on, and the per-slip allowance, the per-slip ceiling, the in-play and bet-type rules and the customer's own limits apply. It does not need or use the day's allowance, because no new money is staked. That last rule is a product decision for bet365 to confirm.
- **At approval.** `executeQuote` re-reads the event, market, line and price for every leg. A game that has kicked off since the quote (by the feed's status or by the clock), a suspended market or a moved line stops the bet even at an unchanged price. A slip of several bets is only placed at the quoted prices.
- **Idempotency and lost answers.** `placeBet`, `cashOut` and `editBet` must be idempotent on the key they are given: a second call with the same key returns what the first did and does not act again. The server depends on it. Before it asks bet365 to act it records that it is about to; if the answer is then lost it never guesses. For a bet or an edit it looks the result up (`findByIdempotencyKey`, which must find bets made by `placeBet` and by `editBet`); for a cash out it repeats the same call with the same key and offer. Until the outcome is known, the customer is told to check My Bets, never that nothing happened. Once bet365 has acted, nothing afterwards (saving the request, the audit entry) can turn the result into a failure.
- **Bet history.** `listBets` takes dates, a sport, a result, a settled-since time and an `after` cursor (`BetHistoryQuery`). Bets can share a `placedAt`, so order ties by bet id and page on both. `get_betting_review` reads settled bets through it a page at a time and does the adding up itself, so there is nothing else to wire for the review. For it to be useful, settled bets need each leg's `sport`, `league`, `marketType` and `line`, the bet's `originalStake` after a partial cash out, and `closingPrice` where bet365 keeps one. The sandbox gives development accounts a synthetic season (`src/providers/sandbox/history.ts`) so this can be seen working.
- **The occasional offer.** On hosts that show no cards, a result may now and then carry an offer of a betting review (`src/suggestions.ts` lists the rules). It appears only when `AccountProvider.suggestionsAllowed` returns true. Wire that to the customer's marketing consent for this channel and to whatever flags stop marketing to a customer; the internal stub returns false, so nothing is offered until it is wired. The customer can stop the offers from the chat (`stop_suggestions`); nothing in the chat turns them back on, so if bet365 wants that it belongs in its own app (`allowSuggestionsAgain`). The wording is `SUGGESTION_BETTING_REVIEW_TEXT`, and `ASSISTANT_SUGGESTIONS=off` removes the offer for everyone. The offer reaches the model as a line of text in a tool result, which is the part a platform reviewer is most likely to question. Whether to make such an offer at all, to whom and in what words is a decision for the compliance and marketing owners.
- **What the customer agrees to at sign-in.** Each platform profile has `consent`. `all-at-sign-in` (today's setting everywhere) shows one consent screen with every scope, including placing bets. `step-up` asks only for the read scopes and display preferences first; the first call that needs more gets HTTP 403 `insufficient_scope` naming the scope, and the host sends the customer back to agree to that one thing. Step-up is the better design and Claude documents both halves of it, but it has not been tried with this server in a signed-in host: test it there, then switch the profile. Your authorization server has to honour the `scope` a host then asks for.
- **Odds format.** Every price in tool text, in the read-back, on the approval page and on cards is shown in the account's `oddsFormat` (`showPrice` in `src/canonical/price.ts`); someone not signed in sees decimal. `getAccount` must return the customer's real setting, and bet365's own approval surface must show the same format the assistant read out.
- **Browser origins.** The MCP endpoints refuse a request whose `Origin` header is not this site or a hostname in `MCP_ALLOWED_ORIGINS` (the MCP transport requires this check). AI hosts call from their own servers and send no `Origin`, so they are unaffected; a browser-based MCP client needs its hostname listed.
- **Jurisdictions.** `src/jurisdiction/data.ts` is public research, not an approval. Internal wagering, cash out and promotions require an explicit reviewed `yes` override for each capability. Have the appropriate owners review the jurisdiction and product flow.
- **Tokens and endpoints.** A token is for exactly one endpoint (`/mcp`, `/mcp/claude`, `/mcp/chatgpt` or `/mcp/grok`), named by the client's `resource` parameter. A client that sends none gets a token for the platform endpoint whose callback it registered (`defaultResourceFor`), or `/mcp` for any other callback. That is a stopgap: such a client pointed at a different endpoint from the one its callback implies gets 401. The clean fix is an issuer path per endpoint, which is a structural change for the owning team to decide.
- **Auth.** The current customer sign-in estate is session and cookie based; there is no verified OAuth issuer for this MCP. Design a scoped token exchange with the authentication owner and implement verification in `src/auth/verify.ts` before setting `AUTH_ISSUER`. Keep deposits, withdrawals and raising limits out of tool scopes.

## 4. Check it

`npm test` runs the prototype suite when the required packages are available. Current dependency
resolution is blocked by the configured registry, so a green full suite has not yet been obtained.
Provider integrations need separate contract and system tests against approved development services.
