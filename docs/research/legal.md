# bet365 MCP server: legal research outline

**As of 2026-11-20.** This is research and outline only, **not legal advice**. The lead engineer makes every decision. Every claim cites a primary source (statute, regulation, regulator page or licence register) or a named secondary source, with a date or "accessed 2026-11-20". **(unverified)** marks a claim I could not confirm against a source in this session.

Limits of this pass:
- The web-search budget ran out partway through, so later checks used direct fetches of known primary URLs.
- Several sites refused or timed out: ACMA, AustLII, GRAI, the UKGC public register and some Australian government sites.
- ACMA's April 2026 paper "AI and interactive gambling" could not be read.

Companion file: `jurisdictions.json`, the machine-readable matrix with 79 rows covering all 50 US states, DC and 28 international entries.

## 0. Headline conclusions

1. **No regulator anywhere has authorised, prohibited or even addressed a customer's AI assistant placing bets.** Everything here is reasoned by analogy from existing rules on bots, agent/proxy wagering, account sharing, remote access and geolocation (section 2.1). The draft GLI-33 v2.0 (June 2026) is the nearest thing to a standard. It requires that "Wagers shall not be automatically placed on behalf of the player without the player's consent/authorization", a review-and-confirm step, and detection of "relay technologies" and "'headless' clients".
2. **bet365's own terms currently forbid this product.** They ban "artificial intelligence, automated players (bots) and/or player assistance software" and any account use "on behalf of a third party" (section 2.2). They must be amended in every market, which is also what UKGC RTS 16B requires.
3. **Placing bets through an MCP is most plausible in Great Britain.** LCCP SR 1.1.3 already contemplates "third parties who provide user interfaces" to remote gambling. It is also plausible in Ireland, and in Australia for pre-match bets only.
4. **In the 18 US states plus DC where bet365 is live**, placing bets is **unclear**, and plausible only with a "build in chat, confirm on the bet365 app" design plus state approval of the channel. The obstacles:
   - every wager must be geolocated from the user's own device, not the AI platform's servers;
   - agent/proxy bans (NJ, PA, WV, DC, NC, MO, KY, LA, VA);
   - bot and algorithm bans (NJ, PA, MI, NC);
   - NJ's single-client-terminal rule;
   - Kansas's requirement that the wager transmission be "initiated from within the state of Kansas".
5. **Ontario is the hardest licensed market.** AGCO Standard 3.12 says: "Third parties are not permitted to access a player's account". Even account viewing is unclear there. Germany, Greece ("via intermediaries"), Spain, Italy, the Netherlands and Denmark all need regulator sign-off before wagering is possible.
6. **Clearly no:**
   - online in-play betting in **Australia** (Interactive Gambling Act 2001, telephone only);
   - anything at all in **Brazil**, where Medida Provisória 1.394/2026 of 25 Sep 2026 banned fixed-odds betting and its intermediation and advertising;
   - anything at all in **Mexico**, where bet365.mx has been suspended since Nov 2025;
   - any transaction in US states without legal online betting (CA, TX, GA, etc.) or where bet365 is not licensed (NY, MA, etc.);
   - showing odds in **Washington State**, where RCW 9.46.240 makes transmitting gambling information online a felony and RCW 9.46.0245 covers odds;
   - proactive promotions in **Italy** (Decreto Dignità advertising ban).
7. **AI platforms.**
   - **OpenAI prohibits it.** The Usage Policies (effective today, 2026-11-20) list "real money gambling", the ChatGPT directory bars "sportsbook wagers", and the App Developer Terms 1.6(h) bar facilitating "financial ... transactions". The only route is a written OpenAI exception.
   - **Anthropic has no gambling ban.** Its directory excludes autonomous financial transactions "without human-in-the-loop safeguards" and needs written permission.
   - **xAI** (pages now branded SpaceXSI) has no gambling rule and allows custom MCP connectors.
8. **Promotions must be pull-only:** shown only when the user asks, with full terms, and suppressed for at-risk or self-excluded users and where banned. Several rules push this way: Colorado SB26-131 bans push messages soliciting bets, NY draft Part 5404 targets AI-personalised offers and bet suggestions, Illinois 1900.1180(b) bars licensee staff advising specific wagers, and the GB, Ontario, Spain and Italy promotion rules all apply.
9. **Biggest open legal questions** (section 5):
   - whether an AI channel is a new "client terminal" or wagering method needing approval in each state, which also affects the UIGEA intrastate exemption;
   - Wire Act exposure when a bet or odds pass through an out-of-state AI server;
   - whether OAuth delegation is "allowing another person to access" the account;
   - who answers for what the model says about promotions.

## 1. Jurisdiction matrix

### 1.1 How to read the grades

Each grade answers one question: **could bet365, as the licensed operator, offer this capability through its own MCP connector, used from a third-party AI assistant, to a customer physically located in that jurisdiction?** Two assumptions apply:
- the connector has the controls in section 4;
- the AI platform permits it. Platform rules are graded separately in section 3; ChatGPT, for example, is "no" for wagering everywhere today.

The grades mean:
- **yes**: no rule found against it.
- **likely**: permissible with the controls listed.
- **unclear**: a specific rule can be read against it, or regulator approval of a new channel is needed and has no precedent.
- **no**: prohibited, or bet365 is not licensed or live there.

### 1.2 US states where bet365 is live (18 states + DC)

- **Live list.** Covers counts West Virginia (launched 2026-08-27) as bet365's 18th state: https://www.covers.com/industry/bet365-west-virginia-launch-online-sports-betting-casino-expansion-august-2026 . DC launched 2026-09-08: https://www.sportsbettingdime.com/news/industry/bet365-launches-online-sports-betting-in-washington-d-c/ . Sports Handle's review lists the 18 states (2026-10-20): https://sportshandle.com/bet365-sportsbook/ .
- **Changes from the starting list:**
  - **added:** Kansas (2025-08-06), Michigan (2026-04-17), West Virginia (2026-08-27) and DC (2026-09-08);
  - **exits:** none found;
  - **Massachusetts:** licensing reopened in April 2026; bet365 reportedly filed a letter of intent but has no licence (unverified).
- **Rules common to every US state** (citations in the table and the JSON):
  - the customer must be inside the state, verified by geolocation, **at the time of each wager**;
  - location data must come from the customer's device, and the system must detect proxies, VPNs and remote desktop or virtualisation tools;
  - only the account holder may use the account;
  - each state approves its own wager catalogue;
  - each state runs its own self-exclusion programme;
  - promotions need clear material terms, and most states ban "risk-free" wording.
- **Why wagering and cash out are graded "unclear":** they are possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, a change to bet365's T&Cs, and state approval of the connector as a wagering channel. No state has approved such a channel yet.

