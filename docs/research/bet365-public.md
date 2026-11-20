# bet365 public research: APIs, field names, regional features

Research for the bet365 MCP server's canonical data model and mapping table. Compiled 2026-11-20. Research only: every decision belongs to the lead engineer.

**Labels used throughout:**
- **CONFIRMED** means the field name is visible in the public source cited next to it. It does *not* mean the meaning is documented; where the meaning is inferred, the text says so.
- **GUESS** means no public source shows the name.
- **[s]** marks a bet365 help, promo or news page that returned HTTP 403 to a normal fetch. Its wording comes from search-engine snippets of that page, so re-check it before quoting it to customers.

---

## Summary

- **No public bet365 API exists.** There is no developer program, no B2B odds feed and no affiliate data API. bet365 Partners offers tracking links, banners and a stats dashboard, but no feed or API ([bet365partners.com/en/help](https://www.bet365partners.com/en/help), [marketing tools](https://www.bet365partners.com/en/marketingtools)). A data vendor states plainly that "Bet365 does not offer a public developer API for its odds" ([SportsGameOdds](https://sportsgameodds.com/bookmakers/bet365)).
- **The best public evidence of bet365's own field names comes from three places:**
  1. **BetsAPI's glossary of bet365 feed keys** (about 250 two-letter keys, e.g. `FI` = FIXTURE_PARENT_ID, `OD` = ODDS, `HA` = HANDICAP, `SU` = SUSPENDED, `PC` = PARTIAL_CASHOUT_AVAILABLE) ([betsapi.com/docs/bet365/fields.html](https://betsapi.com/docs/bet365/fields.html)).
  2. **A public 2020 copy of bet365's own front-end JavaScript** ([victorratts13/betJs365](https://github.com/victorratts13/betJs365/blob/master/index.js)). It contains bet365's user model (`currencyCode`, `oddsTypeId`, `countryStateId`, `geoComplyUserId`), its balance model (`totalBalance`, `withdrableBalance` [sic], `bonusBalance`) and its bet-slip string builder (`BetConstructor`).
  3. **Betting bots from 2024–2026 on GitHub.** They show the add-bet and place-bet endpoints and their request and response keys: `ns`, `bg`, `cs`, `sr`, `br`, `sa`, `st`, `tr`, `aa`.
- **Identifiers are consistent across every source:**
  - fixture = `FI` (sent as `f` on the slip)
  - selection = participant `ID` (sent as `fp` on the slip)
  - market = `MG`/`MA` `ID`
  - slip key = `BS{FI}-{ID}`
  - prices = fractional strings (`"11/10"`) in the feed and the slip in every region; decimal and American are derived
  
  Sources: [BetsAPI FAQ](https://betsapi.com/docs/bet365/faq.html), [betJs365 L5140-L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158).
- **No public payload exists for open bets, cash out, partial or auto cash out, edit bet, bonus-bet balances, promotions or safer-gambling settings.** Only feature-flag and feed-key names are public, e.g. `CB` CLOSE_BETS_ENABLED, `CR` CLOSE_BET_RETURNS and `EE` (edit bets). bet365's engineers will have to supply those mappings.
- **Footprint:** as of November 2026, public sources put bet365 live in 19 US jurisdictions: NJ, CO, OH, VA, IA, KY, LA, IN, AZ, NC, PA, IL, TN, KS, MD, MO, MI, WV and DC. There is a conflict over KS and IN (see 4.1). It is also live in the UK, Ontario (on.bet365.ca), Australia (bet365.com.au) and Spain (bet365.es).
- **Naming differs by region:**
  - "Same Game Parlay" (US/CA) vs "Bet Builder" (UK)
  - "Bonus Bets" (US/CA) vs "Bet Credits" (UK) vs "créditos de apuesta" (ES)
  - "Parlay Boost" (US/CA) vs "Acca Boost" (UK)
  - Australia bans online in-play betting ([Interactive Gambling Act summary](https://responsiblewagering.com.au/advocacy/interactive-gambling-act-2001/)).
- **Rules that constrain the connector:**
  - Limit increases need a cooling-off period plus the customer's own confirmation in the UK, NJ, Ontario and Spain.
  - Ontario prohibits public and targeted advertising of bonuses ([AGCO Standards 2.05](https://www.agco.ca/book/export/html/245361)), which matters if an assistant volunteers promotions.
  - bet365 US uses a phone "Authenticator" app to approve bets ([App Store](https://apps.apple.com/us/app/bet365-authenticator/id1629704936)).
- **Section 6** proposes 120 canonical fields. 67 have a CONFIRMED bet365-side name, but these are front-end and feed names seen in 2020–2026 third-party sources, not bet365's backend names. Treat them as hints for bet365's engineers, not a contract.

### Method and caveats
- **Nothing was sent to bet365's app, API or websocket endpoints.** Every bet365 field name below was read from third-party code, docs or articles.
- **Some sources defeat bet365's bot protection.** Several GitHub projects cited in section 2 exist to do this. We read only their data-shape code and record no bypass details. Their endpoints are not a usable integration path; a real connector needs bet365's internal APIs.
- **bet365's help pages were blocked.** help.bet365.com, www.bet365.com/promos and news.bet365.com returned HTTP 403 to normal fetches, and we did not try to get around that. Those claims are marked [s].
- **Some pages did load:** the bet365 calculator pages (extra.*.bet365.com), regulator sites and third-party docs.
- **The research web-search budget ran out before every lead was followed.** Open leads are listed under each section.
- **Treat older sources as possibly stale.** bet365's web app changes, so each source's date is given in 2.1.

---

## 1. Official or semi-official bet365 APIs

### 1.1 Developer program, B2B feed, public API
- **None found.** bet365's public GitHub organisation holds only infrastructure forks and tools: Erlang (soap, erpc, Riak), Go (jingo, kafka-go) and Flink. Nothing touches sportsbook data ([github.com/bet365](https://github.com/bet365)).
- bet365's careers page names its Data Lake, Data Warehouse and Analytics platforms. It has no API program and no engineering blog ([bet365careers.com technology](https://www.bet365careers.com/about-us/teams/technology)).
- **A data vendor says no public API exists:** "Bet365 does not offer a public developer API for its odds" ([SportsGameOdds](https://sportsgameodds.com/bookmakers/bet365)).
- **Unverified:** an OddsPapi post reportedly says bet365 data goes out only through affiliate deals, negotiated enterprise licences and bet365's own apps. The page returned 404 to us ([oddspapi.io/blog/?p=2818](https://oddspapi.io/blog/?p=2818)).
- **Not researched:** B2B products of Hillside, bet365's parent.

### 1.2 bet365 Partners (affiliate programme)
- The site offers a dashboard, a stats area, tracking links and an account manager ([bet365partners.com/en](https://www.bet365partners.com/en)).
- **Marketing tools:** "Live odds banners", geolocation banners, welcome-offer banners, landing pages and event-based marketing. There is no feed, API, XML/JSON or bet-slip link tool ([marketing tools](https://www.bet365partners.com/en/marketingtools)).
- **FAQ:** none of its 24 questions mentions an API or odds feed. "Click-thru links" are "unique tracking codes", and visitors are "cookied for 30 days" ([help](https://www.bet365partners.com/en/help)).
- The 2021 rebrand promised dashboards, real-time stats and "an improved link management system", with no API ([iGB, May 2021](https://igamingbusiness.com/company-news/bet365-rebrands-its-affiliate-programme-to-bet365-partners/)).
- **Conclusion:** no affiliate reporting API, odds feed or field list is public.

### 1.3 Add-to-bet-slip deep links
- **A public format exists in third-party code (CONFIRMED there):**
  ```
  https://www.bet365.com/dl/sportsbookredirect?bet=1&bs=%7C<FI>-<ID>~<fractional>[%7C<FI>-<ID>~<fractional>...]
  ```
  One `|FI-ID~odds` group is added per selection. Source: [slip-mate url-builder.js](https://github.com/KleberBarilli/slip-mate/blob/main/url-builder.js) (Aug 2026), which also supports `www.bet365.bet.br`.
- **Not confirmed:** whether affiliate links carry one selection or several. A design note says one ([the-coupon ADR 0004](https://github.com/CraigR973/the-coupon/blob/main/docs/adr/0004-betslip-export.md)); the slip-mate code builds several.
- **None of the odds providers checked offers a bet365 deep link:**
  - The Odds API's deep-link page shows only FanDuel `addToBetslip?marketId=&selectionId=` examples ([the-odds-api.com deep links](https://the-odds-api.com/releases/deep-links.html)).
  - SharpAPI's deep-link table omits bet365 ([docs.sharpapi.io deeplinks](https://docs.sharpapi.io/api-reference/deeplinks)).
  - Odds-API.io's same-game betslip links omit bet365 ([docs.odds-api.io SGP](https://docs.odds-api.io/guides/sgp)).
  - Sportmonks' `bookmaker_event_url` is `null` for bet365 ([Sportmonks bookmakers](https://docs.sportmonks.com/v3/tutorials-and-guides/tutorials/odds-and-predictions/bookmakers)).
- **Practitioners say bet365 links are hard to build.** A RebelBetting forum thread reports bet365 links open the event page only when the user's country domain is right ([community.rebelbetting.com](https://community.rebelbetting.com/t/how-not-directly-to-the-event-please-help/13975)).
- **Unverified (page returned 403):** OddAlerts reportedly calls bet365's `#/AC/` hash URLs "not predictable enough" to generate ([oddalerts.com](https://oddalerts.com/journal/bookmaker-deep-links)).

---

## 2. bet365 web-app field names from public sources

### 2.1 Sources (dates = last commit to the cited file)

| Tag | Source | Date | What it is |
|---|---|---|---|
| BETJS | [victorratts13/betJs365 index.js](https://github.com/victorratts13/betJs365/blob/master/index.js) | 2020-09 | Public copy of bet365's own front-end JS (namespaces `ns_betslip`, `readit`, `Locator.user`). |
| ARB | [Mateuus/arbprime_backend](https://github.com/Mateuus/arbprime_backend) `src/betbot/bet365/betslip.ts`, `account.ts`, `zap-client.ts`, `src/controllers/nodelay.controller.ts` | 2026-07 | Brazilian betting bot (bet365.bet.br); comments say "PROVADO (captura real)", i.e. proven by real captures. |
| SBP | [willowTank/SuperbetPlacer NewBet365Leader](https://github.com/willowTank/SuperbetPlacer/tree/main/NewBet365Leader) `Controller/BetController.cs`, `BetUIController.cs` | 2024-11 | C# bot that places bets through a browser. |
| SLIPMATE | [KleberBarilli/slip-mate](https://github.com/KleberBarilli/slip-mate) | 2026-08 | Chrome extension that builds bet slips. |
| VR | [victorratts13/bet365-api configs.php](https://github.com/victorratts13/bet365-api/blob/master/configs.php) | 2020-05 | PHP endpoint constants. |
| Feed parsers | [robert-7 constants.py](https://github.com/robert-7/bet365-odds-websocket-delta-parser/blob/main/bet365/constants.py) (2026-03), [alxrdk proto.py](https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py) (2021-03), [Chiang97912 bet365.py](https://github.com/Chiang97912/bet365.com/blob/master/bet365.py) (2020-02), [joe-bring local_api.py](https://github.com/joe-bring/bet365-scraper/blob/main/local_api.py) (2026-07), [dalimoussa local_api.py](https://github.com/dalimoussa/scrape-test/blob/main/local_api.py) (2026-11), [mahendrakalkura manage.py](https://github.com/mahendrakalkura/www.bet365.com/blob/master/manage.py) (2017–19) | various | Odds-feed readers. |
| BetsAPI | [fields.html](https://betsapi.com/docs/bet365/fields.html), [faq.html](https://betsapi.com/docs/bet365/faq.html) | undated | Vendor glossary of bet365 feed keys. |

### 2.2 Odds push feed

**Transport**
- **Hosts:** `wss://premws-pt{1,2,3}.365lpodds.com/zap/` and `pshudws.365lpodds.com/zap/` ([Chiang97912](https://github.com/Chiang97912/bet365.com/blob/master/bet365.py), [mahendrakalkura](https://github.com/mahendrakalkura/www.bet365.com/blob/master/manage.py), [ARB zap-client.ts](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/zap-client.ts)).
- **Subprotocol:** `zap-protocol-v1`, or `v2` in 2026 code ([ARB frontend bet365LiveClient.ts](https://github.com/Mateuus/arbprime_frontend/blob/master/src/services/nodelay/bet365LiveClient.ts)).

**Framing (CONFIRMED in bet365's own constants, [BETJS](https://github.com/victorratts13/betJs365/blob/master/index.js); matched by [robert-7](https://github.com/robert-7/bet365-odds-websocket-delta-parser/blob/main/bet365/constants.py))**
- **Delimiters:** `RECORD_DELIM` `\x01`, `FIELD_DELIM` `\x02`, `HANDSHAKE_MESSAGE_DELIM` `\x03`, `MESSAGE_DELIM` `\x08`.
- **Message types:** `INITIAL_TOPIC_LOAD` 20, `DELTA` 21, `CLIENT_SUBSCRIBE` 22, `CLIENT_UNSUBSCRIBE` 23.
- **Body:** the first character is the action (`F` snapshot, `U` update, `I` insert, `D` delete). Records are separated by `|` and fields by `;`. Each field is a two-letter key, `=`, then the value. Example: `|CL;ID=1;IT=OVS1;` ([joe-bring README](https://github.com/joe-bring/bet365-scraper)).
- **Record nesting:** `CL` classification (sport) → `CT` competition → `EV` event → `MG` market group → `MA` market → `CO` column → `PA` participant (selection). Other record types: `TG`/`TE` team, `SC`/`SL` scores, `ST` stats ([alxrdk proto.py](https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py), [BetsAPI FAQ](https://betsapi.com/docs/bet365/faq.html)).

**Topics**
- `OVInPlay_1_3` is the English in-play overview; other languages use suffixes such as `_10_0`.
- `6V<FI>C<sport>A_<lang>` is one event with all its markets ([Chiang97912](https://github.com/Chiang97912/bet365.com/blob/master/bet365.py)).
- Pre-match topics include `OVM`, `OVPreMatch` and `OVUpcoming`. This list comes from one parser's heuristic ([dalimoussa hook.js](https://github.com/dalimoussa/scrape-test/blob/main/chrome_extention/js/hook.js)).

**Key glossary (all CONFIRMED in [BetsAPI fields.html](https://betsapi.com/docs/bet365/fields.html); meanings as BetsAPI lists them; many keys are overloaded by record type)**

| Key | BetsAPI meaning(s) | Use in model |
|---|---|---|
| `FI` | FIXTURE_PARENT_ID | event id; also slip `f` |
| `ID` | ID | id of the record (PA ID = selection id; MG/MA ID = market id) |
| `EI` | EVENT_ID | event id variant |
| `IT` | TOPIC_ID | feed subscription key, e.g. `OV92809252-989758353_1_1` |
| `NA` | NAME | name of event, market or selection |
| `OD` | ODDS | fractional price string, e.g. `"2/1"` |
| `HA` / `HD` | HANDICAP / HANDICAP_FORMATTED | line, e.g. `"-6.5"` / `" -6.5"` |
| `SU` | SUCCESS, SUSPENDED | `SU=1` "you can NOT bet on it" ([FAQ](https://betsapi.com/docs/bet365/faq.html)) |
| `SS` | SHORT_SCORE, SUSPENDED_SELECTION | score `"0-1"` on EV |
| `OR` | ORDER | selection order (home, draw, away) |
| `CN` | column number | layout |
| `CT` / `CC` | COMPETITION_NAME / BET_TYPE_PULL, COMPETITION_CODE | league |
| `IF` / `FS` / `MP` | IN_PLAY / FIXTURE_STARTED / MATCH_POSTPONED | event status |
| `TM` `TS` `TT` `TU` | timer mins / secs / ticking / updated | clock; `TU` = period kick-off, London time, YYYYMMDDHHMMSS ([FAQ](https://betsapi.com/docs/bet365/faq.html)) |
| `CP` | CLOSE_BETS_PRESENTATION_PULL_DISABLED, CURRENT_PROGRESS, CURRENT_PERIOD | period |
| `BC` | BOOK_CLOSES, CLOSE_BETS_COUNT | scheduled start in pre-match coupons (meaning inferred, [dalimoussa](https://github.com/dalimoussa/scrape-test/blob/main/local_api.py)) |
| `BO` | BASE_ODDS, OPEN_BETS_COUNT | pre-boost price |
| `OH` | ODDS_HISTORY | previous price |
| `EW` | EACH_WAY | each-way terms |
| `MB` | BET_CALL_V2_DISABLED, MAX_BET | max stake |
| `MT` | BET_CALL_V2_TWILIO_DISABLED, MARKET_TYPE | market type |
| `PX` | NO_OFFER | no price offered |
| `CB` | CLOSE_BETS_DISABLED, ..., CLOSE_BETS_ENABLED | cash out available |
| `CR` | CLASS_ORDER, CLOSE_BET_RETURNS | cash-out value |
| `PC` | PAGE_DATA_1, PARTICIPANT_COUNT, PARTIAL_CASHOUT_AVAILABLE | partial cash out |
| `RE` / `BE` / `ST` | BET_RETURNS / BET / ..., STAKE | bet values |
| `OP` / `OB` / `HI` / `BD` | OPEN_BETS... / BANKER_OPTION, OPEN_BETS_ENABLED / BET_HISTORY / PULL_BET_DATA | my bets |
| `RC` / `EC` | RESULT_CODE / ERROR_CODE | results |
| `PB` | PUSH_BALANCE_ENABLED | balance push |

**Pre-match vs in-play**
- In-play records carry score and clock keys (`SS`, `TU`, `TT`, `TM`, `TS`).
- Market names differ slightly between the two: in-play `MG` 1777 is "Fulltime Result" ([BetsAPI in-play sample](https://betsapi.com/docs/samples/bet365_inplay.json)), while the parsed pre-match market id 40 is "Full Time Result" ([BetsAPI pre-match sample](https://betsapi.com/docs/samples/bet365_prematch_odds.json)). Key markets on ids, not names.

**In-play snippets** ([BetsAPI bet365_inplay.json](https://betsapi.com/docs/samples/bet365_inplay.json)):
```json
{"type":"MA","FI":"92809252","ID":"1777","IT":"OV92667833C1-1777_1_1","NA":"Fulltime Result","CN":"3","SU":"0"}
{"type":"PA","FI":"92809252","HA":"","HD":"","ID":"989758353","IT":"OV92809252-989758353_1_1","NA":"Alajuelense","OD":"2/1","OR":"0","SU":"0"}
```
**Handicap and total** ([BetsAPI basketball sample](https://betsapi.com/docs/samples/bet365_event.basketball.json)):
```json
{"type":"PA","FI":"65029820","ID":"1302870926","NA":"Geelong Supercats","HA":"-6.5","HD":" -6.5","OD":"5/6","OR":"0","SU":"0"}
{"type":"PA","FI":"65029821","ID":"1302870932","NA":"Over","HA":"158.5","HD":" 158.5","IR":"O","OD":"5/6"}
```
The two PA records belong to the same game but carry different `FI` values. On a selection, `FI` is therefore a fixture *parent* id, not always the match id (observed in the same sample).

### 2.3 Identifiers (summary)

| Concept | bet365 name | Status / source |
|---|---|---|
| Fixture / event | `FI`; `fixtureID` in the slip builder; `f` on the slip | CONFIRMED [BetsAPI](https://betsapi.com/docs/bet365/fields.html), [BETJS L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158) |
| Sport | `CL` classification; `classificationID` → slip `c` | CONFIRMED [BETJS L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158) |
| Market | `MG` / `MA` `ID` (e.g. 1777) | CONFIRMED [BetsAPI FAQ](https://betsapi.com/docs/bet365/faq.html) |
| Market type code (slip) | `mt` | CONFIRMED, meaning disputed (2.9) |
| Selection | `PA` `ID`; `participantID` → slip `fp` | CONFIRMED [BETJS L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158) |
| Selection key | `BS{FI}-{ID}`, sent as `TP=`; also `ZW = FI-ID` on PA nodes | CONFIRMED [BETJS L5104](https://github.com/victorratts13/betJs365/blob/master/index.js#L5104), [L2619](https://github.com/victorratts13/betJs365/blob/master/index.js#L2619) |
| Line | `HA` (raw), `HD` (formatted), slip `ln` | CONFIRMED |
| Player (props) | slip `pid` (playerID), `mid` (matchId) when `pt=S` | CONFIRMED [BETJS L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158); meaning inferred |
| Feed topic | `IT` | CONFIRMED |

### 2.4 Bet slip: add-bet, place-bet, response

**bet365's own slip-string builder** (`ns_betslip.BetConstructor`, [BETJS L5140-L5158](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158), 2020). All keys below are CONFIRMED, with bet365's own variable names:

| Key | Built from (bet365 variable) | Meaning |
|---|---|---|
| `pt=` | `partType` | selection kind (`N` normal; `S` adds `pid=`/`mid=`) |
| `o=` | `baseOdds` if set, else `odds` | fractional price taken |
| `f=` | `fixtureID` | fixture |
| `fp=` | `participantID` | selection |
| `so=` | empty | unknown |
| `c=` | `classificationID` | sport |
| `ln=` | `baseHandicap` if set, else `handicap` | line |
| `Inc=` | `handicap` (when a base handicap exists) | current line |
| `BOdds=` | `odds` (when base odds exist) | current (boosted) price |
| `mt=` | `betsource` | see 2.9: later code uses `mt` as market type |
| `id=` | `uid` + `Y`/`N` (`subscribe`) | client uid plus subscribe flag |
| `oto=` | `oddsTypeOverride` | odds-format override |
| `TP=BS{fixtureID}-{participantID}` | | slip key, optionally suffixed `x{oddsType}x{decimalPlaces}` |
| `pom=Y` | `pom` | unknown |
| `atc=` | `toteCombination` | tote bets |
| `pid=` / `mid=` | `playerID` / `matchId` | player-based selections |

**Captured request strings (CONFIRMED in 2026 code, [ARB betslip.ts](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts))**
```text
POST /BetsWebAPI/addbet
  ns = pt=N#o=<od>#f=<fi>#fp=<fp>#so=#c=1#pv=<od>#mt=<mt>#id=<fi>-<fp>Y#|TP=BS<fi>-<fp>#av=1#||
  &rbp=undefined&betsource=FlashInPLay&bs=99&cr=1&xb=1

POST /BetsWebAPI/placebet?betGuid=<bg>&c=<cc>&p=<pc>
  ns = pt=N#o=<od>#pv=<od>#f=<fi>#fp=<fp>#so=#c=1#sa=<sa>#ln=<ln>#mt=<mt>#|TP=BS<fi>-<fp>#ust=<st>#st=<st>#tr=<tr>#||
  &xb=1&aa=<y|null>&betsource=FlashInPLay&tagType=WindowsDesktopBrowser&bs=99&qb=1
```
- **Grammar:** legs are joined by `||` and pairs by `#`. The part before `|TP=` identifies the selection; the part after carries the stake ([ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts), [slip-mate test](https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser.test.js)).
- **Older forms:** a 2020 add-bet was simply `pt=N#o=10/3#f=88952643#fp=750512621#|TP=BS88952643-750512621#||`. `BetsWebAPI/refreshslip` exists, but no payload for it was found ([VR configs.php](https://github.com/victorratts13/bet365-api/blob/master/configs.php)).

**Stake-side keys (all CONFIRMED)**
- From [ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts):
  - `st`: stake.
  - `ust`: unit stake (equal to `st` for singles; meaning inferred).
  - `tr`: total return. It is truncated, not rounded: stake 0.50 at 3/4 gives `tr` 0.87.
  - `pv`: previous price; meaning not stated, always equal to `o`.
  - `sa`: "selection auth", taken from the add-bet response.
  - `av=1`: not explained.
  - `aa`: "accept odds changes". Captures send `y`, or the literal `null` (not `n`).
- From [SBP BetController.cs L713-L761](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761):
  - `ew=1`: each way.
  - `fb=`: present in some strings, but filled with the same value as `tr`. The 2026 ARB code says no `fb` appears in real requests. **Meaning unknown; do not assume it means "free bet".**

**Add-bet response (CONFIRMED, [ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts))**
- `bg`: betGuid.
- `cs`: 1 = OK; 2 = re-offer.
- `cc`, `pc`: echoed into place-bet as `?c=` and `?p=`.
- `bt[]`: per leg, with `sa`, `od` (the current server price) and `pt[].hd` / `pt[].ha` (confirmed line).
- `mi`: message, e.g. `"selections_changed"`.

**Price-change handling**
- When a price moves, add-bet returns `cs:2` with `mi:"selections_changed"` and a new `bg`. The client re-submits at `bt[0].od` only if the user accepts odds changes ([ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts)).
- The 2024 bot instead compares `bt[].od` and `bt[].pt[0].hd/ha` against the original `o=` and `ln=` ([SBP](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs)).

**Place-bet response**

2026 version ([ARB nodelay.controller.ts L1208-L1227](https://github.com/Mateuus/arbprime_backend/blob/master/src/controllers/nodelay.controller.ts#L1208-L1227)):
- `br` is the bet receipt ("comprovante da aposta"), so `br` present or `cs === 1` means accepted.

2024 version ([SBP BetUIController.cs L705-L830](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830)):
- `sr` is the result code, and `ts` the total stake.
- `bt[0].tr` was used as the bet id.
- `bt[].ms` / `bt[].rs` carry the maximum stake (`ms`=0 means suspended).
- `bt[].su` = `"true"` means suspended.
- `mo[]` lists multiples, with `bt`, `st` and `re` on each ([SBP L930-L947](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947)).
- `sr` values:

  | `sr` | Meaning in the code |
  |---|---|
  | 0 | success |
  | -2 | session locked |
  | 10 | not enough balance |
  | 11 | max stake exceeded (new max in `bt[0].rs`) |
  | 14 | odds changed |
  | 19 | logged out |
  | 24 | per-leg stake limit |

### 2.5 Balance and currency

**Legacy pull call (2020)**
- **Endpoint:** `GET /balancedataapi/pullbalance?rn=<ms>&y=<build>` ([BETJS L5023](https://github.com/victorratts13/betJs365/blob/master/index.js#L5023), [VR](https://github.com/victorratts13/bet365-api/blob/master/configs.php)).
- **Response:** a `$`-delimited string. bet365's `updateBalanceInfo` reads these positions ([BETJS L5073-L5077](https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077)); all names are CONFIRMED:

  | Position | Field |
  |---|---|
  | [1] | `totalBalance` |
  | [2] | `withdrableBalance` (sic) |
  | [3] | `bonusBalance` |
  | [4] | `stakeRollover` |
  | [5] | `stakeRolloverRequirement` |
  | [6] | `depositRollover` |
  | [7] | `depositRolloverRequirement` |
  | [8], [9] | `italianSportsWithdrableBalance`, `italianSportsNonWithdrableBalance` |
  | [10] | `gamingBalance` (only when there are 11 parts) |

- **Push variant:** balance can also be pushed (`getBalance` / `refresh` commands) when config `PB` is set (PUSH_BALANCE_ENABLED).

**Current call (2026, Brazil)**
- **Endpoint:** `GET members.bet365.bet.br/pam/balanceapi/balance?...pd=%23BABA%23...`.
- **Response, as quoted in a code comment:**
  ```text
  F|00;IT=#BABA#;TK=..;SG=50.62;WD=50.62;SO=100.62;SP=50;..
  ```
  - `SG` is "spendable" (what bet365 displays); `WD` is withdrawable.
  - `SO` and `SP` are undocumented. The sample fits SO = SG + SP.
  - The same file also says this body "has not yet been captured" — a contradiction ([ARB account.ts](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/account.ts)).

**User model ([BETJS L2900](https://github.com/victorratts13/betJs365/blob/master/index.js#L2900); all CONFIRMED)**
- `username`
- `geoComplyUserId`
- `oddsTypeId`
- `languageId`, `zoneId`, `timeZoneId`
- `countryId`, `countryStateId`, `countryGroupId`, `countryCode`
- `phoneOnlyEnabled`, `isLoggedIn`, `lastLoginTime`
- `telephoneAccountNumber`
- `currencyCode`, `currencyRate`, `currencyDecimalSeparator`
- `restrictedBettingEnabled`
- `offerType`

**Not found:** no currency-symbol field and no bonus-bets or bet-credits balance field is public.

### 2.6 Open bets, settled bets, history
- **No public request or response.**
- Only feature switches are public ([BETJS L3329](https://github.com/victorratts13/betJs365/blob/master/index.js#L3329), [L3377](https://github.com/victorratts13/betJs365/blob/master/index.js#L3377)):
  - `isMyBetsSystemEnabled`
  - `isOpenBetsPullDeliveryAvailable` (config `OP`)
  - `isCloseBetPullPresentationEnabled` (`CP`)
  - `settledBetsDisabledAttribute = "SB"`
- Feed keys from [BetsAPI](https://betsapi.com/docs/bet365/fields.html): `OB` OPEN_BETS_ENABLED, `BO` OPEN_BETS_COUNT, `HI` BET_HISTORY, `BD` PULL_BET_DATA, `RE` BET_RETURNS, `ST` STAKE.

### 2.7 Cash out, partial, auto, edit bet
- **No public request or response.**
- **Cash out:** bet365's internal term appears to be "close bet" (inferred). The keys are `CB` CLOSE_BETS_ENABLED, `CR` CLOSE_BET_RETURNS, `BC` CLOSE_BETS_COUNT and `PC` PARTIAL_CASHOUT_AVAILABLE ([BetsAPI](https://betsapi.com/docs/bet365/fields.html)).
- **Edit bet:** config `EE` != `"1"` enables it, and `editBetsComplexMultiplesEnabled` exists. `editBetController.editBetModel.addBet(..., "BS"+FI+"-"+ID)` reuses the slip key ([BETJS L5104](https://github.com/victorratts13/betJs365/blob/master/index.js#L5104), [L3377](https://github.com/victorratts13/betJs365/blob/master/index.js#L3377)).
- **Auto cash out:** no field names found.

### 2.8 Odds formats in code
- **Conversion:** decimal = 1 + n/d (2/1 → 3; 11/5 → 3.2) ([BetsAPI FAQ](https://betsapi.com/docs/bet365/faq.html)).
- **Rounding differs between parsers:** 3 dp in [alxrdk](https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py), 2 dp in [dalimoussa](https://github.com/dalimoussa/scrape-test/blob/main/local_api.py), truncation in [SBP Utils.cs](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Utils.cs).
- **Evens:** "EVS"/"evens" maps to 1/1 ([ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts)).
- **Format preference:** `oddsTypeId` on the user ([BETJS](https://github.com/victorratts13/betJs365/blob/master/index.js#L2900)).
- **American odds:** no public code converts to them.
- **Recommendation:** keep the fractional string as the source of truth and derive the other formats.

### 2.9 Contradictions to resolve with bet365 engineers
- **`mt`:**
  - bet365's 2020 builder writes `betsource` into `mt=` ([BETJS](https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158)).
  - 2026 code treats `mt` as a market-type code: 7 = 1X2, 13 = total goals ([ARB](https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts)).
  - 2024 code hard-codes 16 and 13 ([SBP](https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761)).
  - The feed has `MT` = MARKET_TYPE ([BetsAPI](https://betsapi.com/docs/bet365/fields.html)).
- **Bet id:** `br` (2026) vs `bt[0].tr` (2024). `tr` is also the to-return key.
- **Status:** `cs` + `mi` (2026) vs numeric `sr` (2024). They may coexist.
- **`fb`:** see 2.4.
- **Subprotocol:** v1 vs v2.

---

## 3. bet365 odds via third-party providers

### 3.1 BetsAPI / b365api.com (passes bet365's raw keys through)

**Endpoints**

| Endpoint | Parameters |
|---|---|
| `GET /v1/bet365/inplay` | `raw` |
| `GET /v1/bet365/inplay_filter` | `sport_id`, `league_id` |
| `GET /v1/bet365/event` | `FI` (required), `stats`, `lineup`, `raw` |
| `GET /v1/bet365/upcoming` | `sport_id`, `league_id`, `day`, `page` |
| `GET /v4/bet365/prematch` | `FI`, `raw` (moved to v4 on 2025-11-01) |
| `GET /v1/bet365/result` | `event_id` (the FI, up to 10) |

Sources: [inplay](https://betsapi.com/docs/bet365/inplay.html), [inplay_filter](https://betsapi.com/docs/bet365/inplay_filter.html), [event](https://betsapi.com/docs/bet365/event.html), [upcoming](https://betsapi.com/docs/bet365/upcoming.html), [prematch](https://betsapi.com/docs/bet365/prematch.html), [result](https://betsapi.com/docs/bet365/result.html).

**Event fields**
- Each `inplay_filter` item has `id` (= FI), `sport_id`, `time` (epoch), `time_status`, `league{id,name}`, `home{id,name}`, `away{id,name}`, `ss`, `our_event_id` and `updated_at` ([sample](https://betsapi.com/docs/samples/bet365_inplay_filter.json)).
- `time_status` codes: 0 Not Started, 1 InPlay, 2 To Be Fixed, 3 Ended, 4 Postponed, 5 Cancelled, …, 99 Removed ([glossary](https://betsapi.com/docs/GLOSSARY.html)).
- BetsAPI's generic event carries `"bet365_id"` ([event_view sample](https://betsapi.com/docs/samples/event_view.json)).

**Parsed pre-match odds** ([sample](https://betsapi.com/docs/samples/bet365_prematch_odds.json))
- `results[0]` has groups `main`, `goals`, `half`, `asian_lines`, `specials` and `others[]`, each shaped `{updated_at, sp:{<market_key>:{id,name,odds:[...]}}}`.
- Prices here are decimal strings, e.g.:
  ```json
  "full_time_result": {"id": "40", "name": "Full Time Result", "odds": [{"id":"962056610","odds":"5.50","name":"1"}]}
  {"id":"962056619","odds":"1.73","header":"Over","name":"2.5"}
  ```

**Raw in-play:** fractional strings in `OD` (see 2.2).

### 3.2 The Odds API
- **Coverage:** bet365 appears only as `bet365_au` in region `au` (paid plans; h2h, spreads and totals for AFL and NRL). It is not in the `us`, `uk` or `eu` regions ([bookmaker list](https://the-odds-api.com/sports-odds-data/bookmaker-apis.html)).
- **Fields** ([v4 guide](https://the-odds-api.com/liveapi/guides/v4/)):
  - Event: `id`, `sport_key`, `sport_title`, `commence_time`, `home_team`, `away_team`, `bookmakers[]`.
  - Bookmaker: `key`, `title`, `last_update`, `markets[]`.
  - Market: `key`, `last_update`, `outcomes[]`.
  - Outcome: `name`, `price`, `point`, `description`.
- **Market keys:** `h2h`, `spreads`, `totals`, `outrights`. Player props use keys such as `player_points` or `player_pass_tds`; there, `description` holds the player and `name` holds Over/Under.
- **Odds format:** `oddsFormat` = `decimal` (default) or `american`; no fractional.
- **Ids and links:** `includeSids` / `includeLinks` add `sid` and `link` ([deep links](https://the-odds-api.com/releases/deep-links.html)).

### 3.3 Odds-API.io ([bet365 integration](https://odds-api.io/integrations/bet365), [OpenAPI](https://docs.odds-api.io/api-reference/odds/get-event-odds))
- **Bookmaker key:** `"Bet365"`.
- **Market objects:** `{name, updatedAt, odds[]}`, with prices as 3-dp decimal strings:
  ```json
  {"name":"Moneyline","odds":[{"home":"3.520","draw":"3.810","away":"2.050"}]}
  {"hdp":2.5,"over":"1.684","under":"2.270"}
  {"label":"Jalen Brunson (Points)","hdp":27.5,"over":"1.833","under":"1.952"}
  ```
- **Event fields:** `id`, `home`, `homeId`, `away`, `awayId`, `date`, `status` (pending/live/settled/cancelled), `league{name,slug}`, `sport{name,slug}`, `scores`, `bookmakerIds`, `urls`.
- **Odds fields:** `homeLink`, `drawLink`, `awayLink`, `label`, `hdp`, `max`.
- **Coverage:** 19 sports with pre-match and live odds; player props in football, basketball, American football, cricket, Aussie rules, ice hockey and baseball.

### 3.4 OpticOdds (the API behind OddsJam)
- **Sportsbook id:** `bet365` ([sportsbooks](https://developer.opticodds.com/docs/sportsbooks.md)).
- **Odds items** ([fixtures/odds](https://developer.opticodds.com/reference/get_fixtures-odds)): `id`, `sportsbook`, `market`, `market_id`, `name`, `is_main`, `selection`, `normalized_selection`, `selection_line`, `player_id`, `team_id`, `price`, `timestamp`, `grouping_key`, `points`, `deep_link{desktop,ios,android}`, `limits`, `source_ids`.
- **Odds format:** `odds_format` = AMERICAN (default), DECIMAL, PROBABILITY, MALAY, HONG_KONG or INDONESIAN ([guide](https://developer.opticodds.com/docs/odds-api-getting-started-guide.md)).

### 3.5 SportsGameOdds
- **Bookmaker id:** `bet365`. Prices sit in `byBookmaker.bet365` as `{odds:"-108", overUnder:"10.5", available:true}`, i.e. American strings ([bet365 page](https://sportsgameodds.com/bookmakers/bet365)).
- **`oddID` format:** `{statID}-{statEntityID}-{periodID}-{betTypeID}-{sideID}`. Prop example: `assists-LEBRON_JAMES_NBA-game-ou-over` ([odds docs](https://sportsgameodds.com/docs/data-types/odds)).

### 3.6 Sportmonks
- **Ids:** bet365 is `bookmaker_id` 2. A mapping endpoint gives bet365's own event id:
  ```json
  {"fixture_id":18535517,"bookmaker_id":2,"bookmaker_name":"bet365","bookmaker_event_id":"124197340","bookmaker_event_url":null}
  ```
  Source: [bookmakers tutorial](https://docs.sportmonks.com/v3/tutorials-and-guides/tutorials/odds-and-predictions/bookmakers).
- **Odd fields:** `market_id`, `label`, `value`, `name`, `market_description`, `probability`, `dp3`, `fractional`, `american`, `winning`, `stopped`, `total`, `handicap`, `original_label`. In-play odds add `external_id` and `suspended` ([odd entity](https://docs.sportmonks.com/v3/endpoints-and-entities/entities/odd-and-prediction)).
- **Handicap quirk:** `original_label` exists because, for bet365, "the away handicap is the inverted value of the home handicap of the same set (+1.5 / -1.5)". Same page.

### 3.7 Others
- **API-Football:** bet365 is bookmaker `id` 8. The shape is `bookmakers[{id,name,bets[{id,name,values[{value,odd}]}]}]`, and live odds add `handicap`, `main` and `suspended` ([documentation](https://www.api-football.com/documentation-v3)). The site blocked direct fetches; this came from an indexed copy.
- **OddsPapi:** slugs include `bet365`, `bet365-nj` and `bet365.de`. Historical odds look like `bookmakers.bet365.markets["101"].outcomes["101"].players["0"][{createdAt,price,active,limit}]`, and a suspended price shows as `price:1.0, active:false` ([oddspapi.io/blog/?p=44](https://oddspapi.io/blog/?p=44)).
- **Apify scrapers:**
  - crawloop outputs `eventId`, `pd` ("native path descriptor"), `marketName`, `selection`, `oddsDecimal`, `oddsAmerican` and `oddsFractional` ([crawloop](https://apify.com/crawloop/bet365-odds-scraper.md)).
  - zen-studio outputs `odds` and `odds_fractional`, with prop markets such as "Score or Assist" and "Passing Yards" ([zen-studio](https://apify.com/zen-studio/bet365-real-time-odds)).
- **Not checked:** SharpAPI's bet365 coverage (401) and RapidAPI listings.

### 3.8 Cross-provider name map

| Concept | The Odds API | Odds-API.io | OpticOdds | Sportmonks | BetsAPI parsed | bet365 raw |
|---|---|---|---|---|---|---|
| Event id | `id` (own) | `id` (own) | fixture id (own) | `bookmaker_event_id` | `id` = FI | `FI` |
| Start | `commence_time` | `date` | n/a | n/a | `time` | `BC` (inferred) |
| Market | `key` | `name` | `market`, `market_id` | `market_id`, `market_description` | `sp.<key>.id/name` | `MG`/`MA` `ID`, `NA` |
| Selection | `name` | `home`/`away`/`over`/... | `selection`, `normalized_selection` | `label`, `name` | `name`, `header` | `PA` `ID`, `NA` |
| Line | `point` | `hdp` | `selection_line`, `points` | `handicap`, `total` | `handicap`, `name` | `HA`, `HD` |
| Price | `price` (dec/US) | decimal string | `price` (US default) | `value`, `fractional`, `american` | `odds` (decimal) | `OD` (fractional) |
| Player | `description` | `label` | `player_id` | `participants` | n/a | slip `pid` |
| Suspended | n/a | n/a | n/a | `suspended`, `stopped` | n/a | `SU` |
| Main line | n/a | n/a | `is_main` | n/a | n/a | n/a |

Sources as in 3.1–3.7.

---

## 4. Product features by region

### 4.1 Jurisdictions (as of 2026-11-20)

| Region | Launch | Site | Regulator | Source |
|---|---|---|---|---|
| New Jersey | Aug 2019 | nj.bet365.com | NJ DGE | [Sharp Football](https://www.sharpfootballanalysis.com/sportsbook/bet365-legal-states/) |
| Colorado | Sep 2022 (announced Oct 5, 2022) | co.bet365.com | CO Division of Gaming | [LSR](https://www.legalsportsreport.com/77638/finally-bet365-live-in-second-state-colorado-sports-betting-launch/), [bet365 news](https://news.bet365.com/en-us/article/bet365-announces-colorado-launch/2022100516092076465) [s] |
| Ohio | Jan 1, 2023 | oh.bet365.com | OCCC | [SBC News](https://sbcnews.co.uk/sportsbook/2023/02/01/virginia-becomes-bet365s-fourth-stateside-market/) |
| Virginia | ~Jan 31, 2023 | va.bet365.com | VA Lottery | [Covers](https://www.covers.com/industry/bet365-launches-in-virginia-february-2-2023) |
| Iowa | Jun 5, 2023 | ia.bet365.com | IRGC | [SBC Americas](https://sbcamericas.com/2023/06/06/bet365-iowa-sportsbook-launch/) |
| Kentucky | Sep 2023 | ky.bet365.com (assumed) | KHRGC | [Sharp Football](https://www.sharpfootballanalysis.com/sportsbook/bet365-legal-states/) |
| Louisiana | Nov 21, 2023 | la.bet365.com (assumed) | LGCB | [SBC News](https://sbcnews.co.uk/sportsbook/2023/11/22/bet365-louisiana-debut/) |
| Indiana | Jan 30, 2024 | in.bet365.com | IGC | [Covers](https://www.covers.com/industry/bet365-expands-its-reach-with-launch-of-its-sportsbook-in-indiana-jan-30-2024) |
| Arizona | Feb 5, 2024 | az.bet365.com | ADG | [Covers](https://www.covers.com/industry/bet365-launches-in-arizona-feb-5-2024) |
| North Carolina | Mar 11, 2024 | nc.bet365.com | NC Lottery Commission | [bet365 news](https://news.bet365.com/en-us/article/bet365-announces-official-launch-in-north-carolina/2024031113265212979) [s] |
| Pennsylvania | Jul 23, 2024 | pa.bet365.com | PGCB | [Covers](https://www.covers.com/industry/bet365-sportsbook-arrives-in-its-eleventh-state-pennsylvania-july-23-2024) |
| Illinois | Mar 13, 2025 | il.bet365.com (assumed) | IGB | [Covers](https://www.covers.com/industry/bet365-launches-in-tennessee-march-16-2025) |
| Tennessee | Mar 16, 2025 | tn.bet365.com | SWC | [SBC Americas](https://sbcamericas.com/2025/03/17/bet365-goes-live-in-tennessee-market/) |
| Kansas | Jul 31, 2025 (Covers) or Aug 6, 2025 (bet365) | n/v | KRGC | [Covers](https://www.covers.com/industry/bet365-launches-as-seventh-kansas-sportsbook-july-31-2025), [bet365 news](https://news.bet365.com/en-us/article/bet365-announces-official-launch-in-kansas/2025080609354100678) [s] |
| Maryland | ~Aug 30, 2025 | md.bet365.com | MLGCA | [SBC Americas](https://sbcamericas.com/2025/08/28/bet365-maryland-sports-betting-license/), [gambling.com](https://www.gambling.com/us/news/bet365-goes-live-in-maryland-expands-us-footprint-to-15-states) |
| Missouri | Dec 1, 2025 | n/v | MO Gaming Commission | [CBS Sports](https://www.cbssports.com/betting/news/missouri-sports-betting-bet365-will-launch-in-missouri-on-december-1-2025/), [Business Wire](https://www.businesswire.com/news/home/20251117090490/en/) |
| Michigan | Apr 17, 2026 (sportsbook + casino) | mi.bet365.com | MGCB | [MGCB](https://www.michigan.gov/mgcb/news/2026/04/17/mgcb-approves-launch-of-bet365-in-michigan), [Covers](https://www.covers.com/industry/bet365-launch-michigan-april-17-2026) |
| West Virginia | Aug 27, 2026 | n/v | WV Lottery | [Covers](https://www.covers.com/industry/bet365-west-virginia-launch-online-sports-betting-casino-expansion-august-2026) |
| Washington, DC | ~Sep 8, 2026 | n/v | DC OLG (n/v) | [GamblingNews](https://www.gamblingnews.com/news/bet365-arrives-in-washington-d-c-in-time-for-nfl-kickoff/) |
| UK | long-standing | bet365.com | UKGC (Hillside entity) | [UKGC FOI](https://www.gamblingcommission.gov.uk/about-us/freedomofinformation/licensed-entity-for-bet365) |
| Ontario | Apr 4, 2022 | on.bet365.ca | AGCO / iGaming Ontario | [iGO register](https://igamingontario.ca/en/player/regulated-market), [Covers](https://www.covers.com/industry/bet365-ontario-online-sports-betting-license-march-2022) |
| Australia | licensed since 2011; renewed to Jun 30, 2030 | bet365.com.au | NT Wagering Commission (Hillside (Australia New Media) Pty Ltd) | [NT government](https://dth.nt.gov.au/boards-and-committees/wagering-commission/licensed-wagering-operators) [snippet] |
| Spain | n/v | bet365.es | DGOJ (Hillside New Media Malta PLC for sports) | [DGOJ register](https://www.ordenacionjuego.es/operadores-juego/operadores-licencia/operadores?page=3) |

Notes on the table:
- **n/v** = not verified. "Assumed" domains follow the observed `{state}.bet365.com` pattern.
- **Possible KS/IN gap:** bet365's US App Store listing says "Must be present in AZ/CO/DC/IA/KY/LA (select parishes)/MD/MI/MO/NC/NJ/OH/PA/VA/IL/TN/WV". That omits KS and IN, unlike a Feb 2026 state list ([App Store](https://apps.apple.com/app/id1465717844), [4for4](https://www.4for4.com/betting/sportsbook-promo-codes/bet365-legal-states)). Check whether bet365 has exited KS or IN.
- **Missouri press release error:** the Business Wire body text says "Michigan / 17th state" under a Missouri headline.

### 4.2 Bet types

**UK / international**
- **Calculator bet types:** Double, Treble, Fourfold to Eightfold, Trixie (3 sel / 4 bets), Patent (3/7), Yankee (4/11), Super Yankee (5/26), Lucky 15/31/63, Heinz (6/57), Super Heinz (7/120), Goliath (8/247) ([bet calculator](https://extra.z1.bet365.com/bet-calculator/en)).
- **Help page "How do I place a bet?"** lists "Bet Builders, Singles and Multiples, Each Way, Teaser" ([help](https://help.bet365.com/s/en/sports/placing-a-bet) [s]).
- **Same-event product:** "Bet Builder" ([UK Bet Boost help](https://help.bet365.com/s/en-gb/sports/bet-boost) [s]).

**US**
- **Calculator:** "Straight", "Parlay", "Round Robin / 2 Play Parlay" to "8 Play Parlay", plus the UK system names. 1–20 selections ([US calculator](https://extra.nj.bet365.com/bet-calculator/us)).
- **Same Game Parlay:** the US name, though the help URL slug is `bet-builder`.
  - Maximum 12 selections, and no more than 6 players per team per event.
  - If any leg is void or a push, the whole SGP is void or push, except player markets on some sports.
  - SGPs can sit inside parlays with legs from other fixtures.
  - Source: [help](https://help.bet365.com/s/en-us/sports/bet-builder) [s].
- **"Same Game Parlay+"** combines 2+ games. SGPs "cannot be included in Banker, If Bet, Reverse If Bet or Teaser bets", so all four bet types exist ([bet365 US feature page](https://extra.nj.bet365.com/features/us/bet365-bet-builder) [snippet]).
- **Teaser:** "at least three or more Point Spread or Game Total selections" ([NC house rules](https://help.nc.bet365.com/s/en-us/house-rules) [s]).
- **Round Robin explainer:** [bet365 news, May 2026](https://news.bet365.com/en-us/article/what-is-a-round-robin-bet/2026051115471060553) [s].

**Other regions**
- **Canada (en-ca):** uses "Same Game Parlay", "Parlay Boost" and "Profit Boost" ([help](https://help.bet365.com/s/en-ca/sports/bet-builder) [s]). Ontario-specific naming is not verified.
- **Spain:** "Crear Apuesta" for football and basketball, pre-match and live; "Editar apuesta" also exists ([Eurosport ES](https://www.eurosport.es/apuestas/bet365/), affiliate).
- **Australia:** "Same Game Multis" and Cash Out per an affiliate review ([next.io](https://next.io/betting-sites-au/bet365/)). bet365 AU help names were not verified.

**Max legs**
- No general cap is published. Evidence points to 20: the Parlay Boost table runs to 20 legs ([promo](https://www.bet365.com/promos/en-us/home/accumulator-offer) [s]) and the calculator allows up to 20.
- SGP is capped at 12.

### 4.3 Features

**Cash Out** ([US help](https://help.bet365.com/s/en-us/sports/cash-out) [s]; state copies at help.nj / help.va)
- The offer is based on "the current odds available for the selection, the amount wagered and the odds originally taken".
- A request "may be unsuccessful" if odds change or the market suspends.
- A cashed-out bet cannot be reinstated.
- US: only available "if the Cash Out amount is more than the value of the Bonus Bets used". UK: only if it exceeds the Bet Credits used.

**Partial and Auto Cash Out**
- No bet365 help text was retrieved for either.
- Partial cash out exists: US promo terms say that after one, "only the remaining active stake counts" ([US offer](https://www.bet365.com/promos/en-us/home/open-account-global-offer) [s]).
- Auto Cash Out is known only from a press headline ([gambling.com](https://www.gambling.com/uk/news/bet365-launches-brand-new-auto-cash-out-feature-241900)).
- **Unverified:** which regions offer them.

**Edit Bet**
- Lets the customer add, swap or remove selections. bet365 cashes out the current bet and uses the cash-out value as the stake of a new bet ([iGB](https://igamingbusiness.com/tech-innovation/bet365-unveils-new-edit-bet-option/)).
- Per a third-party guide: needs Cash Out to be available on all unsettled legs, and is not available on Bet Builder, Each Way Extra or Teaser ([Football Whispers, Feb 2026](https://footballwhispers.com/blog/bet365-edit-bet/)).
- Effect on promotions: edited qualifying bets may lose the promo ([offer terms](https://www.bet365.com/olpc/en/198/40/2/open-account) [s]).
- **Unverified:** regional availability.

**Early Payout (US)**
- Applies to pre-game Money Line bets. Triggers:

  | League | Trigger |
  |---|---|
  | NFL / NCAAF / CFL | up 17 points |
  | NBA | up 20 |
  | WNBA / NCAAB | up 18 |
  | MLB | up 5 runs |
  | NHL | up 3 goals (tie excluded) |
  | Soccer | up 2 goals ("2 Goals Ahead"; 3-way Money Line in US/CA, Full Time Result in UK/EU) |

- Excluded if the bet was cashed out. Acca and Parlay Boosts are not applied to bets that win this way.
- Sources: [bet365 news, Nov 19, 2025](https://news.bet365.com/en-us/article/bet365-early-payouts-rules-for-mlb-nfl-wnba-ncaaf-nhl-nba-ncaab-soccer-cfl/2025111918544324796) [s], [promo](https://www.bet365.com/promos/en-us/home/early-payout-offer) [s], [help](https://help.bet365.com/s/en-us/sports/early-payout-offer) [s].

**Bet Boost, Super Boost and Profit Boost**
- Boosted prices have a displayed maximum stake.
- **Super Boost:**
  - UK: "cannot be funded by Bet Credits or included in multiple bets" ([UK help](https://help.bet365.com/s/en-gb/sports/bet-boost) [s]).
  - Canada: "cannot be funded by Bonus Bets or included in parlays" ([CA help](https://help.bet365.com/s/en-ca/sports/bet-boost) [s]).
- **Profit Boost (US/CA):**
  - Applies to straight bets and to SGPs with 3+ legs at +100 or longer, one per event.
  - "Bets placed using Bonus Bets will not qualify."
  - Does not apply when the bet is cashed out ([US help](https://help.bet365.com/s/en-us/sports/winnings-boost) [s]).

**Parlay / Acca Boost**
- **US "100% Parlay Boost":** 2.5%–100% for 2–20 legs, with a "maximum boost $150,000". Legs below -1000 are excluded, and SGP/SGP+, Bonus Bets and cashed-out bets don't qualify ([US help](https://help.bet365.com/s/en-us/sports/accumulator-offer) [s]).
- **UK "100% Acca Boost":** maximum £100,000, and legs below 1/10 (1.10) are excluded. One regional page says 1.20 ([international help](https://help.bet365.com/s/en/sports/accumulator-offer) [s]).
- **Australia:** the name is not verified.

**Promotional credit naming**
- US/CA: "Bonus Bets", "non-withdrawable and not included in any returns" ([US house rules](https://help.bet365.com/s/en-us/house-rules) [s]).
- UK: "Free Bets are paid as Bet Credits" ([TNT Sports, Oct 2026](https://www.tntsports.co.uk/betting/bet365/code/)).
- Spain: "créditos de apuesta" ([Eurosport ES](https://www.eurosport.es/apuestas/bet365/)).
- Australia and Ontario: not verified.

**Odds formats**
- Both calculators offer Fractional, Decimal and American ([UK](https://extra.z1.bet365.com/bet-calculator/en), [US](https://extra.nj.bet365.com/bet-calculator/us)).
- Defaults are inferred from how help pages state thresholds: American in the US (-1000, -500), fractional in the UK (1/5, 1/10), decimal in Spain (1.50). Not verified.

**Stakes and maximum winnings**
- **Minimum stake:** $0.10 in the US ([US house rules](https://help.bet365.com/s/en-us/house-rules) [s]); £0.10 / €0.10 internationally ([min/max stake](https://help.bet365.com/s/en/sports/min-max-stake) [s]).
- **Maximum stake:** no fixed cap. Wager limits are set "based upon its assessment of the risk".
- **Maximum winnings:** US winnings "never exceed $5,000,000" and are shown at the point of wager ([US house rules](https://help.bet365.com/s/en-us/house-rules) [s]). The international per-24-hours table includes NFL €500,000, "All Other Sports" €25,000 and UEFA Champions League €2,000,000 ([maximum winnings](https://help.bet365.com/s/en/sports/maximum-winnings) [s]).

### 4.4 Promotions and terms fields

**US welcome offers**
- "Bet $10 Get $200 in Bonus Bets" (win or lose), or "$1,000 First Bet Safety Net" ([Rotowire, Nov 16, 2026](https://www.rotowire.com/news/bet365-bonus-code-bet-10-get-200-win-or-lose-1031-146740); [bet365 promo](https://www.bet365.com/promos/en-us/home/open-account-global-offer) [s]).
- bet365's App Store listing: "Place a qualifying $10 bet to get $200 in Bonus Bets. New customers only." ([App Store](https://apps.apple.com/app/id1465717844)).
- An earlier version was "Bet $5 Get $150" ([bet365 news, Nov 2025](https://news.bet365.com/en-us/article/bet365-bonus-code-usa365-bet-5-get-150-for-nfl-thanksgiving-games/2025112618230630481) [s]).

**US terms fields, in bet365's wording** ([offer](https://www.bet365.com/promos/en-us/home/open-account-global-offer) [s], [olpc](https://www.bet365.com/olpc/en/198/40/2/open-account) [s])

| Terms field | bet365 wording |
|---|---|
| Claim window | "You must claim your promo within 30 days of registering your account." |
| Qualifying window | "Your qualifying bets must settle within 30 days of claiming the promo." |
| Minimum odds | "Must contain at least one selection at odds of -500 or greater." |
| Expiry | "Bonus Bets expire 7 days after they are added to your Bonus Bets balance." |
| Stake not returned | worked example: a $20 Bonus Bet at +200 gives a "net return of $40" |
| Exclusions | cashed-out bets, Bonus-Bet bets, boosted-odds bets and push/no-action bets don't count; edited bets may void the promo; after a partial cash out only the remaining stake counts |

**First Bet Safety Net** ([help](https://help.bet365.com/s/en-us/generic-snb-tcs) [s])
- "Place a qualifying bet of up to $1,000 to be eligible for a matched refund in Bonus Bets if your qualifying bet loses."
- Cash stakes only.
- Fully cashed-out, push and no-action bets close the offer.
- The cap is shown in the bet slip after opting in.

**Opt-in and other details**
- No promo code is needed; the offer is chosen at sign-up.
- Minimum deposit is $10.
- Age is 21+ (KY 18+).
- Source: [TopEndSports](https://www.topendsports.com/en-us/sports-betting/promo-codes/bet365-bonus-code/), affiliate.

**UK welcome: "Bet £10 Get £30 in Free Bets"**
- Free Bets are paid as Bet Credits.
- Minimum odds: "at least one selection at odds of 1/5 (1.20) or greater" ([bet365 news, Oct 2025](https://news.bet365.com/en-gb/article/bet365-bonus-code-uk365-tottenham-v-chelsea/2025103108444274407) [s]).
- Expiry: "Bet Credits will expire 7 days after they are added to your Bet Credits balance" ([bet365 news](https://news.bet365.com/en-gb/article/bet365-bonus-code-uk365-liverpool-v-man-utd/2025101710183071529) [s]).
- Stake: "Returns exclude Bet Credits stake."
- Payment methods: PayPal and paysafecard are excluded from the qualifying deposit unless the customer has verified two accepted forms of ID.
- A cashed-out qualifying bet is disqualified.
- Sources: [TNT Sports](https://www.tntsports.co.uk/betting/bet365/code/), [Sports Mole](https://www.sportsmole.co.uk/online/bet365/code/).

**UK regulatory change:** wagering requirements are capped at 10x and mixed-product promotions are banned from **19 January 2026**. This date replaced an earlier 19 December 2025 ([UKGC](https://www.gamblingcommission.gov.uk/news/article/gambling-promotions-to-be-safer-and-simpler)).

**Spain welcome**
- "100% de tu ingreso válido en créditos de apuesta (hasta 200€) + 50 giros gratis", i.e. 100% of the qualifying deposit in bet credits up to €200, plus 50 free spins.
- Minimum odds 1.50; credits expire in 7 days ([Eurosport ES](https://www.eurosport.es/apuestas/bet365/), affiliate).
- Bonus communications must state whether the bonus is withdrawable cash or betting money, plus the minimum deposit, wagering requirement and deadline (RD 958/2020 art. 13.4, [BOE](https://www.boe.es/eli/es/rd/2020/11/03/958/con)).

**Ontario**
- Offer terms were not retrieved.
- AGCO allows bonus advertising only on the operator's own site, or by direct marketing after active player consent. It "prohibits all public advertising, including targeted advertising and algorithm-based ads" (2.05). Offers can't be called "free" or "risk-free" unless they are (2.06), and players must opt in (2.07) ([AGCO Standards](https://www.agco.ca/book/export/html/245361)).

**Australia:** offer terms were not retrieved. Affiliate pages say sign-up bonus bets are now rare.

**Open leads:** Ontario and Australian offer terms; bet365's AU names for bet types and boosts; Partial and Auto Cash Out help text; Edit Bet availability by state.

---

## 5. Account and safer gambling

### 5.1 Balance types and labels
- **US:**
  - "Withdrawable Balance" is bet365's term. Bonus-bet returns "are added to your 'Withdrawable Balance'", and "Bonus Bets are nonwithdrawable" (NJ house rules effective Aug 31, 2026, quoted by [AddictionHelp](https://www.addictionhelp.com/gambling/apps/bet365/withdrawals/)).
  - The bet-slip option is "Use Bonus Bet" ([RotoGrinders](https://rotogrinders.com/sports-betting/how-do-bet365-bonus-bets-work)).
- **UK:** Bet Credits appear under "My Offers" in the Account Menu; "Only the winnings they generate move to your withdrawable balance" ([Sports Mole](https://www.sportsmole.co.uk/online/bet365/code/)).
- **Internal names:** see 2.5 (`totalBalance`, `withdrableBalance`, `bonusBalance`, `gamingBalance`, `SG`, `WD`).
- **Not verified:** the full on-screen balance breakdown (help pages blocked).
- **Currencies:**
  - Ontario must show balances in CAD and bars negative balances (AGCO 5.75–5.76, [AGCO](https://www.agco.ca/book/export/html/245361)).
  - US USD, Spain EUR and Australia AUD are inferred, not confirmed.

### 5.2 Deposit and other limits

| Region | Rule | Source |
|---|---|---|
| UK | Customers are prompted to set a deposit limit at registration or first deposit, and must actively decline. Periods include 24h, 7d and 1 month; the most restrictive applies. Increases need at least 24h cooling-off **and** positive confirmation; decreases are immediate. Stake, loss and net-deposit limits are optional. A limit-tool link must be on deposit pages. | [RTS 12](https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits) |
| New Jersey | Deposit and spend limits (daily, weekly, monthly) and a time-based limit. A decrease takes effect by next login. An increase takes effect only after the previous period expires and the patron reaffirms it. | [N.J.A.C. 13:69O (PDF)](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf) |
| US (bet365 practice) | A review says limits "take 72 hours to increase but can be decreased immediately". This conflicts with the NJ text; it may be bet365's policy elsewhere. | [TopEndSports review](https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/) |
| Ontario | Loss and deposit limits at registration and any time after (24h / 7d / 1 month; the lowest applies). Relaxing a limit needs at least 24h cooling-off, and limits must be "enforced by the gaming system". | [AGCO 2.23–2.24](https://www.agco.ca/book/export/html/245361) |
| Spain | Default deposit limits €600/day, €1,500/week, €3,000/month. Decreases are immediate. Increases need passing tests and no risky behaviour, take effect within 3 days, and are allowed once every 3 months. A cross-operator limit (€700 / €1,750 / €3,300) runs from 25 Mar 2027. | [RD 1614/2011](https://www.boe.es/eli/es/rd/2011/11/14/1614/con) |
| Australia | NCPF includes "Mandatory voluntary deposit limits" and "Easily accessible activity statements". The detailed rules were not verified because dss.gov.au timed out. | [Responsible Wagering Australia](https://responsiblewagering.com.au/advocacy/national-consumer-protection-framework/) |

### 5.3 Time-outs and self-exclusion

| Region | Time-out / break | Self-exclusion | Source |
|---|---|---|---|
| UK | 24h, 1 week, 1 month, or another period up to 6 weeks | Minimum 6–12 months, up to at least 5 years. Exclusion stays in place 7 years after expiry unless the customer acts. GAMSTOP covers all operators. | [LCCP 3.3.4](https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/3-3-4-remote-time-out-facility), [LCCP 3.5.4](https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/3-5-4-remote-ordinary-code) |
| New Jersey | Suspension of "no less than 72 hours". A new "cool-off period" (2026 adoption) cannot be reversed once started. | DGE program: 1 or 5 years, or lifetime | [Cornell 13:69O-1.2](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2), [NJ adoption Oct 2026](https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf), [NJ portal](https://njportal.com/DGE/SelfExclusion/OptIn/Instructions) |
| Ontario | Breaks of 1 day, 1 week, 1 month, 2 months or 3 months | Operator: 6 months, 1 year or 5 years. Province-wide "BetGuard" (announced May 2026): 6m, 1y, 5y or custom; operators must cancel and refund open bets within 24h. | [AGCO 2.13–2.14.1](https://www.agco.ca/book/export/html/245361), [iGO BetGuard](https://igamingontario.ca/en/news/betguard-centralized-self-exclusion-ontario-igaming) |
| Spain | n/a | RGIAJ: indefinite, cancellable after 6 months | [DGOJ RGIAJ](https://www.ordenacionjuego.es/participantes-juego/juego-seguro/rgiaj) |
| Australia | n/a | BetStop national register, minimum 3 months; providers must close accounts and refuse bets | [BetStop](https://www.betstop.gov.au/what-to-expect/) |

### 5.4 Reality checks and statements
- **UK reality checks (RTS 13)** apply to gaming, not sports betting. The customer picks the interval and must acknowledge each check ([RTS 13](https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-13-time-requirements-and-reality-checks)).
- **New Jersey:** gaming software must show the session clock, or a pop-up at least every 30 minutes. "Account statements detailing patron account activity" must be available ([Cornell 13:69O-1.2](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2)).
- **Ontario (3.15):** players must be able to see deposit and withdrawal history, current balance, previous login, gaming history, total wagered and won per session, and balance at session start and end ([AGCO](https://www.agco.ca/book/export/html/245361)).
- **Australia:** activity statements are part of the NCPF ([RWA](https://responsiblewagering.com.au/advocacy/national-consumer-protection-framework/)). Frequency and contents are not verified.
- **bet365's own tool names** (e.g. "Activity Alerts") are not verified.

### 5.5 KYC and age
- **UK (18):** age, name, address and date of birth must be verified before any deposit or betting ([UKGC](https://www.gamblingcommission.gov.uk/print/changes-to-the-licence-conditions-and-codes-of-practice-on-age-and-identity)).
- **US:**
  - Age: "21+ only (18+ DC)" ([App Store](https://apps.apple.com/app/id1465717844)), plus KY 18+ ([TopEndSports](https://www.topendsports.com/en-us/sports-betting/promo-codes/bet365-bonus-code/)).
  - Sign-up asks for name, date of birth, last 4 digits of the SSN, address, email and phone; photo ID may be requested ([TopEndSports review](https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/)).
  - The NJ patron file holds the "entire or last four digits" of the SSN ([NJ 69O](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf)).
- **Ontario (19):** details must be validated before the account is created (3.04) ([AGCO](https://www.agco.ca/book/export/html/245361)).
- **Spain (18):** verification completes in real time or within 3 days. Unverified accounts are cancelled after 1 month, and identification is required to collect winnings ([RD 1613/2011](https://www.boe.es/eli/es/rd/2011/11/14/1613/con)).
- **bet365 practice:** "Verification pending" blocks deposits, withdrawals and bets ([Flashscore, Oct 2026](https://www.flashscore.co.uk/betting/bet365/account-restricted/)).

### 5.6 Geolocation (US)
- **Provider:** bet365's front-end user model contains `geoComplyUserId` (CONFIRMED, [BETJS L2900](https://github.com/victorratts13/betJs365/blob/master/index.js#L2900)), which indicates GeoComply (inferred). A review also names GeoComply ([TopEndSports](https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/)).
- **User-facing message:** App Store reviews quote "We are confirming your location" ([App Store](https://apps.apple.com/app/id1465717844)).
- **bet365 Authenticator:**
  - The app "allows you to securely approve your bets from your phone" and "may use your location even when it isn't open" ([App Store](https://apps.apple.com/us/app/bet365-authenticator/id1629704936)).
  - A single secondary source says desktop sessions use a QR code scanned with this app ([SailGP review](https://sailgp.com/uk-betting-reviews/bet365/app)).
  - **For the connector:** a bet placed through an AI assistant may still need approval on the phone.
- **NJ rule:** the system must locate the patron at login and at the approved frequency, and refuse bets from unauthorised locations ([Cornell 13:69O-1.2](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2)).
- **Ontario rule:** operators must block unverified play and detect location spoofing (3.02) ([AGCO](https://www.agco.ca/book/export/html/245361)).
- **UK, Spain, Australia:** licensing is national (no state geofence); enforced by domain or IP (inferred).

### 5.7 Account conditions that block betting

| Condition | Effect | Source |
|---|---|---|
| NJ suspended (patron cool-off) | Blocks gaming, deposits and account changes. Status must be "prominently display[ed]". | [NJ 69O](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf) |
| NJ automatic wager block | Under 21; on an exclusion list; closed; suspended; "exceeded their spend or time-based limit" | [NJ 69O](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf) |
| NJ responsible-gaming intervention (2026) | Phase 2: must watch an RG video "prior to placing further wagers". Phase 3: suspended until live contact. | [NJ adoption](https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf) |
| NJ dormant | After 1 year, remaining funds and pending wagers may be forfeited | [Cornell](https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2) |
| Ontario dormant or deactivated | "temporarily frozen due to inactivity" (3.17); player can deactivate (3.18) | [AGCO](https://www.agco.ca/book/export/html/245361) |
| Spain inactive | Suspension after 2 years | [RD 1613/2011](https://www.boe.es/eli/es/rd/2011/11/14/1613/con) |
| bet365 commercial restriction | Stake limits as low as £1, promos removed, "We cannot accept this bet", suspension, closure | [Flashscore](https://www.flashscore.co.uk/betting/bet365/account-restricted/) |
| Self-excluded, timed-out, outside permitted location, unverified | Betting blocked | sections 5.3, 5.5, 5.6 |

### 5.8 Rules a connector must respect
- **Never confirm a limit increase for the user.** The UK, Ontario, NJ and Spain all require the customer's own action after a delay (5.2).
- **No reversing withdrawals:**
  - UK: "Consumers must not be given the option to cancel their withdrawal request" ([UKGC](https://www.gamblingcommission.gov.uk/print/online-games-design-and-reverse-withdrawals)).
  - NJ: no cancellation within 3 days, and operators may not ask patrons to rescind ([NJ 69O](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf)).
- **Account sharing:** NJ patrons agree not to allow "any other person to access or use" their account ([NJ 69O](https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf)). Whether an AI agent counts is an open legal question for bet365.
- **Promotions:**
  - Ontario restricts surfacing bonuses outside the operator's own channels (AGCO 2.05).
  - Spain forbids personalised promotions for 30 days after a limit increase (RD 958/2020 art. 13.7, [BOE](https://www.boe.es/eli/es/rd/2020/11/03/958/con)).
- **Australia:**
  - No online in-play betting ([IGA summary](https://responsiblewagering.com.au/advocacy/interactive-gambling-act-2001/)). bet365's front-end has `_isBetCallAvailable` and `phoneOnlyEnabled` flags (CONFIRMED names, [BETJS](https://github.com/victorratts13/betJs365/blob/master/index.js#L3329); meaning inferred: phone betting).
  - Credit cards are banned for online wagering from June 2024. **Not verified** (acma.gov.au timed out).

---

## 6. Proposed canonical field list

**Conventions**
- Canonical names are dotted paths, grouped as the brief asks.
- **"known aliases"** lists names the same concept goes by in other APIs, regulators or bet365 UI labels, each with a source tag.
- **"bet365 likely name"** is CONFIRMED only if that exact name is visible in the cited public source. Most CONFIRMED names are front-end or feed names from 2020–2026 third-party code, not bet365 backend names.
- **Tags** resolve to URLs in the key below. The JSON copy ([bet365-fields.json](bet365-fields.json)) carries full URLs.
- **Totals:** 120 rows, 67 with a CONFIRMED bet365-side name.

#### Account

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `account.id` | string | Operator's stable identifier for the customer account. | patron account [NJ_69O]; player account [AGCO] | `accountId` GUESS | Public user model shows `username` and `telephoneAccountNumber` (G_BETJS_USER) but no numeric account id. |
| `account.username` | string | Login name shown to the customer. | unem (login form field) [G_ACCOUNT] | `username` **CONFIRMED** [G_BETJS_USER] |  |
| `account.countryCode` | string (ISO 3166-1 alpha-2) | Country of the account's licence/registration. | - | `countryCode` **CONFIRMED** [G_BETJS_USER] | Same model also has `countryId` and `countryGroupId`. |
| `account.regionCode` | string (ISO 3166-2, e.g. US-NJ, CA-ON) | State or province the account is licensed in; drives US/Canada rules. | bet365-nj (bookmaker slug) [ODDSPAPI]; bet365_au (bookmaker key) [TOA_BOOKS] | `countryStateId` **CONFIRMED** [G_BETJS_USER] | Meaning of `countryStateId` inferred from its name. US sites are per-state subdomains (nj.bet365.com etc.). |
| `account.locale` | object {language, timeZone} | Display language and time zone. | - | `languageId / timeZoneId` **CONFIRMED** [G_BETJS_USER] | Also `timeZoneAdjustment`, `timeZoneInitials`. Feed times such as TU are London time (B_FAQ). Feed topics carry a language suffix, e.g. `OVInPlay_1_3` (G_CHIANG). |
| `account.oddsFormat` | enum fractional\|decimal\|american | Customer's preferred odds display format. | `oddsFormat` [TOA_V4]; `odds_format` [OPTIC_FMT] | `oddsTypeId` **CONFIRMED** [G_BETJS_USER] | Numeric values of oddsTypeId not public. The slip can carry `oto` (oddsTypeOverride) (G_BETJS_SLIP). |
| `account.status` | enum active\|unverified\|restricted\|suspended\|timed_out\|self_excluded\|closed\|dormant | Whether the account may bet, deposit or withdraw, and why not. | suspended mode [NJ_69O]; dormant / deactivated [AGCO]; Verification pending [FLASHSCORE] | `accountStatus` GUESS | User model has booleans `restrictedBettingEnabled` and `phoneOnlyEnabled` and `lastLoginTime` (G_BETJS_USER); meanings inferred. Commercial restriction message 'We cannot accept this bet' (FLASHSCORE). |
| `account.kycStatus` | enum not_started\|pending\|verified\|failed | Identity/age verification state. | Verification pending [FLASHSCORE]; age and identity verification [UKGC_AGEID] | `verificationStatus` GUESS | UK: age verified before deposit or any betting; ES: unverified accounts cancelled after 1 month (BOE_1613); US asks last 4 SSN digits (TOPEND_REVIEW). |

#### Balance

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `balance.total` | decimal | Total funds shown as the account balance. | totalBalance via Locator.user.getBalance() [G_SBP_BAL] | `totalBalance` **CONFIRMED** [G_BETJS_BAL] | Legacy pull endpoint `/balancedataapi/pullbalance` returns a `$`-delimited string; position 1 = totalBalance (G_BETJS_BAL, G_BETJS_PULL). |
| `balance.spendable` | decimal | Cash that can be staked right now. | - | `SG` **CONFIRMED** [G_ACCOUNT] | 2026 Brazil endpoint `/pam/balanceapi/balance` response `...;SG=50.62;WD=50.62;SO=100.62;SP=50;` - code states SG = 'spendable'. SO/SP undocumented (SO = SG + SP in the sample). |
| `balance.withdrawable` | decimal | Cash that can be withdrawn (excludes bonus funds). | Withdrawable Balance (UI label) [ADDICTION_WD]; `WD` [G_ACCOUNT] | `withdrableBalance (sic)` **CONFIRMED** [G_BETJS_BAL] | Note bet365's misspelling. Bonus-bet winnings are credited to the withdrawable balance (ADDICTION_WD). |
| `balance.bonusBets` | decimal | Promotional bet balance (non-withdrawable, stake not returned). | Bonus Bets (US label) [P_OAGO_US]; Bet Credits (UK label) [NEWS_UK_EXP]; créditos de apuesta (ES) [EUROSPORT_ES] | `bonusBetsBalance / betCreditsBalance` GUESS | No public field name. Legacy `bonusBalance` may be this or a casino bonus; Brazil `SP` unexplained. Regional label differs - map by jurisdiction. |
| `balance.bonus` | decimal | Bonus funds still subject to a wagering (rollover) requirement. | - | `bonusBalance` **CONFIRMED** [G_BETJS_BAL] | Position 3 of the pullbalance string. |
| `balance.gaming` | decimal | Casino/games wallet where separate from sports. | - | `gamingBalance` **CONFIRMED** [G_BETJS_BAL] | Only present when the pullbalance string has 11 parts. Italy-specific fields also exist (italianSportsWithdrableBalance). |
| `balance.currency` | string (ISO 4217) | Account currency. | `currency` [G_ACCOUNT] | `currencyCode` **CONFIRMED** [G_BETJS_USER] | Also `currencyRate`, `currencyDecimalSeparator`. Ontario must show CAD (AGCO 5.76). No currency-symbol field seen publicly. |
| `balance.rollover` | object {staked, required, depositStaked, depositRequired} | Progress toward bonus wagering requirements. | - | `stakeRollover / stakeRolloverRequirement` **CONFIRMED** [G_BETJS_BAL] | Also `depositRollover`, `depositRolloverRequirement`. UK caps wagering requirements at 10x from 19 Jan 2026 (UKGC_PROMO). |
| `balance.updatedAt` | datetime | When the balance snapshot was taken. | - | `(push via PB config)` GUESS | bet365 pushes balance updates when config `PB` = PUSH_BALANCE_ENABLED (B_FIELDS, G_BETJS_CFG); otherwise pulled. No timestamp field seen. |

#### Event

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `event.id` | string | bet365 fixture identifier. | FI (FIXTURE_PARENT_ID) [B_FIELDS]; `bet365_id` [B_EVIEW]; `bookmaker_event_id` [SM_MAP]; f (slip key) [G_BETSLIP]; `eventId` [G_SLIPMATE_URL] | `FI / fixtureID` **CONFIRMED** [G_BETJS_SLIP] | FI on PA records can differ between markets of the same match (B_BBALL), so it is a fixture *parent* id; EV records carry C3 equal to FI (B_INPLAY, observed). Providers' own `id` fields are not bet365 ids. |
| `event.name` | string | Display name, e.g. 'Home v Away'. | EX (pre-match coupon) [G_DALI] | `NA` **CONFIRMED** [B_INPLAY] | bet365 uses ' v ' between teams. |
| `event.participants` | array {role: home\|away, name, id} | Teams/players in the fixture. | home{id,name} / away{id,name} [B_FILTER]; home_team / away_team [TOA_V4]; home / homeId / away / awayId [OAIO_SPEC] | `TG / TE records` GUESS | TG = team group, TE = team record types (B_FIELDS); exact home/away keys not public. |
| `event.sportId` | string | Sport classification. | `sport_key` [TOA_V4]; sport_id (1 Soccer, 13 Tennis, 18 Basketball, 12 American Football) [B_GLOSS]; `sport{slug}` [OAIO_SPEC] | `CL / classificationID (slip key c)` **CONFIRMED** [G_BETJS_SLIP] | bet365 calls sports 'classifications'. 16 = baseball per G_ALX. |
| `event.competition` | object {id, name} | League or tournament. | `league{id,name}` [B_FILTER]; `league{name,slug}` [OAIO_SPEC]; `sport_title` [TOA_V4] | `CT (COMPETITION_NAME) / CC (COMPETITION_CODE)` **CONFIRMED** [B_FIELDS] |  |
| `event.startTime` | datetime (UTC) | Scheduled start. | `commence_time` [TOA_V4]; time (epoch) [B_FILTER]; `date` [OAIO_SPEC]; fixture.date / timestamp [APIF] | `BC` **CONFIRMED** [B_FIELDS] | B_FIELDS lists BC = BOOK_CLOSES; a pre-match parser uses it as the scheduled start (YYYYMMDDHHMMSS) (G_DALI) - meaning inferred. Also DD = DISPLAY_DATE. |
| `event.status` | enum scheduled\|live\|ended\|postponed\|cancelled | Lifecycle state, including whether in-play. | time_status (0 Not Started, 1 InPlay, 3 Ended, 4 Postponed, 5 Cancelled...) [B_GLOSS]; status pending\|live\|settled\|cancelled [OAIO_SPEC]; `completed` [TOA_V4] | `IF (IN_PLAY) / FS (FIXTURE_STARTED) / MP (MATCH_POSTPONED)` **CONFIRMED** [B_FIELDS] | Pre-match and in-play come from different feed topics; in-play records carry SS/TU/TT/TM/TS (see report 2.2). |
| `event.score` | string \| object | Current score. | `ss` [B_FILTER]; `scores` [TOA_V4] | `SS (SHORT_SCORE)` **CONFIRMED** [B_FIELDS] | Detailed scores in SC/SL records; SS is split on '-' by parsers (G_ALX). |
| `event.clock` | object {minutes, seconds, running, periodStartedAt, period} | Match clock and period for in-play. | - | `TM / TS / TT / TU / CP` **CONFIRMED** [B_FAQ] | TU = period kick-off time in London time (YYYYMMDDHHMMSS); TT = ticking; TM/TS = minutes/seconds (B_FAQ). CP = CURRENT_PERIOD (B_FIELDS). |
| `event.feedRef` | string | Internal subscription/topic key for live updates. | pd (native path descriptor) [CRAWLOOP] | `IT (TOPIC_ID)` **CONFIRMED** [B_FIELDS] | Event topic pattern `6V<FI>C<sport>A_<lang>` (G_CHIANG). Useful only inside bet365. |

#### Market

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `market.id` | string | bet365 market (group) id. | `market_id` [OPTIC]; `market_id` [SM_ODD]; `bets[].id` [APIF] | `MG / MA ID` **CONFIRMED** [B_INPLAY] | e.g. 1777 'Fulltime Result' (in-play), 1446 'Handicap 2-Way', 1450 'Total 2-Way' (B_BBALL); parsed pre-match id 40 'Full Time Result' (B_PREMATCH). MG = market group, MA = market column layout (B_FAQ). |
| `market.name` | string | Display name of the market. | `market` [OPTIC]; `name` [OAIO]; `market_description` [SM_ODD]; `marketName` [SGO_ODDS]; `bets[].name` [APIF] | `NA` **CONFIRMED** [B_INPLAY] | Pre-match 'Full Time Result' vs in-play 'Fulltime Result' (B_PREMATCH vs B_INPLAY) - do not key on names. |
| `market.key` | enum moneyline\|spread\|total\|player_prop\|outright\|... | Normalized market type for the assistant. | h2h / spreads / totals / outrights / player_points [TOA_V4]; ML / Spread / Totals / Player Props [OAIO]; betTypeID ml\|sp\|ou [SGO_ODDS]; full_time_result / asian_lines [B_PREMATCH] | `mt (market type code)` **CONFIRMED** [G_BETSLIP] | bet365 has no public normalized key. Slip `mt` = 7 (1X2), 13 (total goals) per G_BETSLIP; a 2024 bot uses 16/13 (G_SBP_BC); bet365's own 2020 BetConstructor writes `betsource` into `mt=` (G_BETJS_SLIP). Feed `MT` = MARKET_TYPE (B_FIELDS). Conflicting - verify internally. |
| `market.period` | enum full_game\|1h\|2h\|q1..q4\|p1..p3\|... | Part of the game the market covers. | `periodID` [SGO_ODDS] | `(encoded in market id/name)` GUESS |  |
| `market.line` | decimal | Main handicap/total line of the market. | `point` [TOA_V4]; `hdp` [OAIO]; selection_line / points [OPTIC]; handicap / total [SM_ODD]; `handicap` [APIF] | `HA / HD` **CONFIRMED** [B_BBALL] | bet365 puts the line on each PA (selection) record: HA raw, HD formatted (e.g. ' -6.5'). |
| `market.isMain` | boolean | Whether this is the main (headline) line. | `is_main` [OPTIC]; `main` [APIF] | `isMainLine` GUESS |  |
| `market.eachWay` | object {places, fraction} | Each-way terms (racing/outrights). | - | `EW (EACH_WAY)` **CONFIRMED** [B_FIELDS] | Sub-fields not public. Each Way available in US horse racing too. |

#### Selection

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `selection.id` | string | bet365 participant (selection) id. | `PA.ID` [B_INPLAY]; fp (slip key) [G_BETSLIP]; `selectionId` [G_SLIPMATE_URL]; `sid` [TOA_LINKS]; `id` [OPTIC]; `external_id` [SM_ODD] | `ID on PA / participantID` **CONFIRMED** [G_BETJS_SLIP] | bet365 calls selections 'participants'. e.g. 989758353 (B_INPLAY). |
| `selection.ref` | string 'BS{FI}-{ID}' | Composite key that ties a feed selection to a slip entry. | ZW = FI-ID [G_BETJS_ZW]; deep link {FI}-{ID}~{odds} [G_SLIPMATE_URL] | `TP=BS{fixtureID}-{participantID}` **CONFIRMED** [G_BETJS_SLIP] | Same key used by edit bet (G_BETJS_EDIT). Deep link: https://www.bet365.com/dl/sportsbookredirect?bet=1&bs=%7C<FI>-<ID>~<fractional> (G_SLIPMATE_URL). |
| `selection.name` | string | Display name of the selection. | `name` [TOA_V4]; `selection` [OPTIC]; label / name [SM_ODD]; `value` [APIF]; header / name [B_PREMATCH] | `NA` **CONFIRMED** [B_INPLAY] |  |
| `selection.side` | enum home\|draw\|away\|over\|under\|yes\|no\|other | Normalized outcome side. | `normalized_selection` [OPTIC]; `sideID` [SGO_ODDS]; home/draw/away/over/under keys [OAIO] | `OR (order) / IR` GUESS | PA order (OR) is home, draw, away (B_FAQ). `IR:"O"` appears on an Over selection (B_BBALL) - meaning inferred. |
| `selection.line` | decimal | Handicap or total for this selection. | `point` [TOA_V4]; `hdp` [OAIO]; `handicap` [SM_ODD]; name '+1.0' (asian) [B_PREMATCH] | `HA (raw) / HD (formatted) / ln (slip)` **CONFIRMED** [B_FIELDS] | Sportmonks keeps `original_label` because for bet365 the away handicap is the inverse of the home one (SM_ODD). HD may hold split lines 'a,b' (G_ALX). |
| `selection.isSuspended` | boolean | Selection (or its market) cannot currently be bet. | `suspended` [SM_ODD]; `active=false` [ODDSPAPI] | `SU` **CONFIRMED** [B_FAQ] | 'SU=1 you can NOT bet on it' (B_FAQ). SU appears on MA and PA records. |
| `selection.player` | object {id, name} | Player for player-prop selections. | `player_id` [OPTIC]; description (player name) [TOA_V4]; label 'Jalen Brunson (Points)' [OAIO]; `statEntityID` [SGO_ODDS] | `pid / mid (playerID / matchId)` **CONFIRMED** [G_BETJS_SLIP] | bet365's slip builder adds `pid=` and `mid=` when partType is 'S' - meaning inferred from variable names. Player-prop market naming on bet365 not verified. |

#### Price

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `price.fractional` | string 'n/d' | Native bet365 price (e.g. '11/10', '2/1'). | `fractional` [SM_ODD]; `oddsFractional` [CRAWLOOP]; `odds_fractional` [ZEN] | `OD (feed) / o (slip) / od (slip response)` **CONFIRMED** [B_FAQ] | bet365's feed and slip carry fractional strings in every region. 'EVS'/evens handled as 1/1 (G_BETSLIP). |
| `price.decimal` | decimal | Decimal odds. | price (default decimal) [TOA_V4]; `odds` [B_PREMATCH]; value / dp3 [SM_ODD]; `odd` [APIF]; `oddsDecimal` [CRAWLOOP] | `(derived 1 + n/d)` GUESS | Derived: 2/1 -> 3.0 (B_FAQ). Parsers differ on rounding (3 dp G_ALX; 2 dp G_DALI) - keep the fraction as source of truth. |
| `price.american` | integer | American (moneyline) odds. | price with oddsFormat=american [TOA_V4]; `american` [SM_ODD]; odds '-108' [SGO]; price (AMERICAN default) [OPTIC_FMT]; `oddsAmerican` [CRAWLOOP] | `(derived)` GUESS | US site displays American; no public bet365 field. Promo terms quote American thresholds (-500, -1000). |
| `price.base` | string 'n/d' | Pre-boost price when a Bet Boost/Super Boost applies. | BOdds (boosted odds in slip) [G_BETJS_SLIP] | `BO (BASE_ODDS) / baseOdds` **CONFIRMED** [B_FIELDS] | Slip sends base odds as `o=` and current odds as `BOdds=` when they differ (G_BETJS_SLIP). |
| `price.previous` | string | Earlier price, for showing movement and price-change checks. | pv (slip; equals o in captures) [G_BETSLIP] | `OH (ODDS_HISTORY)` **CONFIRMED** [B_FIELDS] |  |
| `price.updatedAt` | datetime | When the price last changed. | `last_update` [TOA_V4]; `updatedAt` [OAIO]; `timestamp` [OPTIC]; `latest_bookmaker_update` [SM_ODD] | `TI` GUESS | Feed deltas carry no per-price time; TI is a server timestamp on some records (G_ALX). |

#### BetSlip/Leg

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `slip.legs` | array<Leg> | Selections on the slip. | bt[] (slip response) [G_BETSLIP] | `ns` **CONFIRMED** [G_BETSLIP] | `ns` is a compact string: legs joined by `\|\|`, pairs by `#`, `key=value`; part before `\|TP=` describes the selection, after it carries stake (G_BETSLIP, G_SLIPMATE_TEST). |
| `leg.eventId` | string | Fixture id of the leg. | `FI` [B_FIELDS] | `f` **CONFIRMED** [G_BETJS_SLIP] |  |
| `leg.selectionId` | string | Participant id of the leg. | `PA.ID` [B_INPLAY] | `fp` **CONFIRMED** [G_BETJS_SLIP] |  |
| `leg.sportId` | string | Classification (sport) id of the leg. | `sport_id` [B_GLOSS] | `c (classificationID)` **CONFIRMED** [G_BETJS_SLIP] | Third-party code hard-codes c=1 for soccer (G_BETSLIP). |
| `leg.odds` | string 'n/d' | Price the customer is taking for this leg. | `od` [G_BETSLIP] | `o` **CONFIRMED** [G_BETJS_SLIP] | Base odds if boosted (see price.base). |
| `leg.line` | string | Handicap/total taken for this leg. | hd / ha (slip response) [G_BETSLIP] | `ln` **CONFIRMED** [G_BETJS_SLIP] | Omitted for 1X2. When a base handicap exists the current one goes in `Inc=` (G_BETJS_SLIP). |
| `leg.partType` | enum normal\|player\|... | Kind of selection. | - | `pt (partType: N, S)` **CONFIRMED** [G_BETJS_SLIP] | `pt=N` in every captured single; 'S' adds pid/mid. |
| `leg.selectionAuth` | string (opaque) | Server token for the leg returned by add-to-slip; required to place. | - | `sa` **CONFIRMED** [G_BETSLIP] | Comes from addbet `bt[].sa` ('selection auth' per G_BETSLIP). |
| `leg.eachWay` | boolean | Each-way flag. | - | `ew` **CONFIRMED** [G_SBP_BC] | `ew=1` (G_SBP_BC). |
| `slip.betType` | enum single\|parlay\|round_robin\|system\|teaser\|if_bet\|reverse_if_bet\|sgp\|sgp_plus | Bet structure. | Straight / Parlay / Round Robin (2-8 Play Parlay) [CALC_US]; Double / Treble / Trixie / Yankee / Lucky 15 / Heinz / Goliath [CALC_UK]; `Teaser` [H_PLACING]; Banker / If Bet / Reverse If Bet [X_SGP_US] | `(multiples in mo[])` GUESS | Receipt carries `mo[]` with bt/st/re per multiple (G_SBP_MO). Feed/config keys OB = BANKER_OPTION (B_FIELDS), EM = complex multiples (G_BETJS_CFG). |
| `slip.sameGameGroup` | object {eventId, legs[]} | Same-event combination (Same Game Parlay / Bet Builder). | Same Game Parlay / Same Game Parlay+ (US, CA) [H_SGP]; Bet Builder (UK) [H_BOOST_UK]; Crear Apuesta (ES) [EUROSPORT_ES] | `betBuilder` GUESS | US: max 12 selections, max 6 players per team; help URL slug is still `bet-builder` (H_SGP). |
| `slip.id` | string | Server-side slip session id issued on add-to-slip. | betGuid (placebet query param) [G_BETSLIP] | `bg` **CONFIRMED** [G_BETSLIP] | Flow: POST /BetsWebAPI/addbet -> POST /BetsWebAPI/placebet?betGuid=<bg>&c=<cc>&p=<pc> (G_BETSLIP; also G_VR_CONFIGS). |
| `slip.tokens` | object {c, p} | Opaque values echoed from add-to-slip into place-bet. | - | `cc / pc` **CONFIRMED** [G_BETSLIP] | Meaning not stated. |
| `slip.status` | enum ok\|reoffer\|rejected | Outcome of add/refresh slip. | - | `cs` **CONFIRMED** [G_BETSLIP] | cs=1 OK; cs=2 with `mi:"selections_changed"` and a new bg = price/line changed, re-offer at bt[].od (G_BETSLIP). |
| `slip.stakeLimits` | object {min, max, maxWinnings} | Stake bounds for this slip/leg. | `limits` [OPTIC]; MB (MAX_BET) [B_FIELDS]; Maximum Winnings ($5,000,000 US) [H_HOUSE_US]; min stake £0.10 / €0.10 [H_MINMAX] | `ms / rs (in bt[])` **CONFIRMED** [G_SBP_UI] | On sr=11, `bt[0].rs` = offered max stake; `ms`=0 means market suspended (G_SBP_UI). US min wager $0.10 (H_HOUSE_US). |

#### BetRequest

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `request.stake` | object {perLine, total} | Stake per line (unit) and total. | - | `st / ust` **CONFIRMED** [G_BETSLIP] | `st` = stake, `ust` = unit stake (always equal for singles in captures; meaning of ust inferred). |
| `request.expectedReturn` | decimal | To-return figure the client computed (stake x decimal odds). | to return (UI) [G_BETSLIP] | `tr` **CONFIRMED** [G_BETSLIP] | Truncated not rounded: 0.50 @ 3/4 -> 0.87 (G_BETSLIP). |
| `request.acceptPriceChanges` | enum none\|any\|higher | Whether to accept a changed price/line at placement. | - | `aa` **CONFIRMED** [G_BETSLIP] | `aa=y` accept; captures send literal `aa=null` otherwise (G_BETSLIP). Server may also re-offer via cs=2. |
| `request.useBonusBets` | boolean \| {amount} | Fund the stake (partly) from Bonus Bets / Bet Credits. | Use Bonus Bet (slip label) [ROTOGRINDERS] | `fb` GUESS | `fb=` appears in a 2024 bot's slip string (G_SBP_BC) but is filled with the returns value; 2026 code says the real request has no fb (G_BETSLIP). Treat as unknown. |
| `request.channel` | string | Client/channel tag. | - | `betsource / tagType` **CONFIRMED** [G_BETSLIP] | e.g. betsource=FlashInPLay, tagType=WindowsDesktopBrowser, bs=99, qb=1 (G_BETSLIP). |
| `request.idempotencyKey` | string (uuid) | Client key so a retried placement cannot double-bet. | X-Request-Id (header) [G_ACCOUNT] | `(none public)` GUESS | X-Request-Id is a per-page-load UUID in captures, not documented as idempotency. The canonical model should require one. |

#### BetReceipt

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `receipt.betRef` | string | Bet reference / receipt id. | bt[0].tr used as bet id (2024) [G_SBP_UI] | `br` **CONFIRMED** [G_NODELAY] | 2026 code: `br` = bet receipt. Conflicts with 2024 code; tr is also the to-return key. |
| `receipt.resultCode` | integer | Placement outcome code. | RC (RESULT_CODE) / EC (ERROR_CODE) [B_FIELDS] | `sr` **CONFIRMED** [G_SBP_UI] | sr: 0 success, -2 session locked, 10 not enough balance, 11 max stake exceeded, 14 odds changed, 19 logged out, 24 per-leg stake limit (G_SBP_UI). `bt[].su`='true' = suspended. |
| `receipt.message` | string | Machine message accompanying status. | - | `mi` **CONFIRMED** [G_BETSLIP] | e.g. 'selections_changed'. |
| `receipt.totalStake` | decimal | Total stake accepted. | - | `ts` **CONFIRMED** [G_SBP_UI] |  |
| `receipt.acceptedPrice` | object {odds, line} | Price and line actually struck. | - | `bt[].od / bt[].pt[].hd\|ha` **CONFIRMED** [G_BETSLIP] |  |
| `receipt.potentialReturn` | decimal | Potential return if all legs win. | re (per multiple in mo[]) [G_SBP_MO] | `RE (BET_RETURNS)` **CONFIRMED** [B_FIELDS] | Meaning of `re` inferred. |
| `receipt.placedAt` | datetime | Placement timestamp. | - | `placedDate` GUESS | No public field. |

#### OpenBet/Settlement

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `bet.status` | enum open\|won\|lost\|void\|push\|cashed_out\|partially_cashed_out\|early_paid | Current state of a placed bet. | pending wagers [NJ_CORNELL]; push / no action [P_OAGO_US]; Cashed Out [H_CASHOUT] | `betStatus` GUESS | No public open-bets payload. Config switches: CB/OP/OB/SB (my bets, open bets pull, open bets enabled, settled bets disabled) (G_BETJS_CFG2, B_FIELDS). BO = OPEN_BETS_COUNT. |
| `bet.stake` | decimal | Stake on the open/settled bet. | - | `ST (STAKE)` **CONFIRMED** [B_FIELDS] | ST is overloaded (also STAT). |
| `bet.returns` | decimal | Return paid or potential return. | - | `RE (BET_RETURNS)` **CONFIRMED** [B_FIELDS] |  |
| `bet.legs[].result` | enum pending\|won\|lost\|void\|push | Per-leg result. | `winning` [SM_ODD] | `legResult` GUESS | SGP: any void/push leg voids the whole SGP, except recalculated player markets on some sports (H_SGP). |
| `bet.settledAt` | datetime | Settlement time. | - | `settledDate` GUESS |  |
| `bet.history` | object {from, to, items[]} | Settled-bet history / statements. | account statements [NJ_CORNELL]; gaming history [AGCO] | `HI (BET_HISTORY)` **CONFIRMED** [B_FIELDS] | BD = PULL_BET_DATA (B_FIELDS). |
| `bet.earlyPayout` | object {applied, rule} | Whether an Early Payout offer settled the bet early. | 2 Goals Ahead Early Payout [P_EARLY_US]; Early Payout [H_EARLY] | `earlyPayout` GUESS | Offer does not apply if the bet was cashed out (P_EARLY_US). |

#### CashOut

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `cashOut.available` | boolean | Cash out currently offered on the bet. | Cash Out [H_CASHOUT] | `CB (CLOSE_BETS_ENABLED)` **CONFIRMED** [B_FIELDS] | bet365 internally calls cash out 'close bet' (inferred from keys). US: only if value > Bonus Bets used (H_CASHOUT). |
| `cashOut.value` | decimal | Current full cash-out amount. | - | `CR (CLOSE_BET_RETURNS)` **CONFIRMED** [B_FIELDS] | Value excludes any Bonus Bets stake (P_OAGO_US). |
| `cashOut.partialAvailable` | boolean | Partial cash out offered. | - | `PC (PARTIAL_CASHOUT_AVAILABLE)` **CONFIRMED** [B_FIELDS] |  |
| `cashOut.partialAmount` | decimal | Amount requested in a partial cash out. | - | `partialCashOutValue` GUESS | After partial cash out only the remaining active stake counts for promos (P_OAGO_US). |
| `cashOut.autoRule` | object {targetValue} | Automatic cash out when value reaches a target. | Auto Cash Out [GAMBLINGCOM_ACO] | `autoCashOut` GUESS | No bet365 help text retrieved. |
| `cashOut.result` | enum success\|price_changed\|suspended\|unavailable | Outcome of a cash-out request. | Cash Out request may be unsuccessful [H_CASHOUT] | `(RC result code?)` GUESS | Help: request may fail if odds change or market suspends; cashed-out bets cannot be reinstated (H_CASHOUT). |
| `editBet` | object {available, add[], remove[], swap[]} | Edit Bet: change selections; settles via cash out and re-places. | Edit Bet [EDIT_IGB]; Editar apuesta (ES) [EUROSPORT_ES] | `EE / editBetModel` **CONFIRMED** [G_BETJS_CFG2] | Config `EE` != '1' enables edit bets; `editBetsComplexMultiplesEnabled`; edit model keys legs by `BS{FI}-{ID}` (G_BETJS_EDIT). Edited qualifying bets may void promos (P_OLPC). |

#### Promotion/BonusBet

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `promo.name` | string | Offer headline. | Bet $10 Get $200 in Bonus Bets [P_OAGO_US]; Bet £10 Get £30 in Free Bets [TNT] | `offerName` GUESS | Promo ids not public. |
| `promo.type` | enum welcome\|bet_boost\|super_boost\|profit_boost\|parlay_boost\|early_payout\|safety_net | Offer family. | Bet Boost / Super Boost [H_BOOST_UK]; Profit Boost [H_WINBOOST]; 100% Parlay Boost [H_ACCA_US]; 100% Acca Boost [H_ACCA_INT]; First Bet Safety Net [H_SNB]; Early Payout [H_EARLY] | `offerType` GUESS | User model has `offerType` (G_BETJS_USER) - meaning unknown. |
| `promo.claim` | object {optIn, claimWithinDays, settleWithinDays} | How and when the offer must be claimed and qualified. | claim your promo within 30 days of registering [P_OAGO_US]; player opt-in [AGCO] | `(terms text)` GUESS | US: claim within 30 days, qualifying bets settle within 30 days (P_OAGO_US). |
| `promo.minOdds` | price | Minimum odds of a qualifying bet/leg. | -500 or greater (US) [P_OAGO_US]; 1/5 (1.20) (UK) [NEWS_UK_ODDS]; 1.50 (ES) [EUROSPORT_ES] | `minOdds` GUESS | Expressed in each region's default format. |
| `promo.qualifyingStake` | object {min, max} | Qualifying stake bounds. | qualifying $10 bet [APPSTORE]; qualifying bet of up to $1,000 [H_SNB] | `(terms text)` GUESS |  |
| `promo.reward` | object {amount, currency, kind: bonus_bets\|bet_credits\|boost_pct\|refund} | What the customer receives. | $200 in Bonus Bets [P_OAGO_US]; Free Bets paid as Bet Credits [SPORTSMOLE] | `(terms text)` GUESS |  |
| `promo.exclusions` | array enum cashed_out\|edited\|bonus_bet_funded\|boosted\|push\|no_action\|payment_method | What disqualifies a bet. | cashed-out / Bonus Bets / boosted / push bets don't count [P_OAGO_US]; Edit Bet voids promo [P_OLPC]; PayPal / paysafecard exclusions (UK) [TNT] | `(terms text)` GUESS |  |
| `bonusBet.expiresAt` | datetime | Expiry of a Bonus Bet / Bet Credit grant. | Bonus Bets expire 7 days after they are added [P_OAGO_US]; Bet Credits will expire 7 days after... [NEWS_UK_EXP] | `expiryDate` GUESS |  |
| `bonusBet.stakeReturned` | boolean (false) | Whether the bonus stake is included in returns. | Returns exclude Bet Credits stake [SPORTSMOLE]; Bonus Bet wager excluded from returns [ROTOGRINDERS] | `(rule)` GUESS | Example: $20 bonus bet at +200 returns $40 (P_OAGO_US). |
| `bonusBet.eligibility` | object {allowedOnBoosts, allowedInMultiples, cashOutRule, countries[]} | Where a bonus bet may be used. | Super Boosts cannot be funded by Bet Credits [H_BOOST_UK]; Profit Boost excludes Bonus Bets [H_WINBOOST] | `freeBetCountries (config FC)` GUESS | `freeBetCountries` from config FC exists (G_BETJS_CFG2) but other eligibility fields are not public. |
| `boost.terms` | object {percentByLegs[], maxBoost, legMinOdds} | Parlay/Acca boost schedule and limits. | 2.5%-100% for 2-20 legs, max $150,000, legs below -1000 excluded [H_ACCA_US]; max £100,000, legs below 1/10 excluded [H_ACCA_INT] | `(terms text)` GUESS | One regional page says 1.20 instead of 1.10 - conflict. |
| `earlyPayout.trigger` | object {sport, margin, market} | Lead that triggers Early Payout. | NFL 17 pts, NBA 20, MLB 5 runs, NHL 3 goals, soccer 2 goals [NEWS_EARLY] | `(terms text)` GUESS | Pre-game Money Line only (US). |
| `promo.wageringRequirement` | number (multiplier) | Times bonus must be re-staked before withdrawal. | wagering requirement cap 10x (UK, 19 Jan 2026) [UKGC_PROMO]; requisitos de apuesta disclosure (ES) [BOE_958] | `stakeRolloverRequirement` GUESS | Legacy balance field `stakeRolloverRequirement` (G_BETJS_BAL) likely relates. |

#### Limits/SaferGambling

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `limits.deposit` | array {amount, period: day\|week\|month, currency} | Deposit limits. | deposit limit 24h/7d/1 month [UKGC_RTS12]; daily/weekly/monthly deposit limit [NJ_69O]; €600/€1,500/€3,000 defaults (ES) [BOE_1614]; Mandatory voluntary deposit limits (AU) [NCPF] | `depositLimit` GUESS | Most restrictive limit applies (UKGC_RTS12, AGCO 2.23). |
| `limits.pendingChange` | object {limitType, newAmount, effectiveAt, needsConfirmation} | A requested limit increase waiting out its cooling-off period. | 24h cooling-off + positive action (UK) [UKGC_RTS12]; effective after previous period + reaffirm (NJ) [NJ_69O]; cooling-off at least 24 hours (ON) [AGCO]; test + 3 days, once per 3 months (ES) [BOE_1614] | `pendingLimit` GUESS | Decreases apply immediately everywhere. A connector must never confirm an increase on the user's behalf. |
| `limits.loss` | array {amount, period} | Loss limits. | loss limits (ON) [AGCO]; loss limits (UK, optional) [UKGC_RTS12] | `lossLimit` GUESS |  |
| `limits.wager` | array {kind: spend\|stake, amount, period} | Spend (wager) or per-bet stake limits. | spend limit (NJ) [NJ_69O]; stake limits (UK, optional) [UKGC_RTS12] | `spendLimit / stakeLimit` GUESS |  |
| `limits.time` | object {minutesPerDay} | Time-based play limit. | time-based limit (NJ) [NJ_69O] | `timeLimit` GUESS |  |
| `realityCheck.intervalMinutes` | integer | Reminder interval showing session time. | reality check (gaming) [UKGC_RTS13]; elapsed session time pop-up every 30 min (NJ) [NJ_CORNELL] | `realityCheckInterval` GUESS | UK RTS 13 reality checks apply to gaming, not sports betting. |
| `timeOut` | object {until} | Short break from betting. | time-out 24h/1 week/1 month/up to 6 weeks (UK) [UKGC_334]; break 1 day-3 months (ON) [AGCO]; suspend no less than 72 hours (NJ) [NJ_CORNELL] | `timeOut` GUESS | NJ 'cool-off period' cannot be reversed once started (NJ_ADOPT). |
| `selfExclusion` | object {scope: operator\|national, program, until} | Self-exclusion state. | 6-12 months min, up to 5 years (UK) [UKGC_354]; BetGuard 6m/1y/5y (ON) [BETGUARD]; 1 or 5 years, lifetime (NJ) [NJ_SE]; RGIAJ (ES) [RGIAJ]; BetStop, min 3 months (AU) [BETSTOP] | `selfExclusion` GUESS | Blocks login/betting; open bets refunded in Ontario (AGCO). |
| `activityStatement` | object {period, deposits, withdrawals, staked, won, net} | Activity summary the customer can request or is sent. | activity statements (AU) [NCPF]; account statements (NJ) [NJ_CORNELL]; total wagered and won per session (ON) [AGCO] | `activityStatement` GUESS |  |
| `limits.blockReason` | enum deposit_limit\|spend_limit\|time_limit\|time_out\|self_exclusion\|cool_off\|rg_intervention\|location | Why a bet or deposit was refused on safer-gambling grounds. | exceeded their spend or time-based limit (NJ) [NJ_69O]; watch responsible-gaming video before further wagers (NJ) [NJ_ADOPT] | `(result code)` GUESS |  |

#### Geolocation/Jurisdiction

| canonical_name | type | description | known aliases (source) | bet365 likely name | notes |
|---|---|---|---|---|---|
| `jurisdiction.code` | string (e.g. US-NJ, GB, CA-ON, AU, ES) | Licensing jurisdiction for the session. | region us\|uk\|eu\|au [TOA_V4]; `bet365_au` [TOA_BOOKS]; bet365-nj / bet365.de [ODDSPAPI] | `countryCode + countryStateId` **CONFIRMED** [G_BETJS_USER] |  |
| `jurisdiction.licence` | object {domain, regulator, licensee} | Site and regulator for the jurisdiction. | on.bet365.ca (iGO register) [IGO_REG]; bet365.es (DGOJ register) [DGOJ_OPS] | `(per-domain site)` GUESS | US uses {state}.bet365.com subdomains; AU bet365.com.au. |
| `jurisdiction.minAge` | integer | Minimum age to bet. | 21+ (18+ DC) [APPSTORE]; 18 (UK) [UKGC_AGEID]; 19+ (ON) [BETGUARD] | `(rule)` GUESS | Kentucky 18+ per TOPEND_PROMO. |
| `jurisdiction.inPlayOnline` | boolean | Whether online in-play betting is allowed. | online in-play sports betting prohibited (AU) [IGA] | `(rule)` GUESS | Related bet365 names: `_isBetCallAvailable`, `phoneOnlyEnabled`, `_isAusMultiplesAvailable` (G_BETJS_CFG, G_BETJS_USER) - meaning inferred. |
| `jurisdiction.defaultOddsFormat` | enum | Default odds display for the region. | American thresholds in US help [H_ACCA_US]; fractional/decimal thresholds in UK help [H_ACCA_INT] | `(oddsTypeId default)` GUESS | Inferred: US American, UK fractional, ES/AU decimal. |
| `geo.status` | enum unknown\|checking\|allowed\|blocked + checkedAt | Result of the latest location check. | We are confirming your location (app message) [APPSTORE]; located at login and at approved frequency (NJ) [NJ_CORNELL] | `geoStatus` GUESS |  |
| `geo.provider` | string | Geolocation vendor. | GeoComply (review) [TOPEND_REVIEW] | `geoComplyUserId` **CONFIRMED** [G_BETJS_USER] | Presence of `geoComplyUserId` in bet365's user model indicates GeoComply (inferred). |
| `geo.deviceApproval` | boolean | Bet/location approval via the companion app. | bet365 Authenticator: approve your bets from your phone [AUTH_APP] | `(authenticator)` GUESS | Matters for any connector that places bets away from the phone. |

#### Source key

- `ADDICTION_WD`: https://www.addictionhelp.com/gambling/apps/bet365/withdrawals/
- `AGCO`: https://www.agco.ca/book/export/html/245361
- `APIF`: https://www.api-football.com/documentation-v3
- `APPSTORE`: https://apps.apple.com/app/id1465717844
- `AUTH_APP`: https://apps.apple.com/us/app/bet365-authenticator/id1629704936
- `BETGUARD`: https://igamingontario.ca/en/news/betguard-centralized-self-exclusion-ontario-igaming
- `BETSTOP`: https://www.betstop.gov.au/what-to-expect/
- `BOE_1613`: https://www.boe.es/eli/es/rd/2011/11/14/1613/con
- `BOE_1614`: https://www.boe.es/eli/es/rd/2011/11/14/1614/con
- `BOE_958`: https://www.boe.es/eli/es/rd/2020/11/03/958/con
- `B_BBALL`: https://betsapi.com/docs/samples/bet365_event.basketball.json
- `B_EVIEW`: https://betsapi.com/docs/samples/event_view.json
- `B_FAQ`: https://betsapi.com/docs/bet365/faq.html
- `B_FIELDS`: https://betsapi.com/docs/bet365/fields.html
- `B_FILTER`: https://betsapi.com/docs/samples/bet365_inplay_filter.json
- `B_GLOSS`: https://betsapi.com/docs/GLOSSARY.html
- `B_INPLAY`: https://betsapi.com/docs/samples/bet365_inplay.json
- `B_PREMATCH`: https://betsapi.com/docs/samples/bet365_prematch_odds.json
- `CALC_UK`: https://extra.z1.bet365.com/bet-calculator/en
- `CALC_US`: https://extra.nj.bet365.com/bet-calculator/us
- `CRAWLOOP`: https://apify.com/crawloop/bet365-odds-scraper.md
- `DGOJ_OPS`: https://www.ordenacionjuego.es/operadores-juego/operadores-licencia/operadores?page=3
- `EDIT_IGB`: https://igamingbusiness.com/tech-innovation/bet365-unveils-new-edit-bet-option/
- `EUROSPORT_ES`: https://www.eurosport.es/apuestas/bet365/
- `FLASHSCORE`: https://www.flashscore.co.uk/betting/bet365/account-restricted/
- `GAMBLINGCOM_ACO`: https://www.gambling.com/uk/news/bet365-launches-brand-new-auto-cash-out-feature-241900
- `G_ACCOUNT`: https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/account.ts
- `G_ALX`: https://github.com/alxrdk/bet365-websocket-parser/blob/main/proto.py
- `G_BETJS_BAL`: https://github.com/victorratts13/betJs365/blob/master/index.js#L5073-L5077
- `G_BETJS_CFG`: https://github.com/victorratts13/betJs365/blob/master/index.js#L3329
- `G_BETJS_CFG2`: https://github.com/victorratts13/betJs365/blob/master/index.js#L3377
- `G_BETJS_EDIT`: https://github.com/victorratts13/betJs365/blob/master/index.js#L5104
- `G_BETJS_PULL`: https://github.com/victorratts13/betJs365/blob/master/index.js#L5023
- `G_BETJS_SLIP`: https://github.com/victorratts13/betJs365/blob/master/index.js#L5140-L5158
- `G_BETJS_USER`: https://github.com/victorratts13/betJs365/blob/master/index.js#L2900
- `G_BETJS_ZW`: https://github.com/victorratts13/betJs365/blob/master/index.js#L2619
- `G_BETSLIP`: https://github.com/Mateuus/arbprime_backend/blob/master/src/betbot/bet365/betslip.ts
- `G_CHIANG`: https://github.com/Chiang97912/bet365.com/blob/master/bet365.py
- `G_DALI`: https://github.com/dalimoussa/scrape-test/blob/main/local_api.py
- `G_NODELAY`: https://github.com/Mateuus/arbprime_backend/blob/master/src/controllers/nodelay.controller.ts#L1208-L1227
- `G_SBP_BAL`: https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L529
- `G_SBP_BC`: https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L713-L761
- `G_SBP_MO`: https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetController.cs#L930-L947
- `G_SBP_UI`: https://github.com/willowTank/SuperbetPlacer/blob/main/NewBet365Leader/Controller/BetUIController.cs#L705-L830
- `G_SLIPMATE_TEST`: https://github.com/KleberBarilli/slip-mate/blob/main/test/bet365-parser.test.js
- `G_SLIPMATE_URL`: https://github.com/KleberBarilli/slip-mate/blob/main/url-builder.js
- `G_VR_CONFIGS`: https://github.com/victorratts13/bet365-api/blob/master/configs.php
- `H_ACCA_INT`: https://help.bet365.com/s/en/sports/accumulator-offer
- `H_ACCA_US`: https://help.bet365.com/s/en-us/sports/accumulator-offer
- `H_BOOST_UK`: https://help.bet365.com/s/en-gb/sports/bet-boost
- `H_CASHOUT`: https://help.bet365.com/s/en-us/sports/cash-out
- `H_EARLY`: https://help.bet365.com/s/en-us/sports/early-payout-offer
- `H_HOUSE_US`: https://help.bet365.com/s/en-us/house-rules
- `H_MINMAX`: https://help.bet365.com/s/en/sports/min-max-stake
- `H_PLACING`: https://help.bet365.com/s/en/sports/placing-a-bet
- `H_SGP`: https://help.bet365.com/s/en-us/sports/bet-builder
- `H_SNB`: https://help.bet365.com/s/en-us/generic-snb-tcs
- `H_WINBOOST`: https://help.bet365.com/s/en-us/sports/winnings-boost
- `IGA`: https://responsiblewagering.com.au/advocacy/interactive-gambling-act-2001/
- `IGO_REG`: https://igamingontario.ca/en/player/regulated-market
- `NCPF`: https://responsiblewagering.com.au/advocacy/national-consumer-protection-framework/
- `NEWS_EARLY`: https://news.bet365.com/en-us/article/bet365-early-payouts-rules-for-mlb-nfl-wnba-ncaaf-nhl-nba-ncaab-soccer-cfl/2025111918544324796
- `NEWS_UK_EXP`: https://news.bet365.com/en-gb/article/bet365-bonus-code-uk365-liverpool-v-man-utd/2025101710183071529
- `NEWS_UK_ODDS`: https://news.bet365.com/en-gb/article/bet365-bonus-code-uk365-tottenham-v-chelsea/2025103108444274407
- `NJ_69O`: https://www.nj.gov/lps/ge/docs/Regulations/CHAPTER69O.pdf
- `NJ_ADOPT`: https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf
- `NJ_CORNELL`: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2
- `NJ_SE`: https://njportal.com/DGE/SelfExclusion/OptIn/Instructions
- `OAIO`: https://odds-api.io/integrations/bet365
- `OAIO_SPEC`: https://docs.odds-api.io/api-reference/odds/get-event-odds
- `ODDSPAPI`: https://oddspapi.io/blog/?p=44
- `OPTIC`: https://developer.opticodds.com/reference/get_fixtures-odds
- `OPTIC_FMT`: https://developer.opticodds.com/docs/odds-api-getting-started-guide.md
- `P_EARLY_US`: https://www.bet365.com/promos/en-us/home/early-payout-offer
- `P_OAGO_US`: https://www.bet365.com/promos/en-us/home/open-account-global-offer
- `P_OLPC`: https://www.bet365.com/olpc/en/198/40/2/open-account
- `RGIAJ`: https://www.ordenacionjuego.es/participantes-juego/juego-seguro/rgiaj
- `ROTOGRINDERS`: https://rotogrinders.com/sports-betting/how-do-bet365-bonus-bets-work
- `SGO`: https://sportsgameodds.com/bookmakers/bet365
- `SGO_ODDS`: https://sportsgameodds.com/docs/data-types/odds
- `SM_MAP`: https://docs.sportmonks.com/v3/tutorials-and-guides/tutorials/odds-and-predictions/bookmakers
- `SM_ODD`: https://docs.sportmonks.com/v3/endpoints-and-entities/entities/odd-and-prediction
- `SPORTSMOLE`: https://www.sportsmole.co.uk/online/bet365/code/
- `TNT`: https://www.tntsports.co.uk/betting/bet365/code/
- `TOA_BOOKS`: https://the-odds-api.com/sports-odds-data/bookmaker-apis.html
- `TOA_LINKS`: https://the-odds-api.com/releases/deep-links.html
- `TOA_V4`: https://the-odds-api.com/liveapi/guides/v4/
- `TOPEND_PROMO`: https://www.topendsports.com/en-us/sports-betting/promo-codes/bet365-bonus-code/
- `TOPEND_REVIEW`: https://www.topendsports.com/en-us/sports-betting/reviews/bet365-review/
- `UKGC_334`: https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/3-3-4-remote-time-out-facility
- `UKGC_354`: https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/3-5-4-remote-ordinary-code
- `UKGC_AGEID`: https://www.gamblingcommission.gov.uk/print/changes-to-the-licence-conditions-and-codes-of-practice-on-age-and-identity
- `UKGC_PROMO`: https://www.gamblingcommission.gov.uk/news/article/gambling-promotions-to-be-safer-and-simpler
- `UKGC_RTS12`: https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-12-financial-limits
- `UKGC_RTS13`: https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-13-time-requirements-and-reality-checks
- `X_SGP_US`: https://extra.nj.bet365.com/features/us/bet365-bet-builder
- `ZEN`: https://apify.com/zen-studio/bet365-real-time-odds

### Questions for bet365's engineers (to close the GUESS rows)
1. **Bet references and status codes:** the canonical bet reference format (`br`?), and the full `sr`/`cs` status code tables, including price-change, max-stake and location failures.
2. **Bet history and cash out:** open-bet and settled-bet payloads; cash out, partial and auto cash-out requests and responses; the Edit Bet API.
3. **Balances:** the Bonus Bets / Bet Credits balance and grant objects, including expiry, eligible markets and the bet365 name per region.
4. **Market typing:** the market-type taxonomy (`mt`/`MT`, MG ids) and how player props are keyed.
5. **Safer gambling:** limit, time-out and self-exclusion objects and their states, per jurisdiction.
6. **Geolocation:** the status object and how the Authenticator approval fits into an API-originated bet.
