# Search365 internal evidence map

Checked 20 November 2026 through the read-only Search365 MCP. These documents are evidence of
particular service and data contracts. They are not deployment instructions or authorization to
connect to customer systems. Field-level citations and service contexts live in
`src/canonical/fieldRows.ts`.

| Area | Internal source | What it establishes | Still unresolved |
|---|---|---|---|
| Account and session | [PlacementAPI user model](https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go) | User ID, ISO currency, country/state IDs, sportsbook and activation statuses, session odds format and geolocation state | Owned status code tables, display-name policy, jurisdiction lookup and a supported MCP identity contract |
| Fixture and participant | [BetslipDataAPI model](https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go) | Fixture, competition, participant, handicap and odds fields used by PlacementAPI | General catalog/search contract, market lifecycle, pricing units and live-feed ownership |
| Receipt | [Standard Receipt Analysis](https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis) | Scoped receipt tags including `br` display reference, `bt` bet type, `ts` total stake, `st` bet-item stake and `re` potential return | Stable internal bet ID, settled payout, My Bets lifecycle and cash-out offer contract |
| Balance | [User Total Balance](https://confluence/spaces/CORDDBA/pages/304059606/User+Total+Balance+UTB) | Aggregate total, withdrawable and pending bet amounts | Bonus-bet wallet and canonical update timestamp; bonus balance is a different concept |
| Responsible gambling | [RGDD Service](https://confluence/spaces/CSUPRG/pages/161481781/RGDD+Service) and [RGDD API mapping](https://confluence/spaces/~jwalinmaniar/pages/516605310/RGDD+API+Complete+Endpoint+to+Stored+Procedure+Mapping) | RGDD derives permissions such as `AllowPlaySports` from multiple statuses and a rule matrix; `UserTimeOutStatus.TimeOutExpireDate` is stored separately from `TimeOutStatus` | Exact exclusion, verification and limit mappings for this MCP; permission freshness contract |
| Authentication | [PAM Authentication Architecture - Current state Discovery](https://confluence/spaces/~snarayanasamy/pages/716686739/PAM+Authentication+Architecture+-+Current+state+Discovery) | Current customer journey is session and cookie based, with authapi/signinapi/session-management roles | OAuth issuer, scoped MCP token exchange, verifier and customer approval contract. This page is a draft and needs owner validation |
| Cash out | [Close Bet Document](https://gitlab.com/hillsidetech/sports-platform/cos-wiki/-/wikis/Cash-Out-Services/Development/BetsWebAPI-Close-Bet-Document) and [Cash Out solution](https://gitlab.com/hillsidetech/sports-platform/pnc/wiki/-/wikis/Solutions/PRJBERE---Betslip-Replacement/PRJBERE-Solution/Cash-Out) | A settlement document distinguishes gross/net close-bet value, tolerance, full/partial paths and bet-credit stakes; the second source covers one replacement solution's scope | Customer-facing offer amount, stable offer ID, expiry and current global product support. One solution's exclusions do not prove a feature is retired |
| MCP security | [Security Guidance for AI Tools, Agents, MCPs and IDE Extensions](https://confluence/spaces/INFOSEC/pages/422153847/Security+Guidance+for+AI+Tools+Agents+MCPs+and+IDE+Extensions) | Internal review guidance for MCP integrations | Required approval and deployment conditions for this specific service |

The table deliberately leaves fields blank when no source proves a mapping. In particular,
`Receipt.BetReference` is a display reference, `Receipt.ToReturn` is a potential return,
`ActiveBonusBalance` is not a bonus-bet wallet, and RGDD play permission is not itself a
self-exclusion boolean.

## Integration work before a live service

1. Confirm current contracts with the owning teams for odds, betslip placement, account,
   balance, My Bets, Cash Out, promotions, RGDD and location. Implement the `internal` providers.
2. Define an approved, customer-scoped token exchange and verify issuer, audience, expiry,
   signature and scopes. `AUTH_ISSUER` currently rejects all tokens.
3. Agree on a customer approval and device location flow. The prototype confirmation page and
   assistant allowance are not verified bet365 product features.
4. Obtain explicit reviewed jurisdiction decisions for wagering, Cash Out and promotions, then
   test the owned services in a non-production environment. Public research grades do not enable
   those capabilities on internal providers.
5. Resolve package availability in the approved registry and run build, typecheck, full tests and
   deployment verification. Only the standalone dependency-free checks currently run locally.