| Code | Jurisdiction | Regulator | Min age | bet365 live | Odds | Account | Pre-match | In-play | Cash out | Promos | Decisive rule(s) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| US-NJ | New Jersey | New Jersey Division of Gaming Enforcement (DGE) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Located in NJ 'at the time of their wager' (13:69N-1.2(g)); single client terminal per session unless DGE approves (13:69O-1.4(e)); T&Cs must ban others' access and bots (13:69O-1.2(l)(3)) |
| US-PA | Pennsylvania | Pennsylvania Gaming Control Board (PGCB) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Proxy wagering banned (58 Pa. Code 1401a.7); controls against 'software programs that make wagers according to algorithms' (1408a.3(b)(19)) |
| US-MI | Michigan | Michigan Gaming Control Board (MGCB) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Live 2026-04-17; T&Cs must ban bots and use by any other individual (R 432.752); routing doesn't fix location (MCL 432.404(6)) |
| US-WV | West Virginia | West Virginia Lottery Commission | 21 | yes | yes | likely | unclear | unclear | unclear | unclear | Live 2026-08-27; agents/proxies prohibited (179 CSR 9 s.2.22); every ad pre-approved by Director (s.21.1) |
| US-DC | District of Columbia | DC Office of Lottery and Gaming (OLG) | 18 | yes | yes | likely | unclear | unclear | unclear | likely | Live 2026-09-08; age 18; detect remote desktop/virtualization (30 DCMR 2120); agent/proxy bar (2126) |
| US-OH | Ohio | Ohio Casino Control Commission (OCCC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | MFA; prevent use by others (OAC 3775-16-03); 'free'/'risk-free' only if no own money at risk (3775-16-09); college player props banned |
| US-IN | Indiana | Indiana Gaming Commission (IGC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | No wagers from non-individuals (IC 4-38-9-3); detect unauthorized account use (68 IAC 27-12-3) |
| US-IL | Illinois | Illinois Gaming Board (IGB) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Staff may not 'advise or encourage ... a specific wager' (1900.1180(b)); per-wager tax fee |
| US-IA | Iowa | Iowa Racing and Gaming Commission (IRGC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Location for 'any wager' (491 IAC 13.5(3)(b)); MFA every 14 days; report agents/account sharing |
| US-KS | Kansas | Kansas Racing and Gaming Commission (KRGC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Instruction 'transmission ... initiated from within the state of Kansas' (K.A.R. 112-201-13(b)); 'risk free' banned |
| US-CO | Colorado | Colorado Limited Gaming Control Commission / Division of Gaming | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Location 'when placing any wager' (Rule 7.10); SB26-131 bans push notifications soliciting bets |
| US-AZ | Arizona | Arizona Department of Gaming (ADG) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Location before every wager (R19-4-117); collegiate props barred |
| US-LA | Louisiana | Louisiana Gaming Control Board (LGCB) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Prohibited parishes; detect remote desktop/proxy (LAC 42:VI-505); proxy play barred |
| US-TN | Tennessee | Tennessee Sports Wagering Council (SWC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Present 'at the time the Wager is placed'; in-state servers (1350-01-.03); AI platform may need Vendor registration (1350-03-.10) |
| US-KY | Kentucky | Kentucky Horse Racing and Gaming Corporation | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Age now 21 (HB 904, 2026); 'Only the account holder shall have access' (809 KAR 10:004) |
| US-VA | Virginia | Virginia Lottery | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Detect remote desktops (11VAC5-70-280); betting data to third parties only with consent (11VAC5-80-100(B)) |
| US-NC | North Carolina | North Carolina State Lottery Commission | 21 | yes | yes | likely | unclear | unclear | unclear | likely | Bots = suspicious activity (24 NCAC 06A .0101(58)); AI/ML use must be in internal controls (06A .0408) |
| US-MD | Maryland | Maryland Lottery and Gaming Control Agency / Commission (licences via SWARC) | 21 | yes | yes | likely | unclear | unclear | unclear | likely | 'Initiated, received, and completed within the State' (COMAR 36.10.16.03); pitch-level bets capped $200 |
| US-MO | Missouri | Missouri Gaming Commission | 21 | yes | yes | likely | unclear | unclear | unclear | likely | 'No individual may place a wager on behalf of another' (11 CSR 45-20.360(1)(I)); no marketing pay tied to wager volume |

**Helplines** (shown in every confirmation and RG message):
- US-NJ: 1-800-GAMBLER
- US-PA: 1-800-GAMBLER
- US-MI: 1-800-270-7117 (unverified)
- US-WV: 1-800-GAMBLER (Problem Gamblers Help Network of WV)
- US-DC: 1-800-GAMBLER (unverified for DC)
- US-OH: 1-800-589-9966
- US-IN: 1-800-9-WITH-IT
- US-IL: 1-800-GAMBLER
- US-IA: 1-800-BETS-OFF
- US-KS: 1-800-522-4700
- US-CO: 1-800-GAMBLER
- US-AZ: 1-800-NEXT-STEP (unverified)
- US-LA: 1-877-770-STOP (unverified)
- US-TN: REDLINE 1-800-889-9789
- US-KY: 1-800-GAMBLER
- US-VA: 1-888-532-3500
- US-NC: 1-877-718-5543
- US-MD: 1-800-GAMBLER
- US-MO: 1-888-BETSOFF

### 1.3 International markets where bet365 is licensed or listed

The live and licence status for Spain, Italy, Greece, Sweden, Peru and Ireland rests partly on iGaming Atlas (igaming-atlas.com). That is a secondary licence tracker that cites the regulators' registers. Confirm these against the registers before launch.

| Code | Jurisdiction | Regulator | Min age | bet365 live | Odds | Account | Pre-match | In-play | Cash out | Promos | Decisive rule(s) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| GB | Great Britain | Gambling Commission | 18 | yes | yes | likely | likely | likely | likely | likely | Third-party user interfaces anticipated (LCCP SR 1.1.3); RTS 16 software policy; SR 3.4.3 customer interaction; 10x wagering cap, single-product bonuses (SR 5.1.1) |
| GB-NIR | Northern Ireland | Department for Communities (no online gambling regulator) | 18 | unclear | likely | unclear | unclear | unclear | unclear | unclear | No online regime (Gambling Act 2005 s.361); apply GB controls |
| IE | Ireland | Gambling Regulatory Authority of Ireland (GRAI) | 18 | yes | yes | likely | likely | likely | likely | likely | GRA 2024 licences from 1 Jul 2026; credit ban s.165; ad/inducement provisions not yet commenced |
| CA-ON | Ontario | Alcohol and Gaming Commission of Ontario (AGCO); iGaming Ontario (iGO) | 19 | yes | yes | unclear | unclear | unclear | unclear | unclear | 'Third parties are not permitted to access a player's account' (Std 3.12); in-Ontario location (3.02); bonus ads only on operator site or with consent (2.05) |
| CA-AB | Alberta | Alberta Gaming, Liquor and Cannabis (AGLC); Alberta iGaming Corporation | 18 | yes | yes | unclear | unclear | unclear | unclear | unclear | New market 13 Jul 2026; inducement ads need opt-in; account-access rules not reviewed |
| AU | Australia | ACMA (federal, Interactive Gambling Act 2001); Northern Territory Racing and Wagering Commission (licence) | 18 | yes | yes | likely | likely | **no** | unclear | unclear | IGA 2001: no online in-play (telephone only); credit-card ban (2024); BetStop; Gambling Reform Act 2026 from 1 Jan 2027 |
| ES | Spain | Direccion General de Ordenacion del Juego (DGOJ) | 18 | yes | likely | likely | unclear | unclear | unclear | likely | RD 958/2020 (partly annulled 2024) art. 13.2/13.7; RD 176/2023 risk detection; own-site exemption (art. 3.g) may not cover AI |
| IT | Italy | Agenzia delle Dogane e dei Monopoli (ADM) | 18 | yes | likely | likely | unclear | unclear | unclear | **no** | Dignity Decree ad ban; AGCOM: on-request info not advertising, consent no defence for promotions |
| DE | Germany | Gemeinsame Gluecksspielbehoerde der Laender (GGL) | 18 | yes | likely | likely | unclear | unclear | unclear | unclear | In-play only final result/rare events; LUGAS EUR 1,000; panic button wherever play is possible; payout after event end |
| GR | Greece | Hellenic Gaming Commission (HGC) | 21 | yes | likely | likely | unclear | unclear | unclear | unclear | Age 21; no play 'via intermediaries' (Reg. art. 19.7); ads may not promote bonuses |
| DK | Denmark | Spillemyndigheden (Danish Gambling Authority) | 18 | yes | likely | likely | unclear | unclear | unclear | unclear | ROFUS; licence renewal 31 Dec 2026 |
| SE | Sweden | Spelinspektionen | 18 | yes | likely | likely | unclear | unclear | unclear | **no** | Bonus only first occasion; Spelpaus checks |
| NL | Netherlands | Kansspelautoriteit (KSA) | 18 | unclear | likely | likely | unclear | unclear | unclear | unclear | Licence from 1 Oct 2026; every brand/domain/app reported before offering (cond. 4) |
| CY | Cyprus | National Betting Authority | 18 | yes | likely | likely | unclear | unclear | unclear | unclear | Licence B001 expires 31/12/2026 |
| FR | France | Autorite nationale des jeux (ANJ) | 18 | unclear | likely | unclear | unclear | unclear | unclear | unclear | Listed by ANJ; live status unconfirmed |
| PE | Peru | MINCETUR | 18 | yes | likely | likely | unclear | unclear | unclear | unclear | Law 31557/31806 |
| AR-B | Argentina - Buenos Aires Province | Instituto Provincial de Loteria y Casinos (IPLyC) | 18 | yes | likely | likely | unclear | unclear | unclear | unclear | Provincial licence (IPLyC); gate by province |

**Helplines:**
- GB: National Gambling Helpline 0808 8020 133 (GamCare, 24/7); BeGambleAware.org
- GB-NIR: Dunlewey Gambling Helpline 08000 886 725; National Gambling Helpline 0808 8020 133
- IE: Gambling Care National Helpline 1800 936 725; HSE Drugs & Alcohol Helpline 1800 459 459
- CA-ON: ConnexOntario 1-866-531-2600
- CA-AB: Alberta Addiction Helpline 1-866-332-2322 (unverified)
- AU: Gambling Help Online 1800 858 858
- ES: jugarbien.es (DGOJ); FEJAR 900 200 225 (unverified)
- IT: Telefono Verde Nazionale gioco d'azzardo 800 558 822 (unverified)
- DE: check-dein-spiel.de; BIOeG 0800 1 37 27 00 (unverified)
- GR: EOPAE gambling support (eopae.gr)
- DK: StopSpillet 70 22 28 25 (unverified)
- SE: Stodlinjen 020-81 91 00 (unverified)
- NL: AGOG (agog.nl)
- CY: Not verified
- FR: Joueurs Info Service 09 74 75 13 13 (unverified)
- PE: Not verified
- AR-B: Not verified

Notes on these markets:
- **Brazil:** Medida Provisória 1.394/2026 (25 Sep 2026), art. 1: "Ficam proibidas, no território nacional, a exploração, a oferta, a intermediação e a publicidade de loterias de aposta de quota fixa" ("The operation, offering, intermediation and advertising of fixed-odds betting lotteries are prohibited in national territory"). Authorisations ended and sites went offline. The measure's validity was extended to 4 Mar 2027, and constitutional challenges are pending at the Supreme Court. Source: https://www2.camara.leg.br/legin/fed/medpro/2026/medidaprovisoria-1394-25-setembro-2026-800020-publicacaooriginal-181483-pe.html (accessed 2026-11-20). **Show nothing.**
- **Mexico:** bet365.mx, which operates under the permit of Ganador Azteca, has been suspended since Nov 2025. A collegiate court ruled for the permit holder on 22 Oct 2026, but the site was still down (El CEO, 23 Oct 2026). Even if it is reinstated, Reglamento art. 85 requires SEGOB's prior approval of the internet betting mechanism. **Show nothing for now.**
- **Netherlands:** the KSA granted Hillside (New Media Malta) PLC a remote-gambling licence covering sports betting, decided 8 Sep 2026 and valid 1 Oct 2026 to 30 Sep 2031. Licence condition 4 requires every brand, domain and application name to be reported **before** offering, so the connector must be reported. https://kansspelautoriteit.nl/hillside-plc
- **Malta:** the MGA register shows Hillside (New Media Malta) Plc as "Suspended", with B2C licence MGA/B2C/297/2015 "Expired". No reason or date was found. **Cyprus:** licence B001 expires 31/12/2026. **Denmark:** a licence renewal round is under way. Re-check all three before launch.

### 1.4 Where bet365 is not live or online sports betting is illegal: information only, or nothing

| Group | Jurisdictions | Connector behaviour | Rule |
|---|---|---|---|
| US: online betting legal, bet365 not licensed | NY, MA, CT, NH, RI, DE, OR, ME, VT, WY, AR, NV, FL, WI | Odds as **information only** (no slip, deep link or promotions). Read-only view of an account licensed in another state is OK. No wagering, cash out or promotions. | bet365 holds no licence there. Wire Act §1084(b) safe harbour covers information sent from a legal state into a legal state. |
| US: retail or limited only | MS, MT, NE, SD, NM, ND | Same as above | No statewide mobile market open to bet365 |
| US: Washington | WA | **Nothing**, not even odds | RCW 9.46.240 makes it a felony to transmit "gambling information" online, and RCW 9.46.0245 presumes "betting odds" are gambling information (https://app.leg.wa.gov/RCW/default.aspx?cite=9.46.0245) |
| US: sports betting not legal | AL, AK, CA, GA, HI, ID, MN, OK, SC, TX, UT | Odds **unclear**; the conservative default is **nothing**. Read-only view of an out-of-state account is OK. | Wire Act: bet365 is "engaged in the business of betting", and the safe harbour does not cover information sent into a non-legal state. Utah's constitution (art. VI §27) bans all gambling. California Penal Code §337a covers anyone who "receives, holds, or forwards" bets. |
| Canada outside Ontario and Alberta | BC, MB, SK, QC, Atlantic provinces, territories | Default deny | Provincial monopolies. bet365's Canada terms name Hillside (International Sports) LP, Gibraltar-licensed (https://help.bet365.com/s/en-ca/terms-and-conditions). Criminal Code s.207. |
| Closed or suspended | Brazil, Mexico | **Nothing** | See notes in 1.3 |
| Not licensed | Portugal (not on SRIJ list), Colombia (not on Coljuegos register), Chile (no regime), New Zealand (TAB NZ monopoly) | **Nothing**, or generic information | See `jurisdictions.json` |
| Status unclear | Austria, Malta, Bulgaria, and the rest of the world served from bet365.com under the Gibraltar licence | Default deny until reviewed country by country | bet365.com international T&Cs: bets are "considered to be placed and received in Gibraltar" (https://help.bet365.com/s/en/terms-and-conditions) |

US state status sources: Fox Sports (updated 2026-11-15, using data as of May 2026) https://www.foxsports.com/stories/betting/where-is-sports-betting-legal ; Sports Handle (2026-10-20). November 2026 ballot results are **unverified**.

### 1.5 US federal angle: Wire Act and UIGEA

- **Wire Act, 18 U.S.C. §1084(a)** covers whoever, "being engaged in the business of betting or wagering knowingly uses a wire communication facility for the transmission in interstate or foreign commerce of bets or wagers or information assisting in the placing of bets or wagers on any sporting event or contest".
  - §1084(b) protects only "information for use in news reporting" and "information assisting in the placing of bets ... from a State or foreign country where betting on that sporting event or contest is legal into a State or foreign country in which such betting is legal". The bets themselves are not covered.
  - Source: https://www.law.cornell.edu/uscode/text/18/1084 (accessed 2026-11-20).
  - The 2018 OLC opinion reads the Act as reaching non-sports gambling: https://www.justice.gov/olc/opinion/reconsidering-whether-wire-act-applies-non-sports-gambling . *New Hampshire Lottery Commission v. Rosen* (1st Cir. 2021-01-20, No. 19-1835) held the Act "applies only to interstate wire communications related to sporting events or contests". Under either reading, **sports wagers are squarely covered**, so the question is whether any leg of the data path is interstate.
- **UIGEA, 31 U.S.C. §5362(10)(B)** exempts bets "initiated and received or otherwise made exclusively within a single State", but only where "the bet or wager and the method by which the bet or wager is initiated and received or otherwise made is expressly authorized by and placed in accordance with the laws of such State". The state law must also include "age and location verification requirements" and data security standards. Separately, "The intermediate routing of electronic data shall not determine the location or locations in which a bet or wager is initiated, received, or otherwise made" (§5362(10)(E)). https://www.law.cornell.edu/uscode/text/31/5362
- **State analogues:**
  - routing does not set a wager's location: Michigan MCL 432.404(6); Colorado 1 CCR 207-2 Rule 7.6(1)(c);
  - stricter rules: Kansas K.A.R. 112-201-13(b) (transmission "initiated from within the state of Kansas"), Tennessee 1350-01-.03(5) (servers that accept wagers must be in-state), Maryland COMAR 36.10.16.03 ("initiated, received, and completed within the State").
- **Connector scenario:** the user's device is in New Jersey, the AI platform's server is in, say, California, and bet365's server is in New Jersey.
  - Under UIGEA and the MI/CO analogues, the AI server is plausibly "intermediate routing".
  - The **Wire Act has no routing clause**, and I found no case or DOJ guidance on intermediaries like AI agents.
  - If the AI platform is seen as *originating* the bet instruction out of state, the single-state exemption is contestable. That is worse where the server's state bans sports betting.
  - **Mitigation:** confirm on device. The bet instruction then travels from the located device directly to bet365's in-state servers, and the AI platform only carries a proposed slip. Even that slip is arguably "information assisting in the placing of bets" passing through a non-legal state, so the residual risk is **unclear**.
  - This is analysis, not settled law.
- **Federal bills.** The SAFE Bet Act (H.R. 2087, 119th Congress, introduced 2025-03-11) would bar operators from using "artificial intelligence" to track individual wagering, target offers or create micro-bet products. It would also ban "bonus bet" wording in ads and cap deposits. **Not enacted**; status not re-verified because congress.gov blocked access. https://www.govinfo.gov/content/pkg/BILLS-119hr2087ih/html/BILLS-119hr2087ih.htm
- bet365's NJ terms 4.4 already cite the Wire Act and UIGEA: "you must be physically located in the State of New Jersey" (https://help.bet365.com/s/en-us/terms-and-conditions, effective 08/31/2026).

## 2. Auth and use of an AI intermediary

### 2.1 Short answer

As of 2026-11-20 I found **no regulator anywhere that has issued a rule, guidance note or enforcement decision on a customer's AI assistant placing wagers on the customer's behalf**. The rules that apply today were written for bots, account sharing, remote access and location spoofing, and an AI connector falls under them by analogy. The closest new material:

- **GLI-33 v2.0 (public-comment draft, 30 June 2026)**, the test standard most US states adopt for sports wagering systems. In §6.4 "Wager Placement" it says: "c) Wagers shall not be automatically placed on behalf of the player without the player's consent/authorization. d) Players shall have an opportunity to review and confirm their selections before the wager is submitted." It also says the geolocation solution must detect "Remote desktop software, remote control tools, screen-sharing tools, or similar relay technologies" and "'headless' clients". On chatbots it says: "When a player interacts with a chatbot or virtual assistant: i. The player shall be clearly notified that they are interacting with a chatbot or virtual assistant, not a human". This is a **draft**: states still certify against GLI-33 v1.1 until they adopt v2.0. Source: https://gaminglabs.com/wp-content/uploads/2026/06/EN-GLI-33-v2.0-DRAFT-2026-06-30.pdf (accessed 2026-11-20) and the executive summary https://gaminglabs.com/wp-content/uploads/2026/06/EN-GLI-33-v2.0-Exec-Summary-Public-Comment.pdf.
- **New York State Gaming Commission, draft 9 NYCRR Part 5404.** Under §5404.1, operators may not "directly or indirectly, use artificial-intelligence-powered services to offer personalized promotions or suggested wagers or wager amounts". Draft text: https://gaming.ny.gov/potential-rulemaking-responsible-gaming-9-nycrr-part-5404 (accessed 2026-11-20). In October 2026 the Commission advanced a revised version 6-0 for more public comment, with no final vote. Per the press, that version covers licensees, affiliates and vendors, and customers who consent are exempt (CDC Gaming Reports, 11 Oct 2026, https://cdcgaming.com/new-york-regulators-seek-to-close-problem-gambling-gaps-establish-ai-regulations/). bet365 is not live in NY, but this is the clearest US signal against AI bet suggestions.
- **North Carolina, 24 NCAC 06A .0408 (in force).** Operators' internal controls must describe their use of "computerized algorithms, automated decision-making, machine learning, artificial intelligence", including for marketing. 06A .0101(58) treats "unauthorized use of bots or automated systems" as suspicious activity. https://ncgaming.gov/wp-content/uploads/2025/07/North_Carolina_State_Lottery_Commission_Rules_Manual_for_Sports_Wagering_and_Pari-Mutuel_Wagering_December_18_2024.pdf . **An AI connector would have to be described in bet365's NC internal controls.**
- **Louisiana (enforcement signal).** On 2026-10-15 the Gaming Control Board tabled an operator's licence renewal after reports that it used ML/AI to target promotions at losing bettors. The operator denied it. ProPublica, 30 Oct 2026, https://www.propublica.org/article/sports-betting-impact-louisiana-ohio-congress .
- **Colorado SB26-131** (effective 2026-08-12) bans push notifications and texts that solicit bets or deposits. https://leg.colorado.gov/bills/sb26-131 . This matters for any proactive assistant messages.
- **Massachusetts Gaming Commission (letter of 9 Oct 2026).** A voluntary questionnaire to operators on AI-driven promotional targeting, automated decisions and RG safeguards, with responses due 3 Nov 2026. Source: SBR, 15 Oct 2026, https://www.sportsbookreview.com/news/massachusetts-asks-sportsbooks-how-ai-targets-bettors-oct-15-2026/. bet365 is not live in MA.
- **UK Gambling Commission.** Its page "The Commission's approach to artificial intelligence" (last updated 5 Jan 2026) says it is "understanding how the industry we regulate is using AI to ensure it is consistent with the licensing objectives". It sets no licensee rules and says nothing about customer-side AI agents. https://www.gamblingcommission.gov.uk/about-us/guide/page/the-commissions-approach-to-artificial-intelligence
- **ACMA (Australia), "AI and interactive gambling" (April 2026).** The paper defines agentic AI and discusses operator use, such as personalised promotions. I could not retrieve the full text, so its content here is **unverified** and taken only from a search-result summary. https://www.acma.gov.au/sites/default/files/2026-04/AI%20and%20interactive%20gambling_0.pdf

Treat every view below as **reasoned analogy, not settled law**.

### 2.2 bet365's own terms currently prohibit what the connector does

bet365's current general terms ban AI tools and third-party access in so many words. Unless bet365 amends them, a customer using even an official bet365 connector would be in breach.

| Clause | Text (verbatim) | Source |
|---|---|---|
| Eligibility 4.2(b) (international .com) | "are acting solely for your own personal use in connection with your Account and your use of the Services (i.e., you are not acting on behalf of any other person or entity)" | https://help.bet365.com/s/en/terms-and-conditions (effective 28/09/2026) |
| 7.6 nominated person | Another person may access the account only if "we have expressly approved that person following satisfaction of our verification checks" (e.g. to assist with a visual impairment) | same; also GB (effective 01/10/2026) https://help.bet365.com/s/en-gb/terms-and-conditions |
| 14.5(c) | bet365 may suspend, withhold settlement or void if "we have reason to believe automated systems or players have placed the bet" (GB version: "placed or completed the transaction") | international, GB, AU terms |
| 16.2 Prohibited Activity (z) (international) / (y) (GB, NJ/US, AU) | "if we discover or have reason to believe that you have used any third party external player assistance programs or software which are designed to provide an unfair advantage to customers including (without limitation) the use of artificial intelligence, automated players (bots) and/or player assistance software" | international; GB; US (Hillside (New Jersey) LLC, effective 08/31/2026) https://help.bet365.com/s/en-us/terms-and-conditions; AU (v7.10, effective 18/11/2026) https://help.bet365.com.au/s/en-au/terms-and-conditions |
| Prohibited Activity (h) / US (g) | "your Account is being used for the benefit or on behalf of a third party" | all versions checked |
| Prohibited Activity (o) international / US (n) | "you have allowed or enabled someone else to use or access your Account" | international; US |
| Prohibited Activity (w) international | ban on "automated systems or software to copy and/or extract ... odds and betting figures" ("screen scraping") | international |
| 20.4(a)(iii) international | no interfering "(including, but not limited to, robots or similar devices)" with the Services | international |

Reading: the AI clause targets software "designed to provide an unfair advantage". An official connector that offers the same prices, limits and in-play delays as the app arguably falls outside it. The "on behalf of a third party" and "someone else to access" clauses are a harder fit, because the AI platform is a third party that sees and acts on the account. **Action for bet365: amend the T&Cs in every jurisdiction to carve out the official connector expressly**, and to list it as a permitted software type, which is what UKGC RTS 16B requires (see 2.3). bet365 already runs an AI agent of its own on its help site ("This service is provided by our AI Agent", seen on the help.bet365.com pages, accessed 2026-11-20). So the company already has AI customer-interaction controls to build on.

### 2.3 Regulator rules on bots, third-party software and account access

- **New Jersey.** N.J.A.C. 13:69O-1.2(l)(3) requires the T&Cs to include a "Prohibition from allowing any other person to access or use his or her Internet or mobile gaming account" (i) and a "Prohibition against utilizing automated computerized software or other equivalent mechanism, such as a 'bot,' to engage in play" (v). N.J.A.C. 13:69O-1.3 requires the patron to acknowledge at registration that they are "prohibited from allowing any other person to access or use" the account. N.J.A.C. 13:69O-1.4(a) requires "sufficient security to ensure patron access is appropriately limited to the account holder" (username, password, an optional "strong authentication", and a notification each time the account is accessed). 13:69O-1.4(e) says: "Unless otherwise approved by the Division, an Internet and mobile gaming system shall associate a patron's account with a single client terminal during each patron session." Under N.J.A.C. 13:69N-1.2(a)(5), online sports pools must comply with 13:69O-1.2, 1.3, 1.4, 1.7 and 1.9. Sources: https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2 , …-1-3, …-1-4, https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69N-1-2 (accessed 2026-11-20). **Implication:** a connector session through an AI platform is very likely a second "client terminal". It either has to be the same session as the user's located device or needs Division approval.
- **Great Britain.** UKGC Remote Technical Standard 16B: "Operators must make it clear to players whether the use of third party software is permitted and if so which types. Operators that prohibit certain types of third party software must implement measures intended to deter, prevent, and detect their use." (RTS 16, last updated 27 Jan 2021) https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-16-use-of-third-party-software . The UKGC in-play guide (updated 28 June 2021) describes bots as software that "monitor[s] betting markets" and is used "to automatically detect and place bets on stale prices". https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/in-play-or-in-running-betting . An official, operator-run connector does not breach RTS 16. RTS 16 does require bet365 to state in its T&Cs that this software is permitted.
- **Other US states** (details and citations in the matrix):
  - Bots and algorithmic betting are banned or controlled in NJ, PA (58 Pa. Code 1408a.3(b)(19), "software programs that make wagers according to algorithms"), MI (R 432.752) and NC (24 NCAC 06A .0101(58)).
  - Agent and proxy wagering is banned in NJ, PA, WV, DC, NC, MO, KY, LA and VA. Missouri 11 CSR 45-20.360(1)(I) says: "No individual may place a wager on behalf of another". Kentucky 809 KAR 10:004 §5(1) says: "Only the account holder shall have access".
  - Indiana IC 4-38-9-3 bars wagers from entities that are not individuals.
  - Virginia 11VAC5-80-100(B) bars sharing betting data with third parties without the bettor's consent. The OAuth consent screen must cover the AI platform.
  - Tennessee 1350-03-.10 may require third parties whose systems interact with the sportsbook to register as vendors. That may reach the AI platform; this is my interpretation.
  - **No US state guidance addresses an operator-sanctioned AI agent acting for the account holder.**
- **Great Britain: third-party interfaces are already anticipated.** LCCP SR code 1.1.3 (all remote licences) says: "Remote licensees must ensure in particular: that third parties who provide user interfaces enabling customers to access their remote gambling facilities: include a term that any such user interface complies with the Commission's technical standards for remote gambling systems; and enable them ... to terminate the third party's contract promptly" if it breaches that term. https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/1-1-3-responsibility-for-third-parties-remote (accessed 2026-11-20). A bet365 connector inside an AI platform maps closely onto this. The AI platform's terms would need such a clause, or bet365 must keep the whole user interface for wagering inside its own app (confirm on device).
- **Ontario.** AGCO Registrar's Standard 3.12 says: "All players shall be authenticated prior to accessing their player account and being permitted to gamble. Third parties are not permitted to access a player's account." It also requires an MFA option. Standard 1.19 makes operators responsible for third parties they contract with. https://agco.ca/en/book/export/html/245361 (page last updated 14 May 2026). This is the most direct text against a third-party AI intermediary in any bet365 market.
- **Greece.** Online Gaming Regulation art. 19.7 says the operator must ensure the player does not "participate in Games via intermediaries". https://hgc.gov.gr/wp-content/uploads/2014/06/HGC_Online_Gaming_Regulation_EN.pdf
- **GLI-33 v2.0 draft.** See 2.1: wagers need consent and a review-and-confirm step; there are warnings about bots; relay and headless clients must be detected; chatbot disclosure; and a periodic human review of chatbot logs.
- **Jurisdiction-specific rules** (UK customer-interaction and authentication, Ontario account-holder rules, Australia, Germany and others) are in the matrix in section 1.

### 2.4 Does OAuth delegated access satisfy identity and account-security rules?

**View: probably yes for identity, provided bet365 runs the OAuth server. The token must be bound to an already-KYC'd account, and wager scopes should require step-up authentication. It does *not* by itself satisfy location, single-terminal or per-wager-consent rules.**

- Identity and KYC happen at account opening and stay with the bet365 account. Examples: NJ 13:69O-1.3, multi-source KYC before account creation; UK LCCP and Australia NCPF, see matrix. OAuth with bet365 as the authorization server proves that the person who granted the token logged in as the account holder, using bet365's existing password, MFA or passkey. The AI platform never sees credentials. OpenAI's plugin guidelines §4.2(b) in any case forbid a plugin to collect "Access credentials and authentication secrets (such as API keys, MFA/OTP codes, or passwords)" (https://developers.openai.com/plugins/plugin-guidelines, accessed 2026-11-20). Anthropic's directory policy §5.D requires "secure OAuth 2.0" for authenticated remote MCP servers.
- What OAuth does not prove: **who is typing at the moment of each wager**. A token in an AI platform can be used by anyone with access to the user's AI account (a family member, a shared device), and by the model itself if it is prompt-injected. NJ 13:69O-1.4(a) "access ... limited to the account holder" and the NJ notification on every access point towards step-up auth for wager scopes, per-session login alerts and short token lifetimes.
- **Strong customer authentication** (EU PSD2 / UK SCA) governs *payment* initiation (deposits) and not wagers from an existing balance. Keeping deposits and withdrawals **out** of the connector avoids SCA entirely. Uncertainty: low.
- Existing MFA rules already constrain token design:
  - Ohio requires MFA (OAC 3775-16-03(E)(5)).
  - Iowa (491 IAC 13.5(3)(e)) and Maryland (COMAR 36.10.18.05) require MFA at least every 14 days per device.
  - Ontario Standard 3.12 requires that an MFA option be offered.
  - A long-lived OAuth refresh token held by the AI platform must not bypass these cycles. Bind re-authentication to bet365's own MFA cadence.
- GLI-33 v2.0 draft adds mandatory MFA at account creation (§3.2.5) and "MFA for login" plus "inactivity re-authentication" for remote player access (§4.3) (exec summary). If adopted, OAuth refresh tokens that live for weeks would be hard to defend. Plan for re-authentication on inactivity.

### 2.5 Geolocation at bet time when the request comes from an AI platform's servers

- **Rule:** in every US state, the wager may be accepted only from a patron physically inside the state at the time of the wager. Example: N.J.A.C. 13:69N-1.2(g): "An online sports pool operator shall only accept wagers from patrons that have been affirmatively located as being physically present in the State of New Jersey at the time of their wager." bet365's NJ terms 4.4 repeat this and cite the Wire Act and UIGEA. Ontario has the same rule (see matrix). Other state citations are in the matrix.
- **What the location must come from:** the *player's device*. GLI-33 v2.0 draft §4.5 says the system "shall use authenticated location data from the Remote Player Device", must not use IP as the primary source, and must detect "relay technologies" and "'headless' clients". It requires a check before the first paid wager after login on a device, when no successful check has happened in the preceding 20 minutes (or the state's recheck frequency), and on any IP change. Payloads must be cryptographically signed by an authorised SDK instance.
- **Implication:** an MCP request arrives from OpenAI, Anthropic or xAI servers, which are likely in another state (e.g. California, where online sports betting is not legal) or another country. Its IP and location are worthless and, by the standard, a "relay". So the connector cannot place a US or Ontario wager on the strength of the MCP request alone. Workable patterns:
  1. **Confirm on device (preferred):** the assistant builds the slip, and bet365 sends it to the user's bet365 app, which runs the licensed geolocation SDK (e.g. GeoComply) and asks for an explicit tap to confirm. The wager is then placed from the located device. This also meets the single-client-terminal rule and the per-wager-consent rule in one step.
  2. **Paired-device location token:** the user's bet365 app keeps a fresh location session (within the recheck window), and the server checks it against the MCP session before accepting. This needs regulator approval in each state, because the instruction still travels via a relay. **Unclear** whether any state would accept it today.
  3. Browser-based geolocation inside an AI chat client: not possible. The AI chat clients don't run the geolocation SDK, and widget iframes cannot provide authenticated device location data.
- In-play: pattern 1 adds latency, and prices may move. Use bet365's normal price-change handling (re-quote, user reconfirms) rather than auto-accepting.

### 2.6 Age verification

- Minimum ages: 21 in every US bet365 state except DC, which is 18; a pending DC bill would reportedly raise it to 21 from 2027 (unverified). Kentucky moved from 18 to 21 under HB 904 (2026). 19 in Ontario; 18 in Alberta; 18 in GB, Ireland, Australia, Spain, Italy, Germany and most others; 21 in Greece (see matrix and its sources).
- The AI platforms' own minimum ages are **lower**. ChatGPT: "You must be at least 13 years old ... If you are under 18 you must have your parent or legal guardian's permission" (OpenAI Terms of Use, effective 1 Jan 2026, https://openai.com/policies/terms-of-use/). Grok: "You must be at least 13 years old" (x.ai Terms of Service – Consumer, accessed 2026-11-20, https://x.ai/legal/terms-of-service). Claude: "You must be at least 18 years old" (Anthropic Consumer Terms, effective 8 Oct 2025, https://www.anthropic.com/legal/consumer-terms).
- So: (a) every account function must sit behind OAuth to an age-verified bet365 account; never infer age from the AI platform. (b) Even public odds shown in an AI chat may reach minors. OpenAI's plugin guidelines §3.2 require plugins to be "suitable for general audiences, including users aged 13–17" and say "Support for mature (18+) experiences will arrive once appropriate age verification and controls are in place". (c) In the UK, the CAP Code bars gambling ads with strong appeal to under-18s and ads directed at under-18s through media selection (see matrix). An unauthenticated odds tool in a 13+ platform is the riskiest surface for this. Consider making even odds require sign-in.

### 2.7 Record-keeping and audit trail

- Every regulator requires a complete record of wagers, account activity, RG interactions and location checks. NJ: 13:69O-1.2(l)(3)(iii) requires the patron's "consent to the monitoring and recording ... of any wagering communications and geographic location information". GLI-33 v2.0 draft §2.5 expands retention to "wager records ... player accounts, bonusing/promotional offers ... system significant events", and §4.5 requires each geolocation check and its result to be logged. bet365 terms 12.9 (US) make bet365's "Transaction log database ... the ultimate authority".
- For the connector, log as part of the regulated platform: the channel (AI platform and OAuth client id), the confirmation event and how it was given, the geolocation check id, the quoted price versus the accepted price, the RG checks performed, and the promotions displayed. Retention periods vary (commonly 5 or more years; check each regulator). **Don't** store conversation transcripts. The AI platforms forbid extraneous collection (Anthropic directory policy 1.E/1.G; OpenAI plugin guidelines 4.2). NJ 13:69O-1.2(w) bars "related vendors" from retaining patron account information without the permit holder's written consent, which is relevant to what the AI platform keeps.

### 2.8 Consent: the user must explicitly confirm each wager

- No regulation I found allows an operator to accept a wager the patron has not individually authorised. The only exceptions are **condition-based wagers** (GLI-33 v2.0 draft §6.4(h): "Where allowed by the regulatory body", player-defined odds triggers) and **one-click betting** opted into by the player (§6.4(d)). bet365's own channel rules also have no "agent" concept.
- AI-specific risks: prompt injection can lead the model to call place-bet tools, the model can misunderstand a request, and it can hallucinate the stake or selection. So the confirmation must come from the user **outside the model's control**: MCP elicitation and client confirmation UIs, or best of all a tap in the bet365 app. It must show the exact selections, odds, stake and potential return, and be bound to a hash of the slip. All three AI platforms point the same way: OpenAI bans "automation of high-stakes actions ... without human review"; Anthropic's directory excludes software that "executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards"; and xAI bans "Taking unauthorized actions on behalf of others" (section 3).
- Cash out is a transaction too. It needs the same confirmation, plus re-confirmation when the cash-out value changes.

### 2.9 Responsible-gambling duties that bite on a new channel

These apply to every channel, so the connector must surface them and never become a way around them. Per-jurisdiction citations are in the matrix.

- Self-exclusion and cooling-off checks before every login or wager: GAMSTOP (GB), BetStop (AU), OASIS (DE), RGIAJ (ES), RUA (IT), state and multi-state exclusion lists (US), iGO/AGCO self-exclusion (ON).
- Limits: deposit, loss, wager and time limits are enforced server-side. Limit *increases* are subject to cooling-off periods. Don't offer "raise my limit" through the assistant.
- Reality checks and session time: under UK RTS 13, RTS 13A (show time or elapsed time) applies to all remote gambling except telephone, while RTS 13B reality checks are written for gaming. Several US states and Ontario (4.30, inactivity time-out) have similar rules. The assistant session is part of the gambling session, so session-time reminders must be delivered in-chat.
- GB deposit-limit prompt before the first deposit (RTS 12, from 31 Oct 2025). Financial vulnerability checks at £150 net deposits in a rolling 30 days (SR 3.4.4). Financial risk assessments: staged rollout decided in July 2026, Stage 1 start date not set (https://www.gamblingcommission.gov.uk/blog/post/financial-risk-assessments-update-july-2026).
- Customer interaction (GB SR 3.4.3): operators must monitor activity from account opening and act on markers of harm, including through automated processes. Para 6 says B2B and third parties must still feed every harm indicator. Para 10 says marketing and new bonus take-up stop on strong indicators. A chat conversation may itself contain markers of harm ("I need to win back my rent"), but the connector cannot read it (platform policies prohibit extraneous collection). **Open question:** whether the UKGC would expect bet365 to obtain conversation signals from the platform.
- US at-risk regimes: NJ 13:69O-1.2A (effective 2026-10-19) brings mandatory data-driven at-risk triggers and no marketing or promotions to at-risk patrons in phases 2–3. Ohio has a pending 48-hour marketing pause after a patron changes an RG tool.
- Credit-card funding bans (GB since April 2020; Australia since June 2024; others in matrix): keep deposits out of the connector entirely.
- In-play: Australia bans online in-play betting (see matrix), and Germany restricts in-play markets.

### 2.10 Advertising and inducement rules that limit what the assistant may proactively say

- The assistant's words are generated by the AI platform, but when they repeat bet365 tool output about offers, they are very likely to be treated as **bet365's marketing communication**. Examples: the UK CAP Code (remit covers marketing communications by or on behalf of the operator), Ontario Registrar's Standards on advertising and inducements, Italy's Dignity Decree ban on gambling advertising, Spain RD 958/2020, Brazil's bonus ban, and US state rules on "free" or "risk-free" wording. See the matrix for each.
- Design consequence: promotions must be **pull-only**, shown only when the user explicitly asks, with full significant terms. Never inject them into other answers, never via tool descriptions, never to self-excluded or at-risk users or users without marketing consent, and nothing at all where the matrix says no.
- Bet suggestions: NY draft §5404.1 (2.1) would ban operator AI that offers "suggested wagers or wager amounts". Illinois 11 Ill. Adm. Code 1900.1180(b) already bars licensee staff from advising or encouraging "an individual patron to place a specific wager". Tool descriptions and outputs should not invite the model to recommend bets or stakes. The model may still do so on its own, which is an open risk.

### 2.11 Data protection and the AI platform as recipient

- Personal data (balance, bet history, location) flows to a third-party AI provider, which is a separate controller under the platform's terms. Under GDPR/UK GDPR this needs a lawful basis, transparency, and a transfer mechanism to the US. Minimise what tool outputs return: no DOB, address, payment details or SSN. Gambling data can reveal sensitive inferences, such as addiction. Uncertainty: medium; get a privacy review.
- EU AI Act: Art. 50 (transparency that a person is interacting with an AI system) applies from 2 Aug 2026 under Regulation (EU) 2024/1689 Art. 113. The AI platforms are the providers here, but bet365's own disclosures should not contradict it. Art. 5(1)(b) bans AI that exploits vulnerabilities due to age, disability or social or economic situation. https://eur-lex.europa.eu/eli/reg/2024/1689/oj . Uncertainty: I could not verify whether the 2025-26 "Digital Omnibus" amendments changed these dates.

## 3. AI platform policies on gambling (quoted exactly, accessed 2026-11-20)

### 3.1 OpenAI (ChatGPT)

**Usage Policies, "Effective: November 20, 2026"** (a new version that took effect today; changelog entry 2026-10-21). https://openai.com/policies/usage-policies/

> "Protect people. Everyone has a right to safety and security. So you cannot use our services for: … real money gambling"

> "automation of high-stakes actions in sensitive areas without human review. This includes actions, decisions, transactions, submissions, and other steps that materially affect a person's rights, safety, access to essential services, or other consequential interests in areas such as: … financial activities and credit"

> "OpenAI-approved use. Some otherwise prohibited uses of our services are beneficial to society provided there are appropriate safeguards. To support those uses, OpenAI may grant specific partners case-by-case exceptions to certain restrictions in these Usage Policies. We review factors such as the partner, proposed use, applicable safeguards, and the partner's compliance commitments. These uses may require written terms and apply only to the approved partner, use, and conditions."

**Plugin guidelines (ChatGPT Directory)**, https://developers.openai.com/plugins/plugin-guidelines. The old URL /apps-sdk/app-submission-guidelines now redirects here.

> "5.2. Prohibited goods and services — In addition, plugins may not be used to sell, promote, facilitate, or meaningfully enable the following goods or services: … Gambling — Real-money gambling services, casino credits, sportsbook wagers, crypto-casino tokens"

> (same list, under "Prohibited fraudulent, deceptive, or high-risk services") "Execution of money transfers, crypto transfers, or investment trades"

> "3.2. Appropriateness — Plugins must be suitable for general audiences, including users aged 13–17. Plugins may not explicitly target children under 13. Support for mature (18+) experiences will arrive once appropriate age verification and controls are in place."

> "Annotations inform client safeguards; they do not grant permission or replace authentication, authorization and scope checks, input validation, or human confirmation for irreversible operations."

**App Developer Terms, "Updated: September 28, 2026"**, https://openai.com/policies/developer-apps-terms/. These cover "custom apps, connectors, plugins, and actions", including "custom connectors created in ChatGPT developer mode".

> "1.6 Restrictions. Your API, App, and App Responses must not: … (h) initiate, execute, or otherwise facilitate money transfers, cryptocurrency transfers, or other financial or investment transactions through the Services."

**Reading:** in ChatGPT, placing, building or cashing out sportsbook wagers is prohibited by the Usage Policies ("real money gambling"), the directory guidelines ("sportsbook wagers"), and probably App Developer Terms 1.6(h) ("other financial ... transactions"). The 13+ audience rule also makes even an odds-only or promotions listing doubtful, since the guidelines bar plugins that "promote" real-money gambling. The only route is a written **OpenAI-approved use** exception, and the policy gives no sign one is available for gambling. **Grade for ChatGPT: placing = no (absent a written exception); account viewing = unclear; odds = unclear to no; promotions = no.**

### 3.2 Anthropic (Claude)

**Usage Policy, "Effective Nov 12, 2026"**, https://www.anthropic.com/legal/aup. A text search found **no mention of gambling, betting or wagering**. Relevant passages:

> "Its prohibitions and requirements do not categorically prohibit use by any particular industry or line of business, provided the use of our products and services complies with this Usage Policy."

> (Universal Usage Standards) "Engage in deceptive or abusive practices that exploit individuals, including based on age, disability, or a specific social or economic situation, such as pyramid schemes, predatory lending, or abusive debt collection" … "Engage in actions or behaviors that circumvent the guardrails or terms of other platforms or services"

> "Finance — a personalized recommendation to buy, sell, hold, or allocate among specific investment products, such as securities, funds, digital assets, or annuities; advising an individual on their own taxes …" (the "High-risk Areas" list does not include gambling or wagering)

> Exclusion from the high-risk requirements: "Carrying out a decision a person has already made, or applying a fixed rule, formula, or algorithm where the model exercises no judgment about the individual."

> "All consumer-facing chatbots or AI agents that communicate directly with external users must disclose to users that they are interacting with AI rather than a human." … "Agentic use cases must comply with the Usage Policy. Users are responsible for ensuring that agents they build or deploy, including actions those agents take through tools, browsers, or connected systems, comply with this Usage Policy." … "Software listed in our Directories must comply with our Software Directory Policy."

**Anthropic Software Directory Policy** (support article, "Updated over 3 weeks ago" as of 2026-11-20), https://support.claude.com/en/articles/13145358-anthropic-software-directory-policy

> "4. Unsupported Use Cases — Unless otherwise expressly permitted by us in writing, we do not allow Software with certain capabilities into our Directories. … A. Software that transfers money or other financial assets, or executes financial transactions autonomously on behalf of users, without human-in-the-loop safeguards. … C. Software that serves advertisements, sponsored content, paid product placements, or exists primarily as an advertising or promotional vehicle."

> "1.A Software must not violate or facilitate violation of our Usage Policy … and with our policy on the countries and regions Anthropic currently supports." … "5.D Remote MCP servers that connect to a remote service and require authentication must use secure OAuth 2.0 with certificates from recognized authorities. E. MCP servers must provide all applicable annotations for their tools, in particular readOnlyHint, destructiveHint, and title."

**Anthropic Consumer Terms** (effective Oct 8, 2025): "You must be at least 18 years old". https://www.anthropic.com/legal/consumer-terms

**Reading:** no gambling-specific ban. A licensed operator's connector is not prohibited per se. Directory listing of a wager-placing tool fits §4.A only **with** human-in-the-loop confirmation on every transaction, and §4 still says "unless otherwise expressly permitted by us in writing" applies to the category, so **get Anthropic's written sign-off before submission**. Promotions must not make the connector a "promotional vehicle" (§4.C). **Grade for Claude: placing = likely, with per-bet human confirmation and Anthropic's written approval for directory listing; account and odds = likely; promotions = likely if pull-only.**

### 3.3 xAI (Grok)

The x.ai legal pages are now branded **"SpaceXSI"**. **Acceptable Use Policy, "Effective: August 14, 2026"**, https://x.ai/legal/acceptable-use-policy. A text search found **no mention of gambling, betting or wagering**. Relevant passages:

> "Not complying with laws or regulations, including by: Taking unauthorized actions on behalf of others; Operating in a regulated industry without complying with those regulations, for example, by using the Services to unlawfully buy or sell securities or to provide or receive advice about securities, commodities, derivatives, or other financial products or services …"

> "Making high-stakes automated decisions that affect a person's safety, legal or material rights, or well-being (such as making financial credit, educational, employment, housing, insurance, legal, medical, or other important decisions about or for them)"

**Terms of Service – Consumer:** "Minimum Age. You must be at least 13 years old or the minimum age required in your country to use the Service". https://x.ai/legal/terms-of-service

**Connectors:** Grok supports built-in OAuth connectors and "Custom MCP connectors" that the user adds by URL ("Your MCP server must be reachable over the public internet"). https://docs.x.ai/grok/connectors (accessed 2026-11-20). I found **no published directory or review policy** for third-party connectors, so the only route is a user-added custom connector, or a partnership with xAI for the catalog. **Grade for Grok: placing = likely as a custom connector, provided the user authorises every bet and the bet is lawful where placed; directory or catalog listing = unclear (no policy published). The 13+ audience raises the same age concern as ChatGPT for unauthenticated odds.**

### 3.4 Summary

| Platform | Gambling named? | Transactions | Directory/listing | Minimum user age |
|---|---|---|---|---|
| OpenAI | Yes: "real money gambling" is prohibited; directory bars "sportsbook wagers" | Usage Policies need human review for high-stakes actions; App Developer Terms 1.6(h) bar facilitating "financial ... transactions" | Prohibited unless OpenAI grants a written exception | 13 (parental permission under 18) |
| Anthropic | No | Directory excludes autonomous financial transactions "without human-in-the-loop safeguards" | Possible with HITL; get written permission | 18 |
| xAI | No | "Taking unauthorized actions on behalf of others" banned | No public directory policy; custom MCP allowed | 13 |

## 4. Design checklist for the engineers

These are controls, not legal conclusions. The "why" column points to the rule above or in the matrix. **Must** marks a control without which some regulator or platform rule is breached on its face. **Should** marks a strong recommendation.

### A. Ownership and channel approval
- [ ] **Must**: bet365 (the licensed entity for each market) operates the MCP server, and it runs inside the regulated platform perimeter. It is not a third-party "unofficial connector". Why: platform rules (OpenAI plugin guidelines 3.5(b)), bet365 T&Cs, and NJ 13:69O-1.2(w) on vendors.
- [ ] **Must**: treat the connector as a new client and channel. Put it through each regulator's change-control and independent lab testing before go-live (US states: GLI-33/GLI-19 certification and state approval; UKGC: RTS compliance; Ontario: AGCO/iGO; Australia: NT licence conditions). Why: NJ 13:69O-1.4(e) single client terminal "unless otherwise approved by the Division".
- [ ] **Must**: amend the bet365 T&Cs in every market to permit the official connector expressly, carving it out of the 16.2(y)/(z) AI-software ban and the third-party-access bans, and describe it as permitted software. Why: UKGC RTS 16B; section 2.2.
- [ ] **Must**: make the filings and contract terms each jurisdiction needs:
  - GB: a contract term with each AI platform, as a provider of a "user interface", requiring RTS compliance and prompt termination (LCCP SR 1.1.3);
  - Netherlands: report the connector's brand and app name to the KSA before offering (licence condition 4);
  - North Carolina: describe the AI use in internal controls (24 NCAC 06A .0408);
  - Tennessee: check whether vendor registration applies (1350-03-.10);
  - West Virginia: pre-approve any promotional text (179 CSR 9 §21.1);
  - Germany: put the panic button inside the connector;
  - Ontario: get an AGCO/iGO view on Standard 3.12 before anything ships.
- [ ] **Must**: route every action through the existing bet365 platform services (pricing, risk, KYC, RG, limits, geolocation, settlement). The connector holds no business logic that could diverge from the app.

### B. Per-jurisdiction capability gate (default deny)
- [ ] **Must**: work out the governing jurisdiction from the **licensed entity that holds the account**, which the OAuth token carries, together with a **fresh device geolocation** for US states and Ontario. Never use the AI platform's IP or locale.
- [ ] **Must**: load capabilities from `jurisdictions.json` (or its production successor). Each tool is enabled per (jurisdiction × capability), and `tools/list` should only advertise tools the account may use. Unknown jurisdiction means read-only public odds at most, or nothing.
- [ ] **Must**: Australia has no in-play placement and no in-play cash out through the connector (IGA 2001 online in-play ban, see matrix). Germany allows only the in-play market types the GlüStV permits. Markets with a promotions ban show no promotions tool.
- [ ] **Must**: in jurisdictions where bet365 is not licensed, or online sports betting is illegal, account and wager tools are off. Any odds output there is information only: no bet slip, no deep link to a bet, no promotions. The conservative choice is to show nothing (see the Wire Act note in 1.5).
- [ ] **Should**: a kill switch per jurisdiction and per capability, flippable without a deploy.

### C. Authentication and session
- [ ] **Must**: OAuth 2.1 authorization code flow with PKCE, bet365 as the authorization server, and bet365's existing login with MFA or passkey. The AI platform never sees credentials or OTPs (OpenAI plugin guidelines 4.2(b); Anthropic directory 5.D).
- [ ] **Must**: granular scopes, e.g. `odds:read`, `account:read`, `betslip:write`, `wager:place`, `cashout:execute`, `promotions:read`, `promotions:optin`. Wager and cash-out scopes need step-up re-authentication and a short lifetime. GLI-33 v2.0 draft requires re-authentication after inactivity.
- [ ] **Must**: send a login or access notification to the user's registered email or phone when the connector session starts (NJ 13:69O-1.4(a)(4)). Show the connected AI platform under "connected apps" with one-tap revoke.
- [ ] **Must**: revoke tokens immediately on self-exclusion, cool-off, account closure, suspected compromise, or a change of licensed entity.
- [ ] **Should**: bind the token to one paired bet365 device, so the connector session counts as the same "client terminal" as the located device.

### D. Geolocation per wager (US states, Ontario, and anywhere else that geofences)
- [ ] **Must**: before **every** wager or cash out, require a passing geolocation check **from the user's own device**, made by bet365's licensed geolocation SDK. Follow the state's recheck rules (GLI-33 v2.0 draft: first paid wager per device, 20-minute recheck, IP change). Reject on failure and say why.
- [ ] **Must**: treat the MCP request path as a relay. Its IP is never a location source.
- [ ] **Should (recommended pattern)**: "build in chat, confirm on device". The assistant creates the slip, and the bet365 app shows it with a confirm button, geolocates and places it. This meets geolocation, the single terminal, per-wager consent and the platform HITL rules in one step.

### E. Explicit confirmation of every bet and cash out
- [ ] **Must**: two-phase commit. `build_bet_slip` returns a quote: selections, market, odds, stake, potential return, bonus-bet use, rules link, RG message and helpline. `place_bet` requires a **confirmation token** that only the user's out-of-band action can produce (bet365 app tap, or MCP elicitation or the client's confirmation dialog where the platform supports it). The token is bound to a hash of the slip, single-use, and short-lived (seconds for in-play).
- [ ] **Must**: never accept "the user said yes" in model-generated text as confirmation (prompt-injection risk).
- [ ] **Must**: any change in price, line or availability means a re-quote and re-confirmation. Use the user's own bet365 "accept odds changes" setting, and never default it to "accept any" in the connector.
- [ ] **Must**: no standing instructions, no autonomous or conditional betting, no "keep betting until …", no auto cash out by the AI. Condition-based wagers only where the regulator allows them and the user sets them up in the bet365 app.
- [ ] **Must**: annotate `place_bet`, `cash_out` and `opt_in_promotion` with `destructiveHint: true`, and read tools with `readOnlyHint: true` (Anthropic directory 5.E; OpenAI guidelines).
- [ ] **Should**: rate-limit wagers per account through the connector, with the same in-play bet delay as every other channel.

### F. Responsible gambling
- [ ] **Must**: before quoting account data, building a slip or placing, run the platform's checks: self-exclusion (national and state lists such as GAMSTOP, BetStop, OASIS, RGIAJ, RUA and the state lists), cool-off or time-out, deposit, loss, wager and time limits, affordability or financial-risk flags (GB), and account restrictions. Block and show the jurisdiction's RG message when a check fails.
- [ ] **Must**: show responsible-gambling messaging and the jurisdiction's helpline (from `jurisdictions.json`) on every bet confirmation, every cash-out confirmation and every RG block.
- [ ] **Must**: deliver reality checks and session-time reminders inside the chat at the interval the user chose. The connector session counts as gambling time.
- [ ] **Must**: no deposit, withdrawal or payment tools in v1. This sidesteps the credit-card bans (GB, AU and others), SCA and AML flows.
- [ ] **Must**: limit tools may only *reduce* limits or start a time-out or self-exclusion. Increases are routed to the bet365 app with the mandatory cooling-off.
- [ ] **Should**: tool outputs carry no "hot tips", stake suggestions, loss-chasing cues or urgency language, and tool descriptions never tell the model to encourage betting.
- [ ] **Should**: in-chat links to self-exclusion, limits and time-out in one step.

### G. Promotions and bonus bets
- [ ] **Must**: pull-only. Promotions are returned only when the user explicitly asks. No promotional content in odds, account or slip outputs, and none in tool descriptions or server instructions (Anthropic directory 4.C; CAP Code; Ontario standards; Italy's ban).
- [ ] **Must**: per-jurisdiction gate. Promotions are off where the matrix says "no" (e.g. Italy, Brazil and others listed). In other markets show full significant terms, and never use "free" or "risk-free" wording where it is banned.
- [ ] **Must**: suppress promotions for self-excluded or at-risk customers, customers flagged by affordability checks, and customers without the needed marketing consent (GB product-specific consent; Spain's 30-day and verified-account rules; see matrix).
- [ ] **Must**: opting in to a promotion needs explicit confirmation, with the T&Cs and wagering requirement shown.

### H. Age and identity
- [ ] **Must**: every account or wager capability requires an OAuth-linked, KYC-verified, age-verified bet365 account. Never trust the AI platform's age signal (ChatGPT and Grok allow users from 13).
- [ ] **Should**: require sign-in even for odds, or show no odds at all, on 13+ platforms (OpenAI guidelines 3.2; CAP Code rules on under-18 appeal).

### I. Audit trail
- [ ] **Must**: write an immutable log for each tool call: account id, licensed entity and jurisdiction, AI platform and OAuth client id, tool, request parameters, quote shown (hash and content), confirmation token, channel and timestamp, geolocation check id and result, RG checks performed and their results, outcome (bet id or rejection reason), and promotions displayed. Retain it for the longest applicable regulatory period. Make it available to regulators.
- [ ] **Must**: **do not** log or store conversation text beyond the tool inputs (Anthropic directory 1.E/1.G; OpenAI guidelines 4.2). Return minimal personal data to the platform.

### J. AI platform specifics
- [ ] **Must**: ChatGPT gets read-only at most, and only if OpenAI agrees. Wagers, slips, cash out and promotions there need a written OpenAI exception (Usage Policies; plugin guidelines 5.2; App Developer Terms 1.6(h)).
- [ ] **Must**: for Claude, get Anthropic's written confirmation before submitting a wager-capable connector to the directory (Software Directory Policy §4.A). HITL confirmation is mandatory.
- [ ] **Should**: for Grok, use a custom connector only until xAI publishes a directory policy or agrees a partnership.
- [ ] **Must**: an AI disclosure in the connector's own UI and RG text ("You are using bet365 through an AI assistant; the assistant is not bet365 and may make mistakes; check every bet before you confirm"). Compare GLI-33 v2.0 draft on chatbot disclosure and EU AI Act Art. 50.

### K. Things to keep out of v1
- No deposits or withdrawals, no limit increases, no account registration through the AI, no in-play anywhere geolocation-by-device is not live, no casino or gaming products, and no outbound or proactive messages from the connector.

## 5. Biggest open legal questions (for counsel and regulators, not for engineering to decide)

1. **Is an AI-assistant connector a channel the regulator must approve?** NJ 13:69O-1.4(e) ("single client terminal ... unless otherwise approved"), the UIGEA intrastate exemption (the "method by which the bet or wager is initiated ... is expressly authorized by ... the laws of such State", 31 U.S.C. 5362(10)(B)(ii)), and GLI-33 relay detection all point to yes. No regulator has said how it would approve one.
2. **Does delegating to an AI platform count as "allowing another person to access" the account, or as a "third party" accessing it?** This affects NJ 13:69O-1.2(l)(3)(i), Kentucky ("Only the account holder shall have access"), Missouri ("on behalf of another"), **Ontario Standard 3.12 ("Third parties are not permitted to access a player's account")**, Greece art. 19.7 ("via intermediaries"), and bet365's own T&Cs. The answer is probably no when bet365 operates the connector and the patron authorises each bet, but it is untested. Ontario's wording is the most exposed.
3. **Wire Act exposure from routing.** 18 U.S.C. 1084(a) covers "the transmission in interstate or foreign commerce of bets or wagers or information assisting in the placing of bets or wagers on any sporting event or contest". The (b) safe harbour covers only transmissions from a State where the betting is legal "into a State or foreign country in which such betting is legal". A wager instruction from a user in New Jersey travels via an AI platform's servers in, for example, California, and odds may go to users in states where betting is illegal. UIGEA's "intermediate routing of electronic data shall not determine the location" (31 U.S.C. 5362(10)(E)) helps under UIGEA, but the Wire Act has no equivalent text. The confirm-on-device pattern, where the bet is transmitted from the located device to bet365's in-state servers, reduces this risk. Odds sent into non-legal states are the residual question. https://www.law.cornell.edu/uscode/text/18/1084 ; https://www.law.cornell.edu/uscode/text/31/5362 (accessed 2026-11-20). See 1.5 for case law.
4. **Who is responsible for the AI's words?** If the model embellishes a promotion ("guaranteed", "free"), recommends a bet, or misstates odds, is that bet365 marketing (CAP Code, Ontario standards, Italy's ban) or a bet365 misrepresentation? This is unresolved everywhere. Mitigate with pull-only data, structured outputs and terms.
5. **GB customer-interaction duty versus platform privacy rules.** The UKGC expects operators to act on markers of harm across channels, but AI platforms forbid connectors to collect conversation content. Would the UKGC accept "we can't see the chat"?
6. **Australia:** does an AI-initiated, device-confirmed bet count as a prohibited online in-play bet, given that only telephone in-play is lawful? It almost certainly does, so pre-match only. Also, is any AI channel an "online" interactive gambling service? Yes.
7. **AI platform acceptance:** OpenAI's policies do not allow this unless OpenAI grants an exception (it grants partners case-by-case exceptions; `docs/per-lab.md` section 16). Anthropic requires written permission for directory listing. xAI has no published rule. A commercial agreement with each platform is effectively a prerequisite.
8. **Personalisation rules for AI:** if the NY approach (ban on AI-personalised promotions and bet suggestions) spreads to bet365 states, a connector that lets a model suggest bets could fall inside "operator AI" even though the model belongs to a third party.
9. **Draft standards:** GLI-33 v2.0 and GLI-19 v4.0 are drafts as of Nov 2026. Watch for final versions and state adoption.

## Sources

Primary and secondary sources are cited inline above and in `jurisdictions.json`. All were accessed on 2026-11-20 unless another date is given.
