// The development ledger at the points where it went wrong: money operations left half done,
// cash-out offers that paid for the same share twice, account writes that undid each other, usage
// that forgot stakes, receipts that dropped part of the approved payout, Edit Bet outside what the
// customer approved, partial cash-out arithmetic, rejected bets counted as settled, a season that
// didn't add up, and consent read from a missing flag.
import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { money } from '../src/canonical/price'
import type { Quote } from '../src/canonical/schemas'
import type { Caller } from '../src/providers/types'
import { approveLink, call, connect, customer, getStore, install, odds, placed, providers, reset, sandbox, tokenFor } from './helpers'

const PRICES = { ...odds.prices }
const EVENTS = odds.events.map((e) => ({ ...e }))
const realResolve = odds.resolveSelections.bind(odds)

beforeEach(() => {
  reset()
  odds.prices = { ...PRICES }
  odds.events = EVENTS.map((e) => ({ ...e }))
  odds.resolveSelections = realResolve
})

const THREE = ['E1|ml|away', 'E2|ml|away', 'E3|ml|home']
const gbp = (minor: number) => money(minor, 'GBP')
const caller = (userId: string): Caller => ({ userId, scopes: [] })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A quote made through the server, as the ledger is given it. */
async function quoteFor(id: string, legs: string[], stake: number, extra: Record<string, unknown> = {}): Promise<Quote> {
  const c = await connect({ token: tokenFor(id) })
  const r = await call(c, 'quote_bet_slip', { betType: legs.length > 1 ? 'parlay' : 'single', legs: legs.map((selectionId) => ({ selectionId })), stake, ...extra })
  assert.equal(r.isError, undefined, r.content[0].text)
  return (await getStore().get<{ quote: Quote }>(`quote:${r.structuredContent!.quote.quoteId}`))!.quote
}
const place = (id: string, quote: Quote, idempotencyKey = 'place-1') => providers.betting.placeBet(caller(id), { quote, legs: quote.legs, idempotencyKey, channel: 'assistant:test' })

/**
 * Make the store's n-th write fail: before it is applied, or after it is applied with the answer
 * lost. Locks are left to work (they are not the ledger's writes).
 */
function failWrite(n: number, when: 'before' | 'after') {
  const store = getStore() as any
  const names = ['set', 'del', 'push', 'commit'].filter((name) => typeof store[name] === 'function')
  let seen = 0
  for (const name of names) {
    const real = store[name].bind(store)
    store[name] = async (...args: any[]) => {
      if (typeof args[0] === 'string' && args[0].startsWith('lock:')) return real(...args)
      seen++
      if (seen === n && when === 'before') throw new Error('store write failed')
      const out = await real(...args)
      if (seen === n && when === 'after') throw new Error('store answer lost')
      return out
    }
  }
  return {
    fired: () => seen >= n,
    restore: () => names.forEach((name) => delete store[name]),
  }
}

/** What the customer can see of their money and bets. */
async function ledgerOf(id: string) {
  const c = caller(id)
  const balance = await providers.account.getBalance(c)
  const bets = await providers.betting.listBets(c, { status: 'all', limit: 100 })
  const tx = await providers.account.getTransactions(c, { limit: 100 })
  const allowance = await providers.account.getAssistantAllowance(c)
  return {
    cash: balance.total.minor,
    pending: balance.pendingBets!.minor,
    bets: bets.map((b) => `${b.status}:${b.stake.minor}`).sort(),
    statement: tx.map((t) => `${t.type}:${t.amount.minor}`),
    usedToday: allowance.usedToday.minor,
  }
}

/**
 * For every write the operation makes, fail it (before, then after it lands), and check that what
 * is left is the whole operation or nothing, and that repeating the call with the same idempotency
 * key leaves exactly one whole operation.
 */
