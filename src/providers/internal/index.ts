// bet365's internal services. Every method is a stub that throws NOT_WIRED until it's connected.
// Each one lists the bet365 call it stands for and the mapping to fill in. Mappings are declared
// in ./mappings.ts using the canonical field table (src/canonical/fields.ts), and `mapFrom` turns
// a bet365 response into the canonical shape the tools expect.
//
// To wire a service:
//   1. Set BET365_ODDS_PROVIDER=internal and/or BET365_ACCOUNT_PROVIDER=internal.
//   2. Replace a stub body with the call to your service.
//   3. Fill in its mapping in ./mappings.ts (start from the `bet365` guesses in the field table).
//   4. Run `npm test`: the provider conformance suite (test/conformance.test.ts) checks the shapes.
import { Bet365Error } from '../../canonical/errors.js'
import type { ActivitySummary, Boost, Meeting, OddsFormat, PricePoint, Race, Transaction } from '../../canonical/schemas.js'
import { SPORT_CATALOG } from '../../canonical/sports.js'
import type { Account, AssistantAllowance, Balance, Bet, BonusBet, CashOutOffer, Event, Market, Money, Promotion, SaferGambling } from '../../canonical/schemas.js'
import type {
  AccountLinks, AccountProvider, AllowanceChange, BettingProvider, Caller, EventQuery, LocationProvider, OddsProvider, PlaceBetInput,
  PlayerPropsMatch, PromotionsProvider, ResolvedSelection, Restriction, SaferGamblingProvider, VerifiedLocation,
} from '../types.js'
import { bet365Links } from '../../config.js'

const notWired = (what: string): never => {
  throw new Bet365Error('NOT_WIRED', `${what} is not connected to bet365 yet.`)
}

export class InternalOdds implements OddsProvider {
  readonly name = 'internal'
  readonly priceRegion = process.env.BET365_PRICE_REGION || 'bet365'
  // Declare what your odds service can do; tools adapt (e.g. same game parlays are priced here).
  readonly capabilities = { sports: SPORT_CATALOG.map((s) => s.slug), inPlayPrices: true, playerProps: true, alternateLines: true, sameGameParlayPricing: true, teaserPricing: true, futures: true, priceHistory: true, racing: true }
  // bet365: event search over the sports tree / coupon service. Map with EVENT_MAPPING.
  async searchEvents(_q: EventQuery): Promise<Event[]> { return notWired('Event search') }
  // bet365: fixture lookup by fixture id (FI). Map with EVENT_MAPPING.
  async getEvent(_id: string): Promise<Event | null> { return notWired('Event lookup') }
  // bet365: market groups for a fixture, pre-match or in-play. Map with MARKET_MAPPING and SELECTION_MAPPING.
  async getMarkets(_id: string): Promise<Market[]> { return notWired('Markets') }
  // bet365: current price and status for participant ids, as the bet slip refresh does.
  async resolveSelections(_ids: string[]): Promise<Map<string, ResolvedSelection>> { return notWired('Selection prices') }
  // bet365: player search within fixtures' player markets.
  async findPlayerProps(_q: { player: string }): Promise<{ matches: PlayerPropsMatch[]; didYouMean: string[] }> { return notWired('Player props') }
  // bet365: outrights / futures across every sport.
  async getFutures(): Promise<Market[]> { return notWired('Futures') }
  // bet365: price history for a participant (the odds history the feed keeps).
  async getPriceHistory(_id: string): Promise<PricePoint[]> { return notWired('Price history') }
  // bet365: racing meetings (horses, greyhounds) for a day. Map with MEETING_MAPPING.
  async listMeetings(): Promise<Meeting[]> { return notWired('Racing meetings') }
  // bet365: a racecard with runners, form, fixed odds and each-way terms. Map with RACE_MAPPING.
  async getRace(_id: string): Promise<Race | null> { return notWired('Racecards') }
  // bet365: Bet Builder / Same Game Parlay pricer.
  async priceSameGameParlay(): Promise<never> { return notWired('Same game parlay pricing') }
  // bet365: teaser table lookup.
  async priceTeaser(): Promise<never> { return notWired('Teaser pricing') }
}

