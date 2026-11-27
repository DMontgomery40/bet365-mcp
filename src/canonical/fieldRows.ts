// Seeded on 2026-11-20 from docs/research/bet365-fields.json, then curated. One row per canonical
// field (test/fields.test.ts enforces it). Confidence: internal = internal bet365 source in the
// named service context; confirmed = public bet365 source; observed = third-party material about
// bet365 (odds providers, public write-ups of its web app); guess = inferred.
import type { FieldRow } from './fields'

export const FIELD_ROWS: Record<string, FieldRow> = {
  "Account.accountId": {
    "bet365": {
      "name": "User.ID (id)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI user model"
    },
    "aliases": [
      "patron account",
      "player account"
    ],
    "note": "Numeric customer User ID. It is not the login username."
  },
  "Account.displayName": {
    "bet365": {
      "name": "Session.UserName (se.un)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "BetslipUserAPI response consumed by PlacementAPI"
    },
    "aliases": [
      "unem (login form field)"
    ],
    "note": "Session username is available; confirm whether it is appropriate as a customer display name."
  },
  "Account.status": {
    "bet365": {
      "name": "User.SportsbookAccountStatus (sa) + PlacementData.SportsActivationStatus (pd.sa)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI user and placement models"
    },
    "aliases": [
      "suspended mode",
      "dormant / deactivated",
      "Verification pending"
    ],
    "note": "No single accountStatus field represents the canonical status. Combine sportsbook account, product activation and RGDD permissions before allowing sports play.",
    "transform": "owned status and permission code tables"
  },
  "Account.jurisdiction": {
    "bet365": {
      "name": "User.AccountCountryID (ci) + DetermineStateID() (cs)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI user model"
    },
    "aliases": [
      "bet365-nj (bookmaker slug)",
      "bet365_au (bookmaker key)"
    ],
    "note": "ci/cs are numeric IDs, not ISO jurisdiction codes. DetermineStateID prefers Session.ActiveStateID over AccountCountryStateID; convert with an approved country/state table.",
    "transform": "country/state ID lookup to canonical jurisdiction code"
  },
  "Account.currency": {
    "bet365": {
      "name": "User.CurrencyISOCode (cc)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI user model"
    },
    "aliases": [
      "currency"
    ],
    "note": "ISO currency code is explicit; User.CurrencyID (cu) is a separate numeric field."
  },
  "Account.oddsFormat": {
    "bet365": {
      "name": "Session.OddsTypeID (se.ot)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI session model"
    },
    "aliases": [
      "oddsFormat",
      "odds_format"
    ],
    "note": "Map numeric odds type IDs to fractional, decimal or American using the owned code table.",
    "transform": "enumMap: odds type ID to canonical display format"
  },
  "Account.verified": {
    "aliases": [
      "Verification pending",
      "age and identity verification"
    ],
    "note": "No verified one-field KYC mapping. PlacementAPI uses several activation, RGDD and step-up statuses; the account owner must define the canonical verified rule."
  },
  "Balance.currency": {
    "bet365": {
      "name": "currencyCode",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "currency"
    ],
    "note": "Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (https://www.agco.ca/book/export/html/245361 5.76). No currency-symbol field seen publicly."
  },
  "Balance.total": {
    "bet365": {
      "name": "UserTotalBalance.TotalBalance",
      "confidence": "internal",
      "source": "https://confluence/spaces/CORDDBA/pages/304059606/User+Total+Balance+UTB",
      "context": "ECDB UserTotalBalance"
    },
    "aliases": [
      "totalBalance via Locator.user.getBalance()"
    ],
    "note": "Aggregated balance includes in-flight changes. ECDB.User.Balance and BonusBalance are committed values; do not treat them as equivalent.",
    "transform": "money(currency): verify source units before conversion"
  },
  "Balance.withdrawable": {
    "bet365": {
      "name": "UserTotalBalance.WithdrawableBalance",
      "confidence": "internal",
      "source": "https://confluence/spaces/CORDDBA/pages/304059606/User+Total+Balance+UTB",
      "context": "ECDB UserTotalBalance"
    },
    "aliases": [
      "Withdrawable Balance (UI label)",
      "WD"
    ],
    "note": "Withdrawable cash balance is committed only. PlacementAPI also receives PlacementData.WithdrawableBalance (pd.wb), which is a separate service view.",
    "transform": "money(currency): verify source units before conversion"
  },
  "Balance.bonusBets": {
    "aliases": [
      "Bonus Bets (US label)",
      "Bet Credits (UK label)",
      "créditos de apuesta (ES)"
    ],
    "note": "No confirmed bonus-bet wallet field. ActiveBonusBalance (PlacementData.bo), User.BonusBalance and DepositBonusBalance have different meanings; do not merge them into bonusBets.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Balance.pendingBets": {
    "note": "In-flight cash stake amount; the bet-credit path uses PendingBetAmountForFreeBets and needs a jurisdiction-aware mapping.",
    "transform": "money(currency): verify source units before conversion",
    "bet365": {
      "name": "UserTotalBalance.PendingBetAmount",
      "confidence": "internal",
      "source": "https://confluence/spaces/CORDDBA/pages/304059606/User+Total+Balance+UTB",
      "context": "ECDB UserTotalBalance"
    }
  },
  "Balance.updatedAt": {
    "note": "No verified balance update timestamp in the reviewed source contract. Do not map a push configuration flag as a timestamp.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Event.id": {
    "bet365": {
      "name": "ParticipantSelection.FixtureID (pt[].fi)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI load request"
    },
    "aliases": [
      "FI (FIXTURE_PARENT_ID)",
      "bet365_id",
      "bookmaker_event_id",
      "f (slip key)",
      "eventId"
    ],
    "note": "FixtureID identifies the concrete fixture; ParentFixtureID is a separate field. Confirm grouping before treating a parent fixture as one event."
  },
  "Event.sport": {
    "bet365": {
      "name": "Fixture.ClassificationID (classificationID)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "sport_key",
      "sport{slug}"
    ],
    "note": "ClassificationID is numeric and needs a maintained classification-to-sport mapping; it is not a sport slug.",
    "transform": "classification ID lookup to canonical sport"
  },
  "Event.league": {
    "bet365": {
      "name": "Fixture.CompetitionDescription (competitionDescription)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "league{id,name}",
      "league{name,slug}",
      "sport_title"
    ],
    "note": "Fixture also exposes CompetitionID and LeagueCode. Build the canonical league object from the owned competition data."
  },
  "Event.league.id": {
    "note": "Numeric competition ID; convert to a stable canonical string if required.",
    "bet365": {
      "name": "Fixture.CompetitionID (competitionID)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    }
  },
  "Event.league.name": {
    "bet365": {
      "name": "Fixture.CompetitionDescription (competitionDescription)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "league{id,name}",
      "league{name,slug}",
      "sport_title"
    ],
    "note": "Display description for the competition."
  },
  "Event.name": {
    "bet365": {
      "name": "Fixture.FixtureDescription (fixtureDescription)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "EX (pre-match coupon)"
    ],
    "note": "Fixture description is the verified internal label; some classifications need special display formatting."
  },
  "Event.home": {
    "bet365": {
      "name": "TG / TE records",
      "confidence": "guess"
    },
    "aliases": [
      "home{id,name} / away{id,name}",
      "home_team / away_team",
      "home / homeId / away / awayId"
    ],
    "note": "TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public."
  },
  "Event.home.id": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.home.name": {
    "bet365": {
      "name": "TG / TE records",
      "confidence": "guess"
    },
    "aliases": [
      "home{id,name} / away{id,name}",
      "home_team / away_team",
      "home / homeId / away / awayId"
    ],
    "note": "TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public."
  },
  "Event.home.shortName": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.away": {
    "bet365": {
      "name": "TG / TE records",
      "confidence": "guess"
    },
    "aliases": [
      "home{id,name} / away{id,name}",
      "home_team / away_team",
      "home / homeId / away / awayId"
    ],
    "note": "TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public."
  },
  "Event.away.id": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.away.name": {
    "bet365": {
      "name": "TG / TE records",
      "confidence": "guess"
    },
    "aliases": [
      "home{id,name} / away{id,name}",
      "home_team / away_team",
      "home / homeId / away / awayId"
    ],
    "note": "TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public."
  },
  "Event.away.shortName": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.startsAt": {
    "bet365": {
      "name": "Fixture.FixtureStartTime (fixtureStartTime)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "commence_time",
      "time (epoch)",
      "date",
      "fixture.date / timestamp"
    ],
    "note": "Use the fixture start time and preserve timezone semantics. BettingCloses is a different time.",
    "transform": "ISO time conversion from service timestamp"
  },
  "Event.status": {
    "bet365": {
      "name": "Fixture.FixtureStarted (fixtureStarted) + InRunning (inRunning)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI fixture data"
    },
    "aliases": [
      "status pending|live|settled|cancelled",
      "completed"
    ],
    "note": "These are distinct state inputs; opening or suspending a market also depends on participant and betting flags.",
    "transform": "owned status mapping"
  },
  "Event.inPlay": {
    "note": "No public source found: bet365 to map."
  },
  "Event.inPlay.score": {
    "bet365": {
      "name": "SS (SHORT_SCORE)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "ss",
      "scores"
    ],
    "note": "Detailed scores in SC/SL records; SS is split on '-' by parsers (https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py)."
  },
  "Event.inPlay.score.home": {
    "note": "No public source found: bet365 to map."
  },
  "Event.inPlay.score.away": {
    "note": "No public source found: bet365 to map."
  },
  "Event.inPlay.clock": {
    "bet365": {
      "name": "TM / TS / TT / TU / CP",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "note": "TU = period kick-off time in London time (YYYYMMDDHHMMSS); TT = ticking; TM/TS = minutes/seconds (https://betsapi.com/docs/bet365/faq.html). CP = CURRENT_PERIOD (https://betsapi.com/docs/bet365/fields.html)."
  },
  "Event.inPlay.period": {
    "bet365": {
      "name": "TM / TS / TT / TU / CP",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "note": "TU = period kick-off time in London time (YYYYMMDDHHMMSS); TT = ticking; TM/TS = minutes/seconds (https://betsapi.com/docs/bet365/faq.html). CP = CURRENT_PERIOD (https://betsapi.com/docs/bet365/fields.html)."
  },
  "Event.marketCount": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.deepLink": {
    "bet365": {
      "name": "IT (TOPIC_ID)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "pd (native path descriptor)"
    ],
    "note": "Event topic pattern `6V<FI>C<sport>A_<lang>` (https://github.com/Chiang97912/bet365.com/blob/master/bet365.py). Useful only inside bet365."
  },
  "Market.id": {
    "bet365": {
      "name": "MG / MA ID",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "market_id",
      "bets[].id"
    ],
    "note": "e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http"
  },
  "Market.eventId": {
    "note": "No public source found: bet365 to map."
  },
  "Market.type": {
    "bet365": {
      "name": "mt (market type code)",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "aliases": [
      "h2h / spreads / totals / outrights / player_points",
      "ML / Spread / Totals / Player Props",
      "betTypeID ml|sp|ou",
      "full_time_result / asian_lines"
    ],
    "note": "bet365 has no public normalized key. Slip `mt` = 7 (1X2), 13 (total goals) per https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts; a 2024 bot uses 16/13 (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761); b",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Market.name": {
    "bet365": {
      "name": "StaticParticipant.MarketDescription (marketDescription)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI static participant"
    },
    "aliases": [
      "market",
      "name",
      "market_description",
      "marketName",
      "bets[].name"
    ],
    "note": "A participant carries the market description; group participants with owned market/PLBT rules."
  },
  "Market.period": {
    "bet365": {
      "name": "(encoded in market id/name)",
      "confidence": "guess"
    },
    "aliases": [
      "periodID"
    ],
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Market.line": {
    "bet365": {
      "name": "HA / HD",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_event.basketball.json"
    },
    "aliases": [
      "point",
      "hdp",
      "selection_line / points",
      "handicap / total",
      "handicap"
    ],
    "note": "bet365 puts the line on each PA (selection) record: HA raw, HD formatted (e.g. ' -6.5')."
  },
  "Market.isMainLine": {
    "bet365": {
      "name": "isMainLine",
      "confidence": "guess"
    },
    "aliases": [
      "is_main",
      "main"
    ]
  },
  "Market.player": {
    "bet365": {
      "name": "pid / mid (playerID / matchId)",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "player_id",
      "description (player name)",
      "label 'Jalen Brunson (Points)'",
      "statEntityID"
    ],
    "note": "bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified."
  },
  "Market.player.id": {
    "bet365": {
      "name": "StaticParticipant.PlayerID (playerId)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI static participant"
    },
    "aliases": [
      "player_id",
      "description (player name)",
      "label 'Jalen Brunson (Points)'",
      "statEntityID"
    ],
    "note": "Player ID is numeric and optional by market; it is not a player name."
  },
  "Market.player.name": {
    "aliases": [
      "player_id",
      "description (player name)",
      "label 'Jalen Brunson (Points)'",
      "statEntityID"
    ],
    "note": "PlayerID is an identifier, not a name. Resolve the player label from an owned player/ML data source."
  },
  "Market.player.team": {
    "note": "No public source found: bet365 to map."
  },
  "Market.stat": {
    "aliases": [
      "player_id",
      "description (player name)",
      "label 'Jalen Brunson (Points)'",
      "statEntityID"
    ],
    "note": "No verified direct stat field in the reviewed market or participant contract. Derive only from an owned market taxonomy."
  },
  "Market.status": {
    "bet365": {
      "name": "SU",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "aliases": [
      "suspended",
      "active=false"
    ],
    "note": "'SU=1 you can NOT bet on it' (https://betsapi.com/docs/bet365/faq.html). SU appears on MA and PA records."
  },
  "Market.inPlay": {
    "bet365": {
      "name": "IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "status pending|live|settled|cancelled",
      "completed"
    ],
    "note": "Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2)."
  },
  "Market.sameGameParlayEligible": {
    "bet365": {
      "name": "MarketData.IsBetBuilderActive + IsBetBuilderMarketGroupActive",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI market data"
    },
    "aliases": [
      "Same Game Parlay / Same Game Parlay+ (US, CA)",
      "Bet Builder (UK)",
      "Crear Apuesta (ES)"
    ],
    "note": "Both flags and participant BetBuilderExclusions matter; a single boolean is insufficient.",
    "transform": "combine flags and exclusion rules"
  },
  "Market.cashOutEligible": {
    "bet365": {
      "name": "CB (CLOSE_BETS_ENABLED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "Cash Out"
    ],
    "note": "bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "Market.updatedAt": {
    "aliases": [
      "updatedAt",
      "last_update"
    ],
    "note": "Odds-API.io v3 sends updatedAt on each bookmaker market; no verified bet365 market timestamp in the reviewed source contract.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Market.selections": {
    "note": "Computed by this server; nothing to map."
  },
  "Selection.id": {
    "bet365": {
      "name": "StaticParticipant.FixtureParticipantID (fixtureParticipantID) / request pi",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI participant"
    },
    "aliases": [
      "PA.ID",
      "fp (slip key)",
      "selectionId",
      "sid",
      "id",
      "external_id"
    ],
    "note": "Stable participant ID within the fixture; pair with FixtureID where needed."
  },
  "Selection.marketId": {
    "bet365": {
      "name": "MG / MA ID",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "market_id",
      "bets[].id"
    ],
    "note": "e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http"
  },
  "Selection.eventId": {
    "bet365": {
      "name": "ParticipantSelection.FixtureID (fi)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI load request"
    },
    "aliases": [
      "FI (FIXTURE_PARENT_ID)",
      "bet365_id",
      "bookmaker_event_id",
      "f (slip key)",
      "eventId"
    ],
    "note": "Fixture ID is distinct from ParentFixtureID."
  },
  "Selection.name": {
    "bet365": {
      "name": "StaticParticipant.FixtureParticipantDescription (fixtureParticipantDescription)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI static participant"
    },
    "aliases": [
      "name",
      "selection",
      "label / name",
      "value",
      "header / name"
    ],
    "note": "Raw participant description; customer slip display has a separate BetSlipDisplay field."
  },
  "Selection.label": {
    "bet365": {
      "name": "StaticParticipant.BetSlipDisplay (betSlipDisplay)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI static participant"
    },
    "aliases": [
      "name",
      "selection",
      "label / name",
      "value",
      "header / name"
    ],
    "note": "Customer-facing slip label. Do not substitute playerId or fixtureParticipantDescription without checking the display rules."
  },
  "Selection.side": {
    "aliases": [
      "normalized_selection",
      "sideID",
      "home/draw/away/over/under keys"
    ],
    "note": "No verified internal selection side field in the reviewed contracts. Order and part codes do not by themselves establish home/away semantics.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Selection.line": {
    "bet365": {
      "name": "VolatileParticipant.Handicap (Handicap)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI volatile participant"
    },
    "aliases": [
      "point",
      "hdp",
      "handicap",
      "name '+1.0' (asian)"
    ],
    "note": "The receipt also has participant DisplayHandicap (hd); raw and display handicap differ.",
    "transform": "parse and format handicap per market"
  },
  "Selection.price": {
    "bet365": {
      "name": "VolatileParticipant.Odds (Odds)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI volatile participant"
    },
    "aliases": [
      "od"
    ],
    "note": "Volatile participant odds may change; this is the placement-facing field, not a durable quoted price.",
    "transform": "parse source odds and validate at placement"
  },
  "Selection.status": {
    "bet365": {
      "name": "VolatileParticipant betting/active/suspend flags",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/betslipdataapi/betslipdataapi_data.go",
      "context": "BetslipDataAPI volatile participant"
    },
    "aliases": [
      "suspended",
      "active=false"
    ],
    "note": "There is no single SU flag in the reviewed internal model. Combine FixtureActive, ParticipantActive, BettingSuspended, SuspendFlags and related flags.",
    "transform": "derive open/suspended/closed from owned rules"
  },
  "Price.decimal": {
    "bet365": {
      "name": "(derived 1 + n/d)",
      "confidence": "guess"
    },
    "aliases": [
      "price (default decimal)",
      "odds",
      "value / dp3",
      "odd",
      "oddsDecimal"
    ],
    "note": "Derived: 2/1 -> 3.0 (https://betsapi.com/docs/bet365/faq.html). Parsers differ on rounding (3 dp https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py; 2 dp https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) - keep the fraction as source of truth.",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Price.american": {
    "bet365": {
      "name": "(derived)",
      "confidence": "guess"
    },
    "aliases": [
      "price with oddsFormat=american",
      "american",
      "odds '-108'",
      "price (AMERICAN default)",
      "oddsAmerican"
    ],
    "note": "US site displays American; no public bet365 field. Promo terms quote American thresholds (-500, -1000).",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Price.fractional": {
    "bet365": {
      "name": "OD (feed) / o (slip) / od (slip response)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "aliases": [
      "fractional",
      "oddsFractional",
      "odds_fractional"
    ],
    "note": "bet365's feed and slip carry fractional strings in every region. 'EVS'/evens handled as 1/1 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts).",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Money.minor": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Money.currency": {
    "bet365": {
      "name": "currencyCode",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "currency"
    ],
    "note": "Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (https://www.agco.ca/book/export/html/245361 5.76). No currency-symbol field seen publicly.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Money.display": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "QuoteRequest.betType": {
    "bet365": {
      "name": "(multiples in mo[])",
      "confidence": "guess"
    },
    "aliases": [
      "Straight / Parlay / Round Robin (2-8 Play Parlay)",
      "Teaser",
      "Banker / If Bet / Reverse If Bet"
    ],
    "note": "Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1"
  },
  "QuoteRequest.legs": {
    "bet365": {
      "name": "ns",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "aliases": [
      "bt[] (slip response)"
    ],
    "note": "`ns` is a compact string: legs joined by `||`, pairs by `#`, `key=value`; part before `|TP=` describes the selection, after it carries stake (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts, https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser."
  },
  "QuoteRequest.legs[].selectionId": {
    "bet365": {
      "name": "ID on PA / participantID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "PA.ID",
      "fp (slip key)",
      "selectionId",
      "sid",
      "id",
      "external_id"
    ],
    "note": "bet365 calls selections 'participants'. e.g. 989758353 (https://betsapi.com/docs/samples/bet365_inplay.json)."
  },
  "QuoteRequest.stake": {
    "bet365": {
      "name": "st / ust",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "note": "`st` = stake, `ust` = unit stake (always equal for singles in captures; meaning of ust inferred)."
  },
  "QuoteRequest.roundRobinSizes": {
    "bet365": {
      "name": "(multiples in mo[])",
      "confidence": "guess"
    },
    "aliases": [
      "Straight / Parlay / Round Robin (2-8 Play Parlay)",
      "Teaser",
      "Banker / If Bet / Reverse If Bet"
    ],
    "note": "Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1"
  },
  "QuoteRequest.teaserPoints": {
    "note": "Computed by this server; nothing to map."
  },
  "QuoteRequest.systemName": {
    "bet365": {
      "name": "(multiples in mo[])",
      "confidence": "guess"
    },
    "aliases": [
      "Straight / Parlay / Round Robin (2-8 Play Parlay)",
      "Teaser",
      "Banker / If Bet / Reverse If Bet"
    ],
    "note": "Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1"
  },
  "QuoteRequest.bonusBetId": {
    "bet365": {
      "name": "fb",
      "confidence": "guess"
    },
    "aliases": [
      "Use Bonus Bet (slip label)"
    ],
    "note": "`fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot"
  },
  "QuoteRequest.boostId": {
    "note": "Computed by this server; nothing to map."
  },
  "Quote.quoteId": {
    "bet365": {
      "name": "bg",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "aliases": [
      "betGuid (placebet query param)"
    ],
    "note": "Flow: POST /BetsWebAPI/addbet -> POST /BetsWebAPI/placebet?betGuid=<bg>&c=<cc>&p=<pc> (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts; also https://github.com/victorratts13/bet365-api/blob/master/configs.php)."
  },
  "Quote.status": {
    "bet365": {
      "name": "cs",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "note": "cs=1 OK; cs=2 with `mi:\"selections_changed\"` and a new bg = price/line changed, re-offer at bt[].od (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts).",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Quote.betType": {
    "bet365": {
      "name": "(multiples in mo[])",
      "confidence": "guess"
    },
    "aliases": [
      "Straight / Parlay / Round Robin (2-8 Play Parlay)",
      "Teaser",
      "Banker / If Bet / Reverse If Bet"
    ],
    "note": "Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1"
  },
  "Quote.legs": {
    "bet365": {
      "name": "ns",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "aliases": [
      "bt[] (slip response)"
    ],
    "note": "`ns` is a compact string: legs joined by `||`, pairs by `#`, `key=value`; part before `|TP=` describes the selection, after it carries stake (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts, https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser."
  },
  "Quote.betCount": {
    "note": "Computed by this server; nothing to map."
  },
  "Quote.stakePerBet": {
    "bet365": {
      "name": "ms / rs (in bt[])",
      "confidence": "observed",
      "source": "https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830"
    },
    "aliases": [
      "limits",
      "MB (MAX_BET)",
      "Maximum Winnings ($5,000,000 US)",
      "min stake £0.10 / €0.10"
    ],
    "note": "On sr=11, `bt[0].rs` = offered max stake; `ms`=0 means market suspended (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830). US min wager $0.10 (https://help.bet365.com/s/en-us/house-rules).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Quote.totalStake": {
    "bet365": {
      "name": "st / ust",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "note": "`st` = stake, `ust` = unit stake (always equal for singles in captures; meaning of ust inferred).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Quote.combinedPrice": {
    "note": "No public source found: bet365 to map.",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Quote.potentialReturn": {
    "bet365": {
      "name": "tr",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "aliases": [
      "to return (UI)"
    ],
    "note": "Truncated not rounded: 0.50 @ 3/4 -> 0.87 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Quote.boost": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "max £100,000, legs below 1/10 excluded"
    ],
    "note": "One regional page says 1.20 instead of 1.10 - conflict."
  },
  "Quote.boost.id": {
    "note": "Computed by this server; nothing to map."
  },
  "Quote.boost.description": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "max £100,000, legs below 1/10 excluded"
    ],
    "note": "One regional page says 1.20 instead of 1.10 - conflict."
  },
  "Quote.boost.boostedPrice": {
    "bet365": {
      "name": "BO (BASE_ODDS) / baseOdds",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "BOdds (boosted odds in slip)"
    ],
    "note": "Slip sends base odds as `o=` and current odds as `BOdds=` when they differ (https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158).",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Quote.boost.extraReturn": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "max £100,000, legs below 1/10 excluded"
    ],
    "note": "One regional page says 1.20 instead of 1.10 - conflict.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Quote.bonusBet": {
    "bet365": {
      "name": "fb",
      "confidence": "guess"
    },
    "aliases": [
      "Use Bonus Bet (slip label)"
    ],
    "note": "`fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot"
  },
  "Quote.bonusBet.id": {
    "bet365": {
      "name": "fb",
      "confidence": "guess"
    },
    "aliases": [
      "Use Bonus Bet (slip label)"
    ],
    "note": "`fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot"
  },
  "Quote.bonusBet.amount": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Quote.bonusBet.stakeReturned": {
    "bet365": {
      "name": "(rule)",
      "confidence": "guess"
    },
    "aliases": [
      "Returns exclude Bet Credits stake",
      "Bonus Bet wager excluded from returns"
    ],
    "note": "Example: $20 bonus bet at +200 returns $40 (https://www.bet365.com/promos/en-us/home/open-account-global-offer)."
  },
  "Quote.createdAt": {
    "note": "Computed by this server; nothing to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Quote.expiresAt": {
    "note": "Computed by this server; nothing to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Quote.warnings": {
    "note": "Computed by this server; nothing to map."
  },
  "Bet.betId": {
    "aliases": [
      "bt[0].tr used as bet id (2024)"
    ],
    "note": "No verified stable bet ID mapping in the reviewed receipt analysis. BetReference (br) is a display reference, not proven to be the service lookup key."
  },
  "Bet.reference": {
    "bet365": {
      "name": "Receipt.BetReference (br)",
      "confidence": "internal",
      "source": "https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis",
      "context": "standard betslip receipt"
    },
    "aliases": [
      "bt[0].tr used as bet id (2024)"
    ],
    "note": "br is the displayed betting reference; a bet item also has BetItemReference (br) in its own scope. Do not assume this equals an internal bet ID."
  },
  "Bet.betType": {
    "bet365": {
      "name": "Receipt.BetTypeId (bt)",
      "confidence": "internal",
      "source": "https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis",
      "context": "standard receipt bet item"
    },
    "aliases": [
      "Straight / Parlay / Round Robin (2-8 Play Parlay)",
      "Teaser",
      "Banker / If Bet / Reverse If Bet"
    ],
    "note": "Numeric bet type ID requires a maintained code table; the same JSON tag has other meanings at other nesting levels.",
    "transform": "bet type ID lookup"
  },
  "Bet.status": {
    "aliases": [
      "pending wagers",
      "push / no action",
      "Cashed Out"
    ],
    "note": "Receipt SlipResult (sr) is a placement result, not a complete open/settled/cashed-out bet lifecycle. Use My Bets or settlement authority for canonical status.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Bet.legs": {
    "note": "Computed by this server; nothing to map."
  },
  "Bet.legs[].result": {
    "bet365": {
      "name": "legResult",
      "confidence": "guess"
    },
    "aliases": [
      "winning"
    ],
    "note": "SGP: any void/push leg voids the whole SGP, except recalculated player markets on some sports (https://help.bet365.com/s/en-us/sports/bet-builder).",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Bet.stake": {
    "bet365": {
      "name": "Receipt.TotalStake (ts) / bet item Stake (st)",
      "confidence": "internal",
      "source": "https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis",
      "context": "standard receipt"
    },
    "transform": "money(currency): verify source units before conversion",
    "note": "Use ts for slip total and st for an individual bet item; do not conflate the two."
  },
  "Bet.price": {
    "bet365": {
      "name": "Receipt bet item Odds (od) / GlobalOdds (go)",
      "confidence": "internal",
      "source": "https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis",
      "context": "standard receipt"
    },
    "transform": "parse receipt odds format",
    "note": "Odds and GlobalOdds differ; choose the customer accepted price with placement owners."
  },
  "Bet.potentialReturn": {
    "bet365": {
      "name": "Receipt.ToReturn (re)",
      "confidence": "internal",
      "source": "https://confluence/spaces/SiteS/pages/350882289/Standard+Receipt+Analysis",
      "context": "standard receipt"
    },
    "aliases": [
      "re (per multiple in mo[])"
    ],
    "note": "ToReturn is potential return on the placed receipt, not the later settled payout.",
    "transform": "money(currency): verify source units before conversion"
  },
  "Bet.returned": {
    "transform": "money(currency): major units to minor; minorMoney if already in cents",
    "note": "The reviewed receipt ToReturn (re) is potential return, not the actual settled or cash-out amount. Map actual returned funds from settlement/cash-out source."
  },
  "Bet.placedAt": {
    "bet365": {
      "name": "placedDate",
      "confidence": "guess"
    },
    "note": "No public field.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Bet.settledAt": {
    "bet365": {
      "name": "settledDate",
      "confidence": "guess"
    },
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Bet.cashOut": {
    "bet365": {
      "name": "CR (CLOSE_BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "note": "Feed-level close-bet fields do not constitute a current customer offer or an owned cash-out eligibility response."
  },
  "Bet.cashOut.available": {
    "bet365": {
      "name": "CB (CLOSE_BETS_ENABLED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "Cash Out"
    ],
    "note": "The Cash Out Services document confirms internal 'close bet' terminology. This public feed flag is not an approved offer or eligibility decision."
  },
  "Bet.cashOut.amount": {
    "bet365": {
      "name": "CR (CLOSE_BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "note": "CR is a third-party feed value. The internal close-bet document distinguishes gross and net values, tolerance and bet-credit stakes; confirm the customer-facing amount with Cash Out owners.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Bet.bonusBetUsed": {
    "note": "Computed by this server; nothing to map."
  },
  "Bet.channel": {
    "bet365": {
      "name": "Bet Placement event BetSource / betsource",
      "confidence": "internal",
      "source": "https://confluence/spaces/MARTECH/pages/576400526/Bet+Placement",
      "context": "Martech bet placement event"
    },
    "note": "Source/channel is present in the event, but this is an analytics schema, not a placement API contract."
  },
  "CashOutOffer.offerId": {
    "note": "The sandbox creates its own offer ID. No verified bet365 cash-out offer identifier or expiry contract is available yet."
  },
  "CashOutOffer.betId": {
    "note": "Link an offer to the stable bet lookup key from the owning service; the receipt display reference is not proven to be that key."
  },
  "CashOutOffer.available": {
    "bet365": {
      "name": "CB (CLOSE_BETS_ENABLED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "Cash Out"
    ],
    "note": "The Cash Out Services close-bet document confirms internal 'close bet' terminology, but this public feed flag is not an approved offer or eligibility decision. US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "CashOutOffer.amount": {
    "bet365": {
      "name": "CR (CLOSE_BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "note": "CR is a third-party feed value, not a verified customer offer. The close-bet document distinguishes gross and net values, tolerance, taxes and bet-credit stakes. Confirm the customer-facing amount with Cash Out owners before mapping.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "CashOutOffer.partialAllowed": {
    "note": "Cash Out Services documents full and partial close-bet paths, but does not define an offer-level partial-availability flag or prove the current product scope. Confirm with the owning service."
  },
  "CashOutOffer.minPartialStake": {
    "note": "No verified minimum partial-stake field. PartialStakeValue in the close-bet request is the requested amount, not a minimum."
  },
  "CashOutOffer.expiresAt": {
    "note": "The sandbox sets an expiry. No verified production cash-out offer TTL or expiry field is available yet.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "CashOutOffer.reason": {
    "aliases": [
      "Cash Out request may be unsuccessful"
    ],
    "note": "No verified cash-out refusal code mapping. Help: request may fail if odds change or market suspends; cashed-out bets cannot be reinstated (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "Promotion.id": {
    "note": "No verified Promotion ID. The React Betslip's offerId identifies a per-bet Offer, not this generic Promotion. See https://confluence/spaces/~ubellamkonda/pages/716087384/Bet+Credits+Rewards+in+the+React+Betslip."
  },
  "Promotion.type": {
    "aliases": [
      "Bet Boost / Super Boost",
      "Profit Boost",
      "100% Parlay Boost",
      "100% Acca Boost",
      "First Bet Safety Net",
      "Early Payout"
    ],
    "note": "No verified promotion provider type field. The third-party offerType observation does not establish an internal contract; Bet Credits and per-bet Offers are separate systems."
  },
  "Promotion.title": {
    "aliases": [
      "Bet $10 Get $200 in Bonus Bets",
      "Bet £10 Get £30 in Free Bets"
    ],
    "note": "No verified promotion provider title field. The guessed offerName is not an owned contract."
  },
  "Promotion.description": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "$200 in Bonus Bets",
      "Free Bets paid as Bet Credits"
    ]
  },
  "Promotion.optInRequired": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "claim your promo within 30 days of registering",
      "player opt-in"
    ],
    "note": "US public terms describe claiming an offer (https://www.bet365.com/promos/en-us/home/open-account-global-offer). RG Marketing Status and Allow Offer Status also restrict eligibility; neither is this opt-in field. See https://confluence/spaces/PRODMAN/pages/249699108/bet365+Status+Overview."
  },
  "Promotion.optedIn": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "claim your promo within 30 days of registering",
      "player opt-in"
    ],
    "note": "No verified opted-in field. Claimed status alone does not establish eligibility: RG Marketing Status and Allow Offer Status can restrict offers. See https://confluence/spaces/PRODMAN/pages/249699108/bet365+Status+Overview."
  },
  "Promotion.terms": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "cashed-out / Bonus Bets / boosted / push bets don't count",
      "Edit Bet voids promo",
      "PayPal / paysafecard exclusions (UK)"
    ]
  },
  "Promotion.terms.minOdds": {
    "bet365": {
      "name": "minOdds",
      "confidence": "guess"
    },
    "aliases": [
      "-500 or greater (US)",
      "1/5 (1.20) (UK)",
      "1.50 (ES)"
    ],
    "note": "Expressed in each region's default format.",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Promotion.terms.maxStake": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "qualifying $10 bet",
      "qualifying bet of up to $1,000"
    ],
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Promotion.terms.minLegs": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "max £100,000, legs below 1/10 excluded"
    ],
    "note": "One regional page says 1.20 instead of 1.10 - conflict."
  },
  "Promotion.terms.sports": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "NFL 17 pts, NBA 20, MLB 5 runs, NHL 3 goals, soccer 2 goals"
    ],
    "note": "Pre-game Money Line only (US)."
  },
  "Promotion.terms.eventIds": {
    "note": "Computed by this server; nothing to map."
  },
  "Promotion.terms.expiresAt": {
    "bet365": {
      "name": "expiryDate",
      "confidence": "guess"
    },
    "aliases": [
      "Bonus Bets expire 7 days after they are added",
      "Bet Credits will expire 7 days after..."
    ],
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Promotion.terms.summary": {
    "bet365": {
      "name": "(terms text)",
      "confidence": "guess"
    },
    "aliases": [
      "cashed-out / Bonus Bets / boosted / push bets don't count",
      "Edit Bet voids promo",
      "PayPal / paysafecard exclusions (UK)"
    ]
  },
  "Promotion.terms.url": {
    "note": "Computed by this server; nothing to map."
  },
  "BonusBet.id": {
    "note": "Computed by this server; nothing to map."
  },
  "BonusBet.amount": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "BonusBet.expiresAt": {
    "bet365": {
      "name": "expiryDate",
      "confidence": "guess"
    },
    "aliases": [
      "Bonus Bets expire 7 days after they are added",
      "Bet Credits will expire 7 days after..."
    ],
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "BonusBet.minOdds": {
    "bet365": {
      "name": "minOdds",
      "confidence": "guess"
    },
    "aliases": [
      "-500 or greater (US)",
      "1/5 (1.20) (UK)",
      "1.50 (ES)"
    ],
    "note": "Expressed in each region's default format.",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "BonusBet.stakeReturned": {
    "bet365": {
      "name": "(rule)",
      "confidence": "guess"
    },
    "aliases": [
      "Returns exclude Bet Credits stake",
      "Bonus Bet wager excluded from returns"
    ],
    "note": "Example: $20 bonus bet at +200 returns $40 (https://www.bet365.com/promos/en-us/home/open-account-global-offer)."
  },
  "BonusBet.betTypes": {
    "bet365": {
      "name": "freeBetCountries (config FC)",
      "confidence": "guess"
    },
    "aliases": [
      "Super Boosts cannot be funded by Bet Credits",
      "Profit Boost excludes Bonus Bets"
    ],
    "note": "`freeBetCountries` from config FC exists (https://github.com/victorratts13/betJs365/blob/master/index.js#L3377) but other eligibility fields are not public."
  },
  "SaferGambling.limits": {
    "bet365": {
      "name": "depositLimit",
      "confidence": "guess"
    },
    "aliases": [
      "deposit limit 24h/7d/1 month",
      "daily/weekly/monthly deposit limit",
      "€600/€1,500/€3,000 defaults (ES)",
      "Mandatory voluntary deposit limits (AU)"
    ],
    "note": "Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23)."
  },
  "SaferGambling.timeOutUntil": {
    "bet365": {
      "name": "UserTimeOutStatus.TimeOutExpireDate",
      "confidence": "internal",
      "source": "https://confluence/spaces/CSUPRG/pages/161481781/RGDD+Service",
      "context": "RGDD user timeout stored state"
    },
    "aliases": [
      "time-out 24h/1 week/1 month/up to 6 weeks (UK)",
      "break 1 day-3 months (ON)",
      "suspend no less than 72 hours (NJ)"
    ],
    "note": "Use with TimeOutStatus and the owned code table; an expiry alone does not establish an active timeout. NJ 'cool-off period' cannot be reversed once started (https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf).",
    "transform": "normalize verified source date to ISO time"
  },
  "SaferGambling.selfExcluded": {
    "bet365": {
      "name": "PlacementData.UserRGStatus (pd.rg) + SportsActivationStatus (pd.sa) + AllowPlaySports (pd.ps)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI placement data"
    },
    "aliases": [
      "6-12 months min, up to 5 years (UK)",
      "BetGuard 6m/1y/5y (ON)",
      "1 or 5 years, lifetime (NJ)",
      "RGIAJ (ES)",
      "BetStop, min 3 months (AU)"
    ],
    "note": "Full-account and sports-only exclusions differ. Combine product status and RGDD permission, including current register data; no single selfExclusion boolean is authoritative.",
    "transform": "owned RGDD and product-status mapping"
  },
  "SaferGambling.realityCheckMinutes": {
    "bet365": {
      "name": "realityCheckInterval",
      "confidence": "guess"
    },
    "aliases": [
      "reality check (gaming)",
      "elapsed session time pop-up every 30 min (NJ)"
    ],
    "note": "UK RTS 13 reality checks apply to gaming, not sports betting."
  },
  "SaferGambling.sessionStartedAt": {
    "note": "Computed by this server; nothing to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "SaferGambling.helpline": {
    "note": "Computed by this server; nothing to map."
  },
  "SaferGambling.helpline.name": {
    "note": "Computed by this server; nothing to map."
  },
  "SaferGambling.helpline.phone": {
    "note": "Computed by this server; nothing to map."
  },
  "SaferGambling.helpline.url": {
    "note": "Computed by this server; nothing to map."
  },
  "SaferGambling.helpline.text": {
    "note": "Computed by this server; nothing to map."
  },
  "SaferGambling.toolsUrl": {
    "note": "Computed by this server; nothing to map."
  },
  "Limit.type": {
    "bet365": {
      "name": "depositLimit",
      "confidence": "guess"
    },
    "aliases": [
      "deposit limit 24h/7d/1 month",
      "daily/weekly/monthly deposit limit",
      "€600/€1,500/€3,000 defaults (ES)",
      "Mandatory voluntary deposit limits (AU)"
    ],
    "note": "Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23)."
  },
  "Limit.period": {
    "bet365": {
      "name": "lossLimit",
      "confidence": "guess"
    },
    "aliases": [
      "loss limits (ON)",
      "loss limits (UK, optional)"
    ]
  },
  "Limit.amount": {
    "bet365": {
      "name": "depositLimit",
      "confidence": "guess"
    },
    "aliases": [
      "deposit limit 24h/7d/1 month",
      "daily/weekly/monthly deposit limit",
      "€600/€1,500/€3,000 defaults (ES)",
      "Mandatory voluntary deposit limits (AU)"
    ],
    "note": "Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Limit.minutes": {
    "bet365": {
      "name": "timeLimit",
      "confidence": "guess"
    },
    "aliases": [
      "time-based limit (NJ)"
    ]
  },
  "Limit.used": {
    "bet365": {
      "name": "spendLimit / stakeLimit",
      "confidence": "guess"
    },
    "aliases": [
      "spend limit (NJ)",
      "stake limits (UK, optional)"
    ],
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Limit.remaining": {
    "bet365": {
      "name": "spendLimit / stakeLimit",
      "confidence": "guess"
    },
    "aliases": [
      "spend limit (NJ)",
      "stake limits (UK, optional)"
    ],
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Limit.pending": {
    "bet365": {
      "name": "pendingLimit",
      "confidence": "guess"
    },
    "aliases": [
      "24h cooling-off + positive action (UK)",
      "effective after previous period + reaffirm (NJ)",
      "cooling-off at least 24 hours (ON)",
      "test + 3 days, once per 3 months (ES)"
    ],
    "note": "Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf."
  },
  "Limit.pending.amount": {
    "bet365": {
      "name": "pendingLimit",
      "confidence": "guess"
    },
    "aliases": [
      "24h cooling-off + positive action (UK)",
      "effective after previous period + reaffirm (NJ)",
      "cooling-off at least 24 hours (ON)",
      "test + 3 days, once per 3 months (ES)"
    ],
    "note": "Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Limit.pending.minutes": {
    "bet365": {
      "name": "timeLimit",
      "confidence": "guess"
    },
    "aliases": [
      "time-based limit (NJ)"
    ]
  },
  "Limit.pending.effectiveAt": {
    "bet365": {
      "name": "pendingLimit",
      "confidence": "guess"
    },
    "aliases": [
      "24h cooling-off + positive action (UK)",
      "effective after previous period + reaffirm (NJ)",
      "cooling-off at least 24 hours (ON)",
      "test + 3 days, once per 3 months (ES)"
    ],
    "note": "Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "QuotedLeg.selectionId": {
    "bet365": {
      "name": "ID on PA / participantID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "PA.ID",
      "fp (slip key)",
      "selectionId",
      "sid",
      "id",
      "external_id"
    ],
    "note": "bet365 calls selections 'participants'. e.g. 989758353 (https://betsapi.com/docs/samples/bet365_inplay.json)."
  },
  "QuotedLeg.eventId": {
    "bet365": {
      "name": "FI / fixtureID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "FI (FIXTURE_PARENT_ID)",
      "bet365_id",
      "bookmaker_event_id",
      "f (slip key)",
      "eventId"
    ],
    "note": "FI on PA records can differ between markets of the same match (https://betsapi.com/docs/samples/bet365_event.basketball.json), so it is a fixture *parent* id; EV records carry C3 equal to FI (https://betsapi.com/docs/samples/bet365_inplay.json, observed). Providers' own `id` fields are not bet365 id"
  },
  "QuotedLeg.marketId": {
    "bet365": {
      "name": "MG / MA ID",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "market_id",
      "bets[].id"
    ],
    "note": "e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http"
  },
  "QuotedLeg.eventName": {
    "bet365": {
      "name": "NA",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "EX (pre-match coupon)"
    ],
    "note": "bet365 uses ' v ' between teams."
  },
  "QuotedLeg.label": {
    "bet365": {
      "name": "NA",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "name",
      "selection",
      "label / name",
      "value",
      "header / name"
    ]
  },
  "QuotedLeg.price": {
    "bet365": {
      "name": "o",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "od"
    ],
    "note": "Base odds if boosted (see price.base).",
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "QuotedLeg.inPlay": {
    "bet365": {
      "name": "IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "status pending|live|settled|cancelled",
      "completed"
    ],
    "note": "Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2)."
  },
  "QuotedLeg.startsAt": {
    "bet365": {
      "name": "BC",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "commence_time",
      "time (epoch)",
      "date",
      "fixture.date / timestamp"
    ],
    "note": "https://betsapi.com/docs/bet365/fields.html lists BC = BOOK_CLOSES; a pre-match parser uses it as the scheduled start (YYYYMMDDHHMMSS) (https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) - meaning inferred. Also DD = DISPLAY_DATE.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Availability.jurisdiction": {
    "bet365": {
      "name": "countryCode + countryStateId",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "region us|uk|eu|au",
      "bet365_au",
      "bet365-nj / bet365.de"
    ]
  },
  "Availability.locationVerified": {
    "bet365": {
      "name": "Session.GeolocationState (se.gs), GeolocationTime (se.gt), GeolocationTTL (se.gl)",
      "confidence": "internal",
      "source": "https://sourcegraph.ab1.lb.local/spt-git-prod.lb.local/golang/placementapi/-/blob/user/user.go",
      "context": "PlacementAPI session model"
    },
    "aliases": [
      "We are confirming your location (app message)",
      "located at login and at approved frequency (NJ)"
    ],
    "note": "A state flag alone is not verification. Check the location result, age and customer session for the specific action.",
    "transform": "validate state and TTL"
  },
  "Availability.can": {
    "note": "Computed by this server; nothing to map."
  },
  "Availability.reasons": {
    "note": "Computed by this server; nothing to map."
  },
  "Availability.appLink": {
    "note": "Computed by this server; nothing to map."
  },
  "Bet.autoCashOutAt": {
    "transform": "money(currency): major units to minor; minorMoney if already in cents",
    "note": "The reviewed 2025 Cash Out replacement scope excluded Auto Cash Out. No current service field or availability was verified."
  },
  "AssistantAllowance.enabled": {
    "note": "No public source found: bet365 to map."
  },
  "AssistantAllowance.paused": {
    "note": "No public source found: bet365 to map."
  },
  "AssistantAllowance.perBet": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "AssistantAllowance.perDay": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "AssistantAllowance.usedToday": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "AssistantAllowance.remainingToday": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "AssistantAllowance.inPlay": {
    "note": "No public source found: bet365 to map."
  },
  "AssistantAllowance.betTypes": {
    "note": "No public source found: bet365 to map."
  },
  "AssistantAllowance.approval": {
    "note": "Computed by this server; nothing to map."
  },
  "AssistantAllowance.funding": {
    "note": "Computed by this server; nothing to map."
  },
  "AssistantAllowance.manageUrl": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.sport": {
    "bet365": {
      "name": "CL / classificationID (slip key c)",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    }
  },
  "SportSummary.name": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.eventCount": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.inPlayCount": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.competitions": {
    "bet365": {
      "name": "CT (COMPETITION_NAME) / CC (COMPETITION_CODE)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    }
  },
  "SportSummary.competitions[].id": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.competitions[].name": {
    "note": "No public source found: bet365 to map."
  },
  "SportSummary.competitions[].eventCount": {
    "note": "Computed by this server; nothing to map."
  },
  "SportSummary.competitions[].inPlayCount": {
    "note": "Computed by this server; nothing to map."
  },
  "PricePoint.at": {
    "bet365": {
      "name": "TI",
      "confidence": "guess"
    }
  },
  "PricePoint.price": {
    "bet365": {
      "name": "OH (ODDS_HISTORY)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Transaction.id": {
    "note": "No public source found: bet365 to map."
  },
  "Transaction.type": {
    "bet365": {
      "name": "activityStatement",
      "confidence": "guess"
    }
  },
  "Transaction.amount": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Transaction.balanceAfter": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Transaction.at": {
    "bet365": {
      "name": "placedDate",
      "confidence": "guess"
    }
  },
  "Transaction.reference": {
    "note": "No public source found: bet365 to map."
  },
  "Transaction.description": {
    "note": "No public source found: bet365 to map."
  },
  "ActivitySummary.period": {
    "note": "Computed by this server; nothing to map."
  },
  "ActivitySummary.from": {
    "note": "Computed by this server; nothing to map."
  },
  "ActivitySummary.to": {
    "note": "Computed by this server; nothing to map."
  },
  "ActivitySummary.staked": {
    "bet365": {
      "name": "activityStatement",
      "confidence": "guess"
    },
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "ActivitySummary.returned": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "ActivitySummary.net": {
    "note": "Computed by this server; nothing to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "ActivitySummary.deposits": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "ActivitySummary.withdrawals": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "ActivitySummary.betCount": {
    "note": "No public source found: bet365 to map."
  },
  "Boost.id": {
    "note": "No public source found: bet365 to map."
  },
  "Boost.selectionId": {
    "bet365": {
      "name": "ID on PA / participantID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    }
  },
  "Boost.eventId": {
    "bet365": {
      "name": "FI / fixtureID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    }
  },
  "Boost.eventName": {
    "note": "No public source found: bet365 to map."
  },
  "Boost.label": {
    "note": "No public source found: bet365 to map."
  },
  "Boost.price": {
    "bet365": {
      "name": "BO (BASE_ODDS) / baseOdds",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Boost.boostedPrice": {
    "bet365": {
      "name": "OD (feed) / o (slip) / od (slip response)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Boost.maxStake": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Boost.expiresAt": {
    "note": "No public source found: bet365 to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Meeting.id": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.course": {
    "bet365": {
      "name": "CT (COMPETITION_NAME) / CC (COMPETITION_CODE)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    }
  },
  "Meeting.country": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.date": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.races": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.races[].id": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.races[].name": {
    "note": "No public source found: bet365 to map."
  },
  "Meeting.races[].startsAt": {
    "note": "No public source found: bet365 to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Race.id": {
    "note": "No public source found: bet365 to map."
  },
  "Race.meetingId": {
    "note": "No public source found: bet365 to map."
  },
  "Race.course": {
    "note": "No public source found: bet365 to map."
  },
  "Race.name": {
    "note": "No public source found: bet365 to map."
  },
  "Race.startsAt": {
    "note": "No public source found: bet365 to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Race.distance": {
    "note": "No public source found: bet365 to map."
  },
  "Race.going": {
    "note": "No public source found: bet365 to map."
  },
  "Race.eachWay": {
    "bet365": {
      "name": "EW (EACH_WAY)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    }
  },
  "Race.eachWay.places": {
    "note": "No public source found: bet365 to map."
  },
  "Race.eachWay.fraction": {
    "note": "No public source found: bet365 to map."
  },
  "Race.status": {
    "note": "No public source found: bet365 to map."
  },
  "Race.runners": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.id": {
    "bet365": {
      "name": "ID on PA / participantID",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    }
  },
  "Runner.number": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.name": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.jockey": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.trainer": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.form": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.age": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.weight": {
    "note": "No public source found: bet365 to map."
  },
  "Runner.price": {
    "bet365": {
      "name": "OD (feed) / o (slip) / od (slip response)",
      "confidence": "confirmed",
      "source": "https://betsapi.com/docs/bet365/faq.html"
    },
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Runner.status": {
    "note": "No public source found: bet365 to map."
  },
  "Price.exact": {
    "note": "Which of the three formats is the true price. Payouts are calculated from it with integer arithmetic; the other two are rounded for display. bet365's feed and slip carry fractions (see Price.fractional), so prices mapped with fractionalToPrice are 'fractional'. Set by the transform, not read from a bet365 field.",
    "transform": "set by fractionalToPrice / americanToPrice / decimalToPrice"
  },
  "QuotedLeg.sport": {
    "note": "Copied from the event when the leg is quoted (see Event.sport) and kept on the bet, so settled bets can be grouped by sport. On bet history from bet365, map from the same classification as Event.sport.",
    "transform": "classification ID lookup to canonical sport"
  },
  "QuotedLeg.league": {
    "note": "Competition name, copied from Event.league.name when the leg is quoted. No separate bet365 field identified for settled bets: bet365 to map."
  },
  "QuotedLeg.marketType": {
    "note": "Copied from Market.type when the leg is quoted, so settled bets can be grouped by market. On bet history from bet365, map from the same market type code as Market.type.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "QuotedLeg.line": {
    "note": "The handicap or total line the leg was quoted at (see Selection.line). Approval is refused if the live line differs, even when the price is unchanged.",
    "transform": "parse and format handicap per market"
  },
  "Bet.legs[].closingPrice": {
    "note": "The last price offered before the event started, used only to compare the price taken with the closing price in get_betting_review. No public source found: bet365 to map, or leave absent."
  },
  "Bet.originalStake": {
    "note": "The stake at placement, present once a partial cash out has reduced Bet.stake. Totals in get_betting_review use it. No public source found: bet365 to map."
  },
  "Alert.alertId": {
    "aliases": [
      "alert id",
      "notification id",
      "subscription id"
    ],
    "note": "No public source found: bet365 to map from its notifications service."
  },
  "Alert.kind": {
    "note": "Which condition is watched. No public source found: bet365 to map from its notifications service."
  },
  "Alert.status": {
    "note": "active, paused (held during a time-out), triggered or expired. No public source found: bet365 to map from its notifications service."
  },
  "Alert.description": {
    "note": "Written by this server when the alert is set (src/tools/alerts.ts), never by the assistant. Store and return it unchanged."
  },
  "Alert.betId": {
    "note": "The bet watched by a bet_settled or cash_out_value alert. Same id as Bet.betId."
  },
  "Alert.selectionId": {
    "note": "The selection watched by a price alert. Same id as Selection.id."
  },
  "Alert.eventId": {
    "note": "The event of an event_start or price alert. Same id as Event.id."
  },
  "Alert.price": {
    "note": "The price a price alert waits for: it triggers when the selection is this price or longer.",
    "transform": "compare true prices (decimalOf in src/canonical/price.ts), not display strings"
  },
  "Alert.amount": {
    "note": "The cash out value a cash_out_value alert waits for, in the bet's currency."
  },
  "Alert.minutesBefore": {
    "note": "How long before the start an event_start alert is sent."
  },
  "Alert.createdAt": {
    "note": "No public source found: bet365 to map from its notifications service."
  },
  "Alert.expiresAt": {
    "note": "Set by this server: the event's start for price and event_start alerts, a fixed period for alerts on a bet."
  },
  "Alert.triggeredAt": {
    "note": "When the notification was sent. No public source found: bet365 to map from its notifications service."
  },
  "AlertEvent.alertId": {
    "note": "The alert that triggered. Same id as Alert.alertId."
  },
  "AlertEvent.kind": {
    "note": "No public source found: bet365 to map from its notifications service."
  },
  "AlertEvent.at": {
    "aliases": [
      "sent at",
      "delivered at"
    ],
    "note": "When the notification was sent. No public source found: bet365 to map from its notifications service."
  },
  "AlertEvent.message": {
    "note": "The text of the notification the customer received. It states what happened and carries no suggestion to bet."
  }
}