async function atEveryWrite(name: string, setUp: (id: string) => Promise<() => Promise<unknown>>) {
  const reference = `${name}-ref`
  const run = await setUp(reference)
  const untouched = await ledgerOf(reference)
  await run()
  const whole = await ledgerOf(reference)
  assert.notDeepEqual(whole, untouched)
  for (const when of ['before', 'after'] as const) {
    for (let n = 1; ; n++) {
      const id = `${name}-${when}-${n}`
      const again = await setUp(id)
      const fault = failWrite(n, when)
      const first = await again().then(() => null, (e: Error) => e)
      fault.restore()
      if (!fault.fired()) {
        assert.equal(first, null)
        assert.deepEqual(await ledgerOf(id), whole)
        assert.ok(n > 1, 'the operation writes something')
        break
      }
      assert.ok(first, `${name}: write ${n} failed ${when} it landed, and the call says so`)
      const left = await ledgerOf(id)
      assert.ok(JSON.stringify(left) === JSON.stringify(untouched) || JSON.stringify(left) === JSON.stringify(whole), `${name}: write ${n} failed ${when} it landed and left part of the operation: ${JSON.stringify(left)}`)
      await again()
      assert.deepEqual(await ledgerOf(id), whole, `${name}: the retry after write ${n} failed ${when} it landed`)
      await again()
      assert.deepEqual(await ledgerOf(id), whole, `${name}: repeated again, nothing more happens`)
    }
  }
}

// ── 1. Atomic money operations ───────────────────────────────────────────────────────────────────

test('a failed write leaves a placement, a cash out or an edit whole or untouched, and the same key completes it exactly once', async () => {
  await customer('quoter')
  const single = await quoteFor('quoter', ['E1|ml|away'], 10)
  const parlay = await quoteFor('quoter', THREE, 10)

  await atEveryWrite('place', async (id) => {
    await customer(id)
    return () => place(id, single, 'place-key')
  })

  await atEveryWrite('cash-out', async (id) => {
    await customer(id)
    const bet = await place(id, single)
    const offer = await providers.betting.getCashOutOffer(caller(id), bet.betId)
    return () => providers.betting.cashOut(caller(id), { betId: bet.betId, offerId: offer.offerId, idempotencyKey: 'cash-out-key' })
  })

  await atEveryWrite('edit', async (id) => {
    await customer(id)
    const bet = await place(id, parlay)
    const offer = await providers.betting.getCashOutOffer(caller(id), bet.betId)
    const keptLegs = bet.legs.filter((l) => l.selectionId !== 'E3|ml|home')
    return () => providers.betting.editBet!(caller(id), { betId: bet.betId, removeSelectionIds: ['E3|ml|home'], keptLegs, minValue: offer.amount!, minReturn: gbp(0), maxValue: gbp(1_000_000), idempotencyKey: 'edit-key' })
  })
})

test('a commit applies every write or none of them', async () => {
  const store = getStore()
  await store.set('a', 1)
  await store.set('gone', true)
  await store.push('l', 'x')
  const writes = [
    { op: 'set', key: 'a', value: 2 },
    { op: 'del', key: 'gone' },
    { op: 'push', key: 'l', value: 'y' },
    { op: 'set', key: 'b', value: 3, ttlSeconds: 60 },
  ] as const
  const state = async () => [await store.get('a'), await store.get('gone'), await store.list('l'), await store.get('b'), await store.get('bad')]
  const before = await state()
  // A value that can't be stored, at every position.
  for (let i = 0; i <= writes.length; i++) {
    await assert.rejects(store.commit([...writes.slice(0, i), { op: 'set', key: 'bad', value: () => 0 }, ...writes.slice(i)]))
    assert.deepEqual(await state(), before, `failing at write ${i + 1} changed nothing`)
  }
  await store.commit([...writes])
  assert.deepEqual(await state(), [2, null, ['y', 'x'], 3, null])
})

