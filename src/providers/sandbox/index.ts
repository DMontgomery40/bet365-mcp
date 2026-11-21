// Development sandbox: a real ledger for development accounts, so every account and betting tool
// works end to end before bet365's services are wired. Accounts are created by the development
// sign-in (see app/oauth), each with the jurisdiction chosen there. State lives in the store
// (Redis when configured), never in a single function's memory.
//
// It is deliberately strict where production is strict: funds, limits, time-outs, idempotency,
// price checks and cash-out offers all behave like the real thing would. It does not settle bets.
import { Bet365Error, isBet365Error } from '../../canonical/errors'
import { addMoney, decimalOf, money, parlayDecimal, parlayPrice, parlayReturn, returnFor, samePrice, shorterThan, showPrice } from '../../canonical/price'
import type { Account, ActivitySummary, AssistantAllowance, Balance, Bet, BetType, Boost, BonusBet, CashOutOffer, Money, OddsFormat, Price, Promotion, Quote, SaferGambling, Transaction } from '../../canonical/schemas'
import { getStore, withLock, type StoreWrite } from '../../store'
import { currencyFor, helplineFor } from '../../jurisdiction'
import { bet365Links } from '../../config'
import { price as mkPrice } from '../../canonical/price'
import type { Sport } from '../../canonical/schemas'
import type {
  AccountProvider, AllowanceChange, BetHistoryQuery, BettingProvider, Caller, LocationProvider, OddsProvider, PlaceBetInput, PromotionsProvider,
  ResolvedSelection, Restriction, SaferGamblingProvider, VerifiedLocation,
} from '../types'
import { seededHistory, seededTransactions, type SeededHistory } from './history'


interface SandboxAccount {
  accountId: string
  displayName: string
  jurisdiction: string
  currency: string
  status: Account['status']
  verified: boolean
  cashMinor: number
  withdrawableMinor: number
  bonusBets: BonusBet[]
  oddsFormat?: OddsFormat
  createdAt: string
  /** Give the account a synthetic season of settled bets (see ./history.ts). */
  history?: boolean
  /** Stands in for bet365's marketing consent and safer-gambling flags (suggestionsAllowed). */
  suggestionsAllowed?: boolean
}

const k = {
  account: (u: string) => `acct:${u}`,
  bet: (u: string, id: string) => `bet:${u}:${id}`,
  bets: (u: string) => `bets:${u}`,
  idem: (u: string, key: string) => `idem:${u}:${key}`,
  offer: (u: string, id: string) => `cashout:${u}:${id}`,
  safer: (u: string) => `safer:${u}`,
  location: (u: string) => `loc:${u}`,
  allowance: (u: string) => `allowance:${u}`,
  optins: (u: string) => `optin:${u}`,
  tx: (u: string) => `tx:${u}`,
  usage: (u: string) => `usage:${u}`,
  open: (u: string) => `open:${u}`,
  // The alerts and their log are ./alerts.ts's (its `k`); named here only so a self-exclusion can delete them.
  alerts: (u: string) => `alerts:${u}`,
  alertLog: (u: string) => `alertlog:${u}`,
}

/** Every change to one customer's account, allowance, safer-gambling state or bets is made under this lock, from a fresh read. */
const underLock = <T,>(userId: string, fn: () => Promise<T>) => withLock(`ledger:${userId}`, fn)

/** The development statement keeps this many of the latest lines (bet365's keeps every one: AccountProvider.getActivitySummary). */
const STATEMENT_LINES = 1000

/** A line for the development account statement, committed with the money it records. */
function statementLine(userId: string, type: Transaction['type'], amount: Money, description: string, reference?: string, balanceAfterMinor?: number): StoreWrite {
  const t: Transaction = { id: rid('T'), type, amount, at: new Date().toISOString(), description, reference, balanceAfter: balanceAfterMinor === undefined ? undefined : money(balanceAfterMinor, amount.currency) }
  return { op: 'push', key: k.tx(userId), value: t, max: STATEMENT_LINES }
}

/** A bet as the ledger keeps it: `rev` goes up with every change, so a cash-out offer is tied to the state it valued. */
type LedgerBet = Bet & { rev?: number }
const shown = ({ rev: _rev, ...bet }: LedgerBet): Bet => bet

/** What an idempotency key holds: the bet, and the receipt of the operation that used the key. */
interface Done {
  betId: string
  result?: Bet
}
const IDEM_TTL = 86400 * 30

/** One stake, kept for the wager limits and the assistant allowance. */
interface Stake {
  at: string
  minor: number
  assistant: boolean
}

/**
 * Every stake still inside the longest period anything counts over (a monthly wager limit). Kept
 * apart from the list of bets shown, so no number of bets can push a stake out of its period.
 * An account from before this was kept is read from that list once.
 */
async function stakesOf(userId: string): Promise<Stake[]> {
  const kept = await getStore().get<Stake[]>(k.usage(userId))
  if (kept) return kept
  return (await getStore().list<Bet>(k.bets(userId), 500)).filter((b) => !b.bonusBetUsed).map((b) => ({ at: b.placedAt, minor: (b.originalStake ?? b.stake).minor, assistant: !!b.channel?.startsWith('assistant') }))
}
async function withStakes(userId: string, added: Stake[]): Promise<StoreWrite> {
  const since = Date.now() - PERIOD_MS.month
  return { op: 'set', key: k.usage(userId), value: [...(await stakesOf(userId)).filter((s) => Date.parse(s.at) > since), ...added] }
}
const stakedWithin = (stakes: Stake[], ms: number, assistantOnly = false) =>
  stakes.filter((s) => (!assistantOnly || s.assistant) && Date.now() - Date.parse(s.at) < ms).reduce((t, s) => t + s.minor, 0)

/** Ids of bets that were open when last changed; balances read their current state. */
async function openBetIds(userId: string): Promise<string[]> {
  return (await getStore().get<string[]>(k.open(userId))) ?? (await getStore().list<Bet>(k.bets(userId), 500)).map((b) => b.betId)
}

const PARLAY_BOOST = 'PROMO-PARLAY-BOOST'

/**
 * Parlay Boost's share of the winnings, per 100,000. Shape from bet365's published US Parlay Boost
 * (2.5% at 2 legs up to 100% at 20; legs shorter than -1000 don't count). bet365's promotions
 * service supplies the real table.
 */
function parlayBoostRate(prices: Price[]) {
  const counted = prices.filter((p) => p.decimal >= 1.1).length
  return counted < 2 ? 0 : counted === 2 ? 2_500 : counted === 3 ? 5_000 : Math.min(100_000, 10_000 + (counted - 4) * 5_625)
}

/**
 * What one bet pays if it wins, stake included: the legs' true prices (a Bet Boost's price
 * instead), plus a Parlay Boost's share of the winnings, less the stake of a bonus bet whose stake
 * is not returned. A quote's boost (applyBoost) and the bet placed from it both come from here,
 * so the receipt pays what the customer approved.
 */
