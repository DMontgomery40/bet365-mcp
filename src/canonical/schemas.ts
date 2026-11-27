// The canonical bet365 MCP data model. Every tool speaks these shapes, and every provider
// (the dev odds feed, the development sandbox, bet365's internal services) maps into them.
// Each field here has a row in ./fields.ts saying what it means, what other systems call it,
// and our best guess at bet365's own name, so wiring a provider is a mapping exercise.
//
// Conventions:
// - IDs are opaque strings. Never parse them; providers own their format.
// - Money is integer minor units plus an ISO 4217 currency, never a float.
// - Times are ISO 8601 UTC strings.
// - Prices carry all three formats; `Price.exact` marks which one is exact for payouts (decimal
//   when absent), and the other two are rounded for display (see `./price.ts`).
import * as z from 'zod'

export const Id = z.string().min(1).max(200)
export const IsoTime = z.string().describe('ISO 8601 UTC timestamp')
export const Currency = z.string().regex(/^[A-Z]{3}$/).describe('ISO 4217 currency code, e.g. USD, GBP, CAD')

export const Money = z
  .object({
    minor: z.number().int().describe("Amount in ISO 4217 minor units of the currency: $10.50 is 1050, CLP 1,000 is 1000."),
    currency: Currency,
    display: z.string().optional().describe('Formatted for people, e.g. "$10.50"'),
  })
  .describe('An amount of money')
export type Money = z.infer<typeof Money>

export const OddsFormat = z.enum(['american', 'decimal', 'fractional'])
export type OddsFormat = z.infer<typeof OddsFormat>

export const Price = z
  .object({
    decimal: z.number().gt(1).describe('Decimal odds, stake included: 2.50 returns 2.50 per 1 staked'),
    american: z.string().describe('American odds as shown in the US, e.g. "+150" or "-120"'),
    fractional: z.string().optional().describe('Fractional odds as shown in the UK, e.g. "6/4"'),
    exact: z.enum(['decimal', 'american', 'fractional']).optional().describe('The format payouts are calculated from; the other two are rounded for display. Decimal when absent.'),
  })
  .describe('A price in all three formats')
export type Price = z.infer<typeof Price>

// ── Events, markets, selections ──────────────────────────────────────────────

// Every bet365 sport, from soccer and horse racing to darts, cricket and esports: see ./sports.ts.
// Open-ended on purpose, so a sport bet365 adds tomorrow needs no schema change.
export const Sport = z
  .string()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9_]+$/)
  .describe('Sport slug, e.g. soccer, horse_racing, greyhounds, tennis, cricket, darts, american_football, basketball, esports. list_sports shows them all.')
export type Sport = z.infer<typeof Sport>

export const EventStatus = z.enum(['pre_match', 'in_play', 'suspended', 'finished', 'cancelled'])
export type EventStatus = z.infer<typeof EventStatus>

export const Participant = z.object({ id: Id.optional(), name: z.string(), shortName: z.string().optional() })

export const Score = z.object({ home: z.number().int(), away: z.number().int() })

export const Event = z
  .object({
    id: Id.describe('Event (fixture) id'),
    sport: Sport,
    league: z.object({ id: Id.optional(), name: z.string() }),
    name: z.string().describe('e.g. "Las Vegas Raiders @ Denver Broncos"'),
    home: Participant,
    away: Participant,
    startsAt: IsoTime,
    status: EventStatus,
    inPlay: z
      .object({ score: Score.optional(), clock: z.string().optional(), period: z.string().optional() })
      .optional()
      .describe('Live state, present once the event has started'),
    marketCount: z.number().int().optional(),
    deepLink: z.string().url().optional().describe("The event on bet365's own site or app"),
  })
  .describe('A sporting event')
export type Event = z.infer<typeof Event>