test('Redis over REST: a commit is one MULTI/EXEC request, and an endpoint that refuses it writes nothing', async () => {
  const saved = { url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN }
  process.env.KV_REST_API_URL = 'https://redis.test/'
  process.env.KV_REST_API_TOKEN = 't'
  const path = '../src/store/index.ts?ledger'
  const fresh = await import(path)
  const sent: { url: string; body: unknown[][] }[] = []
  let answer: (body: unknown[][]) => Response = (body) => Response.json(body.map(() => ({ result: 'OK' })))
  const fetchMock = mock.method(globalThis, 'fetch', async (url: unknown, init: { body: string }) => {
    const body = JSON.parse(init.body)
    sent.push({ url: String(url), body })
    return answer(body)
  })
  const writes = [
    { op: 'set', key: 'a', value: { x: 1 }, ttlSeconds: 60 },
    { op: 'del', key: 'b' },
    { op: 'push', key: 'l', value: 'v', max: 10 },
  ]
  try {
    await fresh.getStore().commit(writes)
    assert.equal(sent.length, 1, 'one request')
    assert.equal(sent[0].url, 'https://redis.test/multi-exec')
    assert.deepEqual(sent[0].body, [['SET', 'b365mcp:a', '{"x":1}', 'EX', 60], ['DEL', 'b365mcp:b'], ['LPUSH', 'b365mcp:l', '"v"'], ['LTRIM', 'b365mcp:l', 0, 9]])

    // An endpoint without transactions: it fails, and nothing is tried one write at a time instead.
    answer = () => Response.json({ error: 'ERR unknown command' }, { status: 404 })
    await assert.rejects(fresh.getStore().commit(writes), /transaction refused: 404/)
    assert.equal(sent.length, 2)
    assert.equal(sent[1].url, 'https://redis.test/multi-exec')

    // A command that failed inside the transaction is never reported as success.
    answer = (body) => Response.json(body.map((_, i) => (i === 1 ? { error: 'WRONGTYPE Operation against a key holding the wrong kind of value' } : { result: 'OK' })))
    await assert.rejects(fresh.getStore().commit(writes), /WRONGTYPE/)
  } finally {
    fetchMock.mock.restore()
    for (const [name, value] of [['KV_REST_API_URL', saved.url], ['KV_REST_API_TOKEN', saved.token]] as const) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
})

// ── 2. Offers tied to the bet ────────────────────────────────────────────────────────────────────

test('an offer is spent once the bet changes or once it expires, and each cash out replays its own receipt', async () => {
  await customer('o1')
  const c = caller('o1')
  const bet = await place('o1', await quoteFor('o1', ['E1|ml|away'], 10))
  const first = await providers.betting.getCashOutOffer(c, bet.betId)
  const second = await providers.betting.getCashOutOffer(c, bet.betId)
  assert.equal(first.amount!.minor, 950)

  const part = await providers.betting.cashOut(c, { betId: bet.betId, offerId: first.offerId, amount: gbp(500), idempotencyKey: 'part' })
  // The second offer valued the whole ticket: it would pay again for the share just cashed out.
  await assert.rejects(providers.betting.cashOut(c, { betId: bet.betId, offerId: second.offerId, idempotencyKey: 'rest' }), /changed since that offer/)
  assert.equal((await providers.account.getBalance(c)).total.minor, 50_000 - 1_000 + 500)

  // A later partial cash out, then the earlier one replayed: the earlier receipt, not the latest state.
  const third = await providers.betting.getCashOutOffer(c, bet.betId)
  const later = await providers.betting.cashOut(c, { betId: bet.betId, offerId: third.offerId, amount: gbp(100), idempotencyKey: 'later' })
  assert.notDeepEqual(later.returned, part.returned)
  assert.deepEqual(await providers.betting.cashOut(c, { betId: bet.betId, offerId: first.offerId, amount: gbp(500), idempotencyKey: 'part' }), part)
  assert.equal((await providers.account.getBalance(c)).total.minor, 50_000 - 1_000 + 600, 'nothing paid twice')

  // One second past the offer's stated expiry.
  const fourth = await providers.betting.getCashOutOffer(c, bet.betId)
  const realNow = Date.now()
  const clock = mock.method(Date, 'now', () => realNow + 31_000)
  try {
    await assert.rejects(providers.betting.cashOut(c, { betId: bet.betId, offerId: fourth.offerId, idempotencyKey: 'late' }), /expired/)
  } finally {
    clock.mock.restore()
  }
  assert.equal((await providers.account.getBalance(c)).total.minor, 50_000 - 1_000 + 600)
})

// ── 3. Account, allowance and safer-gambling writes are serialised ───────────────────────────────

test('a display preference written while a bet is placed never puts the old balance back', async () => {
  await customer('r1')
  const quote = await quoteFor('r1', ['E1|ml|home'], 10)
  const store = getStore() as any
  const realGet = store.get.bind(store)
  let armed = false
  let placing: Promise<unknown> | undefined
  store.get = async (key: string) => {
    const value = await realGet(key)
    // The preference write has read the account: a bet is placed before it writes.
    if (armed && key === 'acct:r1' && !placing) {
      placing = place('r1', quote)
      await sleep(150)
    }
    return value
  }
  armed = true
  await providers.account.setOddsFormat(caller('r1'), 'decimal')
  await placing
  delete store.get
  assert.equal((await providers.account.getBalance(caller('r1'))).total.minor, 49_000)
  assert.equal((await providers.account.getAccount(caller('r1'))).oddsFormat, 'decimal')
})

test('changes to the allowance or to limits made at the same moment all stick', async () => {
  await customer('r2')
  const c = caller('r2')
  await Promise.all([providers.account.tightenAssistantAllowance(c, { paused: true }), providers.account.tightenAssistantAllowance(c, { inPlay: false })])
  const allowance = await providers.account.getAssistantAllowance(c)
  assert.deepEqual([allowance.paused, allowance.inPlay], [true, false])

  await Promise.all([
    providers.saferGambling.restrict(c, { kind: 'limit', type: 'wager', period: 'day', amount: gbp(5_000) }),
    providers.saferGambling.restrict(c, { kind: 'limit', type: 'wager', period: 'week', amount: gbp(20_000) }),
    providers.saferGambling.restrict(c, { kind: 'time_out', days: 1 }),
  ])
  const status = await providers.saferGambling.getStatus(c)
  assert.deepEqual(status.limits.map((l) => l.period).sort(), ['day', 'week'])
  assert.ok(status.timeOutUntil)
})

// ── 4. Usage that cannot lose a stake ────────────────────────────────────────────────────────────

test('the daily allowance and wager limits count every stake in their period, however many bets there are', async () => {
  await customer('u1', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 100_000 })
  const c = caller('u1')
  await providers.saferGambling.restrict(c, { kind: 'limit', type: 'wager', period: 'day', amount: gbp(100_000) })
  await getStore().set('acct:u1', { ...(await getStore().get<any>('acct:u1')), cashMinor: 100_000 })
  const quote = await quoteFor('u1', ['E1|ml|home'], 1)
  for (let i = 0; i < 501; i++) await place('u1', quote, `one-pound-${i}`)
  assert.equal((await providers.account.getAssistantAllowance(c)).usedToday.minor, 50_100)
  assert.equal((await providers.saferGambling.getStatus(c)).limits[0].used!.minor, 50_100)
  await assert.rejects(providers.saferGambling.assertCanBet(c, gbp(50_000)), /LIMIT_REACHED|wager limit/)
})