function betReturn(b: { betType: BetType; prices: Price[]; combined?: Price; stake: Money; boost?: { id: string; boostedPrice?: Price }; stakeReturned: boolean }): Money {
  const gross = b.boost?.boostedPrice ? returnFor(b.stake, b.boost.boostedPrice) : b.betType === 'parlay' ? parlayReturn(b.stake, b.prices) : returnFor(b.stake, b.combined ?? b.prices[0])
  const extra = b.boost?.id === PARLAY_BOOST && b.betType === 'parlay' ? Math.floor(((gross.minor - b.stake.minor) * parlayBoostRate(b.prices)) / 100_000) : 0
  return money(gross.minor + extra - (b.stakeReturned ? 0 : b.stake.minor), b.stake.currency)
}

/** A development boost: about 10% more on the price, rounded like a sportsbook would. */
const boostOf = (decimal: number) => mkPrice(1 + Math.round((decimal - 1) * 1.1 * 100) / 100)

const rid = (prefix: string) => `${prefix}${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`
const now = () => new Date().toISOString()

const NO_HISTORY: SeededHistory = { bets: [], deposits: [] }
const historyOf = (userId: string, a: SandboxAccount) => (a.history ? seededHistory(userId, a.currency, a.createdAt) : NO_HISTORY)

/**
 * Create (or reset) a development account. Called by the development sign-in, which asks for a
 * synthetic season of settled bets (`history`) so bet history and the betting review have content.
 */
export async function createSandboxAccount(userId: string, jurisdiction: string, displayName = 'Development account', options: { history?: boolean } = {}) {
  return underLock(userId, () => writeAccount(userId, jurisdiction, displayName, options))
}

async function writeAccount(userId: string, jurisdiction: string, displayName = 'Development account', options: { history?: boolean } = {}) {
  const currency = currencyFor(jurisdiction)
  const acct: SandboxAccount = {
    accountId: rid('DEV'),
    displayName,
    jurisdiction,
    currency,
    status: 'active',
    verified: true,
    cashMinor: 50_000,
    withdrawableMinor: 50_000,
    bonusBets: [
      { id: rid('BB'), amount: money(1_000, currency), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), stakeReturned: false, betTypes: ['single', 'parlay', 'same_game_parlay'] },
    ],
    createdAt: now(),
    history: options.history,
    suggestionsAllowed: true,
  }
  // The opening entry is whatever takes the synthetic season's closing balance to the funded
  // balance, so the statement adds up to the balance. A reset starts the statement again.
  const opening = acct.cashMinor - seededTransactions(historyOf(userId, acct), currency).reduce((s, t) => s + t.amount.minor, 0)
  await getStore().commit([
    { op: 'set', key: k.account(userId), value: acct },
    { op: 'del', key: k.tx(userId) },
    ...(opening ? [statementLine(userId, opening > 0 ? 'deposit' : 'withdrawal', money(opening, currency), opening > 0 ? 'Development account funding' : `Development account: balance set to ${money(acct.cashMinor, currency).display}`, undefined, acct.cashMinor)] : []),
  ])
  return acct
}

async function loadAccount(c: Caller): Promise<SandboxAccount> {
  const acct = await getStore().get<SandboxAccount>(k.account(c.userId))
  if (acct) return acct
  // Development account ids carry their location (dev.GB.x1y2...): rebuild after a store reset,
  // once: a request racing this one finds the rebuilt account instead of writing over it.
  const jurisdiction = c.userId.split('.')[1]
  if (c.userId.startsWith('dev.') && jurisdiction)
    return withLock(`account-rebuild:${c.userId}`, async () => (await getStore().get<SandboxAccount>(k.account(c.userId))) ?? writeAccount(c.userId, jurisdiction, undefined, { history: true }))
  throw new Bet365Error('NOT_SIGNED_IN', 'This bet365 connection has no account behind it. Reconnect to bet365.')
}

const saveAccount = (c: Caller, a: SandboxAccount) => getStore().set(k.account(c.userId), a)

export class SandboxAccounts implements AccountProvider {
  async getAccount(c: Caller): Promise<Account> {
    const a = await loadAccount(c)
    const sg = await new SandboxSaferGambling().getStatus(c)
    const status: Account['status'] = sg.selfExcluded ? 'self_excluded' : sg.timeOutUntil ? 'timed_out' : a.status
    return { accountId: a.accountId, displayName: a.displayName, status, jurisdiction: a.jurisdiction, currency: a.currency, oddsFormat: a.oddsFormat ?? (a.jurisdiction.startsWith('US') ? 'american' : a.jurisdiction === 'GB' || a.jurisdiction === 'IE' ? 'fractional' : 'decimal'), verified: a.verified }
  }
  async getBalance(c: Caller): Promise<Balance> {
    const a = await loadAccount(c)
    // Each bet as it is now: a cash out or an edit since it was placed changes what is still riding.
    const bets = await Promise.all((await openBetIds(c.userId)).map((id) => getStore().get<Bet>(k.bet(c.userId, id))))
    const pending = bets.filter((b): b is Bet => !!b && (b.status === 'open' || b.status === 'partially_cashed_out') && !b.bonusBetUsed).reduce((s, b) => s + b.stake.minor, 0)
    const live = a.bonusBets.filter((b) => !b.expiresAt || Date.parse(b.expiresAt) > Date.now())
    return {
      currency: a.currency,
      total: money(a.cashMinor, a.currency),
      withdrawable: money(Math.min(a.withdrawableMinor, a.cashMinor), a.currency),
      bonusBets: money(live.reduce((s, b) => s + b.amount.minor, 0), a.currency),
      pendingBets: money(pending, a.currency),
      updatedAt: now(),
    }
  }
  async getAssistantAllowance(c: Caller): Promise<AssistantAllowance> {
    const a = await loadAccount(c)
    const s = (await getStore().get<AllowanceState>(k.allowance(c.userId))) ?? DEFAULT_ALLOWANCE
    const used = stakedWithin(await stakesOf(c.userId), 864e5, true)
    return {
      enabled: s.enabled,
      paused: s.paused,
      perBet: money(s.perBetMinor, a.currency),
      perDay: money(s.perDayMinor, a.currency),
      usedToday: money(used, a.currency),
      remainingToday: money(Math.max(0, s.perDayMinor - used), a.currency),
      inPlay: s.inPlay,
      betTypes: s.betTypes,
      approval: 'every_bet',
      funding: 'main_balance',
      manageUrl: bet365Links().account,
    }
  }
  async tightenAssistantAllowance(c: Caller, change: AllowanceChange) {
    // Two changes at once must both stick: each starts from the other's result.
    await underLock(c.userId, async () => {
      const s = (await getStore().get<AllowanceState>(k.allowance(c.userId))) ?? DEFAULT_ALLOWANCE
      if (change.perBet && change.perBet.minor > s.perBetMinor) throw new Bet365Error('TIGHTEN_ONLY')
      if (change.perDay && change.perDay.minor > s.perDayMinor) throw new Bet365Error('TIGHTEN_ONLY')
      const next: AllowanceState = {
        ...s,
        perBetMinor: change.perBet?.minor ?? s.perBetMinor,
        perDayMinor: change.perDay?.minor ?? s.perDayMinor,
        inPlay: change.inPlay === false ? false : s.inPlay,
        paused: change.paused === true ? true : s.paused,
      }
      await getStore().set(k.allowance(c.userId), next)
    })
    return this.getAssistantAllowance(c)
  }
  async setOddsFormat(c: Caller, format: OddsFormat) {
    // A fresh read under the ledger lock: writing back an older copy would undo a debit made since.
    await underLock(c.userId, async () => saveAccount(c, { ...(await loadAccount(c)), oddsFormat: format }))
    return this.getAccount(c)
  }
  /**
   * The live statement plus the lines the synthetic season implies, newest first. Totals from
   * `since` are refused when the live part is at its cap and its oldest line is not before `since`:
   * lines in the period may have dropped off, and the totals would be short.
   */
  private async statement(c: Caller, a: SandboxAccount, since?: number): Promise<Transaction[]> {
    const live = await getStore().list<Transaction>(k.tx(c.userId), STATEMENT_LINES)
    if (since !== undefined && live.length >= STATEMENT_LINES && Date.parse(live.at(-1)!.at) >= since)
      throw new Bet365Error('RESULT_TOO_LARGE', `The development account keeps its latest ${STATEMENT_LINES} statement lines, and this period goes back past them, so its totals would be short. Ask for a shorter period.`)
    return [...live, ...seededTransactions(historyOf(c.userId, a), a.currency)].sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
  }
  async getTransactions(c: Caller, q: { limit: number; type?: Transaction['type'] }) {
    const all = await this.statement(c, await loadAccount(c))
    return all.filter((t) => !q.type || t.type === q.type).slice(0, q.limit)
  }
  async getActivitySummary(c: Caller, period: ActivitySummary['period']): Promise<ActivitySummary> {
    const a = await loadAccount(c)
    const ms = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5 }[period]
    const from = Date.now() - ms
    const tx = (await this.statement(c, a, from)).filter((t) => Date.parse(t.at) >= from)
    const sum = (types: Transaction['type'][]) => tx.filter((t) => types.includes(t.type)).reduce((s, t) => s + Math.abs(t.amount.minor), 0)
    const staked = sum(['bet'])
    const returned = sum(['win', 'cash_out', 'refund'])
    const m = (n: number) => money(n, a.currency)
    return { period, from: new Date(from).toISOString(), to: now(), staked: m(staked), returned: m(returned), net: m(returned - staked), deposits: m(sum(['deposit'])), withdrawals: m(sum(['withdrawal'])), betCount: tx.filter((t) => t.type === 'bet').length }
  }
  async suggestionsAllowed(c: Caller) {
    const a = await loadAccount(c)
    // Consent is a yes only when it was given: no flag at all is a no. The status is the account's
    // as getAccount gives it, so a time-out or a self-exclusion counts, not only the stored status.
    return (await this.getAccount(c)).status === 'active' && a.suggestionsAllowed === true
  }
  links() {
    return bet365Links()
  }
}

