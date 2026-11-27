// Proposed provider seams. They do not each correspond to one confirmed internal service. Tools call
// these, with canonical shapes in and out. Pick implementations with env vars (see ../config.ts):
//   dev-feed  configured development odds feed
//   sandbox   a development account and bet ledger, so every tool works end to end
//   internal  bet365's own services: stubs that throw NOT_WIRED, with the mapping to fill in
//
// Every `Money` in and out is `minor` integer ISO 4217 minor units of its `currency`: pence for GBP,
// cents for EUR, whole pesos for CLP (no minor unit). src/canonical/price.ts (`minorDigits`) has the
// digits for each currency an account can hold, and throws on one it doesn't know.
import type {
  ActivitySummary, Alert, AlertEvent, AlertKind, Boost, Meeting, PricePoint, Race, Transaction, OddsFormat,
  Account, AssistantAllowance, Balance, Bet, BetType, BonusBet, CashOutOffer, Event, Market, MarketType, Money, Price,
  Promotion, Quote, QuoteRequest, QuotedLeg, SaferGambling, Selection, Sport,
} from '../canonical/schemas'

/** Identity of the caller; production customer token verification is not implemented. */
export interface Caller {
  userId: string
  scopes: string[]
  clientId?: string
  /** Which assistant platform, when known: claude, chatgpt, grok... Recorded on bets for audit. */
  host?: string
}

export interface ResolvedSelection {
  selection: Selection
  market: Market
  event: Event
}

export interface OddsCapabilities {
  sports: Sport[]
  inPlayPrices: boolean
  playerProps: boolean
  alternateLines: boolean
  /** Same game parlays can't be priced by multiplying legs (they're correlated): bet365's pricer must do it. */
  sameGameParlayPricing: boolean
  /** Teasers use bet365's teaser tables, not the leg prices. */
  teaserPricing: boolean
  futures: boolean
  priceHistory: boolean
  racing: boolean
}

export interface EventQuery {
  sport?: Sport
  league?: string
  text?: string
  status?: 'pre_match' | 'in_play' | 'all'
  from?: string
  to?: string
  limit?: number
}

export interface PlayerPropsMatch {
  player: string
  team?: string
  event: Event
  markets: Market[]
}

/**
 * Prices and markets. A feed this needs that fails (times out, errors, answers with something it
 * can't read) is thrown as UPSTREAM_UNAVAILABLE, never answered with nothing: an empty list, null or
 * a selection missing from `resolveSelections` reads as "no such market" or "suspended", and the
 * server tells the customer exactly that. The approval path relies on it: a fault while the legs
 * are re-checked leaves the bet waiting, where a missing selection would refuse it.
 */
export interface OddsProvider {
  readonly name: string
  readonly capabilities: OddsCapabilities
  /** Where these prices come from, shown to customers. bet365 prices vary by region. */
  readonly priceRegion: string
  searchEvents(q: EventQuery): Promise<Event[]>
  getEvent(eventId: string): Promise<Event | null>
  getMarkets(eventId: string, q?: { types?: MarketType[]; includeAlternates?: boolean }): Promise<Market[]>
  /** Optional fast check (e.g. from cached event odds) of whether player prop markets exist for an event. */
  hasPlayerProps?(eventId: string): boolean | Promise<boolean>
  /** Current state of specific selections, for quoting and re-checking prices before placement. */
  resolveSelections(selectionIds: string[]): Promise<Map<string, ResolvedSelection>>
  findPlayerProps(q: { player: string; team?: string; eventId?: string; stat?: string }): Promise<{ matches: PlayerPropsMatch[]; didYouMean: string[] }>
  /** Optional: outright / futures markets (championship winners and the like), quotable like any selection. */
  getFutures?(q: { sport?: Sport; text?: string }): Promise<Market[]>
  /** Optional: how a selection's price has moved. */
  getPriceHistory?(selectionId: string): Promise<PricePoint[]>
  /** Optional: horse and greyhound racing. */
  listMeetings?(q: { date?: string; country?: string }): Promise<Meeting[]>
  getRace?(raceId: string): Promise<Race | null>
  /** Optional: price a same game parlay with bet365's correlation pricer. */
  priceSameGameParlay?(legs: ResolvedSelection[]): Promise<Price>
  /** Optional: apply teaser points and price from bet365's teaser table. */
  priceTeaser?(legs: ResolvedSelection[], points: number): Promise<{ legs: ResolvedSelection[]; price: Price }>
}