// ── 5. The receipt pays what was approved ────────────────────────────────────────────────────────

test('the placed bet returns what the quote said: Parlay Boost, Bet Boost and bonus bets', async () => {
  // Promotions that read the odds feed, so the Bet Boost below is one listBoosts offers.
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  await customer('b1')
  const c = await connect({ token: tokenFor('b1') })
  const approveQuote = async (args: Record<string, unknown>) => {
    const q = await call(c, 'quote_bet_slip', args)
    assert.equal(q.isError, undefined, q.content[0].text)
    const p = await call(c, 'place_bet', { quoteId: q.structuredContent!.quote.quoteId })
    return { quote: q.structuredContent!.quote, bet: (await approveLink(p.structuredContent!.approveUrl)).bet }
  }

  // 10.00 at 5.50 x 2.75 with Parlay Boost.
  const boosted = await approveQuote({ betType: 'parlay', legs: [{ selectionId: 'E1|ml|away' }, { selectionId: 'E2|ml|home' }], stake: 10, boostId: 'PROMO-PARLAY-BOOST' })
  assert.equal(boosted.quote.boost.extraReturn.minor, 353)
  assert.equal(boosted.bet.potentialReturn.minor, 15_125 + 353)

  // A Bet Boost on a single.
  const bet = await approveQuote({ betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10, boostId: 'BOOST-E1|ml|home' })
  assert.equal(bet.bet.potentialReturn.minor, bet.quote.potentialReturn.minor)

  // A bonus bet whose stake is returned, at 5.50: 55.00, not 45.00.
  const acct = (await getStore().get<any>('acct:b1'))!
  await getStore().set('acct:b1', { ...acct, bonusBets: [{ ...acct.bonusBets[0], stakeReturned: true }] })
  const returned = await approveQuote({ betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 10, bonusBetId: acct.bonusBets[0].id })
  assert.equal(returned.quote.potentialReturn.minor, 5_500)
  assert.equal(returned.bet.potentialReturn.minor, 5_500)
})