/** Development stand-in for the customer's marketing consent and bet365's flags. */
export async function setSandboxSuggestionsAllowed(userId: string, allowed: boolean) {
  await underLock(userId, async () => {
    const a = await getStore().get<SandboxAccount>(k.account(userId))
    if (a) await getStore().set(k.account(userId), { ...a, suggestionsAllowed: allowed })
  })
}

interface AllowanceState {
  enabled: boolean
  paused: boolean
  perBetMinor: number
  perDayMinor: number
  inPlay: boolean
  betTypes: BetType[]
}

// Off until the customer turns it on (the development sign-in page asks).
const DEFAULT_ALLOWANCE: AllowanceState = { enabled: false, paused: false, perBetMinor: 2_500, perDayMinor: 10_000, inPlay: true, betTypes: ['single', 'parlay', 'same_game_parlay', 'round_robin', 'teaser', 'system'] }

/** The customer's choices from the development sign-in page (bet365's app does this in production). */
export async function setSandboxAllowance(userId: string, choice: { enabled: boolean; perBetMinor?: number; perDayMinor?: number; inPlay?: boolean }) {
  await underLock(userId, () => getStore().set(k.allowance(userId), { ...DEFAULT_ALLOWANCE, ...Object.fromEntries(Object.entries(choice).filter(([, v]) => v !== undefined)) }))
}

/**
 * The approval checks that a change made under this ledger lock can overturn, made again as a stake
 * commits (PlaceBetInput). The server makes them at approval under its own `place:` lock, but a
 * time-out, self-exclusion, limit or allowance change commits under `ledger:` and can land between
 * the two. `cash` is what counts against the customer's own limits and the day's allowance: none for
 * a bonus bet (`newMoney` false for the same money staked again by an edit).
 */
async function assertStillAllowed(c: Caller, slip: { stake: Money; cash: Money; inPlay: boolean; newMoney: boolean; assistant: boolean }) {
  const a = await loadAccount(c)
  if (a.status !== 'active') throw new Bet365Error(a.status === 'verification_required' ? 'VERIFICATION_REQUIRED' : 'ACCOUNT_RESTRICTED')
  await new SandboxSaferGambling().assertCanBet(c, slip.cash)
  if (!slip.assistant) return
  const allowance = await new SandboxAccounts().getAssistantAllowance(c)
  if (!allowance.enabled || allowance.paused) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Betting through assistants is ${allowance.paused ? 'paused' : 'off'} for this account.`)
  if (slip.stake.minor > allowance.perBet.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance of ${allowance.perBet.display} a slip.`)
  if (slip.newMoney && slip.cash.minor > allowance.remainingToday.minor) throw new Bet365Error('ASSISTANT_STAKE_CAP', `Over the customer's assistant allowance for today: ${allowance.remainingToday.display} left of ${allowance.perDay.display}.`)
  if (slip.inPlay && !allowance.inPlay) throw new Bet365Error('ASSISTANT_STAKE_CAP', "The customer's assistant allowance doesn't include in-play bets.")
}

/**
 * The leg's event is in the phase the leg was priced and approved in: not over, in play only if
 * the leg was, and for a pre-match leg not past its start by the clock either, so a status that
 * lags can't let a pre-match price through.
 */
function assertSamePhase(l: { eventName: string; inPlay: boolean }, now: ResolvedSelection) {
  if (now.event.status !== 'pre_match' && now.event.status !== 'in_play') throw new Bet365Error('SELECTION_SUSPENDED', `${l.eventName} is ${now.event.status.replace(/_/g, ' ')}.`)
  if ((now.event.status === 'in_play') !== l.inPlay) throw new Bet365Error('QUOTE_EXPIRED', `${l.eventName} has ${l.inPlay ? 'not started' : 'started'} since this was priced.`)
  if (!l.inPlay && !(Date.parse(now.event.startsAt) > Date.now())) throw new Bet365Error('QUOTE_EXPIRED', `${l.eventName} was due to start by now.`)
}

export class SandboxBetting implements BettingProvider {
  readonly name = 'sandbox'
  readonly capabilities = {
    betTypes: ['single', 'parlay', 'round_robin', 'system'] as Bet['betType'][],
    maxLegs: 20,
    partialCashOut: true,
    minStake: money(10, 'USD'),
  }
  constructor(private odds: OddsProvider) {}