export const MarketType = z.enum([
  'moneyline', 'result_1x2', 'spread', 'total', 'team_total', 'player_prop', 'double_chance', 'draw_no_bet', 'both_teams_to_score',
  'correct_score', 'first_scorer', 'anytime_scorer', 'half_time_full_time', 'to_qualify', 'match_winner', 'set_betting', 'frame_betting',
  'race_winner', 'each_way', 'forecast', 'top_finish', 'futures', 'specials', 'other',
])
export type MarketType = z.infer<typeof MarketType>

export const MarketPeriod = z.enum(['full_game', 'first_half', 'second_half', 'first_quarter', 'second_quarter', 'third_quarter', 'fourth_quarter', 'first_period', 'regulation', 'other'])

export const SelectionSide = z.enum(['home', 'away', 'draw', 'over', 'under', 'yes', 'no', 'other'])

export const SelectionStatus = z.enum(['open', 'suspended', 'closed'])

export const Selection = z
  .object({
    id: Id.describe('Selection (participant) id; what a bet leg points at'),
    marketId: Id,
    eventId: Id,
    name: z.string().describe('As shown on the button, e.g. "Broncos -10.5" or "Over 1.5"'),
    label: z.string().describe('Full description for read-backs, e.g. "Denver Broncos -10.5"'),
    side: SelectionSide.optional(),
    line: z.number().optional().describe('Handicap or total line, e.g. -10.5 or 44.5'),
    price: Price,
    status: SelectionStatus,
  })
  .describe('One outcome you can bet on')
export type Selection = z.infer<typeof Selection>

export const Market = z
  .object({
    id: Id,
    eventId: Id,
    type: MarketType,
    name: z.string().describe('e.g. "Money Line", "Spread", "Total Points", "Bo Nix Passing Touchdowns"'),
    period: MarketPeriod,
    line: z.number().optional(),
    isMainLine: z.boolean().optional().describe('The headline line when alternates exist'),
    player: z.object({ id: Id.optional(), name: z.string(), team: z.string().optional() }).optional(),
    stat: z.string().optional().describe('Player prop statistic, e.g. "Passing Yards"'),
    status: SelectionStatus,
    inPlay: z.boolean().describe('Priced in-play (live) rather than pre-match'),
    sameGameParlayEligible: z.boolean().optional(),
    cashOutEligible: z.boolean().optional(),
    updatedAt: z.string().optional().describe('When the odds service last saw this market change (ISO 8601 UTC), where it reports one. get_event_markets and get_alternate_lines send it once per kind of market instead (oddsUpdatedAt)'),
    selections: z.array(Selection),
  })
  .describe('A betting market on an event')
export type Market = z.infer<typeof Market>

// ── Bet slips, quotes, bets ──────────────────────────────────────────────────

export const BetType = z
  .enum(['single', 'parlay', 'same_game_parlay', 'round_robin', 'teaser', 'system'])
  .describe('single: one bet per leg. parlay: all legs must win (accumulator in the UK). same_game_parlay: legs from one event (Bet Builder). round_robin: every parlay of the chosen sizes. teaser: parlay with moved lines. system: Trixie, Yankee, Lucky 15 and similar.')
export type BetType = z.infer<typeof BetType>

export const SlipLegInput = z.object({
  selectionId: Id.describe('Selection id exactly as returned by get_event_markets or get_player_props'),
})

export const QuoteRequest = z.object({
  betType: BetType,
  legs: z.array(SlipLegInput).min(1).max(20),
  stake: z.number().positive().describe('The customer\'s stake in major units of the account currency, e.g. 10 for $10; per leg for singles, per parlay for round robins'),
  roundRobinSizes: z.array(z.number().int().min(2).max(10)).optional().describe('Round robin only: parlay sizes to include, e.g. [2,3] for "by 2s and 3s"'),
  teaserPoints: z.number().optional().describe('Teaser only: points to move each line, e.g. 6'),
  systemName: z.string().optional().describe('System bets only, e.g. "Trixie", "Yankee", "Lucky 15"'),
  bonusBetId: Id.optional().describe('Use this bonus bet instead of cash'),
  boostId: Id.optional().describe('Apply this boost'),
})
export type QuoteRequest = z.infer<typeof QuoteRequest>

