// Generated from docs/research/jurisdictions.json (legal research, 2026-11-20). Not legal advice:
// a starting point for bet365's legal and compliance teams, who can override any cell with
// JURISDICTION_OVERRIDES. Grades: yes / likely allow; unclear / no block (see ./index.ts). Viewing
// odds is the exception: only "no" withholds it (oddsMayBeShown in ./approvalGate.ts).
import type { Capability, Helpline } from '../canonical/schemas'

export type Grade = 'yes' | 'likely' | 'unclear' | 'no'

export interface JurisdictionRule {
  code: string
  name: string
  regulator: string
  minAge: number
  currency: string
  bet365Live: boolean | 'unclear'
  capabilities: Record<Capability, Grade>
  notes?: Partial<Record<Capability, string>>
  rules: string[]
  helpline: Helpline
  sources: string[]
}

export const JURISDICTIONS: JurisdictionRule[] = [
  {
    "code": "US-NJ",
    "name": "New Jersey",
    "regulator": "New Jersey Division of Gaming Enforcement (DGE)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Wagers only from patrons 'affirmatively located as being physically present in the State of New Jersey at the time of their wager' (N.J.A.C. 13:69N-1.2(g))",
      "Access must be 'appropriately limited to the account holder'; strong-authentication option; notification on each account access (13:69O-1.4(a))",
      "One client terminal per patron session 'unless otherwise approved by the Division' (13:69O-1.4(e)) - connector likely needs DGE approval",
      "T&Cs must prohibit letting any other person use the account and using 'automated computerized software ... such as a bot' (13:69O-1.2(l)(3)(i),(v))",
      "Persons wagering as agent/proxy are prohibited participants (13:69N-1.1); in-play allowed; no NJ college teams or college games held in NJ",
      "Ads: no misleading claims, state material conditions, show 1-800-GAMBLER (13:69C-14.2)",
      "Mandatory data-driven RG rule 13:69O-1.2A (eff. 2026-10-19): at-risk triggers; no marketing/promotions to at-risk patrons in phases 2-3",
      "Vendors may not retain patron account information without the permit holder's written consent (13:69O-1.2(w))"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69N-1-2",
      "https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-2",
      "https://www.law.cornell.edu/regulations/new-jersey/N-J-A-C-13-69O-1-4",
      "https://www.njoag.gov/about/divisions-and-offices/division-of-gaming-enforcement-home/sports-wagering/",
      "https://www.nj.gov/oag/ge/docs/ProposedRules/oct2026/OnlineResponsibleGamingAdoption10192026.pdf",
      "https://help.bet365.com/s/en-us/terms-and-conditions",
      "https://gaminglabs.com/wp-content/uploads/2026/06/EN-GLI-33-v2.0-DRAFT-2026-06-30.pdf"
    ]
  },
  {
    "code": "US-PA",
    "name": "Pennsylvania",
    "regulator": "Pennsylvania Gaming Control Board (PGCB)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Patron must be physically located in the Commonwealth; location checked at login and monitored (58 Pa. Code 1408a.3(b)(18), 1408a.4(b)(3)(ii), 809a.7)",
      "Proxy wagering banned (1401a.7(a)(3)); operator may not knowingly allow use of another's account (1401a.7(b)(9))",
      "T&Cs must ban others' use of the account and automated software (1408a.4(b)(3)(i),(v)); controls against 'software programs that make wagers according to algorithms' (1408a.3(b)(19))",
      "Only wager types in the Board-approved catalog; in-play allowed",
      "Promotion terms filed 5 days ahead, plain language, 1-800-GAMBLER (813a.3); no targeting of excluded persons (813a.2)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://gamingcontrolboard.pa.gov/online-sports-wagering-licensed-operators",
      "https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/058/chapter1408a/chap1408atoc.html",
      "https://responsibleplay.pa.gov/"
    ]
  },
  {
    "code": "US-MI",
    "name": "Michigan",
    "regulator": "Michigan Gaming Control Board (MGCB)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "bet365 launched 2026-04-17 (Little Traverse Bay Bands of Odawa Indians)",
      "Bettor must be in Michigan, location monitored (Mich. Admin. Code R 432.731); intermediate routing does not determine wager location (MCL 432.404(6))",
      "T&Cs must ban use by 'any other individual' and automated software/bots (R 432.752); one non-transferable account (R 432.751)",
      "In-play allowed; every event/wager type needs MGCB approval (R 432.745)",
      "Responsible Gaming Database self-exclusion 1 or 5 years (R 432.772)"
    ],
    "helpline": {
      "name": "1-800-270-7117",
      "phone": "1-800-270-7117",
      "text": "1-800-270-7117 (unverified)"
    },
    "sources": [
      "https://sbcamericas.com/2026/04/17/bet365-launches-in-michigan-april-17/",
      "https://www.law.cornell.edu/regulations/michigan/Mich-Admin-Code-R-432-731",
      "https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-432-404"
    ]
  },
  {
    "code": "US-WV",
    "name": "West Virginia",
    "regulator": "West Virginia Lottery Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "bet365 launched 2026-08-27",
      "Wagers only from patrons 'affirmatively located as being physically present in the State ... at the time of their wager' (179 CSR 9 s.3.8)",
      "Agents/proxies are prohibited participants (s.2.22); no letting others use the account; accounts non-transferable (s.14.2.9, s.14.3)",
      "Director must pre-approve every advertisement (s.21.1) - AI-generated promo text cannot be pre-approved, hence promotions 'unclear'"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER (Problem Gamblers Help Network of WV)"
    },
    "sources": [
      "https://www.covers.com/industry/bet365-west-virginia-launch-online-sports-betting-casino-expansion-august-2026",
      "https://www.law.cornell.edu/regulations/west-virginia/W-Va-C-S-R-SS-179-9-3",
      "https://www.law.cornell.edu/regulations/west-virginia/W-Va-C-S-R-SS-179-9-21"
    ]
  },
  {
    "code": "US-DC",
    "name": "District of Columbia",
    "regulator": "DC Office of Lottery and Gaming (OLG)",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "bet365 launched 2026-09-08 (Monumental Sports); pending Internet Gaming and Consumer Protection Act of 2026 reportedly would raise age to 21 from 2027-10-01 (unverified)",
      "Mobile wagers only from persons physically in DC (D.C. Code 36-621.02(d)); geolocation must detect remote desktop, rootkits, virtualization (30 DCMR 2120)",
      "No one else may use the account (30 DCMR 2122); operators must bar agent/proxy bettors (2126)",
      "No DC college teams, high-school or most amateur events (2127); ad rules incl. hotline and no targeting high-risk groups (2131)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER (unverified for DC)"
    },
    "sources": [
      "https://www.sportsbettingdime.com/news/industry/bet365-launches-online-sports-betting-in-washington-d-c/",
      "https://dcregs.dc.gov/Common/DCMR/RuleList.aspx?ChapterNum=30-21",
      "https://code.dccouncil.gov/us/dc/council/code/sections/36-621.02"
    ]
  },
  {
    "code": "US-OH",
    "name": "Ohio",
    "regulator": "Ohio Casino Control Commission (OCCC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Wagers only from persons 'physically located in this state' (ORC 3775.11(A)); geofence blocks/logs out-of-state attempts (OAC 3775-9-03)",
      "Patron acknowledges no other person may access the account; MFA required; operator must prevent use by others (OAC 3775-16-03(D)(3)(b),(E)(5); 3775-16-01(B)(1))",
      "College player props banned since 2024-03-01",
      "'Free'/'risk-free' only if patron risks none of own money (OAC 3775-16-09(C)); material conditions clear and conspicuous (3775-16-08)",
      "Pending OCCC draft (filed 2026-10-05): 48-hour direct-marketing pause after a patron sets/changes an RG tool"
    ],
    "helpline": {
      "name": "1-800-589-9966",
      "phone": "1-800-589-9966",
      "text": "1-800-589-9966"
    },
    "sources": [
      "https://codes.ohio.gov/ohio-revised-code/section-3775.11",
      "https://codes.ohio.gov/ohio-administrative-code/rule-3775-16-03",
      "https://codes.ohio.gov/ohio-administrative-code/rule-3775-16-09",
      "https://spectrumnews1.com/oh/columbus/news/2024/02/23/player-specific-prop-bets-on-college-sports-no-longer-allowed-in-ohio"
    ]
  },
  {
    "code": "US-IN",
    "name": "Indiana",
    "regulator": "Indiana Gaming Commission (IGC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Physical presence required (IC 4-38-5-12); geofence (68 IAC 27-11-1)",
      "IC 4-38-9-3 bars wagers from entities that are not individuals",
      "Operator must be able to 'detect unauthorized use of the patron's account' (68 IAC 27-12-3(a)(4))",
      "In-game college player props banned; no marketing to prohibited participants (68 IAC 27-13-4)"
    ],
    "helpline": {
      "name": "1-800-9-WITH-IT",
      "phone": "1-800-9-WITH-IT",
      "text": "1-800-9-WITH-IT"
    },
    "sources": [
      "https://secure.in.gov/igc/files/Bet365-AuthToConductMobile-SW-Activities.pdf",
      "https://www.law.cornell.edu/regulations/indiana/68-IAC-27-11-1",
      "https://www.covers.com/industry/indiana-college-player-prop-ban-rejected-sports-betting-regulators-ncaa-september-2026"
    ]
  },
  {
    "code": "US-IL",
    "name": "Illinois",
    "regulator": "Illinois Gaming Board (IGB)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Location check at login; operator must 'detect and prevent efforts to defeat or circumvent' it (11 Ill. Adm. Code 1900.1430)",
      "No one else may access the account; non-transferable (1900.1220)",
      "Licensee staff may not 'advise or encourage an individual patron to place a specific wager' (1900.1180(b)) - avoid bet suggestions",
      "No wagers on Illinois college teams (incl. parlay legs); per-wager tax since 2025-07-01 (bet365 adds $0.25 to bets under $10)",
      "Affiliate pay may not be tied to wager volume or outcome"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.igb.illinois.gov/sports-wagering/sports-authorized-operating-sportsbooks.html",
      "https://www.law.cornell.edu/regulations/illinois/Ill-Admin-Code-tit-11-SS-1900.1430",
      "https://www.covers.com/industry/bet365-adds-25-cent-charge-to-bets-below-10-dollars-in-illinois-sept-2-2025"
    ]
  },
  {
    "code": "US-IA",
    "name": "Iowa",
    "regulator": "Iowa Racing and Gaming Commission (IRGC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Location check for 'any wager', margin of error entirely inside Iowa (491 IAC 13.5(3)(b))",
      "MFA at least every 14 days per device (13.5(3)(e))",
      "Operators must report 'use of agents to place wagers, account sharing' (13.2(7)(d))",
      "Offer emails/ads must link to terms (13.3(3)(e)); player bets excluded in Iowa college team games"
    ],
    "helpline": {
      "name": "1-800-BETS-OFF",
      "phone": "1-800-BETS-OFF",
      "text": "1-800-BETS-OFF"
    },
    "sources": [
      "https://irgc.iowa.gov/licensing-information/sports-wagering",
      "https://www.legis.iowa.gov/docs/iac/chapter/491.13.pdf",
      "https://irgc.iowa.gov/self-exclusion-program"
    ]
  },
  {
    "code": "US-KS",
    "name": "Kansas",
    "regulator": "Kansas Racing and Gaming Commission (KRGC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Wagering instruction 'transmission ... initiated from within the state of Kansas' (K.A.R. 112-201-13(b)) - an instruction originating on an AI platform server is a problem; confirm-on-device is the only plausible path",
      "Location check before first bet, on IP change and at least every 30 min (5 near border); detect virtualization/software hiding location (112-203-6) and proxies/VPN/Tor (112-201-8(c))",
      "'Risk free' prohibited (112-204-4(b)); report agent/proxy wagering (112-201-11)"
    ],
    "helpline": {
      "name": "1-800-522-4700",
      "phone": "1-800-522-4700",
      "text": "1-800-522-4700"
    },
    "sources": [
      "https://news.bet365.com/en-us/article/bet365-announces-official-launch-in-kansas/2025080609354100678",
      "https://krgc.kansas.gov/article-201-204-sports-wagering-regulations/"
    ]
  },
  {
    "code": "US-CO",
    "name": "Colorado",
    "regulator": "Colorado Limited Gaming Control Commission / Division of Gaming",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Bets only from persons physically in Colorado (C.R.S. 44-30-1506(8)(a)(I)); geofence confirms location 'when placing any wager' (1 CCR 207-2 Rule 7.10(1)(a)(ii))",
      "Intermediate routing does not determine wager location (Rule 7.6(1)(c))",
      "No other person may access the account (Rule 7.11(4)(h))",
      "'Risk free' banned where loss possible; material terms near headline (Rule 9.4)",
      "SB26-131 (eff. 2026-08-12): bans push notifications/texts soliciting bets or deposits; max 6 deposits/day; no credit cards - keep promotions pull-only"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.law.cornell.edu/regulations/colorado/1-CCR-207-2-7",
      "https://www.law.cornell.edu/regulations/colorado/1-CCR-207-2-9",
      "https://leg.colorado.gov/bills/sb26-131"
    ]
  },
  {
    "code": "US-AZ",
    "name": "Arizona",
    "regulator": "Arizona Department of Gaming (ADG)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Location check before every wager (A.A.C. R19-4-117)",
      "T&Cs must cover not 'allowing any other person to access or use' the account (R19-4-134(3))",
      "In-game bets on individual college actions banned (A.R.S. 5-1315(A)(2)); ADG bars collegiate props",
      "'Free' offers must disclose material terms; ADG notice before promotions (R19-4-136(D)); no college-campus ads (R19-4-110)"
    ],
    "helpline": {
      "name": "1-800-NEXT-STEP",
      "phone": "1-800-NEXT-STEP",
      "text": "1-800-NEXT-STEP (unverified)"
    },
    "sources": [
      "https://www.legalsportsreport.com/164852/bet365-arizona-sports-betting-launch/",
      "https://www.law.cornell.edu/regulations/arizona/Ariz-Admin-Code-SS-R19-4-117",
      "https://azleg.gov/ars/5/01315.htm"
    ]
  },
  {
    "code": "US-LA",
    "name": "Louisiana",
    "regulator": "Louisiana Gaming Control Board (LGCB)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "No wagers while located in a prohibited parish (LAC 42:VI-505(A)); detect remote desktop, rootkits, virtualization, proxies, VPNs (VI-505(B))",
      "Acting 'as a proxy for another player' barred (VI-505(C)); no one else may access the account (VI-507(C)(2))",
      "College player props removed from 2024-08-01; ad rules (VI-517)",
      "2026-10-15: LGCB tabled an operator's licence renewal over reported ML/AI-targeted promotions to losing bettors (operator denied)"
    ],
    "helpline": {
      "name": "1-877-770-STOP",
      "phone": "1-877-770",
      "text": "1-877-770-STOP (unverified)"
    },
    "sources": [
      "https://lgcb.dps.louisiana.gov/licensed-platforms/",
      "https://www.law.cornell.edu/regulations/louisiana/La-Admin-Code-tit-42-SS-VI-505",
      "https://www.propublica.org/article/sports-betting-impact-louisiana-ohio-congress"
    ]
  },
  {
    "code": "US-TN",
    "name": "Tennessee",
    "regulator": "Tennessee Sports Wagering Council (SWC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Player must be 'physically present ... at the time the Wager is placed' (Tenn. Comp. R. & Regs. 1350-01-.03(7)); wager-accepting servers in Tennessee (.03(5))",
      "No other person may access the account (1350-01-.08(5))",
      "Third parties whose systems interact with the sportsbook may need Vendor registration (1350-03-.10) - may reach an AI platform",
      "In-game college individual action/stat bets banned (.03(9)(b)); ads must show 21+ and REDLINE and be filed within 5 business days (1350-01-.07(12))"
    ],
    "helpline": {
      "name": "REDLINE 1-800-889-9789",
      "phone": "1-800-889-9789",
      "text": "REDLINE 1-800-889-9789"
    },
    "sources": [
      "https://www.tn.gov/swac/licensees-registrants.html",
      "https://www.law.cornell.edu/regulations/tennessee/Tenn-Comp-R-Regs-1350-01-.03"
    ]
  },
  {
    "code": "US-KY",
    "name": "Kentucky",
    "regulator": "Kentucky Horse Racing and Gaming Corporation",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Minimum age raised from 18 to 21 by HB 904 (veto overridden 2026-04-14; effective date unverified)",
      "Location check before first wager, on IP change, every 20 min (5 near border); detect virtualization (809 KAR 10:003 s.5)",
      "No wager 'on the sports wagering account of or for any other person' (809 KAR 10:002 s.7(6)); 'Only the account holder shall have access' (809 KAR 10:004 s.5(1))",
      "HB 904 bans props on KY college athletes that pay on underperformance; ads not false/misleading (809 KAR 10:007)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://apps.legislature.ky.gov/RECORD/26rs/hb904.html",
      "https://apps.legislature.ky.gov/law/kar/titles/809/010/003/",
      "https://apps.legislature.ky.gov/law/kar/titles/809/010/004/"
    ]
  },
  {
    "code": "US-VA",
    "name": "Virginia",
    "regulator": "Virginia Lottery",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Bettor must be in Virginia when placing each bet; geolocation must detect remote desktops (11VAC5-70-280)",
      "No one else may access the account (11VAC5-70-290); operators must stop proxy betting (11VAC5-80-110)",
      "Betting data may not go to third parties without the bettor's consent (11VAC5-80-100(B)) - OAuth consent must cover the AI platform",
      "All college props banned and VA college team games excluded (Va. Code 58.1-4039); material promo terms (11VAC5-80-140); 2026 HB 515 bans credit-card funding"
    ],
    "helpline": {
      "name": "1-888-532-3500",
      "phone": "1-888-532-3500",
      "text": "1-888-532-3500"
    },
    "sources": [
      "https://law.lis.virginia.gov/admincodeexpand/title11/agency5/chapter70/",
      "https://law.lis.virginia.gov/admincodefull/title11/agency5/chapter80/",
      "https://www.valottery.com/playingmatters/voluntaryexclusionprogram"
    ]
  },
  {
    "code": "US-NC",
    "name": "North Carolina",
    "regulator": "North Carolina State Lottery Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Player must be physically present (G.S. 18C-902, 18C-910(a)(2)); VPNs banned (18C-912(c))",
      "Operators must prevent wagering as agent/proxy (18C-910(a)(5)); 'Unauthorized use of bots or automated systems' is suspicious activity (24 NCAC 06A .0101(58))",
      "Internal controls must describe use of 'computerized algorithms, automated decision-making, machine learning, artificial intelligence' incl. for marketing (24 NCAC 06A .0408)",
      "No 'free' unless truly free; no 'risk-free' (06A .0503)"
    ],
    "helpline": {
      "name": "1-877-718-5543",
      "phone": "1-877-718-5543",
      "text": "1-877-718-5543"
    },
    "sources": [
      "https://ncgaming.gov/approved-licensees/",
      "https://ncgaming.gov/wp-content/uploads/2025/07/North_Carolina_State_Lottery_Commission_Rules_Manual_for_Sports_Wagering_and_Pari-Mutuel_Wagering_December_18_2024.pdf",
      "https://ncgaming.gov/responsible-gaming-2/"
    ]
  },
  {
    "code": "US-MD",
    "name": "Maryland",
    "regulator": "Maryland Lottery and Gaming Control Agency / Commission (licences via SWARC)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "Wagers must be 'initiated, received, and completed within the State' (COMAR 36.10.16.03); geolocation per bet, detect remote desktop/virtualization (36.10.18.04)",
      "No one else may use the account; MFA every 14 days (36.10.18.05)",
      "Catalog eff. 2026-11-01: no college individual props; pitch-level bets capped at $200, no parlays",
      "No 'without risk' claims (36.10.13.41); predatory marketing banned (36.10.13.43)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.mdgaming.com/bet365-launches-mobile-sports-wagering-platform-in-maryland/",
      "https://www.mdgaming.com/wp-content/uploads/2026/11/11-1-2026-final-Maryland-Approved-Catalog-of-Events-and-Wagersv2.xlsx"
    ]
  },
  {
    "code": "US-MO",
    "name": "Missouri",
    "regulator": "Missouri Gaming Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Grades: wagering/cash-out 'unclear' = possible only with per-wager geolocation from the user's own device, explicit per-bet confirmation, T&C change, and state approval of the connector as a wagering channel (no state has approved one yet)",
      "bet365 launched 2025-12-01",
      "'No person not physically located in the state of Missouri may place a wager' (11 CSR 45-20.360(1)(B)); location at least every 30 min, circumvention blocked (45-20.270)",
      "'No individual may place a wager on behalf of another' (45-20.360(1)(I))",
      "No 'risk-free'; terms next to offer (45-20.570); no third-party marketing pay based on 'the volume or outcome of wagers' (45-20.570(12)) - relevant to any AI-platform revenue share"
    ],
    "helpline": {
      "name": "1-888-BETSOFF",
      "text": "1-888-BETSOFF"
    },
    "sources": [
      "https://www.cbssports.com/betting/news/missouri-sports-betting-bet365-will-launch-in-missouri-on-december-1-2025/",
      "https://www.sos.mo.gov/CMSImages/AdRules/csr/current/11csr/11c45-20.pdf",
      "https://888betsoff.org/"
    ]
  },
  {
    "code": "US-NY",
    "name": "New York",
    "regulator": "New York State Gaming Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Draft 9 NYCRR Part 5404 would bar operator AI 'personalized promotions or suggested wagers or wager amounts' (not in force)"
    ],
    "helpline": {
      "name": "1-877-8-HOPENY",
      "text": "1-877-8-HOPENY"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://gaming.ny.gov/potential-rulemaking-responsible-gaming-9-nycrr-part-5404"
    ]
  },
  {
    "code": "US-MA",
    "name": "Massachusetts",
    "regulator": "Massachusetts Gaming Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Licensing reopened April 2026; bet365 reportedly filed letter of intent 2026-05-15, no licence yet (unverified)",
      "MGC letter of 2026-10-09 to operators on AI promotional targeting"
    ],
    "helpline": {
      "name": "1-800-327-5050",
      "phone": "1-800-327-5050",
      "text": "1-800-327-5050"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.covers.com/industry/massachusetts-bet365-license-application-process-sports-wagering-reopen-april-2026",
      "https://www.sportsbookreview.com/news/massachusetts-asks-sportsbooks-how-ai-targets-bettors-oct-15-2026/"
    ]
  },
  {
    "code": "US-CT",
    "name": "Connecticut",
    "regulator": "Department of Consumer Protection, Gaming Division",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Limited licence model"
    ],
    "helpline": {
      "name": "1-888-789-7777",
      "phone": "1-888-789-7777",
      "text": "1-888-789-7777 (unverified)"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-NH",
    "name": "New Hampshire",
    "regulator": "New Hampshire Lottery Commission",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Single-operator model"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-RI",
    "name": "Rhode Island",
    "regulator": "Rhode Island Lottery",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "State-run monopoly"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-DE",
    "name": "Delaware",
    "regulator": "Delaware State Lottery",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "State-run model"
    ],
    "helpline": {
      "name": "1-888-850-8888",
      "phone": "1-888-850-8888",
      "text": "1-888-850-8888 (unverified)"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-OR",
    "name": "Oregon",
    "regulator": "Oregon State Lottery",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "State-run model"
    ],
    "helpline": {
      "name": "1-877-695-4648",
      "phone": "1-877-695-4648",
      "text": "1-877-695-4648 (unverified)"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-ME",
    "name": "Maine",
    "regulator": "Maine Gambling Control Unit",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Tribal online model; regulator monitoring AI use"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-VT",
    "name": "Vermont",
    "regulator": "Vermont Department of Liquor and Lottery",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Limited licence model"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-WY",
    "name": "Wyoming",
    "regulator": "Wyoming Gaming Commission",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-AR",
    "name": "Arkansas",
    "regulator": "Arkansas Racing Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-NV",
    "name": "Nevada",
    "regulator": "Nevada Gaming Control Board",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-FL",
    "name": "Florida",
    "regulator": "Florida Gaming Control Commission (tribal compact)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Single tribal operator"
    ],
    "helpline": {
      "name": "1-888-ADMIT-IT",
      "text": "1-888-ADMIT-IT (unverified)"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-WI",
    "name": "Wisconsin",
    "regulator": "Tribal regulators / Wisconsin Division of Gaming",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not licensed here: no wagering, cash out or promotions; odds as information only (no bet slip/deep link)",
      "Read-only view of an account licensed in another state is not wagering (likely lawful); wagering blocked by that state's geofence",
      "Wire Act 1084(b) safe harbour covers information sent from a legal state into a legal state",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Tribal mobile betting signed 2026-04-09; launch pending"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://sportshandle.com/bet365-sportsbook/",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-MS",
    "name": "Mississippi",
    "regulator": "Mississippi Gaming Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Retail and on-premises mobile only; online bills failed in 2026"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-MT",
    "name": "Montana",
    "regulator": "Montana Lottery",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Lottery-run, on-premises only"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-NE",
    "name": "Nebraska",
    "regulator": "Nebraska Racing and Gaming Commission",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Retail only; Nov 2026 ballot outcome unverified"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-SD",
    "name": "South Dakota",
    "regulator": "South Dakota Commission on Gaming",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Retail only; Nov 2026 ballot outcome unverified"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-NM",
    "name": "New Mexico",
    "regulator": "Tribal gaming regulators",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Tribal retail only"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-ND",
    "name": "North Dakota",
    "regulator": "Tribal gaming regulators",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No legal statewide mobile/online sports betting available to bet365: no wagering, cash out or promotions",
      "Odds as information only; read-only view of an out-of-state account likely lawful",
      "minAge per general knowledge, not re-verified this session (not material: capabilities off)",
      "Tribal retail only"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084"
    ]
  },
  {
    "code": "US-WA",
    "name": "Washington",
    "regulator": "Washington State Gambling Commission",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "no",
      "view_account": "unclear",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here",
      "view_odds": "transmitting betting information online can be a felony in Washington"
    },
    "rules": [
      "Tribal on-premises sports betting only",
      "RCW 9.46.240: knowingly transmitting or receiving 'gambling information' over the internet is a class C felony; RCW 9.46.0245 presumes 'betting odds and changes in betting odds' are for professional gambling (exemptions only for newspapers/licensed broadcasters) - show no odds",
      "minAge per general knowledge, not re-verified (tribal venues vary 18/21)"
    ],
    "helpline": {
      "name": "1-800-547-6133",
      "phone": "1-800-547-6133",
      "text": "1-800-547-6133 (unverified)"
    },
    "sources": [
      "https://app.leg.wa.gov/RCW/default.aspx?cite=9.46.0245",
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal"
    ]
  },
  {
    "code": "US-AL",
    "name": "Alabama",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here",
      "2026 SB 257 died"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-AK",
    "name": "Alaska",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-CA",
    "name": "California",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here",
      "Penal Code 337a bookmaking ('receives, holds, or forwards' bets) is a risk if anything forwards bets from CA"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-GA",
    "name": "Georgia",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here",
      "2026 HB 910 stalled"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-HI",
    "name": "Hawaii",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-ID",
    "name": "Idaho",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-MN",
    "name": "Minnesota",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-OK",
    "name": "Oklahoma",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-SC",
    "name": "South Carolina",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here",
      "2026 S.444 stalled"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-TX",
    "name": "Texas",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "US-UT",
    "name": "Utah",
    "regulator": "None (sports betting not authorised)",
    "minAge": 21,
    "currency": "USD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "likely",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting not legal (no online or retail licensing as of Nov 2026): no wagering, cash out or promotions",
      "Odds 'unclear': bet365 is 'engaged in the business of betting'; Wire Act 1084(b) safe harbour only covers information into a State where such betting is legal - conservative choice is to show nothing",
      "Read-only view of an account licensed in another state likely lawful (not wagering)",
      "minAge null: no lawful sports betting age exists here",
      "Utah Constitution art. VI s.27 bans all gambling - strongest case for showing nothing"
    ],
    "helpline": {
      "name": "1-800-GAMBLER",
      "phone": "1-800-GAMBLER",
      "text": "1-800-GAMBLER"
    },
    "sources": [
      "https://www.foxsports.com/stories/betting/where-is-sports-betting-legal",
      "https://www.law.cornell.edu/uscode/text/18/1084",
      "https://www.law.cornell.edu/uscode/text/31/5362"
    ]
  },
  {
    "code": "GB",
    "name": "Great Britain",
    "regulator": "Gambling Commission",
    "minAge": 18,
    "currency": "GBP",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "likely",
      "place_in_play": "likely",
      "cash_out": "likely",
      "promotions": "likely"
    },
    "rules": [
      "bet365 GB: Hillside (UK Sports) ENC, Gambling Commission account 55148 (bet365 GB T&Cs eff. 01/10/2026)",
      "Third-party user interfaces anticipated: LCCP SR 1.1.3 requires contracts making such interfaces comply with the RTS and be promptly terminable; SR 1.1.2 licensee responsible for third parties",
      "RTS 16B: state whether third-party software is permitted and which types; deter/prevent/detect prohibited software - bet365 T&Cs currently ban AI/bots (16.2(y))",
      "Age and identity verified before gambling (LC 17.1.1; SR 3.2.11)",
      "Customer interaction across channels, act on harm markers, stop marketing/new bonuses on strong indicators (SR 3.4.3); financial vulnerability checks at GBP150 net deposits/30 days (SR 3.4.4)",
      "Credit cards banned (LC 6.1.2); GAMSTOP participation (SR 3.5.5); deposit-limit prompt (RTS 12, from 31 Oct 2025); in-play delay notice (RTS 15)",
      "Incentives: wagering requirement max 10x and no mixed-product promotions (SR 5.1.1, from 19 Jan 2026); direct marketing opt-in per product and channel (SR 5.1.11, 5.1.12 from 1 May 2025); CAP Code s.16",
      "Financial risk assessments: staged rollout decided (Jul 2026), Stage 1 start date not set"
    ],
    "helpline": {
      "name": "National Gambling Helpline 0808 8020 133",
      "phone": "0808 8020 133",
      "text": "National Gambling Helpline 0808 8020 133 (GamCare, 24/7); BeGambleAware.org"
    },
    "sources": [
      "https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/1-1-3-responsibility-for-third-parties-remote",
      "https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-16-use-of-third-party-software",
      "https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/3-4-3-remote-customer-interaction",
      "https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/6-1-2-use-of-credit-cards",
      "https://www.gamblingcommission.gov.uk/news/article/gambling-promotions-to-be-safer-and-simpler",
      "https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/condition/5-1-12-direct-marketing-preferences",
      "https://www.gamblingcommission.gov.uk/blog/post/financial-risk-assessments-update-july-2026",
      "https://www.asa.org.uk/type/non_broadcast/code_section/16.html",
      "https://help.bet365.com/s/en-gb/terms-and-conditions"
    ]
  },
  {
    "code": "GB-NIR",
    "name": "Northern Ireland",
    "regulator": "Department for Communities (no online gambling regulator)",
    "minAge": 18,
    "currency": "GBP",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "likely",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Gambling Act 2005 largely does not extend to NI (s.361); Betting, Gaming, Lotteries and Amusements (NI) Order 1985 applies; no online regime ('Phase 2' not progressed)",
      "bet365 reportedly serves NI from its UK platform (unverified); apply GB controls in practice"
    ],
    "helpline": {
      "name": "Dunlewey Gambling Helpline 08000 886 725; National Gambling Helpline 0808 8020 1",
      "phone": "08000 886 725",
      "text": "Dunlewey Gambling Helpline 08000 886 725; National Gambling Helpline 0808 8020 133"
    },
    "sources": [
      "https://www.legislation.gov.uk/ukpga/2005/19/section/361",
      "https://www.communities-ni.gov.uk/topics/betting-gaming-lotteries-and-amusements"
    ]
  },
  {
    "code": "IE",
    "name": "Ireland",
    "regulator": "Gambling Regulatory Authority of Ireland (GRAI)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "likely",
      "place_in_play": "likely",
      "cash_out": "likely",
      "promotions": "likely"
    },
    "rules": [
      "Gambling Regulation Act 2024: licensing/enforcement commenced 5 Feb 2026 (S.I. 31/2026); remote betting licences from 1 Jul 2026 (bet365 licence reported by secondary sources, register not checked)",
      "s.164 customer spending limits; s.165 ban on gambling on credit incl. credit cards",
      "Advertising watershed (s.149), social-media limits (s.146) and inducement provisions NOT yet commenced (Dail answers 13 Oct and 3 Nov 2026); promotions grade may become 'unclear' when commenced",
      "National Gambling Exclusion Register not yet operational"
    ],
    "helpline": {
      "name": "Gambling Care National Helpline 1800 936 725; HSE Drugs & Alcohol Helpline 1800 ",
      "phone": "1800 936 725",
      "text": "Gambling Care National Helpline 1800 936 725; HSE Drugs & Alcohol Helpline 1800 459 459"
    },
    "sources": [
      "https://www.matheson.com/insights/irish-gambling-regulatory-regime-implementation-update/",
      "https://www.drugsandalcohol.ie/47152/",
      "https://gamblingcare.ie/get-help/"
    ]
  },
  {
    "code": "CA-ON",
    "name": "Ontario",
    "regulator": "Alcohol and Gaming Commission of Ontario (AGCO); iGaming Ontario (iGO)",
    "minAge": 19,
    "currency": "CAD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Std 3.12: 'All players shall be authenticated prior to accessing their player account ... Third parties are not permitted to access a player's account'; MFA option required",
      "Std 3.02: games only within Ontario; operators must 'detect and dynamically monitor the location of a player' - location must come from the player's device",
      "Std 1.19: operator responsible for third parties it contracts with",
      "Std 2.15.1: odds changes need player confirmation unless player opted in to auto-accept; 4.06 pre-bet information incl. cash-out options",
      "Std 2.05: advertising of inducements/bonuses 'prohibited, except on an operator's gaming site and through direct advertising and marketing, after receiving active player consent'; 2.07 consent; 2.03 athletes only for RG"
    ],
    "helpline": {
      "name": "ConnexOntario 1-866-531-2600",
      "phone": "1-866-531-2600",
      "text": "ConnexOntario 1-866-531-2600"
    },
    "sources": [
      "https://agco.ca/en/book/export/html/245361",
      "https://igamingontario.ca/en/player/regulated-igaming-market",
      "https://www.connexontario.ca/en-ca/"
    ]
  },
  {
    "code": "CA-AB",
    "name": "Alberta",
    "regulator": "Alberta Gaming, Liquor and Cannabis (AGLC); Alberta iGaming Corporation",
    "minAge": 18,
    "currency": "CAD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "needs regulator approval of assistant betting",
      "place_in_play": "needs regulator approval of assistant betting",
      "cash_out": "needs regulator approval of assistant betting"
    },
    "rules": [
      "Regulated iGaming market launched 13 Jul 2026; bet365 (Hillside (Technology) Limited) reported live from launch (secondary sources)",
      "Inducement advertising requires player opt-in; athletes only for RG; material offer conditions on first presentation",
      "AGLC rules on third-party account access not reviewed (unverified)"
    ],
    "helpline": {
      "name": "Alberta Addiction Helpline 1-866-332-2322",
      "phone": "1-866-332-2322",
      "text": "Alberta Addiction Helpline 1-866-332-2322 (unverified)"
    },
    "sources": [
      "https://www.alberta.ca/albertas-igaming-strategy",
      "https://gowlingwlg.com/en/insights-resources/articles/2026/alberta-igaming-requires-rg-check-and-ad-controls",
      "https://www.covers.com/industry/bet365-joins-alberta-sports-betting-igaming-approval-list-may-26-2026"
    ]
  },
  {
    "code": "CA-OTHER",
    "name": "Other Canadian provinces and territories",
    "regulator": "Provincial lottery corporations (government monopolies)",
    "minAge": 19,
    "currency": "CAD",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "unclear",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "rules": [
      "No provincial licence for bet365; bet365's Canada T&Cs name Hillside (International Sports) LP, licensed in Gibraltar (RGL 076) - offshore service",
      "Criminal Code s.207 reserves lottery schemes to provinces; building a new channel into an unlicensed market is high-risk - default deny",
      "minAge varies 18/19 by province"
    ],
    "helpline": {
      "name": "Provincial problem-gambling helplines",
      "text": "Provincial problem-gambling helplines (not verified)"
    },
    "sources": [
      "https://help.bet365.com/s/en-ca/terms-and-conditions"
    ]
  },
  {
    "code": "AU",
    "name": "Australia",
    "regulator": "ACMA (federal, Interactive Gambling Act 2001); Northern Territory Racing and Wagering Commission (licence)",
    "minAge": 18,
    "currency": "AUD",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "yes",
      "view_account": "likely",
      "place_pre_match": "likely",
      "place_in_play": "no",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "cash_out": "legal position unclear",
      "place_in_play": "online in-play betting is banned (Interactive Gambling Act); phone only"
    },
    "rules": [
      "bet365 AU: Hillside (Australia New Media) Pty Limited, regulated by the NT Commission (bet365 AU T&Cs v7.10, eff. 18/11/2026)",
      "IGA 2001: online in-play betting prohibited; in-play allowed only by telephone voice call; 2017 amendments closed 'click to call' (section numbers not re-verified this session) - no in-play via connector",
      "Cash out after the event starts may be treated as an in-play bet (unverified) - allow pre-event cash out only",
      "Credit cards and digital currency banned for online wagering (Interactive Gambling Amendment (Credit and Other Measures) Act 2023, in force 11 Jun 2024)",
      "BetStop: registered persons may not bet, open accounts or receive marketing; NCPF: identity verified before betting, activity statements, deposit limits, no inducements to open accounts",
      "Interactive Gambling Amendment (Gambling Reform) Act 2026 (No. 72, 2026), mostly from 1 Jan 2027: wagering ad limits, online ads only to logged-in adults who have not opted out, Wagering Advertising Opt-out Register, Sch 4A inducements (contents unverified)"
    ],
    "helpline": {
      "name": "Gambling Help Online 1800 858 858",
      "phone": "1800 858 858",
      "text": "Gambling Help Online 1800 858 858"
    },
    "sources": [
      "https://www.legislation.gov.au/C2004A00851/latest/text",
      "https://www.legislation.gov.au/C2026A00072/asmade",
      "https://www.betstop.gov.au/",
      "https://help.bet365.com.au/s/en-au/terms-and-conditions",
      "https://www.imgl.org/publications/imgl-magazine-volume-3-no-1/future-gambling-regulation-in-australia/"
    ]
  },
  {
    "code": "NZ",
    "name": "New Zealand",
    "regulator": "Department of Internal Affairs (DIA)",
    "minAge": 18,
    "currency": "NZD",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Sports betting: TAB NZ statutory monopoly; bet365 holds no NZ licence",
      "Online Casino Gambling Act 2026 covers online casino only (regime operational 2027)",
      "Gambling Act 2003 restricts advertising overseas gambling in NZ (unverified) - show nothing"
    ],
    "helpline": {
      "name": "Gambling Helpline 0800 654 655",
      "phone": "0800 654 655",
      "text": "Gambling Helpline 0800 654 655 (unverified)"
    },
    "sources": [
      "https://www.dia.govt.nz/Online-Casino-Gambling"
    ]
  },
  {
    "code": "ES",
    "name": "Spain",
    "regulator": "Direccion General de Ordenacion del Juego (DGOJ)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "likely"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365 licensed (DGOJ register per secondary source; confirm)",
      "RD 958/2020: Supreme Court judgment 527/2024 annulled art. 13.1 (30-day/verified-account bonus rule) and 13.3; still in force: no promotions to self-excluded/risk players (13.2), transparent terms (13.4-13.6), no personalised promotions for 30 days after a deposit-limit increase (13.7)",
      "RD 958/2020 art. 3.g: content only on the operator's own site/apps is not a 'commercial communication' - an AI assistant may fall outside this exemption",
      "RD 176/2023: risk-behaviour detection (suspend if no reply within 72h), intensive and young (<=25) player protections, no promotions to risk players",
      "RD 520/2026: cross-operator deposit limits in force 25 Mar 2027",
      "Channel/technical system approval by DGOJ needed for wagering via connector"
    ],
    "helpline": {
      "name": "jugarbien.es",
      "phone": "900 200 225",
      "text": "jugarbien.es (DGOJ); FEJAR 900 200 225 (unverified)"
    },
    "sources": [
      "https://www.boe.es/buscar/act.php?id=BOE-A-2020-13495",
      "https://www.boe.es/eli/es/rd/2023/03/14/176/con",
      "https://www.boe.es/diario_boe/txt.php?id=BOE-A-2026-13762",
      "https://www.ordenacionjuego.es/operadores-juego/operadores-licencia/operadores"
    ]
  },
  {
    "code": "IT",
    "name": "Italy",
    "regulator": "Agenzia delle Dogane e dei Monopoli (ADM)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365 concession (Hillside (New Media Malta) Plc, bet365.it) per secondary source citing ADM register",
      "Decreto Dignita (DL 87/2018 art. 9): ban on all direct or indirect gambling advertising on any channel",
      "AGCOM guidelines (Delibera 132/19/CONS): player's prior consent is no defence (s.5.3); information supplied at the customer's request, strictly relevant, is not advertising (s.5.5) - odds on request OK, proactive promotions not",
      "AGCOM consultation 234/26/CONS (Oct 2026) would tighten brand-extension exclusion",
      "Concession appears tied to a registered site; channel needs ADM certification"
    ],
    "helpline": {
      "name": "Telefono Verde Nazionale gioco d'azzardo 800 558 822",
      "phone": "800 558 822",
      "text": "Telefono Verde Nazionale gioco d'azzardo 800 558 822 (unverified)"
    },
    "sources": [
      "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2018-07-12;87~art9",
      "https://www.agcom.it/sites/default/files/migration/attachment/Allegato%2026-4-2019.pdf",
      "https://www.agcom.it/provvedimenti/delibera-234-26-cons",
      "https://igaming-atlas.com/countries/italy"
    ]
  },
  {
    "code": "DE",
    "name": "Germany",
    "regulator": "Gemeinsame Gluecksspielbehoerde der Laender (GGL)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365 on GGL whitelist as Hillside (Europe) ENC, sports betting on bet365.de (whitelist updated 15.11.2026)",
      "In-play limited to final result and 'rare events' (e.g. next goal, next set); no next point/basket bets; no esports/amateur/minors' events",
      "Winnings paid only after the official end of the event - cash out 'unclear'",
      "EUR 1,000/month cross-operator deposit limit (LUGAS); OASIS self-exclusion check; one account per provider",
      "Panic button (24h block) must be visible 'wherever play is possible' - must exist inside the connector",
      "Permit is for the bet365.de domain - connector needs GGL approval"
    ],
    "helpline": {
      "name": "check-dein-spiel.de; BIOeG 0800 1 37 27 00",
      "phone": "0800 1 37 27 00",
      "text": "check-dein-spiel.de; BIOeG 0800 1 37 27 00 (unverified)"
    },
    "sources": [
      "https://www.gluecksspiel-behoerde.de/de/fuer-spielende/uebersicht-erlaubter-anbieter-whitelist",
      "https://www.gluecksspiel-behoerde.de/de/fuer-spielende/die-spielerschutzmassnahmen-des-gluestv21-im-ueberblick/konkrete-spielerschutzmassnahmen-fuer-verschiedene-gluecksspielarten",
      "https://www.gluecksspiel-behoerde.de/de/fuer-spielende/die-spielerschutzmassnahmen-des-gluestv21-im-ueberblick/sicher-online-spielen-im-internet"
    ]
  },
  {
    "code": "GR",
    "name": "Greece",
    "regulator": "Hellenic Gaming Commission (HGC)",
    "minAge": 21,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365 licensed to 21 May 2028 per secondary source (licence-holder name inconsistent)",
      "Online Gaming Regulation art. 19.7: operator must ensure player does not 'participate in Games via intermediaries' - may reach an AI assistant; needs HGC view",
      "Art. 19.1 identity before account; 19.2 one account; 24.1 limits at first session; 25.4 no third-party payment intermediation",
      "Commercial Communication Regulation s.8.5: ads may not promote bonuses; s.8.6 loyalty offers only individually with consent or on operator's own site"
    ],
    "helpline": {
      "name": "EOPAE gambling support",
      "text": "EOPAE gambling support (eopae.gr)"
    },
    "sources": [
      "https://hgc.gov.gr/wp-content/uploads/2014/06/HGC_Online_Gaming_Regulation_EN.pdf",
      "https://hgc.gov.gr/wp-content/uploads/2014/06/FEK_B_3260_2020_Commercial_Communication_EN.pdf",
      "https://igaming-atlas.com/countries/greece"
    ]
  },
  {
    "code": "DK",
    "name": "Denmark",
    "regulator": "Spillemyndigheden (Danish Gambling Authority)",
    "minAge": 18,
    "currency": "DKK",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Hillside (New Media Malta) Plc, bet365.dk licensed (register); renewal round for licences expiring 31 Dec 2026 - check bet365's",
      "ROFUS self-exclusion; mandatory deposit limits; bonus caps (unverified)"
    ],
    "helpline": {
      "name": "StopSpillet 70 22 28 25",
      "phone": "70 22 28 25",
      "text": "StopSpillet 70 22 28 25 (unverified)"
    },
    "sources": [
      "https://spillemyndigheden.dk/en-us/licensed-gambling-operators/hillside-new-media-malta-plc-bet365"
    ]
  },
  {
    "code": "SE",
    "name": "Sweden",
    "regulator": "Spelinspektionen",
    "minAge": 18,
    "currency": "SEK",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Licensed to 31 Dec 2028 per secondary source citing register",
      "Bonuses only on first occasion (Gambling Act ch. 14 s.9, unverified); wider credit ban from 1 May 2026; Spelpaus checks via API from 1 Aug 2026"
    ],
    "helpline": {
      "name": "Stodlinjen 020-81 91 00",
      "phone": "020-81 91 00",
      "text": "Stodlinjen 020-81 91 00 (unverified)"
    },
    "sources": [
      "https://igaming-atlas.com/countries/sweden"
    ]
  },
  {
    "code": "NL",
    "name": "Netherlands",
    "regulator": "Kansspelautoriteit (KSA)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Hillside (New Media Malta) PLC licensed for remote gambling incl. sports betting, decision 8 Sep 2026, valid 1 Oct 2026 - 30 Sep 2031; launch status unconfirmed",
      "Licence condition 4: all brand, domain and application names must be reported before offering - connector must be reported",
      "CRUKS self-exclusion; affordability checks; untargeted advertising banned"
    ],
    "helpline": {
      "name": "AGOG",
      "text": "AGOG (agog.nl)"
    },
    "sources": [
      "https://kansspelautoriteit.nl/hillside-plc",
      "https://igaming-atlas.com/countries/netherlands"
    ]
  },
  {
    "code": "CY",
    "name": "Cyprus",
    "regulator": "National Betting Authority",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Hillside (New Media Cyprus) Ltd, bet365.com.cy, Class B licence B001 valid to 31/12/2026 - watch renewal",
      "minAge 18 unverified"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://nba.gov.cy/epoptevomeni/mitroa/klasi-v/"
    ]
  },
  {
    "code": "FR",
    "name": "France",
    "regulator": "Autorite nationale des jeux (ANJ)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "likely",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "ANJ approved-operator list shows HILLSIDE (New Media Malta) PLC, bet365.fr (sports, horse-race betting, poker); whether live is unconfirmed",
      "French rules not researched in this pass"
    ],
    "helpline": {
      "name": "Joueurs Info Service 09 74 75 13 13",
      "phone": "09 74 75 13 13",
      "text": "Joueurs Info Service 09 74 75 13 13 (unverified)"
    },
    "sources": [
      "https://anj.fr/offre-de-jeu-et-marche/operateurs-agrees"
    ]
  },
  {
    "code": "PE",
    "name": "Peru",
    "regulator": "MINCETUR",
    "minAge": 18,
    "currency": "PEN",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Law 31557 as amended by Law 31806; bet365 licensed per secondary source citing register"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://igaming-atlas.com/countries/peru"
    ]
  },
  {
    "code": "AR-B",
    "name": "Argentina - Buenos Aires Province",
    "regulator": "Instituto Provincial de Loteria y Casinos (IPLyC)",
    "minAge": 18,
    "currency": "ARS",
    "bet365Live": true,
    "capabilities": {
      "view_odds": "likely",
      "view_account": "likely",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Licensing is provincial; IPLyC 'Operadores habilitados' lists bet365.bet.ar; gate by province (Buenos Aires City unconfirmed)",
      "minAge 18 unverified"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://loteria.gba.gob.ar/"
    ]
  },
  {
    "code": "MX",
    "name": "Mexico",
    "regulator": "SEGOB - Direccion General de Juegos y Sorteos (DGJS)",
    "minAge": 18,
    "currency": "MXN",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "no",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365.mx (permit holder Ganador Azteca) suspended since Nov 2025; court ruled for permit holder 22 Oct 2026 but site still down; permit cancelled if holder enters concurso mercantil (Reglamento art. 34(IV))",
      "If reinstated: Reglamento art. 85 requires SEGOB prior approval of the internet/phone betting mechanism"
    ],
    "helpline": {
      "name": "Linea de la Vida 800 911 2000",
      "phone": "800 911 2000",
      "text": "Linea de la Vida 800 911 2000 (unverified)"
    },
    "sources": [
      "https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LFJS.pdf",
      "https://elceo.com/negocios/bet365-betano-ganador-azteca-ganan-amparo-tribunal-colegiado-para-reanudar-actividades/"
    ]
  },
  {
    "code": "BR",
    "name": "Brazil",
    "regulator": "Secretaria de Premios e Apostas (SPA/MF)",
    "minAge": 18,
    "currency": "BRL",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "no",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "Medida Provisoria 1.394/2026 (25 Sep 2026) art. 1 bans the operation, offering, intermediation and advertising of fixed-odds betting; authorisations ended; sites offline (arts. 4-8); all advertising banned (arts. 16-21)",
      "bet365 Brazil offline since ~6 Oct 2026; MP validity extended to 4 Mar 2027; constitutional challenges pending - show nothing, not even odds"
    ],
    "helpline": {
      "name": "n/a",
      "text": "n/a (market closed)"
    },
    "sources": [
      "https://www2.camara.leg.br/legin/fed/medpro/2026/medidaprovisoria-1394-25-setembro-2026-800020-publicacaooriginal-181483-pe.html",
      "https://www.congressonacional.leg.br/materias/medidas-provisorias/-/mpv/175871"
    ]
  },
  {
    "code": "PT",
    "name": "Portugal",
    "regulator": "Servico de Regulacao e Inspecao de Jogos (SRIJ)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not among SRIJ licensed entities",
      "Unlicensed: show nothing or generic information only; no account, wagering or promotions"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://www.srij.turismodeportugal.pt/pt/jogos-e-apostas-online/entidades-licenciadas"
    ]
  },
  {
    "code": "CO",
    "name": "Colombia",
    "regulator": "Coljuegos",
    "minAge": 18,
    "currency": "COP",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "bet365 not on Coljuegos register (secondary source)",
      "Unlicensed: show nothing or generic information only; no account, wagering or promotions"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://igaming-atlas.com/countries/colombia"
    ]
  },
  {
    "code": "CL",
    "name": "Chile",
    "regulator": "Superintendencia de Casinos de Juego (SCJ)",
    "minAge": 18,
    "currency": "CLP",
    "bet365Live": false,
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "no",
      "place_pre_match": "no",
      "place_in_play": "no",
      "cash_out": "no",
      "promotions": "no"
    },
    "notes": {
      "view_account": "bet365 is not licensed here",
      "place_pre_match": "bet365 is not licensed here",
      "place_in_play": "bet365 is not licensed here",
      "cash_out": "bet365 is not licensed here",
      "promotions": "bet365 is not licensed here"
    },
    "rules": [
      "No online licensing regime; SCJ treats online platforms as illegal; Bill 14.838-03 pending",
      "Unlicensed: show nothing or generic information only; no account, wagering or promotions"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://igaming-atlas.com/countries/chile"
    ]
  },
  {
    "code": "AT",
    "name": "Austria",
    "regulator": "Federal Ministry of Finance / provinces",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365 licence basis unconfirmed; draft reform notified to EU (TRIS 2026/0415/AT)",
      "Information only until status is confirmed; default deny"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://technical-regulation-information-system.ec.europa.eu/en/notification/28402"
    ]
  },
  {
    "code": "MT",
    "name": "Malta",
    "regulator": "Malta Gaming Authority (MGA)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "MGA register shows Hillside (New Media Malta) Plc 'Suspended' and B2C licence MGA/B2C/297/2015 'Expired' (reason/date not found)",
      "Information only until status is confirmed; default deny"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://authorisation.mga.org.mt/verification.aspx?lang=EN&company=bb2d0964-a860-445c-9fcf-cf414d013c2a&details=1"
    ]
  },
  {
    "code": "BG",
    "name": "Bulgaria",
    "regulator": "National Revenue Agency (NRA)",
    "minAge": 18,
    "currency": "EUR",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "unclear"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "Register unreachable; bet365 status unverified",
      "Information only until status is confirmed; default deny"
    ],
    "helpline": {
      "name": "Not verified",
      "text": "Not verified"
    },
    "sources": [
      "https://help.bet365.com/s/bg/terms-and-conditions"
    ]
  },
  {
    "code": "XX-INTL",
    "name": "Rest of world served from bet365.com (no local licence)",
    "regulator": "Gibraltar Gambling Commissioner (Hillside (Gibraltar Sports) LP, RGL 130)",
    "minAge": 18,
    "currency": "USD",
    "bet365Live": "unclear",
    "capabilities": {
      "view_odds": "unclear",
      "view_account": "unclear",
      "place_pre_match": "unclear",
      "place_in_play": "unclear",
      "cash_out": "unclear",
      "promotions": "no"
    },
    "notes": {
      "place_pre_match": "legal position unclear",
      "place_in_play": "legal position unclear",
      "cash_out": "legal position unclear"
    },
    "rules": [
      "bet365.com international T&Cs (eff. 28/09/2026): bets 'considered to be placed and received in Gibraltar'; local legality varies by country",
      "Default deny: no connector features until a per-country legal review"
    ],
    "helpline": {
      "name": "Per country",
      "text": "Per country (not verified)"
    },
    "sources": [
      "https://help.bet365.com/s/en/terms-and-conditions"
    ]
  }
]