  async placeBet(c: Caller, input: PlaceBetInput): Promise<Bet> {
    // One customer's ledger changes one at a time: check, debit and record happen under a lock,
    // and land in one commit, so a failure part way leaves nothing behind.
    return underLock(c.userId, async () => {
      const store = getStore()
      const done = await this.done(c, input.idempotencyKey)
      if (done) return done
      const q = input.quote
      await this.assertLegsStand(input.legs, q.betType)
      const a = await loadAccount(c)
      const stake = q.totalStake
      let bonusBetUsed = false
      if (q.bonusBet) {
        const i = a.bonusBets.findIndex((b) => b.id === q.bonusBet!.id)
        if (i < 0) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That bonus bet is no longer available.')
        // Checked as it is spent: one that ran out between the quote and the approval stays unspent.
        const expires = a.bonusBets[i].expiresAt
        if (expires && Date.parse(expires) <= Date.now()) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That bonus bet has expired.')
        a.bonusBets.splice(i, 1)
        bonusBetUsed = true
      } else {
        if (a.cashMinor < stake.minor) throw new Bet365Error('INSUFFICIENT_FUNDS', `Balance is ${money(a.cashMinor, a.currency).display}; the slip needs ${stake.display}.`)
        a.cashMinor -= stake.minor
        a.withdrawableMinor = Math.max(0, Math.min(a.withdrawableMinor, a.cashMinor))
      }
      await assertStillAllowed(c, { stake, cash: bonusBetUsed ? money(0, stake.currency) : stake, inPlay: input.legs.some((l) => l.inPlay), newMoney: !bonusBetUsed, assistant: !!input.channel?.startsWith('assistant') })
      const prices = input.legs.map((l) => l.price)
      const single = q.betType === 'single' && input.legs.length === 1
      // At the prices quoted, the bet is the one approved: its price and return as quoted, which
      // bet365's slip service may have priced apart from the legs. A single's or parlay's legs at a
      // longer price (accept_better) give its return from their true prices, never less than approved.
      const quotedAt = new Map(q.legs.map((l) => [l.selectionId, l.price]))
      const moved = (single || q.betType === 'parlay') && input.legs.some((l) => !quotedAt.has(l.selectionId) || !samePrice(l.price, quotedAt.get(l.selectionId)!))
      const fromLegs = q.betType === 'parlay' ? parlayPrice(prices) : single ? prices[0] : q.combinedPrice
      const combined = moved ? fromLegs : (q.combinedPrice ?? fromLegs)
      const potentialReturn =
        q.betCount !== 1 || !combined || !moved ? q.potentialReturn
        : betReturn({ betType: q.betType, prices, combined: single ? prices[0] : q.combinedPrice, stake, boost: q.boost, stakeReturned: q.bonusBet ? q.bonusBet.stakeReturned : true })
      if (potentialReturn.minor < q.potentialReturn.minor) throw new Bet365Error('PRICE_CHANGED', `At today's prices this bet would return ${potentialReturn.display}, less than the ${q.potentialReturn.display} approved.`)
      const bet: LedgerBet = {
        betId: rid('B'),
        reference: rid('').slice(0, 10),
        betType: q.betType,
        status: 'open',
        legs: input.legs.map((l) => ({ ...l, result: 'open' as const })),
        stake,
        price: combined,
        potentialReturn,
        placedAt: now(),
        // As valueNow decides: an offer needs one price for the bet, which several singles don't have.
        cashOut: { available: !bonusBetUsed && !!combined && q.betType !== 'round_robin' && q.betType !== 'system' },
        bonusBetUsed,
        channel: input.channel,
        rev: 0,
      }
      const receipt = shown(bet)
      await store.commit([
        { op: 'set', key: k.bet(c.userId, bet.betId), value: bet },
        { op: 'push', key: k.bets(c.userId), value: receipt },
        { op: 'set', key: k.open(c.userId), value: [...(await openBetIds(c.userId)), bet.betId] },
        { op: 'set', key: k.account(c.userId), value: a },
        ...(bonusBetUsed
          ? []
          : [
              statementLine(c.userId, 'bet', money(-stake.minor, stake.currency), `${bet.betType.replace(/_/g, ' ')}: ${bet.legs.map((l) => l.label).join(' + ')}`, bet.reference, a.cashMinor),
              await withStakes(c.userId, [{ at: bet.placedAt, minor: stake.minor, assistant: !!input.channel?.startsWith('assistant') }]),
            ]),
        { op: 'set', key: k.idem(c.userId, input.idempotencyKey), value: { betId: bet.betId, result: receipt } satisfies Done, ttlSeconds: IDEM_TTL },
      ])
      return receipt
    })
  }