export interface AccountLinks {
  account: string
  deposit: string
  withdraw: string
  saferGambling: string
  openBets: string
}

export type AllowanceChange = { perBet?: Money; perDay?: Money; inPlay?: false; paused?: true }

export interface AccountProvider {
  getAccount(c: Caller): Promise<Account>
  getBalance(c: Caller): Promise<Balance>
  /**
   * Proposed customer allowance modeled by the sandbox. No bet365 setting or API is verified.
   * An owned implementation must define budget semantics and cross-assistant accounting.
   */
  getAssistantAllowance(c: Caller): Promise<AssistantAllowance>
  /** Proposed tighten-only operation; ownership and authorization need a product contract. */
  tightenAssistantAllowance(c: Caller, change: AllowanceChange): Promise<AssistantAllowance>
  /** Display preference only: how odds are shown. */
  setOddsFormat(c: Caller, format: OddsFormat): Promise<Account>
  /** The account statement: deposits, withdrawals, stakes, returns. Newest first. */
  getTransactions(c: Caller, q: { limit: number; type?: Transaction['type'] }): Promise<Transaction[]>
  /**
   * Totals over a period (activity statement), counting every line in it however many there are.
   * The development sandbox keeps only its latest 1,000 statement lines and refuses
   * (RESULT_TOO_LARGE) a period that reaches past them; bet365's statement must have no such cap.
   */
  getActivitySummary(c: Caller, period: ActivitySummary['period']): Promise<ActivitySummary>
  /**
   * Whether bet365 allows this customer to be offered an optional extra through an assistant right
   * now (see src/suggestions.ts). True only when the customer has agreed to marketing in this
   * channel and has no safer-gambling or account flag that would stop marketing to them. Return
   * false whenever that isn't known: the server shows nothing unless this says yes.
   */
  suggestionsAllowed(c: Caller): Promise<boolean>
  links(c: Caller): AccountLinks
}

export interface BettingCapabilities {
  betTypes: BetType[]
  maxLegs: number
  partialCashOut: boolean
  /** The smallest stake per bet, in minor units of the slip's currency. */
  minStakeMinor: number
}

export interface BetHistoryQuery {
  status: 'open' | 'settled' | 'all'
  /** Most bets to return, newest first. */
  limit: number
  /**
   * For the next page: the last bet of the previous one. Return only bets that come after it in
   * newest-first order. Bets can share a placedAt (several singles from one slip), so order ties by
   * betId and never page on the time alone.
   */
  after?: { placedAt: string; betId: string }
  /** Only bets placed at or after / before these instants. */
  from?: string
  to?: string
  /** Only bets settled at or after this instant, whenever they were placed. */
  settledFrom?: string
  /** Only bets with a leg in this sport. */
  sport?: Sport
  /** Only settled bets that ended this way. */
  result?: 'won' | 'lost' | 'void' | 'cashed_out'
}

/**
 * A bet the customer approved. The server checked the account, its limits and the assistant
 * allowance at approval, but a time-out, self-exclusion, limit or allowance change can take effect
 * between that check and the commit. So check again as the stake commits, in the same transaction
 * that serialises those changes, and place nothing if any fails: ACCOUNT_RESTRICTED or
 * VERIFICATION_REQUIRED for an account that is not active; SELF_EXCLUDED; TIMED_OUT; LIMIT_REACHED
 * when the cash staked would go over a limit the customer set (a bonus bet stakes no cash); and,
 * where the provider holds the assistant allowance, ASSISTANT_STAKE_CAP.
 */
export interface PlaceBetInput {
  /**
   * The quote the customer approved. Place the bet at its potential return or better, or refuse
   * (PRICE_CHANGED): never record a lower return than was approved, including when bet365's slip
   * service priced the slip apart from its legs (BettingProvider.priceSlip).
   */
  quote: Quote
  /**
   * Legs with prices re-checked just now; a provider places at these or rejects. Check them again
   * as the bet commits: SELECTION_SUSPENDED if a selection or market isn't open or the event is
   * over; QUOTE_EXPIRED if the event is no longer in the state the leg was priced in, or a pre-match
   * leg's start time has passed by the clock; PRICE_CHANGED if a leg's line differs (or has gone) or
   * its price is shorter. A longer price is placed at the price given. (A teaser's lines and price
   * are bet365's teaser table's, so only its events and markets are checked against the live ones.)
   */
  legs: QuotedLeg[]
  idempotencyKey: string
  channel: string
}