export const QuotedLeg = z.object({
  selectionId: Id,
  eventId: Id,
  marketId: Id,
  eventName: z.string(),
  label: z.string(),
  price: Price,
  inPlay: z.boolean(),
  startsAt: IsoTime.optional(),
  sport: Sport.optional(),
  league: z.string().optional().describe('Competition name, e.g. "Premier League"'),
  marketType: MarketType.optional(),
  line: z.number().optional().describe('Handicap or total line the leg was taken at'),
})
export type QuotedLeg = z.infer<typeof QuotedLeg>

export const QuoteStatus = z.enum(['quoted', 'pending_approval', 'placed', 'declined', 'cancelled', 'expired', 'rejected'])

export const Quote = z
  .object({
    quoteId: Id.describe('Pass this to place_bet. It pins the exact legs, prices and stake.'),
    status: QuoteStatus,
    betType: BetType,
    legs: z.array(QuotedLeg),
    betCount: z.number().int().describe('Number of bets the slip makes: legs for singles, combinations for round robins'),
    stakePerBet: Money,
    totalStake: Money,
    combinedPrice: Price.optional().describe('For a parlay or same game parlay: the price of the whole bet'),
    potentialReturn: Money.describe('Total paid out if every bet wins, stake included (bonus bet stakes are not returned)'),
    boost: z.object({ id: Id, description: z.string(), boostedPrice: Price.optional(), extraReturn: Money.optional() }).optional(),
    bonusBet: z.object({ id: Id, amount: Money, stakeReturned: z.boolean() }).optional(),
    createdAt: IsoTime,
    expiresAt: IsoTime,
    warnings: z.array(z.string()),
  })
  .describe('A priced bet slip, ready to confirm and place')
export type Quote = z.infer<typeof Quote>

export const PriceChangePolicy = z
  .enum(['reject', 'accept_better'])
  .describe('If a price moved since the quote. reject (default): stop. accept_better: place at the new prices only if every one is the same or better for the customer (for a same game parlay, bet365\'s price for the whole bet). A slip of several bets (singles on more than one leg, a round robin, a system bet) is only placed at the quoted prices. There is no accept-any option.')

export const BetStatus = z.enum(['pending', 'open', 'won', 'lost', 'void', 'cashed_out', 'partially_cashed_out', 'rejected'])
export type BetStatus = z.infer<typeof BetStatus>

export const LegResult = z.enum(['open', 'won', 'lost', 'void', 'push'])

export const Bet = z
  .object({
    betId: Id,
    reference: z.string().describe('Bet reference the customer sees on their receipt'),
    betType: BetType,
    status: BetStatus,
    legs: z.array(QuotedLeg.extend({ result: LegResult.optional(), closingPrice: Price.optional().describe('The last price offered before the event started, where bet365 keeps it') })),
    stake: Money.describe('Stake still running. After a partial cash out this is what is left; see originalStake'),
    originalStake: Money.optional().describe('Stake when the bet was placed, when a partial cash out has reduced it'),
    price: Price.optional(),
    potentialReturn: Money,
    returned: Money.optional().describe('Paid out on settlement or cash out'),
    placedAt: IsoTime,
    settledAt: IsoTime.optional(),
    cashOut: z.object({ available: z.boolean(), amount: Money.optional() }).optional(),
    autoCashOutAt: Money.optional().describe('Auto cash out rule: cash out automatically when the value reaches this amount'),
    bonusBetUsed: z.boolean().optional(),
    channel: z.string().optional().describe('Where the bet was placed, e.g. "assistant:claude"'),
  })
  .describe('A placed bet')
export type Bet = z.infer<typeof Bet>

