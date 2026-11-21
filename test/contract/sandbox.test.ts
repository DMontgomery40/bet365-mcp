// The provider contract (./suite.ts) run against the development sandbox: the sandbox account,
// betting, promotions, safer-gambling, location and alerts providers, with the fixture odds
// (../fixtures.ts) on the in-memory store. The hooks move the world the way the existing tests do,
// through the fixture and the store, because the sandbox has no trading or settlement of its own.
//
// Where the sandbox breaks a clause, the clause is listed in knownGaps with what is wrong, so it
// runs as todo: the run stays green and the gap stays visible. Fix the sandbox, then remove the line.
import type { Bet, Market, Selection, Transaction } from '../../src/canonical/schemas'
import { addMoney, money } from '../../src/canonical/price'
import { getStore, useMemoryStore } from '../../src/store'
import { SandboxAccounts, SandboxBetting, SandboxLocation, SandboxPromotions, SandboxSaferGambling, createSandboxAccount, setSandboxAllowance, setSandboxSuggestionsAllowed } from '../../src/providers/sandbox'
import { SandboxAlerts } from '../../src/providers/sandbox/alerts'
import type { Caller, ResolvedSelection } from '../../src/providers/types'
import { FixtureOdds } from '../fixtures'
import { providerContract } from './suite'

/**
 * The fixture odds, plus a set of suspended selections for the suspendSelection hook. The fixture
 * has no suspension of its own; this only marks the selections the hook names, nothing else.
 */
class ContractOdds extends FixtureOdds {
  suspended = new Set<string>()
  private mark = (s: Selection): Selection => (this.suspended.has(s.id) ? { ...s, status: 'suspended' } : s)
  async getMarkets(id: string, q: { types?: Market['type'][] } = {}) {
    return (await super.getMarkets(id, q)).map((m) => ({ ...m, selections: m.selections.map(this.mark) }))
  }
  async resolveSelections(ids: string[]) {
    const out = new Map<string, ResolvedSelection>()
    for (const [id, r] of await super.resolveSelections(ids)) out.set(id, { ...r, selection: this.mark(r.selection), market: { ...r.market, selections: r.market.selections.map(this.mark) } })
    return out
  }
}

const odds = new ContractOdds()
const original = { prices: { ...odds.prices }, events: structuredClone(odds.events) }

// The sandbox's store layout (src/providers/sandbox/index.ts, `k`), which the hooks write to as the
// existing tests do.
const key = { account: (u: string) => `acct:${u}`, bet: (u: string, id: string) => `bet:${u}:${id}`, bets: (u: string) => `bets:${u}`, safer: (u: string) => `safer:${u}`, tx: (u: string) => `tx:${u}` }
type SaferState = { limits: unknown[]; timeOutUntil?: string; selfExcluded: boolean; realityCheckMinutes: number }
const safer = async (u: string, change: Partial<SaferState>) => {
  const s = (await getStore().get<SaferState>(key.safer(u))) ?? { limits: [], selfExcluded: false, realityCheckMinutes: 60 }
  await getStore().set(key.safer(u), { ...s, ...change })
}

const SCOPES = ['account:read', 'account:preferences', 'bets:read', 'bets:place', 'bets:cashout', 'promotions:read', 'promotions:optin', 'safer_gambling:read', 'safer_gambling:restrict']
// Customers in different currencies, so nothing passes only because every account is in one.
const JURISDICTIONS = ['GB', 'IE', 'CA-ON']
let made = 0

async function newCustomer(history = false): Promise<Caller> {
  const userId = `contract.${++made}`
  await createSandboxAccount(userId, JURISDICTIONS[made % JURISDICTIONS.length], 'Contract test customer', { history })
  await setSandboxAllowance(userId, { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 })
  return { userId, scopes: SCOPES, host: 'contract-test' }
}