export interface BettingProvider {
  readonly name: string
  readonly capabilities: BettingCapabilities
  /**
   * Optional: price the slip with bet365's own bet slip service. When present it is authoritative
   * (stake limits, boosts, same game parlay prices). When absent the server prices singles,
   * parlays, round robins and system bets from leg prices.
   */
  priceSlip?(c: Caller, req: QuoteRequest, legs: ResolvedSelection[]): Promise<Partial<Pick<Quote, 'combinedPrice' | 'potentialReturn' | 'betCount' | 'warnings'>>>
  /** Max stake bet365 would accept for this slip, if it limits per customer or selection. */
  maxStake?(c: Caller, legs: ResolvedSelection[], betType: BetType): Promise<Money | null>
  /**
   * Proposed customer approval handoff. No bet365 app or web approval contract is verified.
   * The development confirmation page serves synthetic accounts only.
   */
  requestApproval?(c: Caller, quote: Quote): Promise<{ approvalId: string; expiresAt: string }>
  /**
   * Idempotency is part of the contract for placeBet, cashOut and editBet: a second call with the
   * same key must return what the first one did and must not act again. The server relies on it
   * whenever an answer is lost: it repeats the same call rather than guess what happened.
   *
   * The key's record and the outcome it names are written in one transaction in bet365's ledger,
   * with the checks at the commit (PlaceBetInput): the record says exactly what happened (placed,
   * with the stake debited; cashed out, with the amount paid; or refused, with nothing moved), money
   * never moves without that record, and the record never names an outcome that didn't happen.
   * The server's locks (src/store `withLock`) only put its own checks in order; they make nothing
   * atomic at bet365 and don't see bet365's other channels.
   *
   * Keep each key's result, for these calls and for findByIdempotencyKey, for at least 24 hours:
   * as long as the server keeps an approval it may have to recover (its quote, cash-out and edit
   * records last a day). The development sandbox keeps them 30 days. An Auto Cash Out change takes
   * no key: it is recovered by reading the bet (setAutoCashOut). bet365's own records (My Bets, the
   * statement), not this server's store, are the lasting account of an outcome the server never
   * heard: its records lapse after a day.
   */
  placeBet(c: Caller, input: PlaceBetInput): Promise<Bet>
  /** The bet that placeBet or editBet created with this idempotency key, to recover from timeouts. */
  findByIdempotencyKey(c: Caller, key: string): Promise<Bet | null>
  getBet(c: Caller, betId: string): Promise<Bet | null>
  /**
   * Open or settled bets, newest first. For settled bets, fill each leg's sport, league, market
   * type and line (and closing price where kept): get_betting_review groups by them. Every bet the
   * customer has is reachable by paging, however many. (The development sandbox lists only its
   * latest 500 bets, besides its synthetic season: a cap bet365's service must not have.)
   */
  listBets(c: Caller, q: BetHistoryQuery): Promise<Bet[]>
  /**
   * A bet's `cashOut.available` (on its receipt and wherever it is read) says whether this can
   * offer a cash out, a suspension aside: a bet that can never be cashed out says false.
   */
  getCashOutOffer(c: Caller, betId: string): Promise<CashOutOffer>
  cashOut(c: Caller, input: { betId: string; offerId: string; amount?: Money; idempotencyKey: string }): Promise<Bet>
  /**
   * Proposed Auto Cash Out contract; service ownership and current support need confirmation. A
   * provider with this method reports the rule a bet has now in `Bet.autoCashOutAt` (absent: no
   * rule) wherever the bet is read, `getBet` included: a change whose answer was lost is found out
   * by reading the bet, never by sending it again, which could undo a change the customer has made
   * since (src/betting/confirm.ts, `autoCashOutNow`).
   */
  setAutoCashOut?(c: Caller, betId: string, target: Money | null): Promise<Bet>
  /**
   * Optional: bet365's own Edit Bet (remove legs from an open bet), as one operation: the bet is
   * closed at its current value and that value is staked on the remaining legs at today's prices,
   * or nothing happens. The value and the prices are the ones at that moment, so check them there,
   * against every bound given, and refuse rather than restake on worse terms than the customer
   * approved (the server then asks them again):
   *  - PRICE_CHANGED if the value is below `minValue`; if a kept leg's price is shorter than in
   *    `keptLegs`, or its line differs (a line that has gone counts as moved); or if the edited bet
   *    would return less than `minReturn`.
   *  - STAKE_TOO_HIGH if the value is above `maxValue`.
   *  - As for PlaceBetInput.legs, a kept leg whose event is no longer in the phase approved
   *    (`keptLegs[].inPlay`): SELECTION_SUSPENDED if the event is over; QUOTE_EXPIRED if a leg
   *    approved pre-match has started, by the feed or by its start time on the clock.
   *  - The account, safer-gambling and allowance checks of PlaceBetInput, at the commit, on the
   *    value staked again (it is not new money for the day's allowance).
   * Without this method edit_bet is unavailable: the server never cashes out and re-stakes in two
   * steps itself.
   */
  editBet?(c: Caller, input: {
    betId: string
    removeSelectionIds: string[]
    /** The legs the customer approved keeping, at the prices and lines they were shown, in play or not. Each is restaked at that price or better, in that phase. */
    keptLegs: Pick<QuotedLeg, 'selectionId' | 'price' | 'line' | 'inPlay'>[]
    /** The bet's value the customer approved: the least the edit may carry over. */
    minValue: Money
    /** The return the customer was shown: the least the edited bet may return. */
    minReturn: Money
    /** The most the edit may stake: the assistant's per-slip ceilings, lowered to what is left of the customer's own wager limits. */
    maxValue: Money
    idempotencyKey: string
  }): Promise<Bet>
}