export const CashOutOffer = z
  .object({
    offerId: Id.describe('Pass this to cash_out. Offers move with the game and expire quickly.'),
    betId: Id,
    available: z.boolean(),
    amount: Money.optional().describe('Full cash out amount right now'),
    partialAllowed: z.boolean(),
    minPartialStake: Money.optional(),
    expiresAt: IsoTime.optional(),
    reason: z.string().optional().describe('Why cash out is unavailable, if it is'),
  })
  .describe('What the customer would get for cashing out a bet now')
export type CashOutOffer = z.infer<typeof CashOutOffer>

// ── Promotions ───────────────────────────────────────────────────────────────

export const PromotionType = z.enum(['bet_boost', 'parlay_boost', 'profit_boost', 'bonus_bet', 'early_payout', 'welcome_offer', 'insurance', 'other'])

export const Promotion = z
  .object({
    id: Id,
    type: PromotionType,
    title: z.string(),
    description: z.string(),
    optInRequired: z.boolean(),
    optedIn: z.boolean().optional(),
    terms: z.object({
      minOdds: Price.optional(),
      maxStake: Money.optional(),
      minLegs: z.number().int().optional(),
      sports: z.array(z.string()).optional(),
      eventIds: z.array(Id).optional(),
      expiresAt: IsoTime.optional(),
      summary: z.string().describe('Key terms in one or two sentences'),
      url: z.string().url().optional().describe('Full terms on bet365'),
    }),
  })
  .describe('A promotion, boost or offer the customer is eligible for')
export type Promotion = z.infer<typeof Promotion>

export const BonusBet = z
  .object({
    id: Id,
    amount: Money,
    expiresAt: IsoTime.optional(),
    minOdds: Price.optional(),
    stakeReturned: z.boolean().describe('Bonus bet stakes are normally not returned with winnings'),
    betTypes: z.array(BetType).optional(),
  })
  .describe('A bonus bet (bet credit) the customer can stake')
export type BonusBet = z.infer<typeof BonusBet>

// ── Account, balance, safer gambling, availability ───────────────────────────

export const AccountStatus = z.enum(['active', 'verification_required', 'restricted', 'timed_out', 'self_excluded', 'closed'])
export type AccountStatus = z.infer<typeof AccountStatus>

export const Balance = z
  .object({
    currency: Currency,
    total: Money.describe('Cash balance'),
    withdrawable: Money,
    bonusBets: Money.describe('Total value of unused bonus bets'),
    pendingBets: Money.optional().describe('Stakes on open bets'),
    updatedAt: IsoTime,
  })
  .describe('Account balance')
export type Balance = z.infer<typeof Balance>

export const Account = z
  .object({
    accountId: Id,
    displayName: z.string().optional(),
    status: AccountStatus,
    jurisdiction: z.string().describe('Where the account is registered, e.g. "US-NJ", "GB", "CA-ON"'),
    currency: Currency,
    oddsFormat: OddsFormat,
    verified: z.boolean().describe('Identity and age verification complete'),
  })
  .describe('The signed-in bet365 account')
export type Account = z.infer<typeof Account>

export const LimitType = z.enum(['deposit', 'loss', 'wager', 'time'])
export const LimitPeriod = z.enum(['day', 'week', 'month'])

export const Limit = z.object({
  type: LimitType,
  period: LimitPeriod,
  amount: Money.optional(),
  minutes: z.number().int().optional(),
  used: Money.optional(),
  remaining: Money.optional(),
  pending: z.object({ amount: Money.optional(), minutes: z.number().int().optional(), effectiveAt: IsoTime }).optional().describe('A requested increase waiting out its cooling-off period'),
})
export type Limit = z.infer<typeof Limit>

export const Helpline = z.object({ name: z.string(), phone: z.string().optional(), url: z.string().url().optional(), text: z.string().optional() })
export type Helpline = z.infer<typeof Helpline>

export const SaferGambling = z
  .object({
    limits: z.array(Limit),
    timeOutUntil: IsoTime.optional(),
    selfExcluded: z.boolean(),
    realityCheckMinutes: z.number().int().optional(),
    sessionStartedAt: IsoTime.optional(),
    helpline: Helpline,
    toolsUrl: z.string().url().optional().describe("bet365's own safer gambling page"),
  })
  .describe('Safer gambling limits and status')