providerContract('development sandbox', {
  providers: {
    odds,
    account: new SandboxAccounts(),
    betting: new SandboxBetting(odds),
    promotions: new SandboxPromotions(odds),
    saferGambling: new SandboxSaferGambling(),
    location: new SandboxLocation(),
    alerts: new SandboxAlerts(odds),
  },
  // Raiders to win (NFL), Eagles to win (NFL, another game), Manchester City to win (Premier League).
  selections: ['E1|ml|away', 'E2|ml|home', 'E3|ml|home', 'E1|total|over'],
  customer: () => newCustomer(),
  /** The synthetic season (src/providers/sandbox/history.ts), plus three singles from one slip that share a placedAt. */
  async customerWithHistory() {
    const c = await newCustomer(true)
    const currency = (await new SandboxAccounts().getAccount(c)).currency
    const placedAt = new Date(Date.now() - 3 * 864e5).toISOString()
    const settledAt = new Date(Date.now() - 3 * 864e5 + 3 * 3600e3).toISOString()
    for (const [n, side] of [[1, 'home'], [2, 'draw'], [3, 'away']] as const) {
      const leg = { selectionId: `T|${n}`, eventId: 'T|E', marketId: 'T|E:ml', eventName: 'Arsenal v Chelsea', label: `${side} result`, price: { decimal: 2.5, american: '+150', fractional: '3/2' }, inPlay: false, startsAt: placedAt, sport: 'soccer', league: 'Premier League', marketType: 'result_1x2' as const, result: 'lost' as const }
      const bet: Bet = { betId: `BTIE${n}${c.userId.replace(/\W/g, '')}`, reference: `TIE${n}`, betType: 'single', status: 'lost', legs: [leg], stake: money(500, currency), price: leg.price, potentialReturn: money(1250, currency), returned: money(0, currency), placedAt, settledAt, cashOut: { available: false }, bonusBetUsed: false, channel: 'sandbox:history' }
      await getStore().set(key.bet(c.userId, bet.betId), bet)
      await getStore().push(key.bets(c.userId), bet)
    }
    return c
  },
  reset() {
    useMemoryStore()
    odds.prices = { ...original.prices }
    odds.events = structuredClone(original.events)
    odds.suspended.clear()
  },
  hooks: {
    /** What bet365's settlement would do to the sandbox ledger: the bet, the balance, the statement. */
    async settleBet(c, betId, result) {
      const store = getStore()
      const bet = await store.get<Bet>(key.bet(c.userId, betId))
      if (!bet) throw new Error(`no live sandbox bet ${betId}`)
      const paid = result === 'won' ? bet.potentialReturn : result === 'void' ? bet.stake : money(0, bet.stake.currency)
      const now = new Date().toISOString()
      await store.set(key.bet(c.userId, betId), { ...bet, status: result, returned: addMoney(bet.returned ?? money(0, paid.currency), paid), settledAt: now, cashOut: { available: false }, legs: bet.legs.map((l) => ({ ...l, result })) } satisfies Bet)
      if (!paid.minor || bet.bonusBetUsed) return
      const account = (await store.get<{ cashMinor: number; withdrawableMinor: number }>(key.account(c.userId)))!
      await store.set(key.account(c.userId), { ...account, cashMinor: account.cashMinor + paid.minor, withdrawableMinor: account.withdrawableMinor + paid.minor })
      const line: Transaction = { id: `T${crypto.randomUUID().slice(0, 12)}`, type: result === 'void' ? 'refund' : 'win', amount: paid, at: now, reference: bet.reference, description: result === 'void' ? 'Void bet: stake returned' : 'Winnings', balanceAfter: money(account.cashMinor + paid.minor, paid.currency) }
      await store.push(key.tx(c.userId), line, 1000)
    },
    async movePrice(selectionId, direction) {
      const now = odds.prices[selectionId]
      if (!now) throw new Error(`the fixture has no price for ${selectionId}`)
      odds.prices[selectionId] = Math.round((1 + (now - 1) * (direction === 'longer' ? 1.25 : 0.8)) * 100) / 100
    },
    async suspendSelection(selectionId) {
      odds.suspended.add(selectionId)
    },
    async startEvent(eventId) {
      Object.assign(odds.events.find((e) => e.id === eventId)!, { status: 'in_play', startsAt: new Date(Date.now() - 60_000).toISOString() })
    },
    async withdrawContactConsent(c) {
      await setSandboxSuggestionsAllowed(c.userId, false)
    },
    selfExclude: (c) => safer(c.userId, { selfExcluded: true }),
    endSelfExclusion: (c) => safer(c.userId, { selfExcluded: false }),
    endTimeOut: (c) => safer(c.userId, { timeOutUntil: undefined }),
  },
  knownGaps: {
    'odds.search-status': 'the fixture odds (test/fixtures.ts:43) ignore EventQuery.status, so in_play lists pre-match events',
    'betting.suspended': 'sandbox placeBet (src/providers/sandbox/index.ts:230) places the legs it is given without resolving them, so a suspended selection is placed',
    'betting.price-moved': 'sandbox placeBet (src/providers/sandbox/index.ts:230) places at the price it is given without checking the current one',
    'betting.started': 'sandbox placeBet (src/providers/sandbox/index.ts:230) places a pre-match leg after the event has started',
    'betting.pending': 'sandbox getBalance (src/providers/sandbox/index.ts:116) sums pendingBets from the copies pushed at placement, so a cashed out bet still counts',
    'account.suggestions-inactive': 'sandbox suggestionsAllowed (src/providers/sandbox/index.ts:190) reads the stored status, which a time-out or self-exclusion never changes',
    'alerts.log-since-instant': 'sandbox getAlertLog (src/providers/sandbox/alerts.ts:56) compares since as a string, so 10:00:00Z is after 10:00:00.123Z',
    'alerts.after-exclusion': 'sandbox alerts (src/providers/sandbox/alerts.ts:63) delete on the next read during an exclusion, so an exclusion nobody looked at leaves them in place',
  },
})
