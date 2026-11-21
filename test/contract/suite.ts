// The provider contract: the promises the seven interfaces in src/providers/types.ts make in their
// doc comments, and the ones the server leans on, written as tests that run against any
// implementation of them.
//
// test/contract/sandbox.test.ts runs it against the development sandbox. To check bet365's own
// implementation, write a ContractSubject for it and call providerContract with it; the template at
// the bottom of test/contract/internal.test.ts shows how. Each test's name states one clause.
//
// Left out on purpose, because they are the server's job and are tested with the server
// (test/*.test.ts): scopes, jurisdiction rules, the assistant allowance and channel ceilings at
// approval, the re-check of every leg before placeBet is called, and the alert cap and duplicate
// check (src/tools/alerts.ts, under a lock). bet365's alerts service must also hold the cap and
// refuse duplicates across every channel, but that needs bet365's own app to test, not this suite.
import { beforeEach, describe, test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import * as z from 'zod'
import * as S from '../../src/canonical/schemas'
import { isBet365Error, type ErrorCode } from '../../src/canonical/errors'
import { decimalOf, money, parlayPrice, parlayReturn, price as decimalPrice, returnFor, samePrice, shorterThan } from '../../src/canonical/price'
import type { Alert, AlertKind, Bet, Money, Price, Quote, QuotedLeg } from '../../src/canonical/schemas'
import type { BetHistoryQuery, Caller, NewAlert, OddsCapabilities, PlaceBetInput, Providers, ResolvedSelection } from '../../src/providers/types'

// ── What an implementation gives the suite ───────────────────────────────────────────────────

/**
 * Ways to move the world that only the implementation can: bet365's trading, settlement and
 * customer tools. Every hook is optional. A test that needs a hook the subject does not give is
 * reported as skipped, naming the hook; it never passes without having run.
 */
export interface ContractHooks {
  /**
   * Settle one of the customer's open bets as bet365's settlement would: the bet's status and
   * `settledAt`, each leg's result, the return paid into the balance and a line on the statement.
   */
  settleBet?(c: Caller, betId: string, result: 'won' | 'lost' | 'void'): Promise<void>
  /**
   * Move a selection's price shorter or longer by at least one step on bet365's ladder, and by at
   * least 0.01 in decimal odds, as a trader would.
   */
  movePrice?(selectionId: string, direction: 'shorter' | 'longer'): Promise<void>
  /** Suspend one selection: it then reports status `suspended`. */
  suspendSelection?(selectionId: string): Promise<void>
  /** Start an event: from now on it is in play, not pre-match. */
  startEvent?(eventId: string): Promise<void>
  /** The customer withdraws consent to be contacted about betting (marketing) in this channel. */
  withdrawContactConsent?(c: Caller): Promise<void>
  /**
   * Self-exclude the customer, as bet365's own tools do. (Time-outs and limits need no hook: the
   * suite sets them through `SaferGamblingProvider.restrict`, which is part of the contract.)
   */
  selfExclude?(c: Caller): Promise<void>
  /** End the customer's self-exclusion. Only a test environment can; it shows nothing comes back. */
  endSelfExclusion?(c: Caller): Promise<void>
  /** End the customer's time-out now. */
  endTimeOut?(c: Caller): Promise<void>
}

/** Everything the suite needs from one implementation. Nothing here is specific to the sandbox. */
export interface ContractSubject {
  /** The seven providers under test, exactly as the server would be given them. */
  providers: Providers
  /**
   * Open, pre-match selection ids on a quiet test event the suite may bet small stakes on: at least
   * one on each of two or more events. The first selection on the first two events are used most.
   * Their prices should not move during the run except through `hooks.movePrice`.
   */
  selections: string[]
  /**
   * A new customer on every call, never one used before, in a known state: active, identity
   * verified, betting allowed, no limits, no time-out, no bets and no alerts. Fund it with enough
   * for twenty stakes of `stakeMinor`, but modestly: one test stakes one minor unit more than the
   * balance and expects INSUFFICIENT_FUNDS, so the balance must be under any stake ceiling.
   * Give the Caller every scope; providers do not check scopes (the server does).
   */
  customer(): Promise<Caller>
  /**
   * Optional: a new customer in the same state, but with settled bets from the past across more
   * than one sport and result, as a real account has. The bet history tests use it when given (they
   * use a fresh customer and `hooks.settleBet` otherwise). Include two or more bets that share a
   * `placedAt` (several singles from one slip do), or the tie-breaking clause cannot be checked.
   */
  customerWithHistory?(): Promise<Caller>
  /** The stake the suite bets, in minor units. Default: 200, or `betting.capabilities.minStakeMinor` if higher. */
  stakeMinor?: number
  /**
   * Called before every test: put the world back as it was (prices, suspensions, event states),
   * so no test depends on another. Not needed when every hook only touches what its test made.
   */
  reset?(): void | Promise<void>
  /**
   * How long to keep checking for something bet365 does in the background, such as an alert
   * triggering after its bet settles, before failing. Default 0: checked once, at once.
   */
  eventuallyMs?: number
  hooks?: ContractHooks
  /**
   * Clauses this implementation does not keep yet, by clause id (the first argument of each
   * `clause(...)` below), each with one line saying what is wrong. They still run, and are reported
   * as todo, so the run stays green and every gap stays visible. An id that names no clause fails.
   */
  knownGaps?: Record<string, string>
}

// ── Checks shared by the clauses ─────────────────────────────────────────────────────────────

const DAY = 864e5
const CHANNEL = 'assistant:contract-test'
const UNKNOWN = 'contract-test-does-not-exist'
const isOpen = (b: Bet) => b.status === 'open' || b.status === 'pending' || b.status === 'partially_cashed_out'
const newKey = () => `contract-${crypto.randomUUID()}`
const ids = (bets: { betId: string }[]) => bets.map((b) => b.betId)
const at = (iso: string) => Date.parse(iso)

/** The value parses against its canonical schema; the message says what did not. */
function conforms<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const r = schema.safeParse(value)
  if (!r.success) assert.fail(`${what} is not the canonical shape:\n${z.prettifyError(r.error)}`)
  return r.data
}

/** Every amount of money in `value` is whole minor units in `currency`. */
function moneyIn(value: unknown, currency: string, path: string): void {
  if (Array.isArray(value)) value.forEach((v, i) => moneyIn(v, currency, `${path}[${i}]`))
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    if ('minor' in o && 'currency' in o) {
      assert.ok(Number.isInteger(o.minor), `${path}.minor is ${String(o.minor)}: money is whole minor units`)
      assert.equal(o.currency, currency, `${path} is in ${String(o.currency)}, not the account's currency ${currency}`)
    } else for (const [k, v] of Object.entries(o)) moneyIn(v, currency, `${path}.${k}`)
  }
}

/**
 * A price's three formats agree with the one marked exact (`Price.exact`, decimal when absent):
 * the other two are that price rounded for display, not a different price.
 */
function priceAgrees(p: Price, path: string): void {
  if (p.exact === 'fractional') assert.match(p.fractional ?? '', /^\d+\/\d+$/, `${path}: exact is fractional but the fraction is ${p.fractional}`)
  if (p.exact === 'american') assert.match(p.american, /^[+-]\d+$/, `${path}: exact is american but American odds are ${p.american}`)
  const exact = decimalOf(p)
  const profit = exact - 1
  assert.ok(profit > 0, `${path}: the price ${exact} is not above 1`)
  assert.ok(Math.abs(p.decimal - exact) <= 0.005 + 1e-9, `${path}: decimal ${p.decimal} is not the exact price ${exact} rounded`)
  assert.match(p.american, /^[+-]\d+$/, `${path}: American odds "${p.american}" are not +N or -N`)
  const a = Number(p.american)
  assert.ok(Math.abs(a) >= 100, `${path}: American odds ${p.american} are between -100 and +100`)
  const americanProfit = a > 0 ? a / 100 : 100 / -a
  assert.ok(Math.abs(americanProfit - profit) <= 0.01 * profit + 1e-9, `${path}: American ${p.american} is not the exact price ${exact}`)
  if (p.fractional !== undefined) {
    const m = /^(\d+)\/(\d+)$/.exec(p.fractional)
    assert.ok(m && Number(m[2]) > 0, `${path}: fractional odds "${p.fractional}" are not N/D`)
    assert.ok(Math.abs(Number(m[1]) / Number(m[2]) - profit) <= 0.01 * exact + 1e-9, `${path}: fractional ${p.fractional} is not the exact price ${exact}`)
  }
}

/** Every price in `value` agrees with itself. */
function pricesIn(value: unknown, path: string): void {
  if (Array.isArray(value)) value.forEach((v, i) => pricesIn(v, `${path}[${i}]`))
  else if (value instanceof Map) for (const [k, v] of value) pricesIn(v, `${path}.get(${k})`)
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    if (typeof o.decimal === 'number' && typeof o.american === 'string') priceAgrees(o as unknown as Price, path)
    else for (const [k, v] of Object.entries(o)) pricesIn(v, `${path}.${k}`)
  }
}

/** The action is refused with a Bet365Error carrying one of these codes. */
async function refused(action: () => Promise<unknown>, codes: ErrorCode[], what: string): Promise<void> {
  let result: unknown
  try {
    result = await action()
  } catch (e) {
    assert.ok(isBet365Error(e), `${what} threw ${String(e)}, not a Bet365Error (${codes.join(' or ')})`)
    assert.ok(codes.includes(e.code), `${what} was refused with ${e.code}, not ${codes.join(' or ')}: ${e.message}`)
    return
  }
  assert.fail(`${what} was not refused (${codes.join(' or ')}); it returned ${JSON.stringify(result)?.slice(0, 400)}`)
}

/** A bet leg as the server builds one from a resolved selection (src/betting/quote.ts, toLeg). */
const legOf = (r: ResolvedSelection): QuotedLeg => ({
  selectionId: r.selection.id,
  eventId: r.event.id,
  marketId: r.market.id,
  eventName: r.event.name,
  label: r.selection.label,
  price: r.selection.price,
  inPlay: r.event.status === 'in_play',
  startsAt: r.event.startsAt,
  sport: r.event.sport,
  league: r.event.league.name,
  marketType: r.market.type,
  line: r.selection.line,
})