export interface PromotionsProvider {
  /** Caller may be null: logged-out customers see only promotions allowed to be shown to them. */
  listPromotions(c: Caller | null, q: { eventId?: string; sport?: Sport }): Promise<Promotion[]>
  listBonusBets(c: Caller): Promise<BonusBet[]>
  optIn(c: Caller, promotionId: string): Promise<Promotion>
  /** Boosted prices on specific selections (Bet Boost). */
  listBoosts?(c: Caller | null, q: { sport?: Sport; eventId?: string }): Promise<Boost[]>
  /**
   * Apply a boost to a priced slip: the boosted price and extra return, or throw
   * PROMOTION_NOT_ELIGIBLE. Only a boost on offer to this customer (as listBoosts or listPromotions
   * gives it), on the selection offered, within its terms: a pre-match boost refuses an in-play
   * leg, and none applies after it expires.
   */
  applyBoost?(c: Caller, boostId: string, quote: Quote): Promise<NonNullable<Quote['boost']>>
}

export type Restriction =
  | { kind: 'limit'; type: 'deposit' | 'loss' | 'wager'; period: 'day' | 'week' | 'month'; amount: Money }
  | { kind: 'time_out'; days: number }
  | { kind: 'reality_check'; minutes: number }

export interface SaferGamblingProvider {
  getStatus(c: Caller): Promise<SaferGambling>
  /**
   * Throw SELF_EXCLUDED, TIMED_OUT or LIMIT_REACHED if this stake can't be bet now: LIMIT_REACHED
   * when it is over what is left of a wager limit (every stake in its period, through any channel),
   * or of a loss limit (net losses over its period: the stake could be lost). getStatus gives each such limit's `used` and `remaining`.
   */
  assertCanBet(c: Caller, stake: Money): Promise<void>
  /**
   * Tighten only: lower a limit or start a time-out. Raising limits stays in bet365's own app.
   * Every limit this confirms is enforced (assertCanBet and at commit, PlaceBetInput).
   */
  restrict(c: Caller, r: Restriction): Promise<SaferGambling>
}

export interface VerifiedLocation {
  /** Always set when `verified` is true: a verified location names its jurisdiction. */
  jurisdiction: string | null
  verified: boolean
  checkedAt?: string
  expiresAt?: string
  method?: string
}

