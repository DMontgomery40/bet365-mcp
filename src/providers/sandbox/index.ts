// Development sandbox: a real ledger for development accounts, so every account and betting tool
// works end to end before bet365's services are wired. Accounts are created by the development
// sign-in (see app/oauth), each with the jurisdiction chosen there. State lives in the store
// (Redis when configured), never in a single function's memory.
//
// It is deliberately strict where production is strict: funds, limits, time-outs, idempotency,
// price checks and cash-out offers all behave like the real thing would. It does not settle bets.
import { Bet365Error } from '../../canonical/errors'
import { addMoney, decimalOf, money, parlayDecimal, parlayPrice, parlayReturn, returnFor, showPrice } from '../../canonical/price'
import type { Account, ActivitySummary, AssistantAllowance, Balance, Bet, BetType, Boost, BonusBet, CashOutOffer, Money, OddsFormat, Promotion, Quote, SaferGambling, Transaction } from '../../canonical/schemas'
import { getStore, withLock } from '../../store'
import { currencyFor, helplineFor } from '../../jurisdiction'
import { bet365Links } from '../../config'
import { price as mkPrice } from '../../canonical/price'
import type { Sport } from '../../canonical/schemas'
import type {
  AccountProvider, AllowanceChange, BetHistoryQuery, BettingProvider, Caller, LocationProvider, OddsProvider, PlaceBetInput, PromotionsProvider,
  Restriction, SaferGamblingProvider, VerifiedLocation,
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
}

/** Append a line to the development account statement. */
async function record(userId: string, type: Transaction['type'], amount: Money, description: string, reference?: string, balanceAfterMinor?: number) {
  const t: Transaction = { id: rid('T'), type, amount, at: new Date().toISOString(), description, reference, balanceAfter: balanceAfterMinor === undefined ? undefined : money(balanceAfterMinor, amount.currency) }
  await getStore().push(k.tx(userId), t, 1000)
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
  await getStore().set(k.account(userId), acct)
  await record(userId, 'deposit', money(50_000, currency), 'Development account funding', undefined, 50_000)
  return acct
}

async function loadAccount(c: Caller): Promise<SandboxAccount> {
  const acct = await getStore().get<SandboxAccount>(k.account(c.userId))
  if (acct) return acct
  // Development account ids carry their location (dev.GB.x1y2...): rebuild after a store reset.
  const jurisdiction = c.userId.split('.')[1]
  if (c.userId.startsWith('dev.') && jurisdiction) return createSandboxAccount(c.userId, jurisdiction, undefined, { history: true })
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
    const open = (await getStore().list<Bet>(k.bets(c.userId), 200)).filter((b) => b.status === 'open' || b.status === 'partially_cashed_out')
    const pending = open.filter((b) => !b.bonusBetUsed).reduce((s, b) => s + b.stake.minor, 0)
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
    const since = Date.now() - 864e5
    const bets = await getStore().list<Bet>(k.bets(c.userId), 500)
    const used = bets.filter((b) => b.channel?.startsWith('assistant') && !b.bonusBetUsed && Date.parse(b.placedAt) > since).reduce((t, b) => t + b.stake.minor, 0)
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
    return this.getAssistantAllowance(c)
  }
  async setOddsFormat(c: Caller, format: OddsFormat) {
    const a = await loadAccount(c)
    a.oddsFormat = format
    await saveAccount(c, a)
    return this.getAccount(c)
  }
  /** The live statement plus the lines the synthetic season implies, newest first. */
  private async statement(c: Caller, a: SandboxAccount): Promise<Transaction[]> {
    const live = await getStore().list<Transaction>(k.tx(c.userId), 1000)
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
    const tx = (await this.statement(c, a)).filter((t) => Date.parse(t.at) >= from)
    const sum = (types: Transaction['type'][]) => tx.filter((t) => types.includes(t.type)).reduce((s, t) => s + Math.abs(t.amount.minor), 0)
    const staked = sum(['bet'])
    const returned = sum(['win', 'cash_out', 'refund'])
    const m = (n: number) => money(n, a.currency)
    return { period, from: new Date(from).toISOString(), to: now(), staked: m(staked), returned: m(returned), net: m(returned - staked), deposits: m(sum(['deposit'])), withdrawals: m(sum(['withdrawal'])), betCount: tx.filter((t) => t.type === 'bet').length }
  }
  async suggestionsAllowed(c: Caller) {
    const a = await loadAccount(c)
    return a.status === 'active' && a.suggestionsAllowed !== false
  }
  links() {
    return bet365Links()
  }
}