/** A single (one leg) or a parlay, priced the way the server prices it. */
function quoteOf(legs: QuotedLeg[], stake: Money): Quote {
  const prices = legs.map((l) => l.price)
  const single = legs.length === 1
  const now = Date.now()
  return {
    quoteId: `QCONTRACT${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    status: 'pending_approval',
    betType: single ? 'single' : 'parlay',
    legs,
    betCount: 1,
    stakePerBet: stake,
    totalStake: stake,
    combinedPrice: single ? prices[0] : parlayPrice(prices),
    potentialReturn: single ? returnFor(stake, prices[0]) : parlayReturn(stake, prices),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(),
    warnings: [],
  }
}

type Need = keyof ContractHooks | 'customerWithHistory' | 'editBet' | 'autoCashOut' | 'parlay' | 'partialCashOut'

// ── The clauses ──────────────────────────────────────────────────────────────────────────────

/** Register the provider contract tests for one implementation. */
export function providerContract(name: string, subject: ContractSubject): void {
  const p = subject.providers
  const hooks = subject.hooks ?? {}
  const gaps = subject.knownGaps ?? {}
  const registered = new Set<string>()

  const has = (n: Need) =>
    n === 'customerWithHistory' ? !!subject.customerWithHistory
    : n === 'editBet' ? typeof p.betting.editBet === 'function'
    : n === 'autoCashOut' ? typeof p.betting.setAutoCashOut === 'function'
    : n === 'parlay' ? p.betting.capabilities.betTypes.includes('parlay')
    : n === 'partialCashOut' ? p.betting.capabilities.partialCashOut
    : typeof hooks[n] === 'function'
  const needName = (n: Need) =>
    n === 'customerWithHistory' ? 'subject.customerWithHistory'
    : n === 'editBet' ? 'BettingProvider.editBet (optional; without it edit_bet is unavailable)'
    : n === 'autoCashOut' ? 'BettingProvider.setAutoCashOut (optional; without it set_auto_cash_out is unavailable)'
    : n === 'parlay' ? "'parlay' in betting.capabilities.betTypes"
    : n === 'partialCashOut' ? 'betting.capabilities.partialCashOut'
    : `the ${n} hook`

  /** One clause of the contract: `id` for knownGaps, `name` saying the clause in plain words. */
  function clause(id: string, name: string, needs: Need[], fn: (t: TestContext) => Promise<void>) {
    assert.ok(!registered.has(id), `two clauses share the id ${id}`)
    registered.add(id)
    const missing = needs.filter((n) => !has(n))
    const skip = missing.length ? `needs ${missing.map(needName).join(' and ')}` : false
    test(name, { skip, todo: skip ? false : (gaps[id] ?? false) }, fn)
  }

  // Helpers bound to this subject.
  const stakeMinor = () => Math.max(subject.stakeMinor ?? 200, p.betting.capabilities.minStakeMinor)
  const customer = () => subject.customer()
  const currencyOf = async (c: Caller) => (await p.account.getAccount(c)).currency
  const cash = async (c: Caller) => (await p.account.getBalance(c)).total.minor
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  async function eventually<T>(check: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + (subject.eventuallyMs ?? 0)
    for (;;) {
      try {
        return await check()
      } catch (e) {
        if (Date.now() >= deadline) throw e
        await sleep(250)
      }
    }
  }

  /** The subject's selections as they are now: `a` and `b` are on different events. */
  async function pick() {
    const wanted = [...new Set(subject.selections)]
    const found = await p.odds.resolveSelections(wanted)
    const byEvent = new Map<string, ResolvedSelection[]>()
    for (const id of wanted) {
      const r = found.get(id)
      assert.ok(r, `subject.selections: ${id} does not resolve`)
      byEvent.set(r.event.id, [...(byEvent.get(r.event.id) ?? []), r])
    }
    const events = [...byEvent.values()]
    assert.ok(events.length >= 2, 'subject.selections must be on at least two events')
    return { a: events[0][0], b: events[1][0], all: [...found.values()], eventIds: [...byEvent.keys()] }
  }

  async function resolveOne(id: string) {
    const r = (await p.odds.resolveSelections([id])).get(id)
    assert.ok(r, `${id} does not resolve`)
    return r
  }

  function placeInput(c: Caller, legs: QuotedLeg[], currency: string, o: { key?: string; stakeMinor?: number } = {}): PlaceBetInput {
    return { quote: quoteOf(legs, money(o.stakeMinor ?? stakeMinor(), currency)), legs, idempotencyKey: o.key ?? newKey(), channel: CHANNEL }
  }

  async function place(c: Caller, rs: ResolvedSelection[], o: { key?: string; stakeMinor?: number } = {}) {
    const input = placeInput(c, rs.map(legOf), await currencyOf(c), o)
    const bet = await p.betting.placeBet(c, input)
    return { bet, input }
  }

  /** Every bet matching `q`, read a page at a time with `after`, as the server reads them. */
  async function everyBet(c: Caller, q: Omit<BetHistoryQuery, 'limit' | 'after'>, pageSize = 200): Promise<Bet[]> {
    const out: Bet[] = []
    let after: BetHistoryQuery['after']
    for (let page = 0; page < 200; page++) {
      const got = await p.betting.listBets(c, { ...q, limit: pageSize, after })
      assert.ok(got.length <= pageSize, `listBets returned ${got.length} bets for limit ${pageSize}`)
      out.push(...got)
      if (got.length < pageSize) return out
      const last = got.at(-1)!
      assert.ok(!after || last.betId !== after.betId, 'listBets returned the same page again for the same after')
      after = { placedAt: last.placedAt, betId: last.betId }
    }
    assert.fail('listBets kept returning full pages')
  }

  async function snapshot(c: Caller) {
    return { cash: await cash(c), bets: ids(await everyBet(c, { status: 'all' })) }
  }

  /** Nothing was staked or placed since `before`, and the key finds nothing. */
  async function nothingPlaced(c: Caller, before: { cash: number; bets: string[] }, key: string) {
    assert.equal(await cash(c), before.cash, 'the balance moved, so something was staked')
    assert.deepEqual(ids(await everyBet(c, { status: 'all' })), before.bets, 'a bet was placed')
    assert.equal(await p.betting.findByIdempotencyKey(c, key), null, 'findByIdempotencyKey finds a bet for a refused placement')
  }

  /** The parts of a bet that a refused edit or cash out must leave alone. */
  async function stateOf(c: Caller, betId: string) {
    const b = await p.betting.getBet(c, betId)
    assert.ok(b, `getBet does not find ${betId}`)
    return { status: b.status, stake: b.stake.minor, returned: b.returned?.minor ?? 0, legs: b.legs.map((l) => l.selectionId) }
  }

  async function offerOn(c: Caller, betId: string) {
    const offer = conforms(S.CashOutOffer, await p.betting.getCashOutOffer(c, betId), 'getCashOutOffer')
    assert.ok(offer.available && offer.amount, `no cash out offer on a fresh open bet: ${offer.reason ?? 'no reason given'}`)
    return { ...offer, amount: offer.amount }
  }

  /** Settle a bet with the settleBet hook, or cash it out when the subject has none. */
  async function settle(c: Caller, bet: Bet, result: 'won' | 'lost' | 'void' = 'won') {
    if (hooks.settleBet) return hooks.settleBet(c, bet.betId, result)
    const offer = await offerOn(c, bet.betId)
    await p.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() })
  }

  /** A customer with history to page and filter: the subject's own, or bets placed and settled here. */
  async function history() {
    const c = subject.customerWithHistory ? await subject.customerWithHistory() : await customer()
    const { a, b } = await pick()
    const placed = [(await place(c, [a])).bet, (await place(c, [b])).bet, (await place(c, [a])).bet]
    if (hooks.settleBet) {
      await hooks.settleBet(c, placed[0].betId, 'won')
      await hooks.settleBet(c, placed[1].betId, 'void')
    }
    return { c, all: await everyBet(c, { status: 'all' }) }
  }

  const betAlert = (bet: Bet): NewAlert => ({ kind: 'bet_settled', description: `Bet ${bet.reference} settles`, betId: bet.betId, expiresAt: new Date(Date.now() + 90 * DAY).toISOString() })

  /** False (and the test skipped) when this customer may not set this kind of alert. */
  async function mayAlert(t: TestContext, c: Caller, kind: AlertKind) {
    if ((await p.alerts.kindsFor(c)).includes(kind)) return true
    t.skip(`kindsFor does not offer ${kind} alerts to a fresh customer`)
    return false
  }

  const logFor = async (c: Caller, alertId: string, since: string) => (await p.alerts.getAlertLog(c, { since, limit: 200 })).filter((e) => e.alertId === alertId)
  const alertOf = async (c: Caller, alertId: string) => (await p.alerts.listAlerts(c)).find((a) => a.alertId === alertId)

  describe(`provider contract: ${name}`, () => {
    if (subject.reset) beforeEach(() => subject.reset!())

    test('the subject: its selections are open, pre-match and on two or more events, and customer() is active, verified and funded', async () => {
      const { all } = await pick()
      for (const r of all) {
        assert.equal(r.selection.status, 'open', `${r.selection.id} is not open`)
        assert.equal(r.market.status, 'open', `the market of ${r.selection.id} is not open`)
        assert.equal(r.event.status, 'pre_match', `the event of ${r.selection.id} is not pre-match`)
      }
      const c = await customer()
      const account = await p.account.getAccount(c)
      assert.equal(account.status, 'active')
      assert.equal(account.verified, true)
      assert.ok((await cash(c)) >= 20 * stakeMinor(), 'customer() must be funded for twenty stakes')
      assert.notEqual((await customer()).userId, c.userId, 'customer() must give a new customer each time')
    })

    // ── Odds ──────────────────────────────────────────────────────────────────────────────────
    describe('odds', () => {
      clause('odds.shapes', 'searchEvents, getEvent, getMarkets and resolveSelections return canonical events, markets and selections that point at each other', [], async () => {
        const { eventIds } = await pick()
        ;(await p.odds.searchEvents({ limit: 10 })).forEach((e, i) => conforms(S.Event, e, `searchEvents()[${i}]`))
        for (const id of eventIds) {
          const e = conforms(S.Event, await p.odds.getEvent(id), `getEvent(${id})`)
          assert.equal(e.id, id)
          const markets = await p.odds.getMarkets(id)
          assert.ok(markets.length, `getMarkets(${id}) is empty for an open event`)
          for (const m of markets) {
            conforms(S.Market, m, `getMarkets(${id}) market ${m.id}`)
            assert.equal(m.eventId, id, `market ${m.id} names event ${m.eventId}`)
            for (const s of m.selections) assert.deepEqual([s.marketId, s.eventId], [m.id, id], `selection ${s.id} does not point at its market and event`)
          }
        }
        for (const [id, r] of await p.odds.resolveSelections(subject.selections)) {
          conforms(S.Selection, r.selection, `resolveSelections ${id} selection`)
          conforms(S.Market, r.market, `resolveSelections ${id} market`)
          conforms(S.Event, r.event, `resolveSelections ${id} event`)
          assert.deepEqual([r.selection.marketId, r.selection.eventId, r.market.eventId], [r.market.id, r.event.id, r.event.id], `resolveSelections ${id}: selection, market and event do not belong together`)
        }
      })

      clause('odds.prices', "every price the odds provider returns has its decimal, American and fractional odds agree with its exact format", [], async () => {
        const { eventIds } = await pick()
        for (const id of eventIds) pricesIn(await p.odds.getMarkets(id), `getMarkets(${id})`)
        pricesIn(await p.odds.resolveSelections(subject.selections), 'resolveSelections')
      })

      clause('odds.resolve-exact', 'resolveSelections returns exactly the ids asked for that exist, each under its own id, and none it was not asked for', [], async () => {
        const { all } = await pick()
        const known = [...new Set(all.map((r) => r.selection.id))].slice(0, 3)
        const r = await p.odds.resolveSelections([...known, UNKNOWN])
        assert.deepEqual([...r.keys()].sort(), [...known].sort())
        for (const [id, x] of r) assert.equal(x.selection.id, id)
        assert.deepEqual([...(await p.odds.resolveSelections([known[0]])).keys()], [known[0]])
        assert.equal((await p.odds.resolveSelections([])).size, 0)
      })

      clause('odds.unknown-event', 'getEvent on an unknown id is null, not a throw', [], async () => {
        assert.equal(await p.odds.getEvent(UNKNOWN), null)
      })

      clause('odds.markets-resolve', 'every selection getMarkets lists resolves to the same price, status, market and event', [], async () => {
        const { eventIds } = await pick()
        for (const eventId of eventIds) {
          const selections = (await p.odds.getMarkets(eventId)).flatMap((m) => m.selections).slice(0, 60)
          const r = await p.odds.resolveSelections(selections.map((s) => s.id))
          for (const s of selections) {
            const x = r.get(s.id)
            assert.ok(x, `${s.id} from getMarkets does not resolve`)
            assert.ok(samePrice(x.selection.price, s.price), `${s.id} resolves at ${x.selection.price.decimal}, listed at ${s.price.decimal}`)
            assert.deepEqual([x.selection.status, x.market.id, x.event.id], [s.status, s.marketId, eventId], `${s.id} resolves differently from how it is listed`)
          }
        }
      })

      clause('odds.capabilities', 'every optional odds capability advertised is implemented, and the advertised capabilities are well formed', [], async () => {
        const caps = p.odds.capabilities
        const methods: [keyof OddsCapabilities, (keyof typeof p.odds)[]][] = [
          ['futures', ['getFutures']], ['priceHistory', ['getPriceHistory']], ['racing', ['listMeetings', 'getRace']],
          ['sameGameParlayPricing', ['priceSameGameParlay']], ['teaserPricing', ['priceTeaser']], ['playerProps', ['findPlayerProps']],
        ]
        for (const [cap, names] of methods) if (caps[cap]) for (const m of names) assert.equal(typeof p.odds[m], 'function', `capabilities.${cap} is advertised but ${m} is missing`)
        caps.sports.forEach((s) => conforms(S.Sport, s, 'capabilities.sports'))
        assert.ok(p.odds.priceRegion.trim(), 'priceRegion is empty: customers are told where prices come from')
        if (caps.futures) (await p.odds.getFutures!({})).forEach((m, i) => conforms(S.Market, m, `getFutures()[${i}]`))
        if (caps.priceHistory) (await p.odds.getPriceHistory!(subject.selections[0])).forEach((x, i) => conforms(S.PricePoint, x, `getPriceHistory()[${i}]`))
        if (caps.racing) {
          ;(await p.odds.listMeetings!({})).forEach((m, i) => conforms(S.Meeting, m, `listMeetings()[${i}]`))
          assert.equal(await p.odds.getRace!(UNKNOWN), null, 'getRace on an unknown id is null')
        }
        if (caps.playerProps) {
          const r = await p.odds.findPlayerProps({ player: 'contract test nobody' })
          assert.ok(Array.isArray(r.matches) && Array.isArray(r.didYouMean))
        }
        const b = p.betting.capabilities
        b.betTypes.forEach((t) => conforms(S.BetType, t, 'betting.capabilities.betTypes'))
        assert.ok(b.betTypes.includes('single'), 'betting.capabilities.betTypes must include single')
        assert.ok(b.maxLegs >= 1)
        assert.ok(Number.isInteger(b.minStakeMinor) && b.minStakeMinor >= 0, 'betting.capabilities.minStakeMinor is a whole number of minor units')
      })

      clause('odds.search', 'searchEvents honours sport and limit', [], async () => {
        const { a } = await pick()
        const sport = a.event.sport
        const found = await p.odds.searchEvents({ sport })
        assert.ok(found.length, `searchEvents({ sport: ${sport} }) is empty, though ${a.event.id} is open`)
        for (const e of found) assert.equal(e.sport, sport)
        assert.ok((await p.odds.searchEvents({ limit: 1 })).length <= 1)
      })

      clause('odds.search-status', 'searchEvents with a status returns only events in that state', [], async () => {
        for (const e of await p.odds.searchEvents({ status: 'pre_match' })) assert.notEqual(e.status, 'in_play', `${e.id} is in play but listed as pre-match`)
        for (const e of await p.odds.searchEvents({ status: 'in_play' })) assert.notEqual(e.status, 'pre_match', `${e.id} is pre-match but listed as in play`)
      })

      clause('odds.started', 'once an event has started, getEvent and resolveSelections stop reporting it pre-match', ['startEvent'], async () => {
        const { a } = await pick()
        await hooks.startEvent!(a.event.id)
        await eventually(async () => {
          assert.notEqual((await p.odds.getEvent(a.event.id))?.status, 'pre_match')
          const r = (await p.odds.resolveSelections([a.selection.id])).get(a.selection.id)
          if (r) assert.notEqual(r.event.status, 'pre_match', 'resolveSelections still says pre-match, so a pre-match price could be bet after the start')
        })
      })
    })

    // ── Betting ───────────────────────────────────────────────────────────────────────────────
    describe('betting', () => {
      clause('betting.place', 'placeBet places at the given legs and stake, and the balance moves by exactly the stake', [], async () => {
        const c = await customer()
        const { a, b } = await pick()
        const currency = await currencyOf(c)
        const slips = [[a], ...(has('parlay') ? [[a, b]] : [])]
        for (const rs of slips) {
          const before = await cash(c)
          const { bet, input } = await place(c, rs)
          conforms(S.Bet, bet, 'placeBet')
          moneyIn(bet, currency, 'placeBet')
          pricesIn(bet, 'placeBet')
          assert.ok(bet.status === 'open' || bet.status === 'pending', `a placed bet is ${bet.status}`)
          assert.equal(bet.betType, input.quote.betType)
          assert.equal(bet.stake.minor, input.quote.totalStake.minor)
          assert.deepEqual(bet.legs.map((l) => l.selectionId), input.legs.map((l) => l.selectionId))
          bet.legs.forEach((l, i) => assert.ok(samePrice(l.price, input.legs[i].price), `leg ${l.selectionId} placed at ${l.price.decimal}, not the given ${input.legs[i].price.decimal}`))
          assert.equal(before - (await cash(c)), input.quote.totalStake.minor, 'the balance did not move by exactly the stake')
        }
      })

      clause('betting.return', "a placed bet's potential return is the approved quote's: here the stake times its legs' exact prices, rounded down once", [], async () => {
        const c = await customer()
        const { a, b } = await pick()
        for (const rs of [[a], ...(has('parlay') ? [[a, b]] : [])]) {
          const { bet, input } = await place(c, rs)
          assert.equal(bet.potentialReturn.minor, parlayReturn(input.quote.totalStake, input.legs.map((l) => l.price)).minor)
        }
      })

      clause('betting.approved-return', "placeBet never records a lower return than the approved quote's: it places at that return or better, or refuses and places nothing", [], async () => {
        const c = await customer()
        const { a } = await pick()
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        // As if bet365's slip service had priced the slip a little above its legs.
        input.quote = { ...input.quote, potentialReturn: money(input.quote.potentialReturn.minor + 1, input.quote.potentialReturn.currency) }
        const before = await snapshot(c)
        let bet: Bet
        try {
          bet = await p.betting.placeBet(c, input)
        } catch (e) {
          assert.ok(isBet365Error(e), `placeBet threw ${String(e)}, not a Bet365Error`)
          return nothingPlaced(c, before, input.idempotencyKey)
        }
        assert.ok(bet.potentialReturn.minor >= input.quote.potentialReturn.minor, `placed returning ${bet.potentialReturn.minor}, less than the ${input.quote.potentialReturn.minor} approved`)
      })

      clause('betting.same-key', 'placeBet with the same idempotency key returns the same bet and stakes once', [], async () => {
        const c = await customer()
        const { a } = await pick()
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        const first = await p.betting.placeBet(c, input)
        const balance = await cash(c)
        const again = await p.betting.placeBet(c, input)
        assert.deepEqual([again.betId, again.reference], [first.betId, first.reference])
        assert.equal(await cash(c), balance, 'the repeat staked again')
        assert.deepEqual(ids(await everyBet(c, { status: 'all' })), [first.betId])
      })

      clause('betting.same-key-together', 'placeBet calls with the same idempotency key arriving together make one bet and stake once', [], async () => {
        const c = await customer()
        const { a } = await pick()
        const before = await cash(c)
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        const [x, y] = await Promise.all([p.betting.placeBet(c, input), p.betting.placeBet(c, input)])
        assert.equal(x.betId, y.betId)
        assert.equal(before - (await cash(c)), input.quote.totalStake.minor)
        assert.equal((await everyBet(c, { status: 'all' })).length, 1)
      })

      clause('betting.new-key', 'placeBet with a different idempotency key is a different bet, staked again', [], async () => {
        const c = await customer()
        const { a } = await pick()
        const before = await cash(c)
        const first = (await place(c, [a])).bet
        const second = (await place(c, [a])).bet
        assert.notEqual(second.betId, first.betId)
        assert.equal(before - (await cash(c)), 2 * stakeMinor())
      })

      clause('betting.find-key', 'findByIdempotencyKey finds the bet placeBet made with that key, and is null for an unknown key', [], async () => {
        const c = await customer()
        const { a } = await pick()
        const { bet, input } = await place(c, [a])
        assert.equal((await p.betting.findByIdempotencyKey(c, input.idempotencyKey))?.betId, bet.betId)
        assert.equal(await p.betting.findByIdempotencyKey(c, newKey()), null)
      })

      clause('betting.get', 'getBet finds every bet listBets returns, as listed, and is null for an unknown id', [], async () => {
        const { c, all } = await history()
        assert.ok(all.length >= 3)
        for (const b of all.slice(0, 150)) {
          const got = await p.betting.getBet(c, b.betId)
          assert.ok(got, `getBet does not find ${b.betId}, which listBets returns`)
          assert.deepEqual([got.betId, got.status, got.stake.minor, got.placedAt], [b.betId, b.status, b.stake.minor, b.placedAt])
        }
        assert.equal(await p.betting.getBet(c, UNKNOWN), null)
      })

      clause('betting.insufficient-funds', 'placeBet with a stake above the balance is refused with INSUFFICIENT_FUNDS, and nothing is placed', [], async () => {
        const c = await customer()
        const { a } = await pick()
        const before = await snapshot(c)
        const input = placeInput(c, [legOf(a)], await currencyOf(c), { stakeMinor: before.cash + 1 })
        await refused(() => p.betting.placeBet(c, input), ['INSUFFICIENT_FUNDS'], 'a stake one minor unit above the balance')
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('betting.suspended', 'placeBet on a selection that has been suspended is refused with SELECTION_SUSPENDED, and nothing is placed', ['suspendSelection'], async () => {
        const c = await customer()
        const { a } = await pick()
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        await hooks.suspendSelection!(a.selection.id)
        const before = await snapshot(c)
        await refused(() => p.betting.placeBet(c, input), ['SELECTION_SUSPENDED'], 'a bet on a suspended selection')
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('betting.price-moved', 'placeBet at a price that has since shortened is refused with PRICE_CHANGED, and nothing is placed', ['movePrice'], async () => {
        const c = await customer()
        const { a } = await pick()
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        await hooks.movePrice!(a.selection.id, 'shorter')
        assert.ok(shorterThan((await resolveOne(a.selection.id)).selection.price, a.selection.price), "movePrice('shorter') did not shorten the price")
        const before = await snapshot(c)
        await refused(() => p.betting.placeBet(c, input), ['PRICE_CHANGED'], 'a bet at a price no longer offered')
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('betting.started', 'placeBet with a pre-match leg after its event has started is refused, and nothing is placed', ['startEvent'], async () => {
        const c = await customer()
        const { a } = await pick()
        const input = placeInput(c, [legOf(a)], await currencyOf(c))
        await hooks.startEvent!(a.event.id)
        const before = await snapshot(c)
        await refused(() => p.betting.placeBet(c, input), ['SELECTION_SUSPENDED', 'PRICE_CHANGED', 'QUOTE_EXPIRED'], 'a pre-match bet after the start')
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('betting.restricted-at-commit', 'placeBet after a time-out, a self-exclusion or a lower wager limit has taken effect since approval is refused, and nothing is placed', [], async () => {
        const { a } = await pick()
        // Each lands after the server's approval checks, so only the provider's own check at commit can stop the bet.
        const cases: { what: string; code: ErrorCode; land: (c: Caller, currency: string) => Promise<unknown> }[] = [
          { what: 'a time-out', code: 'TIMED_OUT', land: (c) => p.saferGambling.restrict(c, { kind: 'time_out', days: 1 }) },
          { what: 'a wager limit below the stake', code: 'LIMIT_REACHED', land: (c, currency) => p.saferGambling.restrict(c, { kind: 'limit', type: 'wager', period: 'day', amount: money(stakeMinor() - 1, currency) }) },
        ]
        if (hooks.selfExclude) cases.push({ what: 'a self-exclusion', code: 'SELF_EXCLUDED', land: (c) => hooks.selfExclude!(c) })
        for (const { what, code, land } of cases) {
          const c = await customer()
          const currency = await currencyOf(c)
          const input = placeInput(c, [legOf(a)], currency)
          await land(c, currency)
          const before = await snapshot(c)
          await refused(() => p.betting.placeBet(c, input), [code], `a bet after ${what}`)
          await nothingPlaced(c, before, input.idempotencyKey)
        }
      })

      clause('betting.pending', 'getBalance pendingBets, when given, is the stake on open bets and drops when one is cashed out', [], async (t) => {
        const c = await customer()
        const { a, b } = await pick()
        const x = (await place(c, [a])).bet
        await place(c, [b])
        const pending = (await p.account.getBalance(c)).pendingBets
        if (!pending) return t.skip('getBalance gives no pendingBets')
        assert.equal(pending.minor, 2 * stakeMinor())
        const offer = await offerOn(c, x.betId)
        await p.betting.cashOut(c, { betId: x.betId, offerId: offer.offerId, idempotencyKey: newKey() })
        assert.equal((await p.account.getBalance(c)).pendingBets?.minor, stakeMinor(), 'pendingBets still counts the bet that was cashed out')
      })
    })

    // ── Bet history (listBets) ────────────────────────────────────────────────────────────────
    describe('bet history', () => {
      clause('history.order', 'listBets is newest first, for open, settled and all bets', [], async () => {
        const { c } = await history()
        for (const status of ['all', 'open', 'settled'] as const) {
          const list = await everyBet(c, { status })
          for (let i = 1; i < list.length; i++) assert.ok(at(list[i - 1].placedAt) >= at(list[i].placedAt), `listBets(${status}): ${list[i].betId} is newer than the bet before it`)
        }
      })

      clause('history.ties', 'listBets orders bets that share a placedAt by bet id, the same way every time, and after pages through them one by one', [], async (t) => {
        const { c, all } = await history()
        const ties = all.map((b, i) => i).filter((i) => i > 0 && all[i].placedAt === all[i - 1].placedAt)
        if (!ties.length) return t.skip('no two of these bets share a placedAt; give customerWithHistory some that do')
        const direction = new Set(ties.map((i) => (all[i - 1].betId < all[i].betId ? 'ascending' : 'descending')))
        assert.equal(direction.size, 1, 'bets that share a placedAt are not ordered by bet id one way')
        for (const i of ties) {
          const next = await p.betting.listBets(c, { status: 'all', limit: 1, after: { placedAt: all[i - 1].placedAt, betId: all[i - 1].betId } })
          assert.deepEqual(ids(next), [all[i].betId], `after ${all[i - 1].betId} skips or repeats a bet with the same placedAt`)
        }
      })

      clause('history.paging', 'listBets pages with after: every bet once, none skipped or repeated, and never more than limit', [], async () => {
        const { c, all } = await history()
        const paged = await everyBet(c, { status: 'all' }, 2)
        assert.deepEqual(ids(paged), ids(all))
        assert.equal(new Set(ids(paged)).size, paged.length, 'a bet appears twice')
        const k = Math.floor(all.length / 2)
        const page = await p.betting.listBets(c, { status: 'all', limit: 3, after: { placedAt: all[k].placedAt, betId: all[k].betId } })
        assert.deepEqual(ids(page), ids(all.slice(k + 1, k + 4)))
        assert.ok((await p.betting.listBets(c, { status: 'all', limit: 1 })).length <= 1)
      })

      clause('history.status', 'listBets status open and settled split the bets exactly: open, pending and partly cashed out bets are open', [], async () => {
        const { c, all } = await history()
        assert.deepEqual(ids(await everyBet(c, { status: 'open' })), ids(all.filter(isOpen)))
        assert.deepEqual(ids(await everyBet(c, { status: 'settled' })), ids(all.filter((b) => !isOpen(b))))
      })

      clause('history.dates', 'listBets from and to keep the bets placed at or after from and before to', [], async (t) => {
        const { c, all } = await history()
        if (all.length < 3) return t.skip('fewer than three bets')
        const from = all[Math.floor((all.length * 2) / 3)].placedAt
        const to = all[Math.floor(all.length / 3)].placedAt
        const keep = (f?: string, u?: string) => ids(all.filter((b) => (!f || at(b.placedAt) >= at(f)) && (!u || at(b.placedAt) < at(u))))
        assert.deepEqual(ids(await everyBet(c, { status: 'all', from })), keep(from))
        assert.deepEqual(ids(await everyBet(c, { status: 'all', to })), keep(undefined, to))
        assert.deepEqual(ids(await everyBet(c, { status: 'all', from, to })), keep(from, to))
      })

      clause('history.settled-from', 'listBets settledFrom keeps the bets settled at or after it, whenever they were placed', [], async (t) => {
        const { c, all } = await history()
        const settled = all.filter((b) => b.settledAt).sort((x, y) => at(x.settledAt!) - at(y.settledAt!))
        if (!settled.length) return t.skip('no settled bets: give customerWithHistory or the settleBet hook')
        const settledFrom = settled[Math.floor(settled.length / 2)].settledAt!
        const keep = ids(all.filter((b) => b.settledAt && at(b.settledAt) >= at(settledFrom)))
        assert.deepEqual(ids(await everyBet(c, { status: 'all', settledFrom })), keep)
        assert.deepEqual(ids(await everyBet(c, { status: 'settled', settledFrom })), keep)
      })

      clause('history.sport', 'listBets sport keeps the bets with a leg in that sport', [], async () => {
        const { c, all } = await history()
        const sports = [...new Set(all.flatMap((b) => b.legs.map((l) => l.sport)).filter((s): s is string => !!s))]
        assert.ok(sports.length, 'no bet leg names its sport')
        for (const sport of sports.slice(0, 3)) assert.deepEqual(ids(await everyBet(c, { status: 'all', sport })), ids(all.filter((b) => b.legs.some((l) => l.sport === sport))), sport)
        assert.deepEqual(await everyBet(c, { status: 'all', sport: 'contract_test_sport' }), [])
      })

      clause('history.result', 'listBets result keeps the settled bets that ended that way', [], async (t) => {
        const { c, all } = await history()
        if (!all.some((b) => !isOpen(b))) return t.skip('no settled bets: give customerWithHistory or the settleBet hook')
        for (const result of ['won', 'lost', 'void', 'cashed_out'] as const)
          assert.deepEqual(ids(await everyBet(c, { status: 'settled', result })), ids(all.filter((b) => b.status === result)), result)
      })

      clause('history.settled-legs', "settled bets give each leg's sport, league and market type, which the betting review groups by", [], async (t) => {
        const { all } = await history()
        const settled = all.filter((b) => !isOpen(b) && b.status !== 'rejected')
        if (!settled.length) return t.skip('no settled bets: give customerWithHistory or the settleBet hook')
        for (const b of settled) for (const l of b.legs) assert.ok(l.sport && l.league && l.marketType, `bet ${b.betId} leg ${l.selectionId} lacks sport, league or market type`)
      })
    })

    // ── Cash out ──────────────────────────────────────────────────────────────────────────────
    describe('cash out', () => {
      clause('cashout.pays-offer', 'cashOut pays at least the offer it was called with, the balance rises by exactly what was paid, and the bet is cashed out', [], async () => {
        const c = await customer()
        const bet = (await place(c, [(await pick()).a])).bet
        const offer = await offerOn(c, bet.betId)
        moneyIn(offer, await currencyOf(c), 'getCashOutOffer')
        const before = await cash(c)
        const out = conforms(S.Bet, await p.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() }), 'cashOut')
        assert.equal(out.status, 'cashed_out')
        assert.ok((out.returned?.minor ?? 0) >= offer.amount.minor, `paid ${out.returned?.minor}, the offer was ${offer.amount.minor}`)
        assert.equal((await cash(c)) - before, out.returned!.minor)
        assert.equal((await p.betting.getBet(c, bet.betId))?.status, 'cashed_out')
      })

      clause('cashout.same-key', 'cashOut with the same idempotency key returns the same result and pays once', [], async () => {
        const c = await customer()
        const bet = (await place(c, [(await pick()).a])).bet
        const offer = await offerOn(c, bet.betId)
        const input = { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() }
        const first = await p.betting.cashOut(c, input)
        const balance = await cash(c)
        const again = await p.betting.cashOut(c, input)
        assert.deepEqual([again.betId, again.status, again.returned?.minor], [first.betId, first.status, first.returned?.minor])
        assert.equal(await cash(c), balance, 'the repeat paid again')
      })

      clause('cashout.foreign-offer', 'cashOut refuses an offer id it did not issue for that bet, and pays nothing', [], async () => {
        const c = await customer()
        const { a, b } = await pick()
        const x = (await place(c, [a])).bet
        const y = (await place(c, [b])).bet
        const offerX = await offerOn(c, x.betId)
        const before = await cash(c)
        const yBefore = await stateOf(c, y.betId)
        await refused(() => p.betting.cashOut(c, { betId: y.betId, offerId: UNKNOWN, idempotencyKey: newKey() }), ['CASH_OUT_UNAVAILABLE', 'NOT_FOUND'], 'a cash out at a made-up offer id')
        await refused(() => p.betting.cashOut(c, { betId: y.betId, offerId: offerX.offerId, idempotencyKey: newKey() }), ['CASH_OUT_UNAVAILABLE', 'NOT_FOUND'], "a cash out at another bet's offer")
        assert.equal(await cash(c), before)
        assert.deepEqual(await stateOf(c, y.betId), yBefore)
      })

      clause('cashout.value-dropped', 'cashOut after the value has dropped either refuses or still pays at least the offer it was called with', ['movePrice'], async () => {
        const c = await customer()
        const { a } = await pick()
        const bet = (await place(c, [a])).bet
        const offer = await offerOn(c, bet.betId)
        await hooks.movePrice!(a.selection.id, 'longer') // the backed selection drifts: the bet is worth less
        const before = await cash(c)
        let out: Bet
        try {
          out = await p.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() })
        } catch (e) {
          assert.ok(isBet365Error(e), `cashOut threw ${String(e)}, not a Bet365Error`)
          assert.equal(await cash(c), before, 'a refused cash out paid something')
          assert.ok(isOpen((await p.betting.getBet(c, bet.betId))!), 'a refused cash out closed the bet')
          return
        }
        assert.ok((out.returned?.minor ?? 0) >= offer.amount.minor, `paid ${out.returned?.minor}, less than the offer of ${offer.amount.minor}`)
        assert.equal((await cash(c)) - before, out.returned!.minor)
      })

      clause('cashout.partial', 'a partial cashOut pays the amount asked for, keeps originalStake, and leaves the rest of the bet running', ['partialCashOut'], async (t) => {
        const c = await customer()
        const bet = (await place(c, [(await pick()).a], { stakeMinor: 5 * stakeMinor() })).bet
        const offer = await offerOn(c, bet.betId)
        if (!offer.partialAllowed) return t.skip('the offer on a fresh single does not allow a partial cash out')
        const amount = money(Math.max(Math.floor(offer.amount.minor / 2), offer.minPartialStake?.minor ?? 0), offer.amount.currency)
        if (amount.minor >= offer.amount.minor) return t.skip('the offer is too small to take part of it')
        const before = await cash(c)
        const out = conforms(S.Bet, await p.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, amount, idempotencyKey: newKey() }), 'a partial cashOut')
        assert.equal(out.status, 'partially_cashed_out')
        assert.equal(out.returned?.minor, amount.minor)
        assert.equal(out.originalStake?.minor, bet.stake.minor)
        assert.ok(out.stake.minor > 0 && out.stake.minor < bet.stake.minor, `the stake left running is ${out.stake.minor} of ${bet.stake.minor}`)
        assert.equal((await cash(c)) - before, amount.minor)
        assert.ok(ids(await everyBet(c, { status: 'open' })).includes(bet.betId), 'a partly cashed out bet is no longer listed as open')
      })

      // The server finds out what a change whose answer was lost did by reading the bet, never by sending it again.
      clause('cashout.auto-read-back', 'the Auto Cash Out rule setAutoCashOut sets, and its removal, are what getBet reports in autoCashOutAt', ['autoCashOut'], async () => {
        const c = await customer()
        const bet = (await place(c, [(await pick()).a])).bet
        const offer = await offerOn(c, bet.betId)
        // Between the value now and the most the bet can return.
        const target = money(offer.amount.minor + Math.floor((bet.potentialReturn.minor - offer.amount.minor) / 2), offer.amount.currency)
        await p.betting.setAutoCashOut!(c, bet.betId, target)
        const set = (await p.betting.getBet(c, bet.betId))?.autoCashOutAt
        assert.deepEqual([set?.currency, set?.minor], [target.currency, target.minor], 'getBet after the rule was set')
        await p.betting.setAutoCashOut!(c, bet.betId, null)
        assert.equal((await p.betting.getBet(c, bet.betId))?.autoCashOutAt, undefined, 'getBet after the rule was removed')
      })
    })

    // ── Edit Bet ──────────────────────────────────────────────────────────────────────────────
    describe('edit bet', () => {
      /** A two-leg parlay to take a leg out of. */
      async function parlay() {
        const c = await customer()
        const { a, b } = await pick()
        const bet = (await place(c, [a, b])).bet
        return { c, a, b, bet }
      }
      /**
       * What the server sends with an edit: the legs the customer approved keeping (at the prices
       * and lines on the bet), and bounds wide enough not to matter unless a clause narrows one.
       */
      const editInput = (bet: Bet, remove: string, extra: { minValue?: Money; minReturn?: Money; maxValue?: Money; idempotencyKey?: string } = {}) => ({
        betId: bet.betId,
        removeSelectionIds: [remove],
        keptLegs: bet.legs.filter((l) => l.selectionId !== remove).map((l) => ({ selectionId: l.selectionId, price: l.price, line: l.line, inPlay: l.inPlay })),
        minValue: money(1, bet.stake.currency),
        minReturn: money(1, bet.stake.currency),
        maxValue: money(1_000_000_00, bet.stake.currency),
        idempotencyKey: newKey(),
        ...extra,
      })
      const edit = (c: Caller, bet: Bet, remove: string, extra: { minValue?: Money; minReturn?: Money; maxValue?: Money; idempotencyKey?: string } = {}) => p.betting.editBet!(c, editInput(bet, remove, extra))

      clause('edit.one-operation', 'editBet closes the bet at its value and stakes exactly that value on the kept legs, with no money in or out', ['editBet', 'parlay'], async () => {
        const { c, a, b, bet } = await parlay()
        const before = await cash(c)
        const edited = conforms(S.Bet, await edit(c, bet, b.selection.id), 'editBet')
        assert.notEqual(edited.betId, bet.betId)
        assert.ok(isOpen(edited), `the edited bet is ${edited.status}`)
        assert.deepEqual(edited.legs.map((l) => l.selectionId), [a.selection.id])
        const closed = await p.betting.getBet(c, bet.betId)
        assert.ok(closed && !isOpen(closed), 'the original bet is still open after the edit')
        assert.equal(closed.returned?.minor, edited.stake.minor, 'the value the bet was closed at is not the stake of the edited bet')
        assert.equal(await cash(c), before, 'an edit moved money')
        assert.deepEqual(ids(await everyBet(c, { status: 'open' })), [edited.betId])
      })

      clause('edit.same-key', 'editBet with the same idempotency key returns the same edited bet and edits once', ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        const idempotencyKey = newKey()
        const first = await edit(c, bet, b.selection.id, { idempotencyKey })
        const again = await edit(c, bet, b.selection.id, { idempotencyKey })
        assert.equal(again.betId, first.betId)
        assert.deepEqual(ids(await everyBet(c, { status: 'all' })).sort(), [bet.betId, first.betId].sort())
      })

      clause('edit.find-key', 'findByIdempotencyKey finds the bet editBet made with that key', ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        const idempotencyKey = newKey()
        const edited = await edit(c, bet, b.selection.id, { idempotencyKey })
        assert.equal((await p.betting.findByIdempotencyKey(c, idempotencyKey))?.betId, edited.betId)
      })

      clause('edit.min-value', "editBet refuses with PRICE_CHANGED when the bet's value is below minValue, and changes nothing", ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        const idempotencyKey = newKey()
        // A cash out value is always below the potential return, so this bound can't be met.
        await refused(() => edit(c, bet, b.selection.id, { idempotencyKey, minValue: money(bet.potentialReturn.minor + 1, bet.stake.currency) }), ['PRICE_CHANGED'], 'an edit below minValue')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, idempotencyKey)
      })

      clause('edit.max-value', "editBet refuses with STAKE_TOO_HIGH when the bet's value is above maxValue, and changes nothing", ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        const idempotencyKey = newKey()
        await refused(() => edit(c, bet, b.selection.id, { idempotencyKey, maxValue: money(1, bet.stake.currency) }), ['STAKE_TOO_HIGH'], 'an edit above maxValue')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, idempotencyKey)
      })

      clause('edit.kept-price', "editBet refuses with PRICE_CHANGED when a kept leg's price is shorter than in keptLegs, and changes nothing", ['editBet', 'parlay', 'movePrice'], async () => {
        const { c, a, b, bet } = await parlay()
        const input = editInput(bet, b.selection.id)
        await hooks.movePrice!(a.selection.id, 'shorter')
        assert.ok(shorterThan((await resolveOne(a.selection.id)).selection.price, a.selection.price), "movePrice('shorter') did not shorten the price")
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        await refused(() => p.betting.editBet!(c, input), ['PRICE_CHANGED'], 'an edit keeping a leg whose price has shortened')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('edit.kept-line', "editBet refuses with PRICE_CHANGED when a kept leg is not on the line in keptLegs, or has no line any more, and changes nothing", ['editBet', 'parlay'], async () => {
        const c = await customer()
        const { b, all } = await pick()
        // Kept legs approved on a line they are not on: one that has a line (it differs), and one
        // that has none (the line has gone), each in a parlay with b, which the edit removes.
        const others = all.filter((r) => r.event.id !== b.event.id)
        const kept = [others.find((r) => r.selection.line !== undefined), others.find((r) => r.selection.line === undefined)].filter((r): r is ResolvedSelection => !!r)
        for (const r of kept) {
          const bet = (await place(c, [r, b])).bet
          const input = { ...editInput(bet, b.selection.id), keptLegs: [{ selectionId: r.selection.id, price: r.selection.price, line: (r.selection.line ?? 0) + 0.5, inPlay: false }] }
          const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
          await refused(() => p.betting.editBet!(c, input), ['PRICE_CHANGED'], r.selection.line === undefined ? 'an edit keeping a leg whose line has gone' : 'an edit keeping a leg on another line')
          assert.deepEqual(await stateOf(c, bet.betId), before.bet)
          await nothingPlaced(c, before, input.idempotencyKey)
        }
      })

      clause('edit.min-return', 'editBet refuses with PRICE_CHANGED when the edited bet would return less than minReturn, and changes nothing', ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        const idempotencyKey = newKey()
        // The bet's value already allows for the removed leg losing, so staked on the kept leg alone
        // at the same prices it can't return what the whole bet would: this bound can't be met.
        await refused(() => edit(c, bet, b.selection.id, { idempotencyKey, minReturn: bet.potentialReturn }), ['PRICE_CHANGED'], 'an edit returning less than minReturn')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, idempotencyKey)
      })

      clause('edit.started', 'editBet keeping a leg approved pre-match whose event has since started is refused, and changes nothing', ['editBet', 'parlay', 'startEvent'], async () => {
        const { c, a, b, bet } = await parlay()
        const input = editInput(bet, b.selection.id)
        await hooks.startEvent!(a.event.id)
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        await refused(() => p.betting.editBet!(c, input), ['SELECTION_SUSPENDED', 'PRICE_CHANGED', 'QUOTE_EXPIRED', 'CASH_OUT_UNAVAILABLE'], 'an edit re-staking a pre-match leg after its start')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, input.idempotencyKey)
      })

      clause('edit.restricted-at-commit', 'editBet after a time-out has started since approval is refused with TIMED_OUT, and changes nothing', ['editBet', 'parlay'], async () => {
        const { c, b, bet } = await parlay()
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        const idempotencyKey = newKey()
        await refused(() => edit(c, bet, b.selection.id, { idempotencyKey }), ['TIMED_OUT'], 'an edit during a time-out')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, idempotencyKey)
      })

      clause('edit.refused-unchanged', 'editBet that cannot go ahead (a kept leg suspended) throws and leaves the original bet as it was', ['editBet', 'parlay', 'suspendSelection'], async () => {
        const { c, a, b, bet } = await parlay()
        await hooks.suspendSelection!(a.selection.id)
        const before = { ...(await snapshot(c)), bet: await stateOf(c, bet.betId) }
        const idempotencyKey = newKey()
        await refused(() => edit(c, bet, b.selection.id, { idempotencyKey }), ['SELECTION_SUSPENDED', 'CASH_OUT_UNAVAILABLE'], 'an edit keeping a suspended leg')
        assert.deepEqual(await stateOf(c, bet.betId), before.bet)
        await nothingPlaced(c, before, idempotencyKey)
      })
    })

    // ── Account ───────────────────────────────────────────────────────────────────────────────
    describe('account', () => {
      clause('account.shapes', "getAccount, getBalance, getAssistantAllowance, getTransactions, getActivitySummary and links return canonical shapes, with money in whole minor units of the account's currency", [], async () => {
        const c = await customer()
        await place(c, [(await pick()).a])
        const account = conforms(S.Account, await p.account.getAccount(c), 'getAccount')
        const balance = conforms(S.Balance, await p.account.getBalance(c), 'getBalance')
        assert.equal(balance.currency, account.currency)
        moneyIn(balance, account.currency, 'getBalance')
        moneyIn(conforms(S.AssistantAllowance, await p.account.getAssistantAllowance(c), 'getAssistantAllowance'), account.currency, 'getAssistantAllowance')
        moneyIn(conforms(z.array(S.Transaction), await p.account.getTransactions(c, { limit: 50 }), 'getTransactions'), account.currency, 'getTransactions')
        for (const period of ['day', 'week', 'month', 'year'] as const) moneyIn(conforms(S.ActivitySummary, await p.account.getActivitySummary(c, period), `getActivitySummary(${period})`), account.currency, `getActivitySummary(${period})`)
        for (const [k, url] of Object.entries(p.account.links(c))) assert.doesNotThrow(() => new URL(url), `links().${k} is not an absolute URL: ${url}`)
      })

      clause('account.allowance', 'tightenAssistantAllowance only tightens: lower amounts, in-play off and a pause are taken; anything higher is refused with TIGHTEN_ONLY and changes nothing', [], async () => {
        const c = await customer()
        const start = await p.account.getAssistantAllowance(c)
        const m = (minor: number) => money(minor, start.perBet.currency)
        await refused(() => p.account.tightenAssistantAllowance(c, { perBet: m(start.perBet.minor + 1) }), ['TIGHTEN_ONLY'], 'raising perBet')
        await refused(() => p.account.tightenAssistantAllowance(c, { perDay: m(start.perDay.minor + 1) }), ['TIGHTEN_ONLY'], 'raising perDay')
        const same = await p.account.getAssistantAllowance(c)
        assert.deepEqual([same.perBet.minor, same.perDay.minor], [start.perBet.minor, start.perDay.minor], 'a refused raise changed the allowance')
        assert.equal((await p.account.tightenAssistantAllowance(c, { perBet: m(start.perBet.minor - 1) })).perBet.minor, start.perBet.minor - 1)
        assert.equal((await p.account.tightenAssistantAllowance(c, { perDay: m(start.perDay.minor - 1) })).perDay.minor, start.perDay.minor - 1)
        assert.equal((await p.account.tightenAssistantAllowance(c, { inPlay: false })).inPlay, false)
        assert.equal((await p.account.tightenAssistantAllowance(c, { paused: true })).paused, true)
        const end = await p.account.getAssistantAllowance(c)
        assert.deepEqual([end.perBet.minor, end.perDay.minor, end.inPlay, end.paused], [start.perBet.minor - 1, start.perDay.minor - 1, false, true], 'the tightened allowance did not stick')
      })

      clause('account.odds-format', 'setOddsFormat changes the format getAccount reports', [], async () => {
        const c = await customer()
        for (const format of ['decimal', 'american', 'fractional'] as const) {
          assert.equal((await p.account.setOddsFormat(c, format)).oddsFormat, format)
          assert.equal((await p.account.getAccount(c)).oddsFormat, format)
        }
      })

      clause('account.transactions', 'getTransactions is newest first, honours type and limit, and its stakes and returns agree with the bets', [], async () => {
        const c = await customer()
        const { a, b } = await pick()
        const x = (await place(c, [a])).bet
        const y = (await place(c, [b])).bet
        const offer = await offerOn(c, x.betId)
        const cashed = await p.betting.cashOut(c, { betId: x.betId, offerId: offer.offerId, idempotencyKey: newKey() })
        const all = await p.account.getTransactions(c, { limit: 100 })
        for (let i = 1; i < all.length; i++) assert.ok(at(all[i - 1].at) >= at(all[i].at), `getTransactions: ${all[i].id} is newer than the line before it`)
        const sum = (ref: string, type: string) => all.filter((t) => t.reference === ref && t.type === type).reduce((s, t) => s + t.amount.minor, 0)
        assert.equal(sum(x.reference, 'bet'), -x.stake.minor, `the stake of ${x.reference} on the statement`)
        assert.equal(sum(y.reference, 'bet'), -y.stake.minor, `the stake of ${y.reference} on the statement`)
        assert.equal(sum(x.reference, 'cash_out'), cashed.returned?.minor, `the cash out of ${x.reference} on the statement`)
        assert.equal(sum(y.reference, 'cash_out') + sum(y.reference, 'win'), 0, 'a return on a bet that is still open')
        const bets = await p.account.getTransactions(c, { limit: 100, type: 'bet' })
        assert.deepEqual(bets.map((t) => t.id), all.filter((t) => t.type === 'bet').map((t) => t.id))
        assert.deepEqual((await p.account.getTransactions(c, { limit: 1 })).map((t) => t.id), all.slice(0, 1).map((t) => t.id))
      })

      clause('account.activity', 'getActivitySummary counts the bets just placed, and net is returned minus staked', [], async () => {
        const c = await customer()
        await place(c, [(await pick()).a])
        const day = await p.account.getActivitySummary(c, 'day')
        assert.ok(day.staked.minor >= stakeMinor(), `staked ${day.staked.minor} today, after a bet of ${stakeMinor()}`)
        assert.ok(day.betCount >= 1)
        assert.equal(day.net.minor, day.returned.minor - day.staked.minor)
        assert.ok(at(day.from) < at(day.to))
      })

      clause('account.suggestions-inactive', 'suggestionsAllowed is false for an account that is not active (on a time-out, or self-excluded)', [], async () => {
        const c = await customer()
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        assert.equal(await p.account.suggestionsAllowed(c), false, 'suggestions allowed during a time-out')
        if (hooks.selfExclude) {
          const d = await customer()
          await hooks.selfExclude(d)
          assert.equal(await p.account.suggestionsAllowed(d), false, 'suggestions allowed to a self-excluded customer')
        }
      })

      clause('account.suggestions-consent', 'suggestionsAllowed is false once the customer withdraws contact consent', ['withdrawContactConsent'], async () => {
        const c = await customer()
        await hooks.withdrawContactConsent!(c)
        assert.equal(await p.account.suggestionsAllowed(c), false)
      })
    })

    // ── Safer gambling ────────────────────────────────────────────────────────────────────────
    describe('safer gambling', () => {
      const wagerLimit = (minor: number, currency: string) => ({ kind: 'limit' as const, type: 'wager' as const, period: 'day' as const, amount: money(minor, currency) })
      const limitOf = async (c: Caller) => (await p.saferGambling.getStatus(c)).limits.find((l) => l.type === 'wager' && l.period === 'day')?.amount?.minor

      clause('safer.shapes', 'getStatus returns the canonical SaferGambling shape, and a fresh customer is neither excluded nor on a time-out', [], async () => {
        const c = await customer()
        const s = conforms(S.SaferGambling, await p.saferGambling.getStatus(c), 'getStatus')
        moneyIn(s, await currencyOf(c), 'getStatus')
        assert.equal(s.selfExcluded, false)
        assert.equal(s.timeOutUntil, undefined)
        assert.ok(s.helpline.name.trim(), 'no helpline')
      })

      clause('safer.limit-tighten-only', 'restrict lowers a limit and refuses to raise one with TIGHTEN_ONLY', [], async () => {
        const c = await customer()
        const currency = await currencyOf(c)
        conforms(S.SaferGambling, await p.saferGambling.restrict(c, wagerLimit(5_000, currency)), 'restrict')
        assert.equal(await limitOf(c), 5_000)
        await p.saferGambling.restrict(c, wagerLimit(3_000, currency))
        assert.equal(await limitOf(c), 3_000)
        await refused(() => p.saferGambling.restrict(c, wagerLimit(4_000, currency)), ['TIGHTEN_ONLY'], 'raising a limit')
        assert.equal(await limitOf(c), 3_000, 'a refused raise changed the limit')
      })

      clause('safer.time-out', 'restrict starts a time-out, and a shorter one never shortens it', [], async () => {
        const c = await customer()
        const until = (await p.saferGambling.restrict(c, { kind: 'time_out', days: 2 })).timeOutUntil
        assert.ok(until && at(until) >= Date.now() + 2 * DAY - 60_000, `a two-day time-out ends at ${until}`)
        const after = (await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })).timeOutUntil
        assert.ok(after && at(after) >= at(until), `a one-day time-out moved the end from ${until} to ${after}`)
      })

      clause('safer.reality-check', 'restrict makes reality checks more frequent and refuses to make them rarer', [], async () => {
        const c = await customer()
        await p.saferGambling.restrict(c, { kind: 'reality_check', minutes: 30 })
        assert.equal((await p.saferGambling.getStatus(c)).realityCheckMinutes, 30)
        await refused(() => p.saferGambling.restrict(c, { kind: 'reality_check', minutes: 45 }), ['TIGHTEN_ONLY'], 'rarer reality checks')
        assert.equal((await p.saferGambling.getStatus(c)).realityCheckMinutes, 30)
      })

      clause('safer.can-bet', 'assertCanBet lets a fresh customer bet a small stake', [], async () => {
        const c = await customer()
        await p.saferGambling.assertCanBet(c, money(stakeMinor(), await currencyOf(c)))
      })

      clause('safer.self-excluded', 'a self-excluded customer: assertCanBet throws SELF_EXCLUDED and getAccount says self_excluded', ['selfExclude'], async () => {
        const c = await customer()
        await hooks.selfExclude!(c)
        const stake = money(stakeMinor(), await currencyOf(c))
        await refused(() => p.saferGambling.assertCanBet(c, stake), ['SELF_EXCLUDED'], 'a stake while self-excluded')
        assert.equal((await p.account.getAccount(c)).status, 'self_excluded')
        assert.equal((await p.saferGambling.getStatus(c)).selfExcluded, true)
      })

      clause('safer.timed-out', 'on a time-out: assertCanBet throws TIMED_OUT and getAccount says timed_out', [], async () => {
        const c = await customer()
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        const stake = money(stakeMinor(), await currencyOf(c))
        await refused(() => p.saferGambling.assertCanBet(c, stake), ['TIMED_OUT'], 'a stake during a time-out')
        assert.equal((await p.account.getAccount(c)).status, 'timed_out')
      })

      clause('safer.limit-reached', 'with a wager limit, assertCanBet throws LIMIT_REACHED for a stake over what is left after the bets placed since, and allows one within it', [], async () => {
        const c = await customer()
        const currency = await currencyOf(c)
        const s = stakeMinor()
        await p.saferGambling.restrict(c, wagerLimit(3 * s, currency))
        await place(c, [(await pick()).a])
        await refused(() => p.saferGambling.assertCanBet(c, money(2 * s + 1, currency)), ['LIMIT_REACHED'], 'a stake over what is left of the limit')
        await p.saferGambling.assertCanBet(c, money(2 * s, currency))
      })

      clause('safer.loss-limit', 'with a loss limit, assertCanBet throws LIMIT_REACHED for a stake that could lose more than the limit allows, and allows one within it', [], async () => {
        const c = await customer()
        const currency = await currencyOf(c)
        const s = stakeMinor()
        await p.saferGambling.restrict(c, { kind: 'limit', type: 'loss', period: 'day', amount: money(2 * s, currency) })
        await refused(() => p.saferGambling.assertCanBet(c, money(2 * s + 1, currency)), ['LIMIT_REACHED'], 'a stake that could lose more than the loss limit')
        await p.saferGambling.assertCanBet(c, money(2 * s, currency))
      })
    })

    // ── Promotions and location ───────────────────────────────────────────────────────────────
    describe('promotions and location', () => {
      clause('promotions.shapes', "listPromotions (signed in and signed out), listBonusBets and listBoosts return canonical shapes in the account's currency", [], async () => {
        const c = await customer()
        const currency = await currencyOf(c)
        const promos = conforms(z.array(S.Promotion), await p.promotions.listPromotions(c, {}), 'listPromotions')
        moneyIn(promos, currency, 'listPromotions')
        pricesIn(promos, 'listPromotions')
        conforms(z.array(S.Promotion), await p.promotions.listPromotions(null, {}), 'listPromotions signed out')
        moneyIn(conforms(z.array(S.BonusBet), await p.promotions.listBonusBets(c), 'listBonusBets'), currency, 'listBonusBets')
        if (p.promotions.listBoosts) {
          const boosts = conforms(z.array(S.Boost), await p.promotions.listBoosts(c, {}), 'listBoosts')
          moneyIn(boosts, currency, 'listBoosts')
          pricesIn(boosts, 'listBoosts')
          for (const b of boosts) assert.ok(decimalOf(b.boostedPrice) > decimalOf(b.price), `boost ${b.id} is not longer than the normal price`)
        }
      })

      clause('promotions.opt-in', 'optIn marks a promotion opted in for that customer only', [], async (t) => {
        const [c, d] = [await customer(), await customer()]
        const promo = (await p.promotions.listPromotions(c, {})).find((x) => x.optInRequired && !x.optedIn)
        if (!promo) return t.skip('no promotion needs an opt-in')
        assert.equal((await p.promotions.optIn(c, promo.id)).optedIn, true)
        assert.equal((await p.promotions.listPromotions(c, {})).find((x) => x.id === promo.id)?.optedIn, true)
        assert.notEqual((await p.promotions.listPromotions(d, {})).find((x) => x.id === promo.id)?.optedIn, true, "one customer's opt-in shows for another")
      })

      clause('location.shape', 'getVerifiedLocation says whether the location is verified, and a verified one names its jurisdiction', [], async () => {
        const v = await p.location.getVerifiedLocation(await customer())
        assert.equal(typeof v.verified, 'boolean')
        assert.ok(v.jurisdiction === null || typeof v.jurisdiction === 'string')
        if (v.verified) assert.ok(v.jurisdiction, 'verified, but with no jurisdiction')
        for (const t of [v.checkedAt, v.expiresAt]) if (t !== undefined) assert.ok(Number.isFinite(at(t)), `${t} is not a time`)
      })
    })

    // ── Alerts ────────────────────────────────────────────────────────────────────────────────
    // The cap (maxActive) and the duplicate check are enforced by the server before createAlert
    // (src/tools/alerts.ts) and tested there; they are not provider clauses here.
    describe('alerts', () => {
      clause('alerts.shapes', 'maxActive and delivery are set, and createAlert, listAlerts and getAlertLog return canonical Alert and AlertEvent shapes', [], async (t) => {
        assert.ok(Number.isInteger(p.alerts.maxActive) && p.alerts.maxActive > 0, `maxActive is ${p.alerts.maxActive}`)
        assert.ok(p.alerts.delivery.trim(), 'delivery is empty')
        const c = await customer()
        ;(await p.alerts.kindsFor(c)).forEach((k) => conforms(S.AlertKind, k, 'kindsFor'))
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const since = new Date(Date.now() - 1000).toISOString()
        conforms(S.Alert, await p.alerts.createAlert(c, betAlert(bet)), 'createAlert')
        conforms(z.array(S.Alert), await p.alerts.listAlerts(c), 'listAlerts')
        await settle(c, bet)
        await eventually(async () => assert.ok(conforms(z.array(S.AlertEvent), await p.alerts.getAlertLog(c, { since, limit: 10 }), 'getAlertLog').length))
      })

      clause('alerts.kinds-inactive', 'kindsFor is empty for an account that is not active (on a time-out, or self-excluded)', [], async () => {
        const c = await customer()
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        assert.deepEqual(await p.alerts.kindsFor(c), [], 'alerts can be set during a time-out')
        if (hooks.selfExclude) {
          const d = await customer()
          await hooks.selfExclude(d)
          assert.deepEqual(await p.alerts.kindsFor(d), [], 'alerts can be set while self-excluded')
        }
      })

      clause('alerts.created-active', 'a created alert is listed with status active, as it was asked for, newest first', [], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const { a, b } = await pick()
        const asked = [betAlert((await place(c, [a])).bet), betAlert((await place(c, [b])).bet)]
        const made: Alert[] = []
        for (const x of asked) made.push(await p.alerts.createAlert(c, x))
        const list = await p.alerts.listAlerts(c)
        made.forEach((m, i) => {
          const listed = list.find((x) => x.alertId === m.alertId)
          assert.ok(listed, `${m.alertId} is not listed`)
          assert.equal(listed.status, 'active')
          assert.deepEqual([listed.kind, listed.betId, listed.description, at(listed.expiresAt)], [asked[i].kind, asked[i].betId, asked[i].description, at(asked[i].expiresAt)])
        })
        for (let i = 1; i < list.length; i++) assert.ok(at(list[i - 1].createdAt) >= at(list[i].createdAt), 'listAlerts is not newest first')
        if (at(made[1].createdAt) > at(made[0].createdAt)) assert.ok(list.findIndex((x) => x.alertId === made[1].alertId) < list.findIndex((x) => x.alertId === made[0].alertId))
      })

      clause('alerts.once', 'an alert triggers once when its bet settles, and appears once in the log however often it is read', [], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const since = new Date(Date.now() - 1000).toISOString()
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        await settle(c, bet)
        await eventually(async () => assert.equal((await alertOf(c, alert.alertId))?.status, 'triggered'))
        for (let read = 0; read < 3; read++) {
          const log = await logFor(c, alert.alertId, since)
          assert.equal(log.length, 1, `read ${read + 1}: the alert is in the log ${log.length} times`)
          assert.equal(log[0].kind, 'bet_settled')
          const listed = await alertOf(c, alert.alertId)
          assert.equal(listed?.status, 'triggered')
          assert.ok(listed.triggeredAt, 'a triggered alert has no triggeredAt')
        }
      })

      clause('alerts.log-query', 'getAlertLog is newest first and honours since (at or after) and limit', [], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const { a, b } = await pick()
        const since = new Date(Date.now() - 1000).toISOString()
        for (const sel of [a, b]) {
          const bet = (await place(c, [sel])).bet
          const alert = await p.alerts.createAlert(c, betAlert(bet))
          await settle(c, bet)
          await eventually(async () => assert.equal((await logFor(c, alert.alertId, since)).length, 1))
        }
        const full = await p.alerts.getAlertLog(c, { since, limit: 50 })
        assert.equal(full.length, 2)
        assert.ok(at(full[0].at) >= at(full[1].at), 'getAlertLog is not newest first')
        assert.deepEqual(await p.alerts.getAlertLog(c, { since, limit: 1 }), full.slice(0, 1))
        assert.deepEqual(await p.alerts.getAlertLog(c, { since: new Date(Date.now() + 60_000).toISOString(), limit: 50 }), [])
        const from = full[0].at
        assert.deepEqual((await p.alerts.getAlertLog(c, { since: from, limit: 50 })).map((e) => e.alertId), full.filter((e) => at(e.at) >= at(from)).map((e) => e.alertId))
      })

      clause('alerts.log-since-instant', 'getAlertLog reads since as an instant, however the ISO 8601 time is written', [], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        await settle(c, bet)
        const event = await eventually(async () => {
          const [e] = await logFor(c, alert.alertId, new Date(0).toISOString())
          assert.ok(e)
          return e
        })
        // The same second as the event, written without milliseconds: 2026-11-21T10:00:00Z.
        const since = new Date(Math.floor(at(event.at) / 1000) * 1000).toISOString().replace('.000Z', 'Z')
        assert.equal((await logFor(c, alert.alertId, since)).length, 1, `an event at ${event.at} is not "at or after" ${since}`)
      })

      clause('alerts.delete', 'deleteAlert removes the alert, and an unknown id throws NOT_FOUND', [], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const alert = await p.alerts.createAlert(c, betAlert((await place(c, [(await pick()).a])).bet))
        await p.alerts.deleteAlert(c, alert.alertId)
        assert.equal(await alertOf(c, alert.alertId), undefined, 'a deleted alert is still listed')
        await refused(() => p.alerts.deleteAlert(c, alert.alertId), ['NOT_FOUND'], 'deleting it again')
        await refused(() => p.alerts.deleteAlert(c, UNKNOWN), ['NOT_FOUND'], 'deleting an unknown alert')
      })

      clause('alerts.self-exclusion', "self-exclusion deletes the customer's alerts", ['selfExclude'], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        await p.alerts.createAlert(c, betAlert((await place(c, [(await pick()).a])).bet))
        await hooks.selfExclude!(c)
        await eventually(async () => assert.deepEqual(await p.alerts.listAlerts(c), []))
        assert.deepEqual(await p.alerts.kindsFor(c), [])
      })

      clause('alerts.after-exclusion', 'alerts deleted by a self-exclusion never come back or trigger once it ends, even if nobody looked while it lasted', ['selfExclude', 'endSelfExclusion'], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const since = new Date(Date.now() - 1000).toISOString()
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        await hooks.selfExclude!(c)
        await sleep(subject.eventuallyMs ?? 0) // bet365's service acts on its own; nobody asks it here
        await hooks.endSelfExclusion!(c)
        assert.equal(await alertOf(c, alert.alertId), undefined, 'the alert is back after the exclusion')
        await settle(c, bet)
        await sleep(subject.eventuallyMs ?? 0)
        assert.deepEqual(await logFor(c, alert.alertId, since), [], 'the alert triggered after the exclusion')
      })

      clause('alerts.time-out-holds', 'a time-out holds alerts: the alert is paused and nothing is sent while it lasts', ['settleBet'], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const since = new Date(Date.now() - 1000).toISOString()
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        await hooks.settleBet!(c, bet.betId, 'won')
        await sleep(subject.eventuallyMs ?? 0)
        assert.equal((await alertOf(c, alert.alertId))?.status, 'paused')
        assert.deepEqual(await logFor(c, alert.alertId, since), [], 'an alert was sent during a time-out')
      })

      clause('alerts.time-out-ends', 'an alert held by a time-out is sent, once, when the time-out ends', ['settleBet', 'endTimeOut'], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const bet = (await place(c, [(await pick()).a])).bet
        const since = new Date(Date.now() - 1000).toISOString()
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        await hooks.settleBet!(c, bet.betId, 'won')
        await hooks.endTimeOut!(c)
        await eventually(async () => assert.equal((await logFor(c, alert.alertId, since)).length, 1))
        assert.equal((await logFor(c, alert.alertId, since)).length, 1)
      })

      clause('alerts.consent-kinds', 'after the customer withdraws contact consent, kindsFor offers no price or event_start alerts', ['withdrawContactConsent'], async () => {
        const c = await customer()
        await hooks.withdrawContactConsent!(c)
        const kinds = await p.alerts.kindsFor(c)
        assert.ok(!kinds.includes('price') && !kinds.includes('event_start'), `kindsFor offers ${kinds.join(', ')}`)
      })

      clause('alerts.consent-holds', 'a price alert is held, not sent, after the customer withdraws contact consent, even when the price is reached', ['withdrawContactConsent', 'movePrice'], async (t) => {
        const c = await customer()
        if (!(await mayAlert(t, c, 'price'))) return
        const { a } = await pick()
        const target = decimalPrice(decimalOf(a.selection.price) + 0.01)
        const since = new Date(Date.now() - 1000).toISOString()
        const alert = await p.alerts.createAlert(c, { kind: 'price', description: `${a.selection.label} reaches ${target.decimal} or longer`, selectionId: a.selection.id, eventId: a.event.id, price: target, expiresAt: a.event.startsAt })
        await hooks.withdrawContactConsent!(c)
        await hooks.movePrice!(a.selection.id, 'longer')
        assert.ok(decimalOf((await resolveOne(a.selection.id)).selection.price) >= decimalOf(target), "movePrice('longer') moved the price less than 0.01")
        await sleep(subject.eventuallyMs ?? 0)
        assert.equal((await alertOf(c, alert.alertId))?.status, 'paused')
        assert.deepEqual(await logFor(c, alert.alertId, since), [], 'a price alert was sent after consent was withdrawn')
      })
    })

    // ── One customer never sees another ───────────────────────────────────────────────────────
    describe('isolation', () => {
      clause('isolation.bets', "a customer never sees another customer's bets, and the same idempotency key from two customers makes two bets", [], async () => {
        const [c, d] = [await customer(), await customer()]
        const { a } = await pick()
        const key = newKey()
        const [cBefore, dBefore] = [await cash(c), await cash(d)]
        const mine = (await place(c, [a], { key })).bet
        assert.equal(await p.betting.getBet(d, mine.betId), null, "getBet shows one customer's bet to another")
        assert.equal(await p.betting.findByIdempotencyKey(d, key), null, "findByIdempotencyKey finds one customer's bet for another")
        assert.ok(!ids(await everyBet(d, { status: 'all' })).includes(mine.betId), "listBets lists one customer's bet for another")
        const theirs = (await place(d, [a], { key })).bet
        assert.notEqual(theirs.betId, mine.betId, "the same key from another customer returned the first customer's bet")
        assert.deepEqual([cBefore - (await cash(c)), dBefore - (await cash(d))], [stakeMinor(), stakeMinor()])
        assert.equal((await p.betting.findByIdempotencyKey(c, key))?.betId, mine.betId)
      })

      clause('isolation.money', "one customer's bets and cash outs move only that customer's balance and statement", [], async () => {
        const [c, d] = [await customer(), await customer()]
        const before = { balance: await p.account.getBalance(d), tx: (await p.account.getTransactions(d, { limit: 100 })).map((x) => x.id) }
        const bet = (await place(c, [(await pick()).a])).bet
        const offer = await offerOn(c, bet.betId)
        await p.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() })
        const balance = await p.account.getBalance(d)
        assert.deepEqual([balance.total.minor, balance.withdrawable.minor, balance.pendingBets?.minor], [before.balance.total.minor, before.balance.withdrawable.minor, before.balance.pendingBets?.minor])
        assert.deepEqual((await p.account.getTransactions(d, { limit: 100 })).map((x) => x.id), before.tx)
      })

      clause('isolation.cash-out', 'a customer cannot get a cash out offer for, cash out or edit a bet that is not theirs', [], async () => {
        const [c, d] = [await customer(), await customer()]
        const bet = (await place(c, [(await pick()).a])).bet
        const offer = await offerOn(c, bet.betId)
        const before = { c: await cash(c), d: await cash(d), bet: await stateOf(c, bet.betId) }
        try {
          const theirs = await p.betting.getCashOutOffer(d, bet.betId)
          assert.equal(theirs.available, false, "getCashOutOffer offers to cash out another customer's bet")
        } catch (e) {
          assert.ok(isBet365Error(e), `getCashOutOffer threw ${String(e)}`)
        }
        await refused(() => p.betting.cashOut(d, { betId: bet.betId, offerId: offer.offerId, idempotencyKey: newKey() }), ['CASH_OUT_UNAVAILABLE', 'NOT_FOUND'], "cashing out another customer's bet")
        if (p.betting.editBet) await refused(() => p.betting.editBet!(d, { betId: bet.betId, removeSelectionIds: [bet.legs[0].selectionId], keptLegs: bet.legs.slice(1).map((l) => ({ selectionId: l.selectionId, price: l.price, line: l.line, inPlay: l.inPlay })), minValue: money(1, bet.stake.currency), minReturn: money(1, bet.stake.currency), maxValue: money(1_000_000_00, bet.stake.currency), idempotencyKey: newKey() }), ['NOT_FOUND', 'CASH_OUT_UNAVAILABLE', 'INVALID_COMBINATION'], "editing another customer's bet")
        assert.deepEqual([await cash(c), await cash(d), await stateOf(c, bet.betId)], [before.c, before.d, before.bet])
      })

      clause('isolation.settings', "one customer's allowance, odds format, limits and time-out never change another's", [], async () => {
        const [c, d] = [await customer(), await customer()]
        const look = async () => {
          const [allowance, account, status] = [await p.account.getAssistantAllowance(d), await p.account.getAccount(d), await p.saferGambling.getStatus(d)]
          return { perBet: allowance.perBet.minor, perDay: allowance.perDay.minor, inPlay: allowance.inPlay, paused: allowance.paused, format: account.oddsFormat, status: account.status, limits: status.limits.length, timeOut: status.timeOutUntil }
        }
        const before = await look()
        const allowance = await p.account.getAssistantAllowance(c)
        await p.account.tightenAssistantAllowance(c, { perBet: money(allowance.perBet.minor - 1, allowance.perBet.currency), inPlay: false, paused: true })
        await p.account.setOddsFormat(c, before.format === 'decimal' ? 'american' : 'decimal')
        await p.saferGambling.restrict(c, { kind: 'limit', type: 'loss', period: 'week', amount: money(1_000, await currencyOf(c)) })
        await p.saferGambling.restrict(c, { kind: 'time_out', days: 1 })
        assert.deepEqual(await look(), before)
        await p.saferGambling.assertCanBet(d, money(stakeMinor(), await currencyOf(d)))
      })

      clause('isolation.alerts', "a customer never sees or deletes another customer's alerts, or their log", [], async (t) => {
        const [c, d] = [await customer(), await customer()]
        if (!(await mayAlert(t, c, 'bet_settled'))) return
        const since = new Date(Date.now() - 1000).toISOString()
        const bet = (await place(c, [(await pick()).a])).bet
        const alert = await p.alerts.createAlert(c, betAlert(bet))
        assert.equal(await alertOf(d, alert.alertId), undefined, "listAlerts shows one customer's alert to another")
        await refused(() => p.alerts.deleteAlert(d, alert.alertId), ['NOT_FOUND'], "deleting another customer's alert")
        assert.ok(await alertOf(c, alert.alertId), "another customer's delete removed the alert")
        await settle(c, bet)
        await eventually(async () => assert.equal((await logFor(c, alert.alertId, since)).length, 1))
        assert.deepEqual(await p.alerts.getAlertLog(d, { since, limit: 50 }), [], "getAlertLog shows one customer's alerts to another")
      })
    })

    const stray = Object.keys(gaps).filter((id) => !registered.has(id))
    if (stray.length) test('knownGaps names only clauses that exist', () => assert.fail(`no clause has the id ${stray.join(', ')}`))
  })
}
