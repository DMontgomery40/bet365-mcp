# Wiring the bet365 MCP server to bet365

This server already works end to end with development stand-ins. Moving it onto bet365's systems
is configuration plus six provider interfaces. Nothing in the tools, the approval flow, the
jurisdiction gate or the platform profiles needs to change.

## 1. The seams

`src/providers/types.ts` defines what the tools call. Each one is a bet365 service:

| Interface | What it is at bet365 | Development stand-in | Stub to fill in |
|---|---|---|---|
| `OddsProvider` | Sports tree, fixtures, markets, prices (pre-match and in-play), Bet Builder pricer, teaser tables | `dev-feed` (live bet365 prices) | `src/providers/internal/index.ts` `InternalOdds` |
| `AccountProvider` | Customer profile, balance service, the assistant allowance | `sandbox` | `InternalAccounts` |
| `BettingProvider` | Bet slip refresh, placement, My Bets, cash out, in-app approvals | `sandbox` | `InternalBetting` |
| `PromotionsProvider` | Offers, opt-ins, bonus bets wallet, boosts | `sandbox` | `InternalPromotions` |
| `SaferGamblingProvider` | Limits, time-outs, self-exclusion, pre-bet checks | `sandbox` | `InternalSaferGambling` |
| `LocationProvider` | Certified geolocation result for the customer's device session | `sandbox` | `InternalLocation` |

Switch each family with `BET365_ODDS_PROVIDER` and `BET365_ACCOUNT_PROVIDER`.

## 2. Map responses with the canonical table

Every canonical field is listed in the field table, [docs/canonical-fields.md](canonical-fields.md), generated from
`src/canonical/fields.ts`. Each row gives the field's type, the names it goes by elsewhere, and our
best guess at bet365's own name with a confidence:

- **confirmed:** from a public bet365 source.
- **observed:** seen in third-party material about bet365, such as odds providers or public write-ups of its web app.
- **guess:** inferred; check it before relying on it.

Turn a response into a canonical object with `mapFrom` (`src/canonical/map.ts`). The output is
validated, so a wrong mapping fails at the field it broke:

```ts
import { mapFrom, money, epochToIso } from '../../canonical/map'
import { Balance } from '../../canonical/schemas'

async getBalance(c: Caller) {
  const r = await balanceService.get(c.userId)          // your call
  return mapFrom(Balance, r, {
    currency: 'CurrencyCode',
    total: { from: 'Balance.Cash', transform: money('CurrencyCode') },
    withdrawable: { from: 'Balance.Withdrawable', transform: money('CurrencyCode') },
    bonusBets: { from: 'Balance.BonusBets', transform: money('CurrencyCode') },
    updatedAt: { from: 'Timestamp', transform: epochToIso },
  })
}
```

Transforms cover the usual differences: major units versus cents (`money`, `minorMoney`),
fractional, American or decimal odds (`fractionalToPrice` and friends), epoch versus ISO times,
flag values (`toBool`) and code tables (`enumMap`).

## 3. Rules that are bet365's call

- **Approval surface (most important).** Implement `BettingProvider.requestApproval` so a requested bet appears as a pending approval in the bet365 app, like Robinhood's trade approvals. bet365 already has the pattern: the bet365 Authenticator lets customers approve bets from their phone (see `docs/research/bet365-public.md`). That is where step-up sign-in and certified geolocation run, on the customer's device, and then your side calls `executeQuote`. Until then, set `CONFIRM_URL_TEMPLATE` to a bet365 web page that does the same.
- **Assistant allowance.** `AccountProvider.getAssistantAllowance` returns the customer's settings from the bet365 app:
  - It is off until the customer turns it on.
  - It sets per-slip and per-day budgets, in-play on or off, and allowed bet types.
  - It is a budget on the main balance, not a second wallet, so winnings never top it up.
  - It is stricter than, and counts towards, the account's own limits.
  - Every bet still needs approval: there is no unattended mode.
- **Ceilings.** `ASSISTANT_MAX_STAKE` and `ASSISTANT_DAILY_STAKE` cap the whole channel.
- **Jurisdictions.** `src/jurisdiction/data.ts` comes from `docs/research/legal.md`. Counsel can override any cell with `JURISDICTION_OVERRIDES`, without a deploy of code.
- **Auth.** Point `AUTH_ISSUER` at bet365's authorization server and verify its tokens in `src/auth/verify.ts` (JWKS or introspection; audience = this server's MCP URL). Keep the scopes in `src/auth/scopes.ts`: read and write are separate, and deposits, withdrawals and raising limits are deliberately absent.

## 4. Check it

`npm test` runs the end-to-end suite through a real MCP client: approvals, idempotency, price moves,
jurisdiction blocks, allowance, safer gambling, cash out, and the negative cases. Point the provider
factory at your implementations and the same suite becomes your conformance test.