  /**
   * Each leg as it is now, at the moment the bet commits (PlaceBetInput.legs: placed at these or
   * refused): selection and market open, the event in the state the leg was priced in and, for a
   * pre-match leg, not past its start by the clock, the same line, and a price no shorter. A longer
   * price is placed at the price given. A teaser's lines and price are the teaser table's, not the
   * live legs', so only the state of its events and markets is checked.
   */
  private async assertLegsStand(legs: PlaceBetInput['legs'], betType: BetType) {
    const current = await this.odds.resolveSelections(legs.map((l) => l.selectionId))
    for (const l of legs) {
      const now = current.get(l.selectionId)
      if (!now || now.selection.status !== 'open' || now.market.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
      assertSamePhase(l, now)
      if (betType === 'teaser') continue
      if (l.line !== undefined && now.selection.line !== l.line) throw new Bet365Error('PRICE_CHANGED', `The line on ${l.label} has moved.`)
      if (shorterThan(now.selection.price, l.price)) throw new Bet365Error('PRICE_CHANGED', `The price of ${l.label} has shortened.`)
    }
  }

  /** What an earlier placeBet or editBet with this key returned, if there was one. */
  private async done(c: Caller, key: string): Promise<Bet | null> {
    const hit = await getStore().get<Done>(k.idem(c.userId, key))
    return hit?.result ?? (hit?.betId ? this.getBet(c, hit.betId) : null)
  }

  async findByIdempotencyKey(c: Caller, key: string) {
    const hit = await getStore().get<{ betId: string | null }>(k.idem(c.userId, key))
    return hit?.betId ? this.getBet(c, hit.betId) : null
  }

  async getBet(c: Caller, betId: string) {
    const bet = await this.record(c, betId)
    return bet && shown(bet)
  }

  /** The bet as the ledger keeps it, revision included. */
  private async record(c: Caller, betId: string): Promise<LedgerBet | null> {
    const live = await getStore().get<LedgerBet>(k.bet(c.userId, betId))
    if (live || !betId.startsWith('H')) return live
    // A bet from the synthetic season: listed by listBets, so it has to be findable here too.
    const a = await getStore().get<SandboxAccount>(k.account(c.userId))
    return (a && historyOf(c.userId, a).bets.find((b) => b.betId === betId)) || null
  }

  async listBets(c: Caller, q: BetHistoryQuery) {
    const ids = (await getStore().list<Bet>(k.bets(c.userId), 500)).map((b) => b.betId)
    const live = (await Promise.all(ids.map((id) => this.getBet(c, id)))).filter((b): b is Bet => !!b)
    const open = (b: Bet) => b.status === 'open' || b.status === 'pending' || b.status === 'partially_cashed_out'
    // Settled is how a bet ended. A rejected bet never ran, so it is in neither.
    const settled = (b: Bet) => b.status === 'won' || b.status === 'lost' || b.status === 'void' || b.status === 'cashed_out'
    const at = (b: Bet) => Date.parse(b.placedAt)
    // Newest first, ties broken by id, so paging never skips bets that share a timestamp.
    const newestFirst = (x: { placedAt: string; betId: string }, y: { placedAt: string; betId: string }) => Date.parse(y.placedAt) - Date.parse(x.placedAt) || (x.betId < y.betId ? 1 : x.betId > y.betId ? -1 : 0)
    return [...live, ...historyOf(c.userId, await loadAccount(c)).bets]
      .filter((b) => (q.status === 'all' ? true : q.status === 'open' ? open(b) : settled(b)))
      .filter((b) => (!q.from || at(b) >= Date.parse(q.from)) && (!q.to || at(b) < Date.parse(q.to)))
      .filter((b) => !q.settledFrom || (!!b.settledAt && Date.parse(b.settledAt) >= Date.parse(q.settledFrom)))
      .filter((b) => !q.sport || b.legs.some((l) => l.sport === q.sport))
      .filter((b) => !q.result || b.status === q.result)
      .sort(newestFirst)
      .filter((b) => !q.after || newestFirst(q.after, b) < 0)
      .slice(0, q.limit)
  }

  /**
   * bet365's Edit Bet, as one ledger operation: close the bet at its value and stake that on the
   * kept legs. Valued and priced here, at the moment it commits, and held to every bound the
   * customer approved: nothing is restaked on worse terms than they saw.
   */
  async editBet(c: Caller, input: Parameters<NonNullable<BettingProvider['editBet']>>[1]): Promise<Bet> {
    return underLock(c.userId, async () => {
      const store = getStore()
      // The same key the edited bet is found by afterwards (findByIdempotencyKey).
      const done = await this.done(c, input.idempotencyKey)
      if (done) return done
      const bet = await this.record(c, input.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
      const kept = bet.legs.filter((l) => !input.removeSelectionIds.includes(l.selectionId))
      if (!kept.length || kept.length === bet.legs.length) throw new Bet365Error('INVALID_COMBINATION', 'An edit removes some legs and keeps at least one.')
      const approved = new Map(input.keptLegs.map((l) => [l.selectionId, l]))
      if (kept.length !== approved.size || kept.some((l) => !approved.has(l.selectionId))) throw new Bet365Error('INVALID_COMBINATION', 'The legs this edit keeps are not the ones approved.')
      const { amount: value, reason } = await this.valueNow(bet)
      if (!value) throw new Bet365Error('CASH_OUT_UNAVAILABLE', reason)
      if (value.minor < input.minValue.minor) throw new Bet365Error('PRICE_CHANGED', `The bet's value dropped to ${value.display}.`)
      if (value.minor > input.maxValue.minor) throw new Bet365Error('STAKE_TOO_HIGH', `The bet's value rose to ${value.display}, above the ${input.maxValue.display} this edit may stake.`)
      const current = await this.odds.resolveSelections(kept.map((l) => l.selectionId))
      const legs = kept.map((l) => {
        const now = current.get(l.selectionId)
        if (!now || now.selection.status !== 'open' || now.market.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
        const was = approved.get(l.selectionId)!
        assertSamePhase({ eventName: l.eventName, inPlay: was.inPlay }, now)
        // The same line (one that has gone has moved) at the price approved or better.
        if (was.line !== undefined && now.selection.line !== was.line) throw new Bet365Error('PRICE_CHANGED', `The line on ${l.label} has moved since the edit was approved.`)
        if (shorterThan(now.selection.price, was.price)) throw new Bet365Error('PRICE_CHANGED', `The price of ${l.label} has shortened since the edit was approved.`)
        return { ...l, price: now.selection.price, inPlay: now.event.status === 'in_play', result: 'open' as const }
      })
      // The kept legs are priced as the slip they make, as the server priced them for the customer
      // (keptAs in src/betting/edit.ts): one leg a single, legs from different games a parlay of
      // independent prices, legs all from one game a same game parlay priced by the odds service's
      // correlation pricer, never the product of its legs.
      const prices = legs.map((l) => l.price)
      const games = new Set(legs.map((l) => l.eventId)).size
      const betType: BetType | null = legs.length === 1 ? 'single' : games === legs.length ? 'parlay' : games === 1 ? 'same_game_parlay' : null
      if (!betType) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'The legs kept include two or more from one game alongside others, which this edit cannot price.')
      let combined: Price
      if (betType === 'same_game_parlay') {
        const resolved = kept.map((l) => current.get(l.selectionId)!)
        if (resolved.some((r) => r.market.sameGameParlayEligible === false)) throw new Bet365Error('INVALID_COMBINATION', 'A leg kept is not available in same game parlays.')
        if (!this.odds.priceSameGameParlay) throw new Bet365Error('NOT_PRICED_BY_PROVIDER', 'The legs kept are from one game, and the connected odds service cannot price a same game parlay.')
        combined = await this.odds.priceSameGameParlay(resolved)
      } else combined = betType === 'parlay' ? parlayPrice(prices) : prices[0]
      // A parlay returns the product of its legs' true prices; a single or a same game parlay its price.
      const potentialReturn = betType === 'parlay' ? parlayReturn(value, prices) : returnFor(value, combined)
      if (potentialReturn.minor < input.minReturn.minor) throw new Bet365Error('PRICE_CHANGED', `The edited bet would now return ${potentialReturn.display}, less than the ${input.minReturn.display} approved.`)
      // Edits come only through the assistant; the value is staked again, not new money for the day's allowance.
      await assertStillAllowed(c, { stake: value, cash: value, inPlay: legs.some((l) => l.inPlay), newMoney: false, assistant: true })
      const a = await loadAccount(c)
      const closed: LedgerBet = { ...bet, rev: (bet.rev ?? 0) + 1, status: 'cashed_out', returned: addMoney(bet.returned ?? money(0, value.currency), value), settledAt: now(), cashOut: { available: false }, autoCashOutAt: undefined }
      const edited: LedgerBet = {
        betId: rid('B'),
        reference: rid('').slice(0, 10),
        betType,
        status: 'open',
        legs,
        stake: value,
        price: combined,
        potentialReturn,
        placedAt: now(),
        cashOut: { available: true },
        bonusBetUsed: false,
        // The same money re-staked, not a new stake: it doesn't count again towards the daily allowance.
        channel: `edit:${bet.channel ?? 'bet365'}`,
        rev: 0,
      }
      const receipt = shown(edited)
      await store.commit([
        { op: 'set', key: k.bet(c.userId, bet.betId), value: closed },
        { op: 'set', key: k.bet(c.userId, edited.betId), value: edited },
        { op: 'push', key: k.bets(c.userId), value: receipt },
        { op: 'set', key: k.open(c.userId), value: [...(await openBetIds(c.userId)).filter((id) => id !== bet.betId), edited.betId] },
        statementLine(c.userId, 'cash_out', value, `Edit Bet: ${bet.reference} closed at its value`, bet.reference, a.cashMinor + value.minor),
        statementLine(c.userId, 'bet', money(-value.minor, value.currency), `Edit Bet: ${edited.betType}: ${legs.map((l) => l.label).join(' + ')}`, edited.reference, a.cashMinor),
        // A wager under the customer's own limits, though not new money for the assistant allowance.
        await withStakes(c.userId, [{ at: edited.placedAt, minor: value.minor, assistant: false }]),
        { op: 'set', key: k.idem(c.userId, input.idempotencyKey), value: { betId: edited.betId, result: receipt } satisfies Done, ttlSeconds: IDEM_TTL },
      ])
      return receipt
    })
  }

  async setAutoCashOut(c: Caller, betId: string, target: Money | null): Promise<Bet> {
    return underLock(c.userId, async () => {
      const bet = await this.record(c, betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
      if (bet.status !== 'open' && bet.status !== 'partially_cashed_out') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${bet.status.replace(/_/g, ' ')}.`)
      if (!bet.cashOut?.available) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Cash out is not offered on this bet.')
      if (target && target.minor >= bet.potentialReturn.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The target must be below the potential return (${bet.potentialReturn.display}).`)
      // bet365 runs the rule; the development sandbox records it and does not trigger it.
      const updated: LedgerBet = { ...bet, rev: (bet.rev ?? 0) + 1, autoCashOutAt: target ?? undefined }
      await getStore().set(k.bet(c.userId, bet.betId), updated)
      return shown(updated)
    })
  }

  /** What the bet is worth now, or why it has no cash-out value at the moment. */
  private async valueNow(bet: Bet): Promise<{ amount?: Money; reason?: string }> {
    if (!(bet.status === 'open' || bet.status === 'partially_cashed_out')) return { reason: `The bet is ${bet.status.replace(/_/g, ' ')}.` }
    if (!bet.cashOut?.available || !bet.price) return { reason: 'Cash out is not offered on this bet type.' }
    const current = await this.odds.resolveSelections(bet.legs.map((l) => l.selectionId))
    if (bet.legs.some((l) => current.get(l.selectionId)?.selection.status !== 'open')) return { reason: 'A selection is suspended, so cash out is suspended for now.' }
    // Fair value of the bet at today's prices, less a margin: the usual cash-out shape. Worked
    // out from the legs' true prices then and now, not from the rounded combined price.
    const independent = bet.legs.length === 1 || bet.betType === 'parlay'
    const then = independent ? parlayDecimal(bet.legs.map((l) => l.price)) : decimalOf(bet.price)
    const today = parlayDecimal(bet.legs.map((l) => current.get(l.selectionId)!.selection.price))
    const value = Math.floor((bet.stake.minor * then * 0.95) / today)
    const amount = money(Math.min(value, bet.potentialReturn.minor - 1), bet.stake.currency)
    return amount.minor > 0 ? { amount } : { reason: 'This bet has no cash-out value right now.' }
  }

  async getCashOutOffer(c: Caller, betId: string): Promise<CashOutOffer> {
    const bet = await this.record(c, betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
    const { amount, reason } = await this.valueNow(bet)
    if (!amount) return { offerId: 'none', betId, available: false, partialAllowed: false, reason }
    const offer: CashOutOffer = { offerId: rid('CO'), betId, available: true, amount, partialAllowed: true, minPartialStake: money(100, bet.stake.currency), expiresAt: new Date(Date.now() + 30_000).toISOString() }
    // Kept with the revision of the bet it valued: once the bet changes, the offer is spent.
    await getStore().set(k.offer(c.userId, offer.offerId), { ...offer, rev: bet.rev ?? 0 }, 60)
    return offer
  }

  async cashOut(c: Caller, input: { betId: string; offerId: string; amount?: Money; idempotencyKey: string }): Promise<Bet> {
    return underLock(c.userId, async () => {
      const store = getStore()
      const key = k.idem(c.userId, `cashout:${input.idempotencyKey}`)
      // A replay gets this cash out's own receipt, not the bet as later cash outs have left it.
      const done = await store.get<Done>(key)
      if (done) return done.result ?? (await this.getBet(c, done.betId))!
      const offer = await store.get<CashOutOffer & { rev?: number }>(k.offer(c.userId, input.offerId))
      if (!offer || offer.betId !== input.betId || !offer.amount || !offer.expiresAt || Date.parse(offer.expiresAt) <= Date.now())
        throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'That cash out offer has expired. Get a new one with get_cash_out_offer.')
      const bet = await this.record(c, input.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND')
      if (bet.status !== 'open' && bet.status !== 'partially_cashed_out') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${bet.status.replace(/_/g, ' ')}.`)
      // The offer valued the bet as it was then; after any change (another cash out, an edit) it would pay for a share already paid.
      if (offer.rev !== (bet.rev ?? 0)) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'The bet has changed since that offer. Get a new one with get_cash_out_offer.')
      const full = offer.amount.minor
      const take = input.amount ? Math.min(input.amount.minor, full) : full
      if (take < 1) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Say how much to cash out.')
      // Whole minor units, compared exactly: anything short of the offer leaves the rest running.
      const partial = take < full
      const left = (minor: number) => Math.round((minor * (full - take)) / full)
      if (partial && left(bet.stake.minor) < 1) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `That would leave no stake running. Cash out all of it (${offer.amount.display}) or take less.`)
      const cur = bet.stake.currency
      const a = await loadAccount(c)
      const updated: LedgerBet = {
        ...bet,
        rev: (bet.rev ?? 0) + 1,
        status: partial ? 'partially_cashed_out' : 'cashed_out',
        returned: addMoney(bet.returned ?? money(0, cur), money(take, cur)),
        stake: partial ? money(left(bet.stake.minor), cur) : bet.stake,
        originalStake: partial ? (bet.originalStake ?? bet.stake) : bet.originalStake,
        potentialReturn: partial ? money(left(bet.potentialReturn.minor), cur) : bet.potentialReturn,
        settledAt: partial ? undefined : now(),
        cashOut: { available: partial },
      }
      a.cashMinor += take
      a.withdrawableMinor += take
      const receipt = shown(updated)
      await store.commit([
        { op: 'set', key: k.bet(c.userId, bet.betId), value: updated },
        { op: 'del', key: k.offer(c.userId, input.offerId) },
        ...(partial ? [] : [{ op: 'set', key: k.open(c.userId), value: (await openBetIds(c.userId)).filter((id) => id !== bet.betId) } as const]),
        { op: 'set', key: k.account(c.userId), value: a },
        statementLine(c.userId, 'cash_out', money(take, cur), `Cash out${partial ? ' (partial)' : ''}`, bet.reference, a.cashMinor),
        { op: 'set', key, value: { betId: bet.betId, result: receipt } satisfies Done, ttlSeconds: IDEM_TTL },
      ])
      return receipt
    })
  }
}

// Representative bet365 promotion shapes. bet365's promotions service supplies the real ones.
function promotionsFor(currency: string, format: OddsFormat): Promotion[] {
  const m = (minor: number) => money(minor, currency)
  return [
    {
      id: 'PROMO-PARLAY-BOOST',
      type: 'parlay_boost',
      title: 'Parlay Boost',
      description: 'Extra winnings on pre-match parlays: from 2.5% on 2 legs up to 100% on 20 legs.',
      optInRequired: false,
      terms: { minLegs: 2, summary: 'Pre-match parlays of 2 to 20 legs; legs shorter than -1000 don\'t count. Boost paid in cash on top of winnings.' },
    },
    {
      id: 'PROMO-EARLY-PAYOUT-NFL',
      type: 'early_payout',
      title: 'NFL Early Payout',
      description: 'Money line bets are paid out as winners if your team goes 17 points ahead (NBA 20, MLB 5 runs, NHL 3 goals).',
      optInRequired: false,
      terms: { sports: ['american_football'], summary: 'Pre-match NFL money line singles. Paid as a winner when your team leads by 17 points at any point.' },
    },
    {
      id: 'PROMO-EARLY-PAYOUT-SOCCER',
      type: 'early_payout',
      title: '2 Goals Ahead Early Payout',
      description: 'Full Time Result singles are paid as winners if your team goes two goals ahead.',
      optInRequired: false,
      terms: { sports: ['soccer'], summary: 'Pre-match Full Time Result singles on eligible leagues.' },
    },
    {
      id: 'PROMO-BET-BOOST',
      type: 'bet_boost',
      title: 'Bet Boost',
      description: 'Boosted prices on selected markets, marked as Bet Boost on the selection.',
      optInRequired: false,
      terms: { maxStake: m(5_000), summary: 'Boosted price applies up to the max stake shown on each boost.' },
    },
    {
      id: 'PROMO-NBA-OPTIN',
      type: 'bonus_bet',
      title: 'NBA Bet and Get',
      description: 'Opt in, then place a qualifying NBA bet to receive a bonus bet.',
      optInRequired: true,
      terms: { sports: ['basketball'], minOdds: { decimal: 1.5, american: '-200' }, summary: `Opt in, then bet on an NBA game at ${showPrice(mkPrice(1.5), format)} or longer. Bonus bet stakes are not returned.`, expiresAt: new Date(Date.now() + 3 * 864e5).toISOString() },
    },
  ]
}

export class SandboxPromotions implements PromotionsProvider {
  constructor(private odds?: OddsProvider) {}

  /** Development Bet Boosts: the money line favourite in the next few events, boosted about 10%. */
  async listBoosts(c: Caller | null, q: { sport?: Sport; eventId?: string }): Promise<Boost[]> {
    if (!this.odds) return []
    const currency = c ? (await loadAccount(c)).currency : 'USD'
    const events = q.eventId ? [await this.odds.getEvent(q.eventId)].filter((e): e is NonNullable<typeof e> => !!e) : await this.odds.searchEvents({ sport: q.sport, status: 'pre_match', limit: 4 })
    const out: Boost[] = []
    for (const e of events) {
      const ml = (await this.odds.getMarkets(e.id, { types: ['moneyline', 'result_1x2'] }))[0]
      const fav = ml?.selections.filter((s) => s.status === 'open').sort((a, b) => a.price.decimal - b.price.decimal)[0]
      if (!fav) continue
      out.push({ id: `BOOST-${fav.id}`, selectionId: fav.id, eventId: e.id, eventName: e.name, label: fav.label, price: fav.price, boostedPrice: boostOf(fav.price.decimal), maxStake: money(5_000, currency), expiresAt: e.startsAt })
    }
    return out
  }

  async listPromotions(c: Caller | null, q: { eventId?: string; sport?: string }) {
    const currency = c ? (await loadAccount(c)).currency : 'USD'
    const format = c ? (await new SandboxAccounts().getAccount(c)).oddsFormat : 'decimal'
    const optins = c ? ((await getStore().get<string[]>(k.optins(c.userId))) ?? []) : []
    return promotionsFor(currency, format)
      .filter((p) => !q.sport || !p.terms.sports || p.terms.sports.includes(q.sport))
      .map((p) => (p.optInRequired && c ? { ...p, optedIn: optins.includes(p.id) } : p))
  }
  async listBonusBets(c: Caller) {
    return (await loadAccount(c)).bonusBets.filter((b) => !b.expiresAt || Date.parse(b.expiresAt) > Date.now())
  }
  async optIn(c: Caller, promotionId: string) {
    const promo = (await this.listPromotions(c, {})).find((p) => p.id === promotionId)
    if (!promo) throw new Bet365Error('NOT_FOUND', 'No promotion with that id is available to this account.')
    if (!promo.optInRequired) return promo
    await underLock(c.userId, async () => {
      const optins = (await getStore().get<string[]>(k.optins(c.userId))) ?? []
      await getStore().set(k.optins(c.userId), [...new Set([...optins, promotionId])])
    })
    return { ...promo, optedIn: true }
  }
  async applyBoost(c: Caller, boostId: string, quote: Quote) {
    if (boostId.startsWith('BOOST-')) {
      const selectionId = boostId.slice(6)
      if (quote.betType !== 'single' || quote.legs.length !== 1 || quote.legs[0].selectionId !== selectionId) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'A Bet Boost applies to a single on its own selection.')
      // Only a boost listBoosts offers, which lasts until its event starts.
      const offered = (await this.listBoosts(c, { eventId: quote.legs[0].eventId })).find((b) => b.id === boostId)
      if (!offered || quote.legs[0].inPlay || !(offered.expiresAt && Date.parse(offered.expiresAt) > Date.now())) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That Bet Boost is not on offer.')
      if (quote.totalStake.minor > 5_000) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `Bet Boost max stake is ${money(5_000, quote.totalStake.currency).display}.`)
      const boostedPrice = boostOf(quote.legs[0].price.decimal)
      const slip = { betType: quote.betType, prices: [quote.legs[0].price], stake: quote.totalStake, stakeReturned: true }
      const extra = betReturn({ ...slip, boost: { id: boostId, boostedPrice } }).minor - betReturn(slip).minor
      const format = (await new SandboxAccounts().getAccount(c)).oddsFormat
      return { id: boostId, description: `Bet Boost ${showPrice(quote.legs[0].price, format)} → ${showPrice(boostedPrice, format)}`, boostedPrice, extraReturn: money(Math.max(0, extra), quote.totalStake.currency) }
    }
    if (boostId !== PARLAY_BOOST) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That boost does not apply to this slip.')
    if (quote.betType !== 'parlay' || quote.legs.length < 2 || !quote.combinedPrice) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'Parlay Boost needs a parlay of 2 or more legs.')
    if (quote.legs.some((l) => l.inPlay)) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'Parlay Boost is for pre-match parlays.')
    const prices = quote.legs.map((l) => l.price)
    const rate = parlayBoostRate(prices)
    if (!rate) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `Parlay Boost needs 2 or more legs at ${showPrice(mkPrice(1.1), (await new SandboxAccounts().getAccount(c)).oddsFormat)} or longer.`)
    // The boost is the winnings before any bonus bet stake comes off, so it is worked out on the whole return.
    const slip = { betType: quote.betType, prices, stake: quote.totalStake, stakeReturned: true }
    const extra = betReturn({ ...slip, boost: { id: boostId } }).minor - betReturn(slip).minor
    return { id: boostId, description: `Parlay Boost +${Math.round(rate / 1_000)}% on winnings`, extraReturn: money(extra, quote.totalStake.currency) }
  }
}

interface SaferState {
  limits: SaferGambling['limits']
  timeOutUntil?: string
  selfExcluded: boolean
  realityCheckMinutes: number
}

const PERIOD_MS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5 }

export class SandboxSaferGambling implements SaferGamblingProvider {
  private async state(c: Caller): Promise<SaferState> {
    return (await getStore().get<SaferState>(k.safer(c.userId))) ?? { limits: [], selfExcluded: false, realityCheckMinutes: 60 }
  }
  async getStatus(c: Caller): Promise<SaferGambling> {
    const s = await this.state(c)
    const a = await loadAccount(c)
    // The synthetic season's stakes count towards the customer's own limits, as its statement shows
    // them; not towards the assistant allowance, as none was staked through an assistant.
    const stakes = [...(await stakesOf(c.userId)), ...historyOf(c.userId, a).bets.map((b) => ({ at: b.placedAt, minor: b.stake.minor, assistant: false }))]
    // A loss limit counts net losses on the statement: stakes less returns in the period, so an open
    // bet's stake counts as lost until it pays out. A statement too long to add up over the period
    // (getActivitySummary refuses) leaves the loss unknown: the limit gets no figures, and
    // assertCanBet refuses any stake under it.
    const lostWithin = (period: keyof typeof PERIOD_MS) =>
      new SandboxAccounts().getActivitySummary(c, period).then((sum) => Math.max(0, -sum.net.minor), (e) => (isBet365Error(e) && e.code === 'RESULT_TOO_LARGE' ? null : Promise.reject(e)))
    const limits = await Promise.all(s.limits.map(async (l) => {
      if ((l.type !== 'wager' && l.type !== 'loss') || !l.amount) return l
      const used = l.type === 'wager' ? stakedWithin(stakes, PERIOD_MS[l.period]) : await lostWithin(l.period)
      if (used === null) return l
      return { ...l, used: money(used, a.currency), remaining: money(Math.max(0, l.amount.minor - used), a.currency) }
    }))
    const timeOut = s.timeOutUntil && Date.parse(s.timeOutUntil) > Date.now() ? s.timeOutUntil : undefined
    return { limits, timeOutUntil: timeOut, selfExcluded: s.selfExcluded, realityCheckMinutes: s.realityCheckMinutes, helpline: helplineFor(a.jurisdiction), toolsUrl: bet365Links().saferGambling }
  }
  async assertCanBet(c: Caller, stake: Money) {
    const st = await this.getStatus(c)
    if (st.selfExcluded) throw new Bet365Error('SELF_EXCLUDED')
    if (st.timeOutUntil) throw new Bet365Error('TIMED_OUT', `The account is on a time-out until ${st.timeOutUntil}.`)
    for (const l of st.limits) {
      const period = { day: 'daily', week: 'weekly', month: 'monthly' }[l.period]
      if (l.type === 'loss' && !l.remaining) throw new Bet365Error('LIMIT_REACHED', `The ${period} loss limit can't be checked: the development account's statement no longer goes back over the period.`)
      if (l.type !== 'deposit' && l.remaining && stake.minor > l.remaining.minor)
        throw new Bet365Error('LIMIT_REACHED', `This stake would go over the ${period} ${l.type} limit (${l.remaining.display} left).`)
    }
  }
  async restrict(c: Caller, r: Restriction) {
    // Under the lock from a fresh read, so two restrictions at once both stick.
    await underLock(c.userId, async () => {
      const s = await this.state(c)
      if (r.kind === 'reality_check') {
        // More frequent reminders only; making them rarer happens in bet365's own app.
        if (s.realityCheckMinutes && r.minutes > s.realityCheckMinutes) throw new Bet365Error('TIGHTEN_ONLY')
        s.realityCheckMinutes = r.minutes
      } else if (r.kind === 'time_out') {
        // A new time-out never shortens one already running.
        const until = Date.now() + r.days * 864e5
        s.timeOutUntil = new Date(Math.max(until, s.timeOutUntil ? Date.parse(s.timeOutUntil) : 0)).toISOString()
      } else {
        const existing = s.limits.find((l) => l.type === r.type && l.period === r.period)
        if (existing?.amount && r.amount.minor > existing.amount.minor)
          throw new Bet365Error('TIGHTEN_ONLY')
        s.limits = [...s.limits.filter((l) => l !== existing), { type: r.type, period: r.period, amount: r.amount }]
      }
      await getStore().set(k.safer(c.userId), s)
    })
    return this.getStatus(c)
  }
}

/**
 * Start or end a development account's self-exclusion, as bet365's own tools do. Starting one
 * deletes the customer's alerts and the record of what they were sent, at that moment and in the
 * same commit, whether or not anything reads the alerts while it lasts; ending one brings nothing
 * back. Every self-exclusion in the sandbox goes through here. (./alerts.ts also deletes them on any
 * read during an exclusion, as a second line of defence.)
 */
export async function setSandboxSelfExclusion(userId: string, excluded: boolean) {
  // The ledger lock, as for every safer-gambling change, then the alerts' own: a read of the alerts
  // part way through (./alerts.ts) would otherwise write them back after they were deleted.
  await underLock(userId, () =>
    withLock(`alerts:${userId}`, async () => {
      const s = (await getStore().get<SaferState>(k.safer(userId))) ?? { limits: [], selfExcluded: false, realityCheckMinutes: 60 }
      const gone: StoreWrite[] = excluded ? [{ op: 'del', key: k.alerts(userId) }, { op: 'del', key: k.alertLog(userId) }] : []
      await getStore().commit([{ op: 'set', key: k.safer(userId), value: { ...s, selfExcluded: excluded } satisfies SaferState }, ...gone])
    }),
  )
}

export class SandboxLocation implements LocationProvider {
  async getVerifiedLocation(c: Caller): Promise<VerifiedLocation> {
    const hit = await getStore().get<VerifiedLocation>(k.location(c.userId))
    if (hit?.expiresAt && Date.parse(hit.expiresAt) > Date.now()) return hit
    return { jurisdiction: (await loadAccount(c)).jurisdiction, verified: false }
  }
}

/**
 * Called by the confirmation page. In production the confirmation surface runs bet365's certified
 * geolocation on the customer's device; development has no such check, so it records the account's
 * jurisdiction and says so in `method`.
 */
export async function recordSandboxLocationCheck(userId: string) {
  const a = await getStore().get<SandboxAccount>(k.account(userId))
  const loc: VerifiedLocation = {
    jurisdiction: a?.jurisdiction ?? null,
    verified: !!a,
    checkedAt: now(),
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    method: 'development: taken from the account, no device check',
  }
  await getStore().set(k.location(userId), loc, 600)
  return loc
}
