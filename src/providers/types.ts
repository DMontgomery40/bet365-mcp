// The seams bet365 wires. Each interface is one internal service; the MCP tools only ever call
// these, with canonical shapes in and out. Pick implementations with env vars (see ../config.ts):
//   dev-feed  live bet365 prices for development (odds only)
//   sandbox   a development account and bet ledger, so every tool works end to end
//   internal  bet365's own services: stubs that throw NOT_WIRED, with the mapping to fill in
import type {
  ActivitySummary, Boost, Meeting, PricePoint, Race, Transaction, OddsFormat,
  Account, AssistantAllowance, Balance, Bet, BetType, BonusBet, CashOutOffer, Event, Market, MarketType, Money, Price,
  Promotion, Quote, QuoteRequest, QuotedLeg, SaferGambling, Selection, Sport,
} from '../canonical/schemas.js'

/** Who is calling: the bet365 customer behind the assistant, from the verified access token. */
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

export interface OddsProvider {
  readonly name: string
  readonly capabilities: OddsCapabilities
  /** Where these prices come from, shown to customers. bet365 prices vary by region. */
  readonly priceRegion: string
  searchEvents(q: EventQuery): Promise<Event[]>
  getEvent(eventId: string): Promise<Event | null>
  getMarkets(eventId: string, q?: { types?: MarketType[]; includeAlternates?: boolean }): Promise<Market[]>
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
   * What the customer lets assistants do, set in bet365's own app: off by default, a per-bet and
   * per-day budget, in-play on/off, allowed bet types. Stricter than the account's own limits and
   * counted towards them. `usedToday` covers bets placed through any assistant.
   */
  getAssistantAllowance(c: Caller): Promise<AssistantAllowance>
  /** Tighten only: lower the budgets, turn in-play off, or pause. Loosening happens in bet365's app. */
  tightenAssistantAllowance(c: Caller, change: AllowanceChange): Promise<AssistantAllowance>
  /** Display preference only: how odds are shown. */
  setOddsFormat(c: Caller, format: OddsFormat): Promise<Account>
  /** The account statement: deposits, withdrawals, stakes, returns. Newest first. */
  getTransactions(c: Caller, q: { limit: number; type?: Transaction['type'] }): Promise<Transaction[]>
  /** Totals over a period (activity statement). */
  getActivitySummary(c: Caller, period: ActivitySummary['period']): Promise<ActivitySummary>
  links(c: Caller): AccountLinks
}

export interface BettingCapabilities {
  betTypes: BetType[]
  maxLegs: number
  partialCashOut: boolean
  minStake: Money
}

export interface PlaceBetInput {
  quote: Quote
  /** Legs with prices re-checked just now; a provider places at these or rejects. */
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
   * Optional, and the target design: put the bet in front of the customer as a pending approval in
   * the bet365 app (push notification), where step-up sign-in and geolocation run on their device.
   * When bet365 approves it, its side calls executeQuote. Without it, the customer confirms on a
   * bet365 web page reached by link.
   */
  requestApproval?(c: Caller, quote: Quote): Promise<{ approvalId: string; expiresAt: string }>
  placeBet(c: Caller, input: PlaceBetInput): Promise<Bet>
  /** Look up a bet by the idempotency key it was placed with, to recover from timeouts. */
  findByIdempotencyKey(c: Caller, key: string): Promise<Bet | null>
  getBet(c: Caller, betId: string): Promise<Bet | null>
  listBets(c: Caller, q: { status: 'open' | 'settled' | 'all'; limit: number }): Promise<Bet[]>
  getCashOutOffer(c: Caller, betId: string): Promise<CashOutOffer>
  cashOut(c: Caller, input: { betId: string; offerId: string; amount?: Money; idempotencyKey: string }): Promise<Bet>
  /** Auto cash out: cash out automatically when the value reaches `target` (null clears it). bet365 runs the rule. */
  setAutoCashOut?(c: Caller, betId: string, target: Money | null): Promise<Bet>
  /**
   * Optional: bet365's own Edit Bet (remove legs from an open bet). Without it the server does what
   * Edit Bet does: cash the bet out and stake the full cash-out value on the remaining legs.
   */
  editBet?(c: Caller, input: { betId: string; removeSelectionIds: string[]; idempotencyKey: string }): Promise<Bet>
}

export interface PromotionsProvider {
  /** Caller may be null: logged-out customers see only promotions allowed to be shown to them. */
  listPromotions(c: Caller | null, q: { eventId?: string; sport?: Sport }): Promise<Promotion[]>
  listBonusBets(c: Caller): Promise<BonusBet[]>
  optIn(c: Caller, promotionId: string): Promise<Promotion>
  /** Boosted prices on specific selections (Bet Boost). */
  listBoosts?(c: Caller | null, q: { sport?: Sport; eventId?: string }): Promise<Boost[]>
  /** Apply a boost to a priced slip: the boosted price and extra return, or throw PROMOTION_NOT_ELIGIBLE. */
  applyBoost?(c: Caller, boostId: string, quote: Quote): Promise<NonNullable<Quote['boost']>>
}

export type Restriction =
  | { kind: 'limit'; type: 'deposit' | 'loss' | 'wager'; period: 'day' | 'week' | 'month'; amount: Money }
  | { kind: 'time_out'; days: number }
  | { kind: 'reality_check'; minutes: number }

export interface SaferGamblingProvider {
  getStatus(c: Caller): Promise<SaferGambling>
  /** Throw SELF_EXCLUDED, TIMED_OUT or LIMIT_REACHED if this stake can't be bet now. */
  assertCanBet(c: Caller, stake: Money): Promise<void>
  /** Tighten only: lower a limit or start a time-out. Raising limits stays in bet365's own app. */
  restrict(c: Caller, r: Restriction): Promise<SaferGambling>
}

export interface VerifiedLocation {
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

export interface Providers {
  odds: OddsProvider
  account: AccountProvider
  betting: BettingProvider
  promotions: PromotionsProvider
  saferGambling: SaferGamblingProvider
  location: LocationProvider
}