/** Development stand-in for the customer's marketing consent and bet365's flags. */
export async function setSandboxSuggestionsAllowed(userId: string, allowed: boolean) {
  const a = await getStore().get<SandboxAccount>(k.account(userId))
  if (a) await getStore().set(k.account(userId), { ...a, suggestionsAllowed: allowed })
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
  await getStore().set(k.allowance(userId), { ...DEFAULT_ALLOWANCE, ...Object.fromEntries(Object.entries(choice).filter(([, v]) => v !== undefined)) })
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
    // One customer's ledger changes one at a time: check, debit and record happen under a lock.
    return withLock(`ledger:${c.userId}`, async () => {
      const store = getStore()
      const existing = await this.findByIdempotencyKey(c, input.idempotencyKey)
      if (existing) return existing
      const q = input.quote
      const a = await loadAccount(c)
      const stake = q.totalStake
      let bonusBetUsed = false
      if (q.bonusBet) {
        const i = a.bonusBets.findIndex((b) => b.id === q.bonusBet!.id)
        if (i < 0) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That bonus bet is no longer available.')
        a.bonusBets.splice(i, 1)
        bonusBetUsed = true
      } else {
        if (a.cashMinor < stake.minor) throw new Bet365Error('INSUFFICIENT_FUNDS', `Balance is ${money(a.cashMinor, a.currency).display}; the slip needs ${stake.display}.`)
        a.cashMinor -= stake.minor
        a.withdrawableMinor = Math.max(0, Math.min(a.withdrawableMinor, a.cashMinor))
      }
      const prices = input.legs.map((l) => l.price)
      const combined = q.betType === 'parlay' ? parlayPrice(prices) : q.betType === 'single' && input.legs.length === 1 ? prices[0] : q.combinedPrice
      // Returns come from the legs' true prices; the combined price is rounded for showing.
      const potentialReturn =
        q.betCount !== 1 || !combined ? q.potentialReturn
        : q.boost?.boostedPrice ? returnFor(stake, q.boost.boostedPrice)
        : q.betType === 'parlay' ? parlayReturn(stake, prices)
        : returnFor(stake, combined)
      const bet: Bet = {
        betId: rid('B'),
        reference: rid('').slice(0, 10),
        betType: q.betType,
        status: 'open',
        legs: input.legs.map((l) => ({ ...l, result: 'open' as const })),
        stake,
        price: combined,
        potentialReturn: bonusBetUsed ? money(potentialReturn.minor - stake.minor, stake.currency) : potentialReturn,
        placedAt: now(),
        cashOut: { available: !bonusBetUsed && q.betType !== 'round_robin' && q.betType !== 'system' },
        bonusBetUsed,
        channel: input.channel,
      }
      // Key (pointing at the bet id) first, then the bet, then the money: a retry after a crash
      // finds the bet instead of placing a second one.
      await store.set(k.idem(c.userId, input.idempotencyKey), { betId: bet.betId, at: now() }, 86400 * 30)
      await store.set(k.bet(c.userId, bet.betId), bet)
      await store.push(k.bets(c.userId), bet)
      await saveAccount(c, a)
      if (!bonusBetUsed) await record(c.userId, 'bet', money(-stake.minor, stake.currency), `${bet.betType.replace(/_/g, ' ')}: ${bet.legs.map((l) => l.label).join(' + ')}`, bet.reference, a.cashMinor)
      return bet
    })
  }

  async findByIdempotencyKey(c: Caller, key: string) {
    const hit = await getStore().get<{ betId: string | null }>(k.idem(c.userId, key))
    return hit?.betId ? this.getBet(c, hit.betId) : null
  }

  async getBet(c: Caller, betId: string) {
    const live = await getStore().get<Bet>(k.bet(c.userId, betId))
    if (live || !betId.startsWith('H')) return live
    // A bet from the synthetic season: listed by listBets, so it has to be findable here too.
    const a = await getStore().get<SandboxAccount>(k.account(c.userId))
    return (a && historyOf(c.userId, a).bets.find((b) => b.betId === betId)) || null
  }

  async listBets(c: Caller, q: BetHistoryQuery) {
    const ids = (await getStore().list<Bet>(k.bets(c.userId), 500)).map((b) => b.betId)
    const live = (await Promise.all(ids.map((id) => this.getBet(c, id)))).filter((b): b is Bet => !!b)
    const open = (b: Bet) => b.status === 'open' || b.status === 'pending' || b.status === 'partially_cashed_out'
    const at = (b: Bet) => Date.parse(b.placedAt)
    // Newest first, ties broken by id, so paging never skips bets that share a timestamp.
    const newestFirst = (x: { placedAt: string; betId: string }, y: { placedAt: string; betId: string }) => Date.parse(y.placedAt) - Date.parse(x.placedAt) || (x.betId < y.betId ? 1 : x.betId > y.betId ? -1 : 0)
    return [...live, ...historyOf(c.userId, await loadAccount(c)).bets]
      .filter((b) => (q.status === 'all' ? true : q.status === 'open' ? open(b) : !open(b)))
      .filter((b) => (!q.from || at(b) >= Date.parse(q.from)) && (!q.to || at(b) < Date.parse(q.to)))
      .filter((b) => !q.settledFrom || (!!b.settledAt && Date.parse(b.settledAt) >= Date.parse(q.settledFrom)))
      .filter((b) => !q.sport || b.legs.some((l) => l.sport === q.sport))
      .filter((b) => !q.result || b.status === q.result)
      .sort(newestFirst)
      .filter((b) => !q.after || newestFirst(q.after, b) < 0)
      .slice(0, q.limit)
  }

  /** bet365's Edit Bet, as one ledger operation: close the bet at its value and stake that on the kept legs. */
  async editBet(c: Caller, input: { betId: string; removeSelectionIds: string[]; minValue?: Money; maxValue?: Money; idempotencyKey: string }): Promise<Bet> {
    return withLock(`ledger:${c.userId}`, async () => {
      const store = getStore()
      // The same key the edited bet is found by afterwards (findByIdempotencyKey).
      const done = await this.findByIdempotencyKey(c, input.idempotencyKey)
      if (done) return done
      const bet = await this.getBet(c, input.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
      const kept = bet.legs.filter((l) => !input.removeSelectionIds.includes(l.selectionId))
      if (!kept.length || kept.length === bet.legs.length) throw new Bet365Error('INVALID_COMBINATION', 'An edit removes some legs and keeps at least one.')
      const { amount: value, reason } = await this.valueNow(bet)
      if (!value) throw new Bet365Error('CASH_OUT_UNAVAILABLE', reason)
      if (input.minValue && value.minor < input.minValue.minor) throw new Bet365Error('PRICE_CHANGED', `The bet's value dropped to ${value.display}.`)
      if (input.maxValue && value.minor > input.maxValue.minor) throw new Bet365Error('STAKE_TOO_HIGH', `The bet's value rose to ${value.display}, above the ${input.maxValue.display} this edit may stake.`)
      const current = await this.odds.resolveSelections(kept.map((l) => l.selectionId))
      const legs = kept.map((l) => {
        const now = current.get(l.selectionId)
        if (!now || now.selection.status !== 'open' || now.market.status !== 'open') throw new Bet365Error('SELECTION_SUSPENDED', `Suspended: ${l.label}.`)
        return { ...l, price: now.selection.price, inPlay: now.event.status === 'in_play', result: 'open' as const }
      })
      const prices = legs.map((l) => l.price)
      const a = await loadAccount(c)
      const closed: Bet = { ...bet, status: 'cashed_out', returned: addMoney(bet.returned ?? money(0, value.currency), value), settledAt: now(), cashOut: { available: false }, autoCashOutAt: undefined }
      const edited: Bet = {
        betId: rid('B'),
        reference: rid('').slice(0, 10),
        betType: legs.length > 1 ? 'parlay' : 'single',
        status: 'open',
        legs,
        stake: value,
        price: legs.length > 1 ? parlayPrice(prices) : prices[0],
        potentialReturn: legs.length > 1 ? parlayReturn(value, prices) : returnFor(value, prices[0]),
        placedAt: now(),
        cashOut: { available: true },
        bonusBetUsed: false,
        // The same money re-staked, not a new stake: it doesn't count again towards the daily allowance.
        channel: `edit:${bet.channel ?? 'bet365'}`,
      }
      // Key first, then both bets: a retry after a crash finds the edited bet instead of editing twice.
      await store.set(k.idem(c.userId, input.idempotencyKey), { betId: edited.betId, at: now() }, 86400 * 30)
      await store.set(k.bet(c.userId, bet.betId), closed)
      await store.set(k.bet(c.userId, edited.betId), edited)
      await store.push(k.bets(c.userId), edited)
      await record(c.userId, 'cash_out', value, `Edit Bet: ${bet.reference} closed at its value`, bet.reference, a.cashMinor + value.minor)
      await record(c.userId, 'bet', money(-value.minor, value.currency), `Edit Bet: ${edited.betType}: ${legs.map((l) => l.label).join(' + ')}`, edited.reference, a.cashMinor)
      return edited
    })
  }

  async setAutoCashOut(c: Caller, betId: string, target: Money | null): Promise<Bet> {
    return withLock(`ledger:${c.userId}`, async () => {
      const bet = await this.getBet(c, betId)
      if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
      if (bet.status !== 'open' && bet.status !== 'partially_cashed_out') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${bet.status.replace(/_/g, ' ')}.`)
      if (!bet.cashOut?.available) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'Cash out is not offered on this bet.')
      if (target && target.minor >= bet.potentialReturn.minor) throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The target must be below the potential return (${bet.potentialReturn.display}).`)
      // bet365 runs the rule; the development sandbox records it and does not trigger it.
      const updated: Bet = { ...bet, autoCashOutAt: target ?? undefined }
      await getStore().set(k.bet(c.userId, bet.betId), updated)
      return updated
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
    const bet = await this.getBet(c, betId)
    if (!bet) throw new Bet365Error('NOT_FOUND', 'No bet with that id on this account.')
    const { amount, reason } = await this.valueNow(bet)
    if (!amount) return { offerId: 'none', betId, available: false, partialAllowed: false, reason }
    const offer: CashOutOffer = { offerId: rid('CO'), betId, available: true, amount, partialAllowed: true, minPartialStake: money(100, bet.stake.currency), expiresAt: new Date(Date.now() + 30_000).toISOString() }
    await getStore().set(k.offer(c.userId, offer.offerId), offer, 60)
    return offer
  }

  async cashOut(c: Caller, input: { betId: string; offerId: string; amount?: Money; idempotencyKey: string }): Promise<Bet> {
    return withLock(`ledger:${c.userId}`, async () => {
      const store = getStore()
      const done = await store.get<{ betId: string }>(k.idem(c.userId, `cashout:${input.idempotencyKey}`))
      if (done) return (await this.getBet(c, done.betId))!
      const offer = await store.get<CashOutOffer>(k.offer(c.userId, input.offerId))
      if (!offer || offer.betId !== input.betId || !offer.amount) throw new Bet365Error('CASH_OUT_UNAVAILABLE', 'That cash out offer has expired. Get a new one with get_cash_out_offer.')
      const bet = await this.getBet(c, input.betId)
      if (!bet) throw new Bet365Error('NOT_FOUND')
      if (bet.status !== 'open' && bet.status !== 'partially_cashed_out') throw new Bet365Error('CASH_OUT_UNAVAILABLE', `The bet is ${bet.status.replace(/_/g, ' ')}.`)
      const full = offer.amount.minor
      const take = input.amount ? Math.min(input.amount.minor, full) : full
      const fraction = take / full
      const a = await loadAccount(c)
      const partial = fraction < 0.999
      const updated: Bet = {
        ...bet,
        status: partial ? 'partially_cashed_out' : 'cashed_out',
        returned: addMoney(bet.returned ?? money(0, bet.stake.currency), money(take, bet.stake.currency)),
        stake: partial ? money(Math.round(bet.stake.minor * (1 - fraction)), bet.stake.currency) : bet.stake,
        originalStake: partial ? (bet.originalStake ?? bet.stake) : bet.originalStake,
        potentialReturn: partial ? money(Math.round(bet.potentialReturn.minor * (1 - fraction)), bet.stake.currency) : bet.potentialReturn,
        settledAt: partial ? undefined : now(),
        cashOut: { available: partial },
      }
      await store.set(k.bet(c.userId, bet.betId), updated)
      await store.del(k.offer(c.userId, input.offerId))
      a.cashMinor += take
      a.withdrawableMinor += take
      await saveAccount(c, a)
      await record(c.userId, 'cash_out', money(take, bet.stake.currency), `Cash out${partial ? ' (partial)' : ''}`, bet.reference, a.cashMinor)
      await store.set(k.idem(c.userId, `cashout:${input.idempotencyKey}`), { betId: bet.betId }, 86400 * 30)
      return updated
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
    const optins = (await getStore().get<string[]>(k.optins(c.userId))) ?? []
    await getStore().set(k.optins(c.userId), [...new Set([...optins, promotionId])])
    return { ...promo, optedIn: true }
  }
  async applyBoost(c: Caller, boostId: string, quote: Quote) {
    if (boostId.startsWith('BOOST-')) {
      const selectionId = boostId.slice(6)
      if (quote.betType !== 'single' || quote.legs.length !== 1 || quote.legs[0].selectionId !== selectionId) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'A Bet Boost applies to a single on its own selection.')
      if (quote.totalStake.minor > 5_000) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `Bet Boost max stake is ${money(5_000, quote.totalStake.currency).display}.`)
      const boostedPrice = boostOf(quote.legs[0].price.decimal)
      const extra = returnFor(quote.totalStake, boostedPrice).minor - quote.potentialReturn.minor
      const format = (await new SandboxAccounts().getAccount(c)).oddsFormat
      return { id: boostId, description: `Bet Boost ${showPrice(quote.legs[0].price, format)} → ${showPrice(boostedPrice, format)}`, boostedPrice, extraReturn: money(Math.max(0, extra), quote.totalStake.currency) }
    }
    if (boostId !== 'PROMO-PARLAY-BOOST') throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'That boost does not apply to this slip.')
    if (quote.betType !== 'parlay' || quote.legs.length < 2 || !quote.combinedPrice) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', 'Parlay Boost needs a parlay of 2 or more legs.')
    // Shape from bet365's published US Parlay Boost (2.5% at 2 legs up to 100% at 20; legs shorter
    // than -1000 don't count). bet365's promotions service supplies the real table.
    const counted = quote.legs.filter((l) => l.price.decimal >= 1.1).length
    if (counted < 2) throw new Bet365Error('PROMOTION_NOT_ELIGIBLE', `Parlay Boost needs 2 or more legs at ${showPrice(mkPrice(1.1), (await new SandboxAccounts().getAccount(c)).oddsFormat)} or longer.`)
    const pct = counted === 2 ? 0.025 : counted === 3 ? 0.05 : Math.min(1, 0.1 + (counted - 4) * 0.05625)
    const winnings = quote.potentialReturn.minor - quote.totalStake.minor
    const extra = Math.floor(winnings * pct)
    return { id: boostId, description: `Parlay Boost +${Math.round(pct * 100)}% on winnings`, extraReturn: money(extra, quote.totalStake.currency) }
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
    const bets = await getStore().list<Bet>(k.bets(c.userId), 500)
    const limits = s.limits.map((l) => {
      if (l.type !== 'wager' || !l.amount) return l
      const used = bets.filter((b) => !b.bonusBetUsed && Date.now() - Date.parse(b.placedAt) < PERIOD_MS[l.period]).reduce((t, b) => t + b.stake.minor, 0)
      return { ...l, used: money(used, a.currency), remaining: money(Math.max(0, l.amount.minor - used), a.currency) }
    })
    const timeOut = s.timeOutUntil && Date.parse(s.timeOutUntil) > Date.now() ? s.timeOutUntil : undefined
    return { limits, timeOutUntil: timeOut, selfExcluded: s.selfExcluded, realityCheckMinutes: s.realityCheckMinutes, helpline: helplineFor(a.jurisdiction), toolsUrl: bet365Links().saferGambling }
  }
  async assertCanBet(c: Caller, stake: Money) {
    const st = await this.getStatus(c)
    if (st.selfExcluded) throw new Bet365Error('SELF_EXCLUDED')
    if (st.timeOutUntil) throw new Bet365Error('TIMED_OUT', `The account is on a time-out until ${st.timeOutUntil}.`)
    for (const l of st.limits)
      if (l.type === 'wager' && l.remaining && stake.minor > l.remaining.minor)
        throw new Bet365Error('LIMIT_REACHED', `This stake would go over the ${{ day: 'daily', week: 'weekly', month: 'monthly' }[l.period]} wager limit (${l.remaining.display} left).`)
  }
  async restrict(c: Caller, r: Restriction) {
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
    return this.getStatus(c)
  }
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
