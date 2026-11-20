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

## 3. Rules that are bet365's call

- **Approval surface.** The sandbox confirmation page is only for synthetic accounts. Obtain an approved bet365 customer approval contract and enforce identity, step-up, device location, consent and idempotency there. `requestApproval` is a stub; setting `CONFIRM_URL_TEMPLATE` alone does not create such a contract.
- **Assistant allowance.** This is a proposed feature modeled in the sandbox. No bet365 customer setting, storage owner or API for it has been verified. Decide whether to build it with product and regulatory owners before using it as a control.
- **Ceilings.** `ASSISTANT_MAX_STAKE` and `ASSISTANT_DAILY_STAKE` cap the whole channel.
- **Jurisdictions.** `src/jurisdiction/data.ts` is public research, not an approval. Internal wagering, cash out and promotions require an explicit reviewed `yes` override for each capability. Have the appropriate owners review the jurisdiction and product flow.
- **Auth.** The current customer sign-in estate is session and cookie based; there is no verified OAuth issuer for this MCP. Design a scoped token exchange with the authentication owner and implement verification in `src/auth/verify.ts` before setting `AUTH_ISSUER`. Keep deposits, withdrawals and raising limits out of tool scopes.

## 4. Check it

`npm test` runs the prototype suite when the required packages are available. Current dependency
resolution is blocked by the configured registry, so a green full suite has not yet been obtained.
Provider integrations need separate contract and system tests against approved development services.