export type SaferGambling = z.infer<typeof SaferGambling>

export const AssistantAllowance = z
  .object({
    enabled: z.boolean().describe('Off until the customer turns it on in bet365. Off means the assistant can quote but not bet.'),
    paused: z.boolean().describe('Temporarily stopped by the customer (or by the assistant at their request)'),
    perBet: Money.describe('Most the assistant may stake on one slip, whether in cash or with a bonus bet (perDay counts cash only)'),
    perDay: Money.describe('Most the assistant may stake in a rolling 24 hours'),
    usedToday: Money,
    remainingToday: Money,
    inPlay: z.boolean().describe('Whether the assistant may place in-play bets'),
    betTypes: z.array(BetType).describe('Bet types the assistant may place'),
    approval: z.literal('every_bet').describe('Every bet is approved by the customer on bet365. There is no unattended mode.'),
    funding: z.enum(['main_balance', 'sub_wallet']).describe('main_balance: the allowance is a budget on the normal balance, and winnings go to the normal balance'),
    manageUrl: z.string().url().optional().describe("Where the customer changes it, in bet365's own app"),
  })
  .describe("What the customer lets an assistant do: a budget and rules on top of their own limits, which it can only make stricter")
export type AssistantAllowance = z.infer<typeof AssistantAllowance>

export const Capability = z.enum(['view_odds', 'view_account', 'place_pre_match', 'place_in_play', 'cash_out', 'promotions'])
export type Capability = z.infer<typeof Capability>

export const Availability = z
  .object({
    jurisdiction: z.string().nullable().describe('Jurisdiction the rules were taken from, or null when unknown (not signed in)'),
    locationVerified: z.boolean().describe('A certified location check placed the customer inside the jurisdiction'),
    can: z.record(Capability, z.boolean()),
    reasons: z.array(z.string()).describe('Plain-language reasons for anything unavailable'),
    appLink: z.string().url().optional().describe("Where to do it in bet365's own app or site instead"),
  })
  .describe('What this customer can do through an assistant, here and now')
export type Availability = z.infer<typeof Availability>

// ── Sports directory, history, statements, boosts, racing ───────────────────────────────────

export const SportSummary = z
  .object({
    sport: Sport,
    name: z.string(),
    eventCount: z.number().int(),
    inPlayCount: z.number().int(),
    competitions: z.array(z.object({ id: Id.optional(), name: z.string(), eventCount: z.number().int(), inPlayCount: z.number().int() })),
  })
  .describe('A sport and its competitions, with how many events are open')
export type SportSummary = z.infer<typeof SportSummary>

export const PricePoint = z.object({ at: IsoTime, price: Price }).describe('A price at a moment in time')
export type PricePoint = z.infer<typeof PricePoint>

export const TransactionType = z.enum(['deposit', 'withdrawal', 'bet', 'win', 'cash_out', 'refund', 'bonus', 'adjustment'])

export const Transaction = z
  .object({
    id: Id,
    type: TransactionType,
    amount: Money.describe('Positive into the balance, negative out of it'),
    balanceAfter: Money.optional(),
    at: IsoTime,
    reference: z.string().optional().describe('Bet reference or payment reference'),
    description: z.string(),
  })
  .describe('One movement on the account statement')
export type Transaction = z.infer<typeof Transaction>

export const ActivitySummary = z
  .object({
    period: z.enum(['day', 'week', 'month', 'year']),
    from: IsoTime,
    to: IsoTime,
    staked: Money,
    returned: Money,
    net: Money.describe('Returned minus staked: negative means the customer is down'),
    deposits: Money,
    withdrawals: Money,
    betCount: z.number().int(),
  })
  .describe('What the customer staked, won and deposited over a period (an activity statement)')