export class InternalAccounts implements AccountProvider {
  // bet365: customer profile for the token's subject. Map with ACCOUNT_MAPPING.
  async getAccount(_c: Caller): Promise<Account> { return notWired('Account') }
  // bet365: balance service (cash, withdrawable, bonus bets). Map with BALANCE_MAPPING.
  async getBalance(_c: Caller): Promise<Balance> { return notWired('Balance') }
  // bet365: the assistant allowance the customer set in the app. Map with ALLOWANCE_MAPPING.
  async getAssistantAllowance(_c: Caller): Promise<AssistantAllowance> { return notWired('Assistant allowance') }
  // bet365: display preference.
  async setOddsFormat(_c: Caller, _f: OddsFormat): Promise<Account> { return notWired('Preferences') }
  // bet365: account statement / transaction history. Map with TRANSACTION_MAPPING.
  async getTransactions(_c: Caller, _q: { limit: number }): Promise<Transaction[]> { return notWired('Transactions') }
  // bet365: activity statement (staked, returned, deposits, withdrawals over a period).
  async getActivitySummary(_c: Caller, _p: ActivitySummary['period']): Promise<ActivitySummary> { return notWired('Activity statement') }
  // bet365: lower the allowance or pause it. Never raise it from here.
  async tightenAssistantAllowance(_c: Caller, _x: AllowanceChange): Promise<AssistantAllowance> { return notWired('Assistant allowance changes') }
  links(): AccountLinks { return bet365Links() }
}

export class InternalBetting implements BettingProvider {
  readonly name = 'internal'
  readonly capabilities = { betTypes: ['single', 'parlay', 'same_game_parlay', 'round_robin', 'teaser', 'system'] as Bet['betType'][], maxLegs: 20, partialCashOut: true, minStake: { minor: 10, currency: 'USD' } }
  // bet365: bet slip refresh (add selections, get combined odds, max stake, boosts). Authoritative when present.
  async priceSlip(): Promise<never> { return notWired('Bet slip pricing') }
  // bet365: raise a pending approval in the bet365 app (push). The target design: see BettingProvider.requestApproval.
  async requestApproval(): Promise<never> { return notWired('In-app approval') }
  // bet365: place bet. Send the idempotency key as your request id; place only at the given prices. Map with BET_MAPPING.
  async placeBet(_c: Caller, _i: PlaceBetInput): Promise<Bet> { return notWired('Bet placement') }
  // bet365: bet lookup by client request id, for recovering from timeouts.
  async findByIdempotencyKey(_c: Caller, _k: string): Promise<Bet | null> { return notWired('Bet lookup') }
  // bet365: single bet from My Bets.
  async getBet(_c: Caller, _id: string): Promise<Bet | null> { return notWired('Bet lookup') }
  // bet365: My Bets (open / settled). Map with BET_MAPPING.
  async listBets(_c: Caller, _q: { status: 'open' | 'settled' | 'all'; limit: number }): Promise<Bet[]> { return notWired('My Bets') }
  // bet365: cash out value for a bet. Map with CASHOUT_MAPPING.
  async getCashOutOffer(_c: Caller, _id: string): Promise<CashOutOffer> { return notWired('Cash out') }
  // bet365: Auto Cash Out rule on a bet.
  async setAutoCashOut(): Promise<Bet> { return notWired('Auto Cash Out') }
  // bet365: Edit Bet (remove, add or swap legs). Without it the server composes cash out + re-stake.
  async editBet(): Promise<Bet> { return notWired('Edit Bet') }
  // bet365: cash out (full or partial) at the offered value.
  async cashOut(_c: Caller, _i: { betId: string; offerId: string; amount?: Money; idempotencyKey: string }): Promise<Bet> { return notWired('Cash out') }
}

export class InternalPromotions implements PromotionsProvider {
  // bet365: offers the customer (or a logged-out visitor in this jurisdiction) may see. Map with PROMOTION_MAPPING.
  async listPromotions(_c: Caller | null): Promise<Promotion[]> { return notWired('Promotions') }
  // bet365: bonus bets / bet credits wallet. Map with BONUS_BET_MAPPING.
  async listBonusBets(_c: Caller): Promise<BonusBet[]> { return notWired('Bonus bets') }
  // bet365: Bet Boosts (boosted prices on selections).
  async listBoosts(): Promise<Boost[]> { return notWired('Bet Boosts') }
  // bet365: promotion opt-in.
  async optIn(_c: Caller, _id: string): Promise<Promotion> { return notWired('Promotion opt-in') }
}

export class InternalSaferGambling implements SaferGamblingProvider {
  // bet365: responsible gambling settings (limits, time-out, self-exclusion, reality check). Map with SAFER_MAPPING.
  async getStatus(_c: Caller): Promise<SaferGambling> { return notWired('Safer gambling status') }
  // bet365: pre-bet checks the betting platform already performs (self-exclusion registers, limits).
  async assertCanBet(_c: Caller, _s: Money): Promise<void> { return notWired('Pre-bet checks') }
  // bet365: lower a limit / start a time-out. Never raise anything from here.
  async restrict(_c: Caller, _r: Restriction): Promise<SaferGambling> { return notWired('Safer gambling changes') }
}

export class InternalLocation implements LocationProvider {
  // bet365: the latest certified geolocation result (e.g. GeoComply) for this customer's device session.
  async getVerifiedLocation(_c: Caller): Promise<VerifiedLocation> { return notWired('Geolocation') }
}
