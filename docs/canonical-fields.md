# Canonical fields

Generated from `src/canonical/fields.ts` by `npm run docs`. 257 fields. Confidence: **confirmed** = public bet365 source; **observed** = third-party material about bet365; **guess** = inferred, verify first.

## Account

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Account.accountId` | string | `accountId` guess | patron account, player account | Public user model shows `username` and `telephoneAccountNumber` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900) but no numeric account id. |
| `Account.displayName` (optional) | string | `username` observed | unem (login form field) |  |
| `Account.status` | enum: active, verification_required, restricted, timed_out, self_excluded, closed | `accountStatus` guess | suspended mode, dormant / deactivated, Verification pending | Transform: enumMap: bet365 codes to the canonical values User model has booleans `restrictedBettingEnabled` and `phoneOnlyEnabled` and `lastLoginTime` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900); meanings inferred. Commercial restriction message 'We cannot accept this bet' (https://www.flashscore.co.uk/betting/bet365/account-res |
| `Account.jurisdiction` | string | `countryCode` observed | bet365-nj (bookmaker slug), bet365_au (bookmaker key) | Where the account is registered, e.g. "US-NJ", "GB", "CA-ON" Same model also has `countryId` and `countryGroupId`. |
| `Account.currency` | string | `currencyCode` observed | currency | ISO 4217 currency code, e.g. USD, GBP, CAD Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (https://www.agco.ca/book/export/html/245361 5.76). No currency-symbol field seen publicly. |
| `Account.oddsFormat` | enum: american, decimal, fractional | `oddsTypeId` observed | oddsFormat, odds_format | Numeric values of oddsTypeId not public. The slip can carry `oto` (oddsTypeOverride) (https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158). |
| `Account.verified` | boolean | `verificationStatus` guess | Verification pending, age and identity verification | Identity and age verification complete UK: age verified before deposit or any betting; ES: unverified accounts cancelled after 1 month (https://www.boe.es/eli/es/rd/2011/11/14/1613/con); US asks last 4 SSN digits (https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/). |

## Balance

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Balance.currency` | string | `currencyCode` observed | currency | ISO 4217 currency code, e.g. USD, GBP, CAD Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (https://www.agco.ca/book/export/html/245361 5.76). No currency-symbol field seen publicly. |
| `Balance.total` | Money | `totalBalance` observed | totalBalance via Locator.user.getBalance() | Cash balance Transform: money(currency): major units to minor; minorMoney if already in cents Legacy pull endpoint `/balancedataapi/pullbalance` returns a `$`-delimited string; position 1 = totalBalance (https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077, https://github.com/victorratts13/betJs365/blob/master/index.js#L5023). |
| `Balance.withdrawable` | Money | `withdrableBalance (sic)` observed | Withdrawable Balance (UI label), WD | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Note bet365's misspelling. Bonus-bet winnings are credited to the withdrawable balance (https://www.addictionhelp.com/gambling/apps/bet365/withdrawals/). |
| `Balance.bonusBets` | Money | `bonusBetsBalance / betCreditsBalance` guess | Bonus Bets (US label), Bet Credits (UK label), créditos de apuesta (ES) | Total value of unused bonus bets Transform: money(currency): major units to minor; minorMoney if already in cents No public field name. Legacy `bonusBalance` may be this or a casino bonus; Brazil `SP` unexplained. Regional label differs - map by jurisdiction. |
| `Balance.pendingBets` (optional) | Money |  |  | Stakes on open bets Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `Balance.updatedAt` | string | `(push via PB config)` guess |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms bet365 pushes balance updates when config `PB` = PUSH_BALANCE_ENABLED (https://betsapi.com/docs/bet365/fields.html, https://github.com/victorratts13/betJs365/blob/master/index.js#L3329); otherwise pulled. No timestamp field seen. |

## Event

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Event.id` | string | `FI / fixtureID` observed | FI (FIXTURE_PARENT_ID), bet365_id, bookmaker_event_id, f (slip key), eventId | Event (fixture) id FI on PA records can differ between markets of the same match (https://betsapi.com/docs/samples/bet365_event.basketball.json), so it is a fixture *parent* id; EV records carry C3 equal to FI (https://betsapi.com/docs/samples/bet365_inplay.json, observed). Providers' own `id` fields are not bet365 id |
| `Event.sport` | string | `CL / classificationID (slip key c)` observed | sport_key, sport{slug} | Sport slug, e.g. soccer, horse_racing, greyhounds, tennis, cricket, darts, american_football, basketball, esports. list_sports shows them all. Transform: enumMap: bet365 codes to the canonical values bet365 calls sports 'classifications'. 16 = baseball per https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py. |
| `Event.league` | object | `CT (COMPETITION_NAME) / CC (COMPETITION_CODE)` observed | league{id,name}, league{name,slug}, sport_title |  |
| `Event.league.id` (optional) | string |  |  | Computed by this server; nothing to map. |
| `Event.league.name` | string | `CT (COMPETITION_NAME) / CC (COMPETITION_CODE)` observed | league{id,name}, league{name,slug}, sport_title |  |
| `Event.name` | string | `NA` observed | EX (pre-match coupon) | e.g. "Las Vegas Raiders @ Denver Broncos" bet365 uses ' v ' between teams. |
| `Event.home` | object | `TG / TE records` guess | home{id,name} / away{id,name}, home_team / away_team, home / homeId / away / awayId | TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public. |
| `Event.home.id` (optional) | string |  |  | Computed by this server; nothing to map. |
| `Event.home.name` | string | `TG / TE records` guess | home{id,name} / away{id,name}, home_team / away_team, home / homeId / away / awayId | TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public. |
| `Event.home.shortName` (optional) | string |  |  | Computed by this server; nothing to map. |
| `Event.away` | object | `TG / TE records` guess | home{id,name} / away{id,name}, home_team / away_team, home / homeId / away / awayId | TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public. |
| `Event.away.id` (optional) | string |  |  | Computed by this server; nothing to map. |
| `Event.away.name` | string | `TG / TE records` guess | home{id,name} / away{id,name}, home_team / away_team, home / homeId / away / awayId | TG = team group, TE = team record types (https://betsapi.com/docs/bet365/fields.html); exact home/away keys not public. |
| `Event.away.shortName` (optional) | string |  |  | Computed by this server; nothing to map. |
| `Event.startsAt` | string | `BC` observed | commence_time, time (epoch), date, fixture.date / timestamp | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms https://betsapi.com/docs/bet365/fields.html lists BC = BOOK_CLOSES; a pre-match parser uses it as the scheduled start (YYYYMMDDHHMMSS) (https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) - meaning inferred. Also DD = DISPLAY_DATE. |
| `Event.status` | enum: pre_match, in_play, suspended, finished, cancelled | `IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)` observed | status pending\|live\|settled\|cancelled, completed | Transform: enumMap: bet365 codes to the canonical values Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2). |
| `Event.inPlay` (optional) | object |  |  | Live state, present once the event has started No public source found: bet365 to map. |
| `Event.inPlay.score` (optional) | object | `SS (SHORT_SCORE)` observed | ss, scores | Detailed scores in SC/SL records; SS is split on '-' by parsers (https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py). |
| `Event.inPlay.score.home` | integer |  |  | No public source found: bet365 to map. |
| `Event.inPlay.score.away` | integer |  |  | No public source found: bet365 to map. |
| `Event.inPlay.clock` (optional) | string | `TM / TS / TT / TU / CP` observed |  | TU = period kick-off time in London time (YYYYMMDDHHMMSS); TT = ticking; TM/TS = minutes/seconds (https://betsapi.com/docs/bet365/faq.html). CP = CURRENT_PERIOD (https://betsapi.com/docs/bet365/fields.html). |
| `Event.inPlay.period` (optional) | string | `TM / TS / TT / TU / CP` observed |  | TU = period kick-off time in London time (YYYYMMDDHHMMSS); TT = ticking; TM/TS = minutes/seconds (https://betsapi.com/docs/bet365/faq.html). CP = CURRENT_PERIOD (https://betsapi.com/docs/bet365/fields.html). |
| `Event.marketCount` (optional) | integer |  |  | Computed by this server; nothing to map. |
| `Event.deepLink` (optional) | string | `IT (TOPIC_ID)` observed | pd (native path descriptor) | The event on bet365's own site or app Event topic pattern `6V<FI>C<sport>A_<lang>` (https://github.com/Chiang97912/bet365.com/blob/master/bet365.py). Useful only inside bet365. |

## Market

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Market.id` | string | `MG / MA ID` observed | market_id, bets[].id | e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http |
| `Market.eventId` | string |  |  | No public source found: bet365 to map. |
| `Market.type` | enum: moneyline, result_1x2, spread, total, team_total, player_prop, double_chance, draw_no_bet, both_teams_to_score, correct_score, first_scorer, anytime_scorer, half_time_full_time, to_qualify, match_winner, set_betting, frame_betting, race_winner, each_way, forecast, top_finish, futures, specials, other | `mt (market type code)` observed | h2h / spreads / totals / outrights / player_points, ML / Spread / Totals / Player Props, betTypeID ml\|sp\|ou, full_time_result / asian_lines | Transform: enumMap: bet365 codes to the canonical values bet365 has no public normalized key. Slip `mt` = 7 (1X2), 13 (total goals) per https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts; a 2024 bot uses 16/13 (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761); b |
| `Market.name` | string | `NA` observed | market, name, market_description, marketName, bets[].name | e.g. "Money Line", "Spread", "Total Points", "Bo Nix Passing Touchdowns" Pre-match 'Full Time Result' vs in-play 'Fulltime Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json vs https://betsapi.com/docs/samples/bet365_inplay.json) - do not key on names. |
| `Market.period` | enum: full_game, first_half, second_half, first_quarter, second_quarter, third_quarter, fourth_quarter, first_period, regulation, other | `(encoded in market id/name)` guess | periodID | Transform: enumMap: bet365 codes to the canonical values |
| `Market.line` (optional) | number | `HA / HD` observed | point, hdp, selection_line / points, handicap / total, handicap | bet365 puts the line on each PA (selection) record: HA raw, HD formatted (e.g. ' -6.5'). |
| `Market.isMainLine` (optional) | boolean | `isMainLine` guess | is_main, main | The headline line when alternates exist |
| `Market.player` (optional) | object | `pid / mid (playerID / matchId)` observed | player_id, description (player name), label 'Jalen Brunson (Points)', statEntityID | bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified. |
| `Market.player.id` (optional) | string | `pid / mid (playerID / matchId)` observed | player_id, description (player name), label 'Jalen Brunson (Points)', statEntityID | bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified. |
| `Market.player.name` | string | `pid / mid (playerID / matchId)` observed | player_id, description (player name), label 'Jalen Brunson (Points)', statEntityID | bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified. |
| `Market.player.team` (optional) | string |  |  | No public source found: bet365 to map. |
| `Market.stat` (optional) | string | `pid / mid (playerID / matchId)` observed | player_id, description (player name), label 'Jalen Brunson (Points)', statEntityID | Player prop statistic, e.g. "Passing Yards" bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified. |
| `Market.status` | enum: open, suspended, closed | `SU` observed | suspended, active=false | 'SU=1 you can NOT bet on it' (https://betsapi.com/docs/bet365/faq.html). SU appears on MA and PA records. |
| `Market.inPlay` | boolean | `IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)` observed | status pending\|live\|settled\|cancelled, completed | Priced in-play (live) rather than pre-match Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2). |
| `Market.sameGameParlayEligible` (optional) | boolean | `betBuilder` guess | Same Game Parlay / Same Game Parlay+ (US, CA), Bet Builder (UK), Crear Apuesta (ES) | US: max 12 selections, max 6 players per team; help URL slug is still `bet-builder` (https://help.bet365.com/s/en-us/sports/bet-builder). |
| `Market.cashOutEligible` (optional) | boolean | `CB (CLOSE_BETS_ENABLED)` observed | Cash Out | bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out). |
| `Market.selections` | Selection[] |  |  | Computed by this server; nothing to map. |

## Selection

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Selection.id` | string | `ID on PA / participantID` observed | PA.ID, fp (slip key), selectionId, sid, id, external_id | Selection (participant) id; what a bet leg points at bet365 calls selections 'participants'. e.g. 989758353 (https://betsapi.com/docs/samples/bet365_inplay.json). |
| `Selection.marketId` | string | `MG / MA ID` observed | market_id, bets[].id | e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http |
| `Selection.eventId` | string | `FI / fixtureID` observed | FI (FIXTURE_PARENT_ID), bet365_id, bookmaker_event_id, f (slip key), eventId | FI on PA records can differ between markets of the same match (https://betsapi.com/docs/samples/bet365_event.basketball.json), so it is a fixture *parent* id; EV records carry C3 equal to FI (https://betsapi.com/docs/samples/bet365_inplay.json, observed). Providers' own `id` fields are not bet365 id |
| `Selection.name` | string | `NA` observed | name, selection, label / name, value, header / name | As shown on the button, e.g. "Broncos -10.5" or "Over 1.5" |
| `Selection.label` | string | `NA` observed | name, selection, label / name, value, header / name | Full description for read-backs, e.g. "Denver Broncos -10.5" |
| `Selection.side` (optional) | enum: home, away, draw, over, under, yes, no, other | `OR (order) / IR` guess | normalized_selection, sideID, home/draw/away/over/under keys | Transform: enumMap: bet365 codes to the canonical values PA order (OR) is home, draw, away (https://betsapi.com/docs/bet365/faq.html). `IR:"O"` appears on an Over selection (https://betsapi.com/docs/samples/bet365_event.basketball.json) - meaning inferred. |
| `Selection.line` (optional) | number | `HA (raw) / HD (formatted) / ln (slip)` observed | point, hdp, handicap, name '+1.0' (asian) | Handicap or total line, e.g. -10.5 or 44.5 Sportmonks keeps `original_label` because for bet365 the away handicap is the inverse of the home one (https://docs.sportmonks.com/v3/endpoints-and-entities/entities/odd-and-prediction). HD may hold split lines 'a,b' (https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py). |
| `Selection.price` | Price | `o` observed | od | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Base odds if boosted (see price.base). |
| `Selection.status` | enum: open, suspended, closed | `SU` observed | suspended, active=false | 'SU=1 you can NOT bet on it' (https://betsapi.com/docs/bet365/faq.html). SU appears on MA and PA records. |

## Price

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Price.decimal` | number | `(derived 1 + n/d)` guess | price (default decimal), odds, value / dp3, odd, oddsDecimal | Decimal odds, stake included: 2.50 returns 2.50 per 1 staked Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Derived: 2/1 -> 3.0 (https://betsapi.com/docs/bet365/faq.html). Parsers differ on rounding (3 dp https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py; 2 dp https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) - keep the fraction as source of truth. |
| `Price.american` | string | `(derived)` guess | price with oddsFormat=american, american, odds '-108', price (AMERICAN default), oddsAmerican | American odds as shown in the US, e.g. "+150" or "-120" Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) US site displays American; no public bet365 field. Promo terms quote American thresholds (-500, -1000). |
| `Price.fractional` (optional) | string | `OD (feed) / o (slip) / od (slip response)` observed | fractional, oddsFractional, odds_fractional | Fractional odds as shown in the UK, e.g. "6/4" Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) bet365's feed and slip carry fractional strings in every region. 'EVS'/evens handled as 1/1 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts). |

## Money

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Money.minor` | integer |  |  | Amount in minor units (cents, pence). $10.50 is 1050. Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `Money.currency` | string | `currencyCode` observed | currency | ISO 4217 currency code, e.g. USD, GBP, CAD Transform: money(currency): major units to minor; minorMoney if already in cents Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (https://www.agco.ca/book/export/html/245361 5.76). No currency-symbol field seen publicly. |
| `Money.display` (optional) | string |  |  | Formatted for people, e.g. "$10.50" Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |

## QuoteRequest

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `QuoteRequest.betType` | enum: single, parlay, same_game_parlay, round_robin, teaser, system | `(multiples in mo[])` guess | Straight / Parlay / Round Robin (2-8 Play Parlay), Teaser, Banker / If Bet / Reverse If Bet | single: one bet per leg. parlay: all legs must win (accumulator in the UK). same_game_parlay: legs from one event (Bet Builder). round_robin: every parlay of the chosen sizes. teaser: parlay with moved lines. system: Trixie, Yankee, Lucky 15 and similar. Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1 |
| `QuoteRequest.legs` | object[] | `ns` observed | bt[] (slip response) | `ns` is a compact string: legs joined by `\|\|`, pairs by `#`, `key=value`; part before `\|TP=` describes the selection, after it carries stake (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts, https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser. |
| `QuoteRequest.legs[].selectionId` | string | `ID on PA / participantID` observed | PA.ID, fp (slip key), selectionId, sid, id, external_id | Selection id exactly as returned by get_event_markets or get_player_props bet365 calls selections 'participants'. e.g. 989758353 (https://betsapi.com/docs/samples/bet365_inplay.json). |
| `QuoteRequest.stake` | number | `st / ust` observed |  | Stake in major units of the account currency, e.g. 10 for $10. For singles it is per leg; for round robins it is per parlay. `st` = stake, `ust` = unit stake (always equal for singles in captures; meaning of ust inferred). |
| `QuoteRequest.roundRobinSizes` (optional) | integer[] | `(multiples in mo[])` guess | Straight / Parlay / Round Robin (2-8 Play Parlay), Teaser, Banker / If Bet / Reverse If Bet | Round robin only: parlay sizes to include, e.g. [2,3] for "by 2s and 3s" Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1 |
| `QuoteRequest.teaserPoints` (optional) | number |  |  | Teaser only: points to move each line, e.g. 6 Computed by this server; nothing to map. |
| `QuoteRequest.systemName` (optional) | string | `(multiples in mo[])` guess | Straight / Parlay / Round Robin (2-8 Play Parlay), Teaser, Banker / If Bet / Reverse If Bet | System bets only, e.g. "Trixie", "Yankee", "Lucky 15" Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1 |
| `QuoteRequest.bonusBetId` (optional) | string | `fb` guess | Use Bonus Bet (slip label) | Use this bonus bet instead of cash `fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot |
| `QuoteRequest.boostId` (optional) | string |  |  | Apply this boost (bet boost / parlay boost / profit boost) Computed by this server; nothing to map. |

## Quote

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Quote.quoteId` | string | `bg` observed | betGuid (placebet query param) | Pass this to place_bet. It pins the exact legs, prices and stake. Flow: POST /BetsWebAPI/addbet -> POST /BetsWebAPI/placebet?betGuid=<bg>&c=<cc>&p=<pc> (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts; also https://github.com/victorratts13/bet365-api/blob/master/configs.php). |
| `Quote.status` | enum: quoted, pending_approval, placed, declined, cancelled, expired, rejected | `cs` observed |  | Transform: enumMap: bet365 codes to the canonical values cs=1 OK; cs=2 with `mi:"selections_changed"` and a new bg = price/line changed, re-offer at bt[].od (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts). |
| `Quote.betType` | enum: single, parlay, same_game_parlay, round_robin, teaser, system | `(multiples in mo[])` guess | Straight / Parlay / Round Robin (2-8 Play Parlay), Teaser, Banker / If Bet / Reverse If Bet | single: one bet per leg. parlay: all legs must win (accumulator in the UK). same_game_parlay: legs from one event (Bet Builder). round_robin: every parlay of the chosen sizes. teaser: parlay with moved lines. system: Trixie, Yankee, Lucky 15 and similar. Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1 |
| `Quote.legs` | QuotedLeg[] | `ns` observed | bt[] (slip response) | `ns` is a compact string: legs joined by `\|\|`, pairs by `#`, `key=value`; part before `\|TP=` describes the selection, after it carries stake (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts, https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser. |
| `Quote.betCount` | integer |  |  | Number of bets the slip makes: legs for singles, combinations for round robins Computed by this server; nothing to map. |
| `Quote.stakePerBet` | Money | `ms / rs (in bt[])` observed | limits, MB (MAX_BET), Maximum Winnings ($5,000,000 US), min stake £0.10 / €0.10 | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents On sr=11, `bt[0].rs` = offered max stake; `ms`=0 means market suspended (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830). US min wager $0.10 (https://help.bet365.com/s/en-us/house-rules). |
| `Quote.totalStake` | Money | `st / ust` observed |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents `st` = stake, `ust` = unit stake (always equal for singles in captures; meaning of ust inferred). |
| `Quote.combinedPrice` (optional) | Price |  |  | For a parlay or same game parlay: the price of the whole bet Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) No public source found: bet365 to map. |
| `Quote.potentialReturn` | Money | `tr` observed | to return (UI) | Total paid out if every bet wins, stake included (bonus bet stakes are not returned) Transform: money(currency): major units to minor; minorMoney if already in cents Truncated not rounded: 0.50 @ 3/4 -> 0.87 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts). |
| `Quote.boost` (optional) | object | `(terms text)` guess | max £100,000, legs below 1/10 excluded | One regional page says 1.20 instead of 1.10 - conflict. |
| `Quote.boost.id` | string |  |  | Computed by this server; nothing to map. |
| `Quote.boost.description` | string | `(terms text)` guess | max £100,000, legs below 1/10 excluded | One regional page says 1.20 instead of 1.10 - conflict. |
| `Quote.boost.boostedPrice` (optional) | Price | `BO (BASE_ODDS) / baseOdds` observed | BOdds (boosted odds in slip) | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Slip sends base odds as `o=` and current odds as `BOdds=` when they differ (https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158). |
| `Quote.boost.extraReturn` (optional) | Money | `(terms text)` guess | max £100,000, legs below 1/10 excluded | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents One regional page says 1.20 instead of 1.10 - conflict. |
| `Quote.bonusBet` (optional) | object | `fb` guess | Use Bonus Bet (slip label) | `fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot |
| `Quote.bonusBet.id` | string | `fb` guess | Use Bonus Bet (slip label) | `fb=` appears in a 2024 bot's slip string (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761) but is filled with the returns value; 2026 code says the real request has no fb (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot |
| `Quote.bonusBet.amount` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `Quote.bonusBet.stakeReturned` | boolean | `(rule)` guess | Returns exclude Bet Credits stake, Bonus Bet wager excluded from returns | Example: $20 bonus bet at +200 returns $40 (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `Quote.createdAt` | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms Computed by this server; nothing to map. |
| `Quote.expiresAt` | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms Computed by this server; nothing to map. |
| `Quote.warnings` | string[] |  |  | Computed by this server; nothing to map. |

## Bet

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Bet.betId` | string | `br` observed | bt[0].tr used as bet id (2024) | 2026 code: `br` = bet receipt. Conflicts with 2024 code; tr is also the to-return key. |
| `Bet.reference` | string | `br` observed | bt[0].tr used as bet id (2024) | Bet reference the customer sees on their receipt 2026 code: `br` = bet receipt. Conflicts with 2024 code; tr is also the to-return key. |
| `Bet.betType` | enum: single, parlay, same_game_parlay, round_robin, teaser, system | `(multiples in mo[])` guess | Straight / Parlay / Round Robin (2-8 Play Parlay), Teaser, Banker / If Bet / Reverse If Bet | single: one bet per leg. parlay: all legs must win (accumulator in the UK). same_game_parlay: legs from one event (Bet Builder). round_robin: every parlay of the chosen sizes. teaser: parlay with moved lines. system: Trixie, Yankee, Lucky 15 and similar. Receipt carries `mo[]` with bt/st/re per multiple (https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947). Feed/config keys OB = BANKER_OPTION (https://betsapi.com/docs/bet365/fields.html), EM = complex multiples (https://github.com/victorratts1 |
| `Bet.status` | enum: pending, open, won, lost, void, cashed_out, partially_cashed_out, rejected | `betStatus` guess | pending wagers, push / no action, Cashed Out | Transform: enumMap: bet365 codes to the canonical values No public open-bets payload. Config switches: CB/OP/OB/SB (my bets, open bets pull, open bets enabled, settled bets disabled) (https://github.com/victorratts13/betJs365/blob/master/index.js#L3377, https://betsapi.com/docs/bet365/fields.html). BO = OPEN_BETS_COUNT. |
| `Bet.legs` | QuotedLeg[] + result |  |  | Computed by this server; nothing to map. |
| `Bet.legs[].result` (optional) | enum: open, won, lost, void, push | `legResult` guess | winning | Transform: enumMap: bet365 codes to the canonical values SGP: any void/push leg voids the whole SGP, except recalculated player markets on some sports (https://help.bet365.com/s/en-us/sports/bet-builder). |
| `Bet.stake` | Money | `ts` observed |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Bet.price` (optional) | Price | `bt[].od / bt[].pt[].hd\|ha` observed |  | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) |
| `Bet.potentialReturn` | Money | `RE (BET_RETURNS)` observed | re (per multiple in mo[]) | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Meaning of `re` inferred. |
| `Bet.returned` (optional) | Money | `RE (BET_RETURNS)` observed |  | Paid out on settlement or cash out Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Bet.placedAt` | string | `placedDate` guess |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms No public field. |
| `Bet.settledAt` (optional) | string | `settledDate` guess |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms |
| `Bet.cashOut` (optional) | object | `CR (CLOSE_BET_RETURNS)` observed |  | Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `Bet.cashOut.available` | boolean | `CB (CLOSE_BETS_ENABLED)` observed | Cash Out | bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out). |
| `Bet.cashOut.amount` (optional) | Money | `CR (CLOSE_BET_RETURNS)` observed |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `Bet.autoCashOutAt` (optional) | Money | `autoCashOut` guess |  | Auto cash out rule: cash out automatically when the value reaches this amount Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Bet.bonusBetUsed` (optional) | boolean |  |  | Computed by this server; nothing to map. |
| `Bet.channel` (optional) | string | `betsource / tagType` observed |  | Where the bet was placed, e.g. "assistant:claude" e.g. betsource=FlashInPLay, tagType=WindowsDesktopBrowser, bs=99, qb=1 (https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts). |

## CashOutOffer

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `CashOutOffer.offerId` | string |  |  | Pass this to cash_out. Offers move with the game and expire quickly. Computed by this server; nothing to map. |
| `CashOutOffer.betId` | string |  |  | Computed by this server; nothing to map. |
| `CashOutOffer.available` | boolean | `CB (CLOSE_BETS_ENABLED)` observed | Cash Out | bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (https://help.bet365.com/s/en-us/sports/cash-out). |
| `CashOutOffer.amount` (optional) | Money | `CR (CLOSE_BET_RETURNS)` observed |  | Full cash out amount right now Transform: money(currency): major units to minor; minorMoney if already in cents Value excludes any Bonus Bets stake (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `CashOutOffer.partialAllowed` | boolean | `PC (PARTIAL_CASHOUT_AVAILABLE)` observed |  |  |
| `CashOutOffer.minPartialStake` (optional) | Money | `partialCashOutValue` guess |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents After partial cash out only the remaining active stake counts for promos (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `CashOutOffer.expiresAt` (optional) | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms Computed by this server; nothing to map. |
| `CashOutOffer.reason` (optional) | string | `(RC result code?)` guess | Cash Out request may be unsuccessful | Why cash out is unavailable, if it is Help: request may fail if odds change or market suspends; cashed-out bets cannot be reinstated (https://help.bet365.com/s/en-us/sports/cash-out). |

## Promotion

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Promotion.id` | string |  |  | Computed by this server; nothing to map. |
| `Promotion.type` | enum: bet_boost, parlay_boost, profit_boost, bonus_bet, early_payout, welcome_offer, insurance, other | `offerType` guess | Bet Boost / Super Boost, Profit Boost, 100% Parlay Boost, 100% Acca Boost, First Bet Safety Net, Early Payout | Transform: enumMap: bet365 codes to the canonical values User model has `offerType` (https://github.com/victorratts13/betJs365/blob/master/index.js#L2900) - meaning unknown. |
| `Promotion.title` | string | `offerName` guess | Bet $10 Get $200 in Bonus Bets, Bet £10 Get £30 in Free Bets | Promo ids not public. |
| `Promotion.description` | string | `(terms text)` guess | $200 in Bonus Bets, Free Bets paid as Bet Credits |  |
| `Promotion.optInRequired` | boolean | `(terms text)` guess | claim your promo within 30 days of registering, player opt-in | US: claim within 30 days, qualifying bets settle within 30 days (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `Promotion.optedIn` (optional) | boolean | `(terms text)` guess | claim your promo within 30 days of registering, player opt-in | US: claim within 30 days, qualifying bets settle within 30 days (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `Promotion.terms` | object | `(terms text)` guess | cashed-out / Bonus Bets / boosted / push bets don't count, Edit Bet voids promo, PayPal / paysafecard exclusions (UK) |  |
| `Promotion.terms.minOdds` (optional) | Price | `minOdds` guess | -500 or greater (US), 1/5 (1.20) (UK), 1.50 (ES) | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Expressed in each region's default format. |
| `Promotion.terms.maxStake` (optional) | Money | `(terms text)` guess | qualifying $10 bet, qualifying bet of up to $1,000 | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Promotion.terms.minLegs` (optional) | integer | `(terms text)` guess | max £100,000, legs below 1/10 excluded | One regional page says 1.20 instead of 1.10 - conflict. |
| `Promotion.terms.sports` (optional) | string[] | `(terms text)` guess | NFL 17 pts, NBA 20, MLB 5 runs, NHL 3 goals, soccer 2 goals | Pre-game Money Line only (US). |
| `Promotion.terms.eventIds` (optional) | string[] |  |  | Computed by this server; nothing to map. |
| `Promotion.terms.expiresAt` (optional) | string | `expiryDate` guess | Bonus Bets expire 7 days after they are added, Bet Credits will expire 7 days after... | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms |
| `Promotion.terms.summary` | string | `(terms text)` guess | cashed-out / Bonus Bets / boosted / push bets don't count, Edit Bet voids promo, PayPal / paysafecard exclusions (UK) | Key terms in one or two sentences |
| `Promotion.terms.url` (optional) | string |  |  | Full terms on bet365 Computed by this server; nothing to map. |

## BonusBet

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `BonusBet.id` | string |  |  | Computed by this server; nothing to map. |
| `BonusBet.amount` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `BonusBet.expiresAt` (optional) | string | `expiryDate` guess | Bonus Bets expire 7 days after they are added, Bet Credits will expire 7 days after... | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms |
| `BonusBet.minOdds` (optional) | Price | `minOdds` guess | -500 or greater (US), 1/5 (1.20) (UK), 1.50 (ES) | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Expressed in each region's default format. |
| `BonusBet.stakeReturned` | boolean | `(rule)` guess | Returns exclude Bet Credits stake, Bonus Bet wager excluded from returns | Bonus bet stakes are normally not returned with winnings Example: $20 bonus bet at +200 returns $40 (https://www.bet365.com/promos/en-us/home/open-account-global-offer). |
| `BonusBet.betTypes` (optional) | enum[]: single, parlay, same_game_parlay, round_robin, teaser, system | `freeBetCountries (config FC)` guess | Super Boosts cannot be funded by Bet Credits, Profit Boost excludes Bonus Bets | `freeBetCountries` from config FC exists (https://github.com/victorratts13/betJs365/blob/master/index.js#L3377) but other eligibility fields are not public. |

## SaferGambling

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `SaferGambling.limits` | Limit[] | `depositLimit` guess | deposit limit 24h/7d/1 month, daily/weekly/monthly deposit limit, €600/€1,500/€3,000 defaults (ES), Mandatory voluntary deposit limits (AU) | Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23). |
| `SaferGambling.timeOutUntil` (optional) | string | `timeOut` guess | time-out 24h/1 week/1 month/up to 6 weeks (UK), break 1 day-3 months (ON), suspend no less than 72 hours (NJ) | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms NJ 'cool-off period' cannot be reversed once started (https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf). |
| `SaferGambling.selfExcluded` | boolean | `selfExclusion` guess | 6-12 months min, up to 5 years (UK), BetGuard 6m/1y/5y (ON), 1 or 5 years, lifetime (NJ), RGIAJ (ES), BetStop, min 3 months (AU) | Blocks login/betting; open bets refunded in Ontario (https://www.agco.ca/book/export/html/245361). |
| `SaferGambling.realityCheckMinutes` (optional) | integer | `realityCheckInterval` guess | reality check (gaming), elapsed session time pop-up every 30 min (NJ) | UK RTS 13 reality checks apply to gaming, not sports betting. |
| `SaferGambling.sessionStartedAt` (optional) | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms Computed by this server; nothing to map. |
| `SaferGambling.helpline` | object |  |  | Computed by this server; nothing to map. |
| `SaferGambling.helpline.name` | string |  |  | Computed by this server; nothing to map. |
| `SaferGambling.helpline.phone` (optional) | string |  |  | Computed by this server; nothing to map. |
| `SaferGambling.helpline.url` (optional) | string |  |  | Computed by this server; nothing to map. |
| `SaferGambling.helpline.text` (optional) | string |  |  | Computed by this server; nothing to map. |
| `SaferGambling.toolsUrl` (optional) | string |  |  | bet365's own safer gambling page Computed by this server; nothing to map. |

## Limit

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Limit.type` | enum: deposit, loss, wager, time | `depositLimit` guess | deposit limit 24h/7d/1 month, daily/weekly/monthly deposit limit, €600/€1,500/€3,000 defaults (ES), Mandatory voluntary deposit limits (AU) | Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23). |
| `Limit.period` | enum: day, week, month | `lossLimit` guess | loss limits (ON), loss limits (UK, optional) |  |
| `Limit.amount` (optional) | Money | `depositLimit` guess | deposit limit 24h/7d/1 month, daily/weekly/monthly deposit limit, €600/€1,500/€3,000 defaults (ES), Mandatory voluntary deposit limits (AU) | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Most restrictive limit applies (https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits, https://www.agco.ca/book/export/html/245361 2.23). |
| `Limit.minutes` (optional) | integer | `timeLimit` guess | time-based limit (NJ) |  |
| `Limit.used` (optional) | Money | `spendLimit / stakeLimit` guess | spend limit (NJ), stake limits (UK, optional) | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Limit.remaining` (optional) | Money | `spendLimit / stakeLimit` guess | spend limit (NJ), stake limits (UK, optional) | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents |
| `Limit.pending` (optional) | object | `pendingLimit` guess | 24h cooling-off + positive action (UK), effective after previous period + reaffirm (NJ), cooling-off at least 24 hours (ON), test + 3 days, once per 3 months (ES) | A requested increase waiting out its cooling-off period Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf. |
| `Limit.pending.amount` (optional) | Money | `pendingLimit` guess | 24h cooling-off + positive action (UK), effective after previous period + reaffirm (NJ), cooling-off at least 24 hours (ON), test + 3 days, once per 3 months (ES) | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf. |
| `Limit.pending.minutes` (optional) | integer | `timeLimit` guess | time-based limit (NJ) |  |
| `Limit.pending.effectiveAt` | string | `pendingLimit` guess | 24h cooling-off + positive action (UK), effective after previous period + reaffirm (NJ), cooling-off at least 24 hours (ON), test + 3 days, once per 3 months (ES) | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf. |

## QuotedLeg

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `QuotedLeg.selectionId` | string | `ID on PA / participantID` observed | PA.ID, fp (slip key), selectionId, sid, id, external_id | bet365 calls selections 'participants'. e.g. 989758353 (https://betsapi.com/docs/samples/bet365_inplay.json). |
| `QuotedLeg.eventId` | string | `FI / fixtureID` observed | FI (FIXTURE_PARENT_ID), bet365_id, bookmaker_event_id, f (slip key), eventId | FI on PA records can differ between markets of the same match (https://betsapi.com/docs/samples/bet365_event.basketball.json), so it is a fixture *parent* id; EV records carry C3 equal to FI (https://betsapi.com/docs/samples/bet365_inplay.json, observed). Providers' own `id` fields are not bet365 id |
| `QuotedLeg.marketId` | string | `MG / MA ID` observed | market_id, bets[].id | e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (https://betsapi.com/docs/samples/bet365_event.basketball.json); parsed pre-match id 40 'Full Time Result' (https://betsapi.com/docs/samples/bet365_prematch_odds.json). MG = market group, MA = market column layout (http |
| `QuotedLeg.eventName` | string | `NA` observed | EX (pre-match coupon) | bet365 uses ' v ' between teams. |
| `QuotedLeg.label` | string | `NA` observed | name, selection, label / name, value, header / name |  |
| `QuotedLeg.price` | Price | `o` observed | od | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) Base odds if boosted (see price.base). |
| `QuotedLeg.inPlay` | boolean | `IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)` observed | status pending\|live\|settled\|cancelled, completed | Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2). |
| `QuotedLeg.startsAt` (optional) | string | `BC` observed | commence_time, time (epoch), date, fixture.date / timestamp | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms https://betsapi.com/docs/bet365/fields.html lists BC = BOOK_CLOSES; a pre-match parser uses it as the scheduled start (YYYYMMDDHHMMSS) (https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) - meaning inferred. Also DD = DISPLAY_DATE. |

## Availability

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Availability.jurisdiction` (optional) | string | `countryCode + countryStateId` observed | region us\|uk\|eu\|au, bet365_au, bet365-nj / bet365.de | Jurisdiction the rules were taken from, or null when unknown (not signed in) |
| `Availability.locationVerified` | boolean | `geoStatus` guess | We are confirming your location (app message), located at login and at approved frequency (NJ) | A certified location check placed the customer inside the jurisdiction |
| `Availability.can` | map |  |  | Computed by this server; nothing to map. |
| `Availability.reasons` | string[] |  |  | Plain-language reasons for anything unavailable Computed by this server; nothing to map. |
| `Availability.appLink` (optional) | string |  |  | Where to do it in bet365's own app or site instead Computed by this server; nothing to map. |

## AssistantAllowance

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `AssistantAllowance.enabled` | boolean |  |  | Off until the customer turns it on in bet365. Off means the assistant can quote but not bet. No public source found: bet365 to map. |
| `AssistantAllowance.paused` | boolean |  |  | Temporarily stopped by the customer (or by the assistant at their request) No public source found: bet365 to map. |
| `AssistantAllowance.perBet` | Money |  |  | Most the assistant may stake on one slip Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `AssistantAllowance.perDay` | Money |  |  | Most the assistant may stake in a rolling 24 hours Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `AssistantAllowance.usedToday` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `AssistantAllowance.remainingToday` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `AssistantAllowance.inPlay` | boolean |  |  | Whether the assistant may place in-play bets No public source found: bet365 to map. |
| `AssistantAllowance.betTypes` | enum[]: single, parlay, same_game_parlay, round_robin, teaser, system |  |  | Bet types the assistant may place No public source found: bet365 to map. |
| `AssistantAllowance.approval` | literal |  |  | Every bet is approved by the customer on bet365. There is no unattended mode. Computed by this server; nothing to map. |
| `AssistantAllowance.funding` | enum: main_balance, sub_wallet |  |  | main_balance: the allowance is a budget on the normal balance, and winnings go to the normal balance Computed by this server; nothing to map. |
| `AssistantAllowance.manageUrl` (optional) | string |  |  | Where the customer changes it, in bet365's own app Computed by this server; nothing to map. |

## SportSummary

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `SportSummary.sport` | string | `CL / classificationID (slip key c)` observed |  | Sport slug, e.g. soccer, horse_racing, greyhounds, tennis, cricket, darts, american_football, basketball, esports. list_sports shows them all. |
| `SportSummary.name` | string |  |  | Computed by this server; nothing to map. |
| `SportSummary.eventCount` | integer |  |  | Computed by this server; nothing to map. |
| `SportSummary.inPlayCount` | integer |  |  | Computed by this server; nothing to map. |
| `SportSummary.competitions` | object[] | `CT (COMPETITION_NAME) / CC (COMPETITION_CODE)` confirmed |  |  |
| `SportSummary.competitions[].id` (optional) | string |  |  | Computed by this server; nothing to map. |
| `SportSummary.competitions[].name` | string |  |  | No public source found: bet365 to map. |
| `SportSummary.competitions[].eventCount` | integer |  |  | Computed by this server; nothing to map. |
| `SportSummary.competitions[].inPlayCount` | integer |  |  | Computed by this server; nothing to map. |

## PricePoint

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `PricePoint.at` | string | `TI` guess |  | ISO 8601 UTC timestamp |
| `PricePoint.price` | Price | `OH (ODDS_HISTORY)` confirmed |  | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) |

## Transaction

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Transaction.id` | string |  |  | No public source found: bet365 to map. |
| `Transaction.type` | enum: deposit, withdrawal, bet, win, cash_out, refund, bonus, adjustment | `activityStatement` guess |  |  |
| `Transaction.amount` | Money |  |  | Positive into the balance, negative out of it Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `Transaction.balanceAfter` (optional) | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `Transaction.at` | string | `placedDate` guess |  | ISO 8601 UTC timestamp |
| `Transaction.reference` (optional) | string |  |  | Bet reference or payment reference No public source found: bet365 to map. |
| `Transaction.description` | string |  |  | No public source found: bet365 to map. |

## ActivitySummary

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `ActivitySummary.period` | enum: day, week, month, year |  |  | Computed by this server; nothing to map. |
| `ActivitySummary.from` | string |  |  | ISO 8601 UTC timestamp Computed by this server; nothing to map. |
| `ActivitySummary.to` | string |  |  | ISO 8601 UTC timestamp Computed by this server; nothing to map. |
| `ActivitySummary.staked` | Money | `activityStatement` guess |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents |
| `ActivitySummary.returned` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `ActivitySummary.net` | Money |  |  | Returned minus staked: negative means the customer is down Transform: money(currency): major units to minor; minorMoney if already in cents Computed by this server; nothing to map. |
| `ActivitySummary.deposits` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `ActivitySummary.withdrawals` | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `ActivitySummary.betCount` | integer |  |  | No public source found: bet365 to map. |

## Boost

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Boost.id` | string |  |  | Pass as boostId to quote_bet_slip No public source found: bet365 to map. |
| `Boost.selectionId` | string | `ID on PA / participantID` observed |  |  |
| `Boost.eventId` | string | `FI / fixtureID` observed |  |  |
| `Boost.eventName` | string |  |  | No public source found: bet365 to map. |
| `Boost.label` | string |  |  | No public source found: bet365 to map. |
| `Boost.price` | Price | `BO (BASE_ODDS) / baseOdds` confirmed |  | The normal price Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) |
| `Boost.boostedPrice` | Price | `OD (feed) / o (slip) / od (slip response)` confirmed |  | A price in all three formats Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) |
| `Boost.maxStake` (optional) | Money |  |  | An amount of money Transform: money(currency): major units to minor; minorMoney if already in cents No public source found: bet365 to map. |
| `Boost.expiresAt` (optional) | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms No public source found: bet365 to map. |

## Meeting

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Meeting.id` | string |  |  | No public source found: bet365 to map. |
| `Meeting.course` | string | `CT (COMPETITION_NAME) / CC (COMPETITION_CODE)` confirmed |  |  |
| `Meeting.country` | string |  |  | No public source found: bet365 to map. |
| `Meeting.date` | string |  |  | YYYY-MM-DD No public source found: bet365 to map. |
| `Meeting.races` | object[] |  |  | No public source found: bet365 to map. |
| `Meeting.races[].id` | string |  |  | No public source found: bet365 to map. |
| `Meeting.races[].name` | string |  |  | No public source found: bet365 to map. |
| `Meeting.races[].startsAt` | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms No public source found: bet365 to map. |

## Race

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Race.id` | string |  |  | No public source found: bet365 to map. |
| `Race.meetingId` | string |  |  | No public source found: bet365 to map. |
| `Race.course` | string |  |  | No public source found: bet365 to map. |
| `Race.name` | string |  |  | No public source found: bet365 to map. |
| `Race.startsAt` | string |  |  | ISO 8601 UTC timestamp Transform: epochToIso if the source sends epoch seconds or ms No public source found: bet365 to map. |
| `Race.distance` (optional) | string |  |  | No public source found: bet365 to map. |
| `Race.going` (optional) | string |  |  | No public source found: bet365 to map. |
| `Race.eachWay` (optional) | object | `EW (EACH_WAY)` confirmed |  | Each-way terms, e.g. 3 places at 1/5 odds |
| `Race.eachWay.places` | integer |  |  | No public source found: bet365 to map. |
| `Race.eachWay.fraction` | string |  |  | No public source found: bet365 to map. |
| `Race.status` | enum: open, off, result, abandoned |  |  | No public source found: bet365 to map. |
| `Race.runners` | Runner[] |  |  | No public source found: bet365 to map. |

## Runner

| Field | Type | bet365 (likely) | Also called | Notes |
|---|---|---|---|---|
| `Runner.id` | string | `ID on PA / participantID` observed |  | Selection id: what a racing bet leg points at |
| `Runner.number` | integer |  |  | No public source found: bet365 to map. |
| `Runner.name` | string |  |  | No public source found: bet365 to map. |
| `Runner.jockey` (optional) | string |  |  | No public source found: bet365 to map. |
| `Runner.trainer` (optional) | string |  |  | No public source found: bet365 to map. |
| `Runner.form` (optional) | string |  |  | No public source found: bet365 to map. |
| `Runner.age` (optional) | integer |  |  | No public source found: bet365 to map. |
| `Runner.weight` (optional) | string |  |  | No public source found: bet365 to map. |
| `Runner.price` (optional) | Price | `OD (feed) / o (slip) / od (slip response)` confirmed |  | Fixed odds; absent when only the starting price (SP) is offered Transform: fractionalToPrice: bet365's native odds are fractional (feed OD / slip o) |
| `Runner.status` | enum: runner, non_runner |  |  | No public source found: bet365 to map. |