export interface LocationProvider {
  /**
   * The customer's certified location. The MCP server can't see it (requests come from the AI
   * platform's servers), so in production this reads the result of bet365's geolocation check,
   * which runs on the customer's device during confirmation.
   */
  getVerifiedLocation(c: Caller): Promise<VerifiedLocation>
}

/** A new alert, already checked by the server (src/tools/alerts.ts): the target exists and the condition can still happen. */
export interface NewAlert {
  kind: AlertKind
  /** What the customer asked for, in words, written by the server (never by the model). */
  description: string
  betId?: string
  selectionId?: string
  eventId?: string
  price?: Price
  amount?: Money
  minutesBefore?: number
  /**
   * When it stops waiting, set by the server: a price or event alert's event start, however far
   * off; for an alert on a bet, a backstop a year on (the alert ends anyway once the bet settles).
   * The customer is told this date, so never let an alert lapse before it.
   */
  expiresAt: string
}

/**
 * Alerts the customer asks for ("tell me when this bet settles"). bet365's own service watches for
 * the condition and tells the customer through bet365's own channel, normally a notification from
 * the bet365 app. This server only sets, lists, and removes them: without the Events extension
 * below, an MCP server only answers requests, so an assistant finds out what has triggered by
 * asking, with `list_alerts` (`getAlertLog`).
 *
 * The MCP Events extension (`io.modelcontextprotocol/events`, SEP-3415 Final, extension Beta as of
 * November 2026) defines `events/list`, `events/poll`, `events/stream`, `events/subscribe`, and
 * `events/unsubscribe` (https://modelcontextprotocol.io/extensions/events/overview,
 * https://github.com/modelcontextprotocol/ext-events/blob/17c0c64a5edb89dc5081d00ed50c4f836bbb67ff/specification/beta/events/events.mdx#L8-L17).
 * It is not in `@modelcontextprotocol/server` 2.4, and of Claude, ChatGPT, and Grok only ChatGPT
 * documents support (webhook delivery only; see docs/research/mcp-protocol.md, D1-D3). If added
 * later, each `AlertKind` maps to an event type, `events/poll` reads `getAlertLog`, and
 * `events/subscribe` hooks bet365's notifications service to the host's webhook while keeping the
 * bet365 app push for when no assistant is open.
 *
 * What the implementation owes the customer:
 *  - An alert triggers once, and what is sent states what happened: no link to a bet slip, no
 *    suggestion to bet.
 *  - Self-exclusion or closing the account deletes that customer's alerts. A time-out holds them
 *    (nothing is sent) until it ends. Nothing may start arriving again after an exclusion.
 *  - While prices are withheld from the customer (src/prices.ts `priceAccess`: the jurisdiction
 *    matrix grades viewing odds "no" where they are, or what applies to them can't be checked), a
 *    `price` alert is held: it is not evaluated, nothing is sent, and no message about it carries
 *    a price. It is checked as usual once prices may be shown again.
 *  - `price` and `event_start` are messages about something to bet on, so they follow the
 *    customer's contact preferences like any other marketing: when a customer withdraws that
 *    consent, alerts of those kinds stop being sent. `bet_settled` and `cash_out_value` are about
 *    bets the customer already has.
 *  - The server checks for a duplicate and for the cap before it calls createAlert, under a lock,
 *    but only bet365's service can make those two rules hold across every channel.
 */
export interface AlertsProvider {
  /** The most alerts one customer may have waiting. */
  readonly maxActive: number
  /** How a triggered alert reaches the customer, in words the assistant can pass on. */
  readonly delivery: string
  /** The kinds this customer may set right now. Empty when none, and when that isn't known. */
  kindsFor(c: Caller): Promise<AlertKind[]>
  createAlert(c: Caller, input: NewAlert): Promise<Alert>
  /** Every alert the customer has, newest first, with its current status. */
  listAlerts(c: Caller): Promise<Alert[]>
  deleteAlert(c: Caller, alertId: string): Promise<void>
  /** Alerts that triggered at or after `since`, newest first. */
  getAlertLog(c: Caller, q: { since: string; limit: number }): Promise<AlertEvent[]>
}

export interface Providers {
  odds: OddsProvider
  account: AccountProvider
  betting: BettingProvider
  promotions: PromotionsProvider
  saferGambling: SaferGamblingProvider
  location: LocationProvider
  alerts: AlertsProvider
}