export type ActivitySummary = z.infer<typeof ActivitySummary>

export const Boost = z
  .object({
    id: Id.describe('Pass as boostId to quote_bet_slip'),
    selectionId: Id,
    eventId: Id,
    eventName: z.string(),
    label: z.string(),
    price: Price.describe('The normal price'),
    boostedPrice: Price,
    maxStake: Money.optional(),
    expiresAt: IsoTime.optional(),
  })
  .describe('A boosted price on one selection')
export type Boost = z.infer<typeof Boost>

export const Runner = z
  .object({
    id: Id.describe('Selection id: what a racing bet leg points at'),
    number: z.number().int(),
    name: z.string(),
    jockey: z.string().optional(),
    trainer: z.string().optional(),
    form: z.string().optional(),
    age: z.number().int().optional(),
    weight: z.string().optional(),
    price: Price.optional().describe('Fixed odds; absent when only the starting price (SP) is offered'),
    status: z.enum(['runner', 'non_runner']),
  })
  .describe('A horse (or greyhound) in a race')
export type Runner = z.infer<typeof Runner>

export const Race = z
  .object({
    id: Id,
    meetingId: Id,
    course: z.string(),
    name: z.string(),
    startsAt: IsoTime,
    distance: z.string().optional(),
    going: z.string().optional(),
    eachWay: z.object({ places: z.number().int(), fraction: z.string() }).optional().describe('Each-way terms, e.g. 3 places at 1/5 odds'),
    status: z.enum(['open', 'off', 'result', 'abandoned']),
    runners: z.array(Runner),
  })
  .describe('A race with its runners and prices')
export type Race = z.infer<typeof Race>

export const Meeting = z
  .object({
    id: Id,
    course: z.string(),
    country: z.string(),
    date: z.string().describe('YYYY-MM-DD'),
    races: z.array(z.object({ id: Id, name: z.string(), startsAt: IsoTime })),
  })
  .describe('A race meeting: one course on one day')
export type Meeting = z.infer<typeof Meeting>

// ── Alerts ───────────────────────────────────────────────────────────────────

export const AlertKind = z
  .enum(['bet_settled', 'cash_out_value', 'event_start', 'price'])
  .describe('bet_settled: one of their bets settles. cash_out_value: the cash out value of one of their bets reaches an amount. event_start: an event is about to start. price: a selection reaches a price or longer.')
export type AlertKind = z.infer<typeof AlertKind>

export const Alert = z
  .object({
    alertId: Id,
    kind: AlertKind,
    status: z.enum(['active', 'paused', 'triggered', 'expired']).describe('active: waiting. paused: on hold, and nothing is sent, while the account is on a time-out, this kind of alert is switched off for the customer, or (for a price alert) prices may not be shown to them. triggered: it happened and the customer was told. expired: it can no longer happen'),
    description: z.string().describe('What the customer asked to be told, in words'),
    betId: Id.optional().describe('bet_settled, cash_out_value: the bet being watched'),
    selectionId: Id.optional().describe('price: the selection being watched'),
    eventId: Id.optional().describe('event_start, price: the event'),
    price: Price.optional().describe('price: tell the customer when the selection is this price or longer'),
    amount: Money.optional().describe('cash_out_value: tell the customer when the cash out value is this much or more'),
    minutesBefore: z.number().int().optional().describe('event_start: how long before the start to tell the customer'),
    createdAt: IsoTime,
    expiresAt: IsoTime.describe('After this it can no longer trigger'),
    triggeredAt: IsoTime.optional(),
  })
  .describe('Something the customer asked bet365 to tell them about, once')
export type Alert = z.infer<typeof Alert>

export const AlertEvent = z
  .object({
    alertId: Id,
    kind: AlertKind,
    at: IsoTime.describe('When it happened'),
    message: z.string().describe('What the customer was told: a statement of what happened, with no suggestion to bet'),
  })
  .describe('An alert that triggered')
export type AlertEvent = z.infer<typeof AlertEvent>