test('a bonus bet with its stake kept and a Parlay Boost pays the boost on the winnings, quoted and placed alike', async () => {
  await customer('b2')
  const c = await connect({ token: tokenFor('b2') })
  const bonusBetId = (await getStore().get<any>('acct:b2'))!.bonusBets[0].id
  const q = await call(c, 'quote_bet_slip', { betType: 'parlay', legs: [{ selectionId: 'E1|ml|away' }, { selectionId: 'E2|ml|home' }], stake: 10, bonusBetId, boostId: 'PROMO-PARLAY-BOOST' })
  const quote = q.structuredContent!.quote
  // Winnings 141.25; 2.5% of them is 3.53; the 10.00 bonus stake is not returned.
  assert.equal(quote.potentialReturn.minor, 15_125 + 353 - 1_000)
  const p = await call(c, 'place_bet', { quoteId: quote.quoteId })
  assert.equal((await approveLink(p.structuredContent!.approveUrl)).bet.potentialReturn.minor, quote.potentialReturn.minor)
})

test('a bonus bet that expired between the quote and the approval is not spent', async () => {
  await customer('b3')
  const c = await connect({ token: tokenFor('b3') })
  const acct = (await getStore().get<any>('acct:b3'))!
  const q = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 10, bonusBetId: acct.bonusBets[0].id })
  const p = await call(c, 'place_bet', { quoteId: q.structuredContent!.quote.quoteId })
  const now = (await getStore().get<any>('acct:b3'))!
  await getStore().set('acct:b3', { ...now, bonusBets: [{ ...now.bonusBets[0], expiresAt: new Date(Date.now() - 1000).toISOString() }] })
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /expired/)
  assert.equal((await getStore().get<any>('acct:b3'))!.bonusBets.length, 1, 'still there, unspent')
  assert.deepEqual(await providers.betting.listBets(caller('b3'), { status: 'all', limit: 10 }), [])
})

// ── 6. Edit Bet holds to what was approved ───────────────────────────────────────────────────────

const betsOf = async (c: Awaited<ReturnType<typeof connect>>) => (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.map((b: any) => b.status)

test("an edit whose value rises at the last moment can't take the customer past their own wager limit", async () => {
  await customer('e1')
  const c = await connect({ token: tokenFor('e1') })
  const bet = await placed(c, THREE, 10)
  await call(c, 'set_safer_gambling_limit', { action: 'set_limit', limitType: 'wager', period: 'day', amount: 20 })
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text) // worth 9.50, 10.00 left
  const real = providers.betting.editBet!.bind(providers.betting)
  providers.betting.editBet = async (who, input) => {
    odds.prices['E3|ml|home'] = 1.05 // the leg being removed shortens: the bet is now worth 11.76
    return real(who, input)
  }
  await assert.rejects(approveLink(edit.structuredContent!.approveUrl), /value rose to £11\.76, above the £10\.00/)
  providers.betting.editBet = real
  assert.deepEqual(await betsOf(c), ['open'])
})

