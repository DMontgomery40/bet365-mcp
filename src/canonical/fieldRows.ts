// Seeded on 2026-11-20 from docs/research/bet365-fields.json, then curated. One row per canonical
// field (test/fields.test.ts enforces it). Confidence: confirmed = public bet365 source; observed =
// third-party material about bet365 (odds providers, public write-ups of its web app); guess = inferred.
import type { FieldRow } from './fields.js'

export const FIELD_ROWS: Record<string, FieldRow> = {
  "Account.accountId": {
    "bet365": {
      "name": "accountId",
      "confidence": "guess"
    },
    "aliases": [
      "patron account",
      "player account"
    ],
    "note": "Public user model shows `username` and `telephoneAccountNumber` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900) but no numeric account id."
  },
  "Account.displayName": {
    "bet365": {
      "name": "username",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "unem (login form field)"
    ]
  },
  "Account.status": {
    "bet365": {
      "name": "accountStatus",
      "confidence": "guess"
    },
    "aliases": [
      "suspended mode",
      "dormant / deactivated",
      "Verification pending"
    ],
    "note": "User model has booleans `restrictedBettingEnabled` and `phoneOnlyEnabled` and `lastLoginTime` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900); meanings inferred. Commercial restriction message 'We cannot accept this bet' (https://www.flashscore.co.uk/betting/bet365/account-res",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Account.jurisdiction": {
    "bet365": {
      "name": "countryCode",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "bet365-nj (bookmaker slug)",
      "bet365_au (bookmaker key)"
    ],
    "note": "Same model also has `countryId` and `countryGroupId`."
  },
  "Account.currency": {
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
  "Account.oddsFormat": {
    "bet365": {
      "name": "oddsTypeId",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L2900"
    },
    "aliases": [
      "oddsFormat",
      "odds_format"
    ],
    "note": "Numeric values of oddsTypeId not public. The slip can carry `oto` (oddsTypeOverride) (https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158)."
  },
  "Account.verified": {
    "bet365": {
      "name": "verificationStatus",
      "confidence": "guess"
    },
    "aliases": [
      "Verification pending",
      "age and identity verification"
    ],
    "note": "UK: age verified before deposit or any betting; ES: unverified accounts cancelled after 1 month (https://www.boe.es/eli/es/rd/2011/11/14/1613/con); US asks last 4 SSN digits (https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/)."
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
      "name": "totalBalance",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077"
    },
    "aliases": [
      "totalBalance via Locator.user.getBalance()"
    ],
    "note": "Legacy pull endpoint `/balancedataapi/pullbalance` returns a `$`-delimited string; position 1 = totalBalance (https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077, https://github.com/victorratts13/betJs365/blob/master/index.js#L5023).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Balance.withdrawable": {
    "bet365": {
      "name": "withdrableBalance (sic)",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077"
    },
    "aliases": [
      "Withdrawable Balance (UI label)",
      "WD"
    ],
    "note": "Note bet365's misspelling. Bonus-bet winnings are credited to the withdrawable balance (https://www.addictionhelp.com/gambling/apps/bet365/withdrawals/).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Balance.bonusBets": {
    "bet365": {
      "name": "bonusBetsBalance / betCreditsBalance",
      "confidence": "guess"
    },
    "aliases": [
      "Bonus Bets (US label)",
      "Bet Credits (UK label)",
      "créditos de apuesta (ES)"
    ],
    "note": "No public field name. Legacy `bonusBalance` may be this or a casino bonus; Brazil `SP` unexplained. Regional label differs - map by jurisdiction.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Balance.pendingBets": {
    "note": "No public source found: bet365 to map.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Balance.updatedAt": {
    "bet365": {
      "name": "(push via PB config)",
      "confidence": "guess"
    },
    "note": "bet365 pushes balance updates when config `PB` = PUSH_BALANCE_ENABLED (https://betsapi.com/docs/bet365/fields.html, https://github.com/victorratts13/betJs365/blob/master/index.js#L3329); otherwise pulled. No timestamp field seen.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "Event.id": {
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
  "Event.sport": {
    "bet365": {
      "name": "CL / classificationID (slip key c)",
      "confidence": "observed",
      "source": "https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158"
    },
    "aliases": [
      "sport_key",
      "sport{slug}"
    ],
    "note": "bet365 calls sports 'classifications'. 16 = baseball per https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Event.league": {
    "bet365": {
      "name": "CT (COMPETITION_NAME) / CC (COMPETITION_CODE)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "league{id,name}",
      "league{name,slug}",
      "sport_title"
    ]
  },
  "Event.league.id": {
    "note": "Computed by this server; nothing to map."
  },
  "Event.league.name": {
    "bet365": {
      "name": "CT (COMPETITION_NAME) / CC (COMPETITION_CODE)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "league{id,name}",
      "league{name,slug}",
      "sport_title"
    ]
  },
  "Event.name": {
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
  "Event.status": {
    "bet365": {
      "name": "IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "status pending|live|settled|cancelled",
      "completed"
    ],
    "note": "Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2).",
    "transform": "enumMap: bet365 codes to the canonical values"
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
      "name": "NA",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/samples/bet365_inplay.json"
    },
    "aliases": [
      "market",
      "name",
      "market_description",
      "marketName",
      "bets[].name"
    ],
    "note": "Pre-match 'Full Time Result' vs in-play 'Fulltime Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json vs https://betsapi.com/docs/samples/bet365_inplay.json) - do not key on names."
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
  "Market.player.name": {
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
  "Market.player.team": {
    "note": "No public source found: bet365 to map."
  },
  "Market.stat": {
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
      "name": "betBuilder",
      "confidence": "guess"
    },
    "aliases": [
      "Same Game Parlay / Same Game Parlay+ (US, CA)",
      "Bet Builder (UK)",
      "Crear Apuesta (ES)"
    ],
    "note": "US: max 12 selections, max 6 players per team; help URL slug is still `bet-builder` (https://help.bet365.com/s/en-us/sports/bet-builder)."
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
  "Market.selections": {
    "note": "Computed by this server; nothing to map."
  },
  "Selection.id": {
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
  "Selection.name": {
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
  "Selection.label": {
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
  "Selection.side": {
    "bet365": {
      "name": "OR (order) / IR",
      "confidence": "guess"
    },
    "aliases": [
      "normalized_selection",
      "sideID",
      "home/draw/away/over/under keys"
    ],
    "note": "PA order (OR) is home, draw, away (https://betsapi.com/docs/bet365/faq.html). `IR:\"O\"` appears on an Over selection (https://betsapi.com/docs/samples/bet365_event.basketball.json) - meaning inferred.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Selection.line": {
    "bet365": {
      "name": "HA (raw) / HD (formatted) / ln (slip)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "point",
      "hdp",
      "handicap",
      "name '+1.0' (asian)"
    ],
    "note": "Sportmonks keeps `original_label` because for bet365 the away handicap is the inverse of the home one (https://docs.sportmonks.com/v3/endpoints-and-entities/entities/odd-and-prediction). HD may hold split lines 'a,b' (https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py)."
  },
  "Selection.price": {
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
  "Selection.status": {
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
    "bet365": {
      "name": "br",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/controllers/nodelay.controller.ts#L1208-L1227"
    },
    "aliases": [
      "bt[0].tr used as bet id (2024)"
    ],
    "note": "2026 code: `br` = bet receipt. Conflicts with 2024 code; tr is also the to-return key."
  },
  "Bet.reference": {
    "bet365": {
      "name": "br",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/controllers/nodelay.controller.ts#L1208-L1227"
    },
    "aliases": [
      "bt[0].tr used as bet id (2024)"
    ],
    "note": "2026 code: `br` = bet receipt. Conflicts with 2024 code; tr is also the to-return key."
  },
  "Bet.betType": {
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
  "Bet.status": {
    "bet365": {
      "name": "betStatus",
      "confidence": "guess"
    },
    "aliases": [
      "pending wagers",
      "push / no action",
      "Cashed Out"
    ],
    "note": "No public open-bets payload. Config switches: CB/OP/OB/SB (my bets, open bets pull, open bets enabled, settled bets disabled) (https://github.com/victorratts13/betJs365/blob/master/index.js#L3377, https://betsapi.com/docs/bet365/fields.html). BO = OPEN_BETS_COUNT.",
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
      "name": "ts",
      "confidence": "observed",
      "source": "https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830"
    },
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Bet.price": {
    "bet365": {
      "name": "bt[].od / bt[].pt[].hd|ha",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "transform": "fractionalToPrice: bet365's native odds are fractional (feed OD / slip o)"
  },
  "Bet.potentialReturn": {
    "bet365": {
      "name": "RE (BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "aliases": [
      "re (per multiple in mo[])"
    ],
    "note": "Meaning of `re` inferred.",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Bet.returned": {
    "bet365": {
      "name": "RE (BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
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
    "note": "Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer)."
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
    "note": "bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "Bet.cashOut.amount": {
    "bet365": {
      "name": "CR (CLOSE_BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "note": "Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "Bet.bonusBetUsed": {
    "note": "Computed by this server; nothing to map."
  },
  "Bet.channel": {
    "bet365": {
      "name": "betsource / tagType",
      "confidence": "observed",
      "source": "https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts"
    },
    "note": "e.g. betsource=FlashInPLay, tagType=WindowsDesktopBrowser, bs=99, qb=1 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts)."
  },
  "CashOutOffer.offerId": {
    "note": "Computed by this server; nothing to map."
  },
  "CashOutOffer.betId": {
    "note": "Computed by this server; nothing to map."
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
    "note": "bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "CashOutOffer.amount": {
    "bet365": {
      "name": "CR (CLOSE_BET_RETURNS)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    },
    "note": "Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "CashOutOffer.partialAllowed": {
    "bet365": {
      "name": "PC (PARTIAL_CASHOUT_AVAILABLE)",
      "confidence": "observed",
      "source": "https://betsapi.com/docs/bet365/fields.html"
    }
  },
  "CashOutOffer.minPartialStake": {
    "bet365": {
      "name": "partialCashOutValue",
      "confidence": "guess"
    },
    "note": "After partial cash out only the remaining active stake counts for promos (https://www.bet365.com/promos/en-us/home/open-account-global-offer).",
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
  },
  "CashOutOffer.expiresAt": {
    "note": "Computed by this server; nothing to map.",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "CashOutOffer.reason": {
    "bet365": {
      "name": "(RC result code?)",
      "confidence": "guess"
    },
    "aliases": [
      "Cash Out request may be unsuccessful"
    ],
    "note": "Help: request may fail if odds change or market suspends; cashed-out bets cannot be reinstated (https://help.bet365.com/s/en-us/sports/cash-out)."
  },
  "Promotion.id": {
    "note": "Computed by this server; nothing to map."
  },
  "Promotion.type": {
    "bet365": {
      "name": "offerType",
      "confidence": "guess"
    },
    "aliases": [
      "Bet Boost / Super Boost",
      "Profit Boost",
      "100% Parlay Boost",
      "100% Acca Boost",
      "First Bet Safety Net",
      "Early Payout"
    ],
    "note": "User model has `offerType` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900) - meaning unknown.",
    "transform": "enumMap: bet365 codes to the canonical values"
  },
  "Promotion.title": {
    "bet365": {
      "name": "offerName",
      "confidence": "guess"
    },
    "aliases": [
      "Bet $10 Get $200 in Bonus Bets",
      "Bet £10 Get £30 in Free Bets"
    ],
    "note": "Promo ids not public."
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
    "note": "US: claim within 30 days, qualifying bets settle within 30 days (https://www.bet365.com/promos/en-us/home/open-account-global-offer)."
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
    "note": "US: claim within 30 days, qualifying bets settle within 30 days (https://www.bet365.com/promos/en-us/home/open-account-global-offer)."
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
      "name": "timeOut",
      "confidence": "guess"
    },
    "aliases": [
      "time-out 24h/1 week/1 month/up to 6 weeks (UK)",
      "break 1 day-3 months (ON)",
      "suspend no less than 72 hours (NJ)"
    ],
    "note": "NJ 'cool-off period' cannot be reversed once started (https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf).",
    "transform": "epochToIso if the source sends epoch seconds or ms"
  },
  "SaferGambling.selfExcluded": {
    "bet365": {
      "name": "selfExclusion",
      "confidence": "guess"
    },
    "aliases": [
      "6-12 months min, up to 5 years (UK)",
      "BetGuard 6m/1y/5y (ON)",
      "1 or 5 years, lifetime (NJ)",
      "RGIAJ (ES)",
      "BetStop, min 3 months (AU)"
    ],
    "note": "Blocks login/betting; open bets refunded in Ontario (https://www.agco.ca/book/export/html/245361)."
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
      "name": "geoStatus",
      "confidence": "guess"
    },
    "aliases": [
      "We are confirming your location (app message)",
      "located at login and at approved frequency (NJ)"
    ]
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
    "bet365": {
      "name": "autoCashOut",
      "confidence": "guess"
    },
    "transform": "money(currency): major units to minor; minorMoney if already in cents"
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
  }
}