test('an edit is refused when a kept leg would be restaked at a worse price than approved, even at the same value', async () => {
  await customer('e2')
  const c = await connect({ token: tokenFor('e2') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|home'], 10)
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E2|ml|home'] })
  assert.match(edit.content[0].text, /keep .* to return £52\.25/) // 9.50 at 5.50
  // The two prices swap: the bet's value is the same, the kept leg pays half as much.
  ;[odds.prices['E1|ml|away'], odds.prices['E2|ml|home']] = [2.75, 5.5]
  await assert.rejects(approveLink(edit.structuredContent!.approveUrl), /price of .* has shortened/)
  assert.deepEqual(await betsOf(c), ['open'])
})

test('the ledger checks every Edit Bet bound itself: legs, lines and the return approved', async () => {
  await customer('e3')
  const c = caller('e3')
  const bet = await place('e3', await quoteFor('e3', ['E1|total|over', 'E2|ml|away'], 10))
  const offer = await providers.betting.getCashOutOffer(c, bet.betId)
  const keptLegs = bet.legs.filter((l) => l.selectionId === 'E1|total|over')
  const input = { betId: bet.betId, removeSelectionIds: ['E2|ml|away'], keptLegs, minValue: offer.amount!, minReturn: gbp(0), maxValue: gbp(100_000), idempotencyKey: 'e3' }
  await assert.rejects(providers.betting.editBet!(c, { ...input, minReturn: gbp(1_000_000) }), /would now return .* less than/)
  await assert.rejects(providers.betting.editBet!(c, { ...input, keptLegs: [] }), /not the ones approved/)
  odds.resolveSelections = async (ids: string[]) => {
    const m = await realResolve(ids)
    for (const v of m.values()) if (v.selection.id === 'E1|total|over') v.selection = { ...v.selection, line: undefined }
    return m
  }
  await assert.rejects(providers.betting.editBet!(c, input), /line on .* has moved/)
  odds.resolveSelections = realResolve
  assert.deepEqual((await providers.betting.listBets(c, { status: 'all', limit: 10 })).map((b) => b.status), ['open'])
  assert.equal((await providers.betting.editBet!(c, input)).legs.length, 1, 'and within every bound it goes through')
})

test('an edit after kick-off is stopped by the clock when the feed still says pre-match', async () => {
  await customer('e4')
  const c = await connect({ token: tokenFor('e4') })
  const bet = await placed(c, ['E1|ml|away', 'E2|ml|away'], 10)
  await call(c, 'set_safer_gambling_limit', { action: 'no_in_play_through_assistant' })
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E2|ml|away'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
  odds.events[0].startsAt = new Date(Date.now() - 60_000).toISOString()
  await assert.rejects(approveLink(edit.structuredContent!.approveUrl), /due to start by now/)
  assert.deepEqual(await betsOf(c), ['open'])
})

test('a kept leg whose line has gone counts as a moved line', async () => {
  await customer('e5')
  const c = await connect({ token: tokenFor('e5') })
  const bet = await placed(c, ['E1|total|over', 'E2|ml|away'], 10)
  odds.resolveSelections = async (ids: string[]) => {
    const m = await realResolve(ids)
    for (const v of m.values()) v.selection = { ...v.selection, line: undefined }
    return m
  }
  const r = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E2|ml|away'] })
  assert.match(r.content[0].text, /line on .* has moved/)
})

// ── 7. Partial cash outs and exposure ────────────────────────────────────────────────────────────

test('a penny short of the offer is a partial cash out, and pending bets come from the bets as they are now', async () => {
  await customer('p1')
  const c = caller('p1')
  const bet = await place('p1', await quoteFor('p1', ['E1|ml|away'], 100))
  const offer = await providers.betting.getCashOutOffer(c, bet.betId)
  assert.equal(offer.amount!.minor, 9_500)
  const after = await providers.betting.cashOut(c, { betId: bet.betId, offerId: offer.offerId, amount: gbp(9_499), idempotencyKey: 'penny' })
  assert.equal(after.status, 'partially_cashed_out')
  assert.deepEqual([after.stake.minor, after.originalStake!.minor, after.returned!.minor], [1, 10_000, 9_499])
  assert.equal((await providers.account.getBalance(c)).pendingBets!.minor, 1)

  await customer('p2')
  const ten = await place('p2', await quoteFor('p2', ['E1|ml|away'], 10))
  assert.equal((await providers.account.getBalance(caller('p2'))).pendingBets!.minor, 1_000)
  const full = await providers.betting.getCashOutOffer(caller('p2'), ten.betId)
  await providers.betting.cashOut(caller('p2'), { betId: ten.betId, offerId: full.offerId, idempotencyKey: 'all' })
  assert.equal((await providers.account.getBalance(caller('p2'))).pendingBets!.minor, 0)
})

// ── 8. Settled means how a bet ended ─────────────────────────────────────────────────────────────

test('a rejected ticket is not a settled bet', async () => {
  await customer('s1')
  const at = new Date(Date.now() - 3_600e3).toISOString()
  for (const [betId, status] of [['BREJ', 'rejected'], ['BLOST', 'lost']] as const) {
    const bet = { betId, reference: `${betId}REF`, betType: 'single', status, legs: [], stake: gbp(1_000), potentialReturn: gbp(2_000), returned: gbp(0), placedAt: at, settledAt: at }
    await getStore().set(`bet:s1:${betId}`, bet)
    await getStore().push('bets:s1', bet)
  }
  const ids = async (status: 'settled' | 'all') => (await providers.betting.listBets(caller('s1'), { status, limit: 10 })).map((b) => b.betId).sort()
  assert.deepEqual(await ids('settled'), ['BLOST'])
  assert.deepEqual(await ids('all'), ['BLOST', 'BREJ'])
})

// ── 9. The season adds up ────────────────────────────────────────────────────────────────────────

test('for a seeded account the statement, the activity summary and the balance agree', async () => {
  const sum = (tx: { amount: { minor: number } }[]) => tx.reduce((s, t) => s + t.amount.minor, 0)
  const agree = async (id: string) => {
    const c = caller(id)
    const balance = (await providers.account.getBalance(c)).total.minor
    assert.equal(sum(await providers.account.getTransactions(c, { limit: 5_000 })), balance, `${id}: the statement adds up to the balance`)
    const year = await providers.account.getActivitySummary(c, 'year')
    assert.equal(year.deposits.minor - year.withdrawals.minor + year.net.minor, balance, `${id}: so does the activity summary`)
    return balance
  }
  for (const id of ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7', 'h8']) {
    await customer(id, 'GB', undefined, { history: true })
    assert.equal(await agree(id), 50_000)
  }
  // And still after betting and cashing out.
  const bet = await place('h1', await quoteFor('h1', ['E1|ml|away'], 10))
  const offer = await providers.betting.getCashOutOffer(caller('h1'), bet.betId)
  await providers.betting.cashOut(caller('h1'), { betId: bet.betId, offerId: offer.offerId, amount: gbp(400), idempotencyKey: 'h1' })
  assert.equal(await agree('h1'), 50_000 - 1_000 + 400)
})

// ── 10. Consent is only ever an explicit yes ─────────────────────────────────────────────────────

test('an account with no consent flag is not offered anything', async () => {
  await customer('n1')
  const { suggestionsAllowed: _flag, ...withoutFlag } = (await getStore().get<any>('acct:n1'))!
  await getStore().set('acct:n1', withoutFlag)
  assert.equal(await providers.account.suggestionsAllowed(caller('n1')), false)
  await sandbox.setSandboxSuggestionsAllowed('n1', true)
  assert.equal(await providers.account.suggestionsAllowed(caller('n1')), true)
  await sandbox.setSandboxSuggestionsAllowed('n1', false)
  assert.equal(await providers.account.suggestionsAllowed(caller('n1')), false)
})
