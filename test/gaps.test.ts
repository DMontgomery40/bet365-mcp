// The gaps closed on 21 November 2026, each held by what it fixed: alerts that say when they end,
// a team name that matches more than one game, a jurisdiction override that does not read, and the
// development sandbox checking each leg as a bet commits. (The sandbox's other gaps are clauses of the
// provider contract, test/contract/suite.ts.)
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { money, returnFor } from '../src/canonical/price'
import type { Event, Quote, QuotedLeg } from '../src/canonical/schemas'
import { availability } from '../src/jurisdiction'
import { EVERYTHING, call, configProblems, connect, customer, odds, placed, providers, reset, tokenFor } from './helpers'

const START = odds.events.map((e) => ({ startsAt: e.startsAt, status: e.status }))
const COUNT = odds.events.length
const PRICES = { ...odds.prices }
beforeEach(() => {
  reset()
  odds.events.splice(COUNT)
  odds.events.forEach((e, i) => Object.assign(e, START[i]))
  odds.prices = { ...PRICES }
})

const DAY = 864e5
/** A date as the customer reads it in the alert messages: theirs, with the year. */
const readable = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleString('en-US', { timeZone, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

// ── 1. Alerts last as long as what they wait for, and say when they stop ────────────────────────

test('a price alert on a game five months away lasts until it starts, and every message says when it stops waiting', async () => {
  await customer('g1', 'GB')
  const c = await connect({ token: tokenFor('g1', 'generic', EVERYTHING) })
  const startsAt = new Date(Date.now() + 150 * DAY).toISOString()
  odds.events[0].startsAt = startsAt
  const set = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  assert.equal(set.isError, undefined, set.content[0].text)
  // Not cut short at 30 days, where it would lapse unseen four months before the game.
  assert.equal(set.structuredContent!.alert.expiresAt, startsAt)
  const ends = `stops waiting when the event starts, ${readable(startsAt, 'Europe/London')}`
  assert.match(readable(startsAt, 'Europe/London'), /\b20\d\d\b/, 'the date has its year')
  assert.ok(set.content[0].text.includes(`nothing is posted here. It ${ends}. [AL`), set.content[0].text)
  assert.equal(set.structuredContent!.message, set.content[0].text)

  const again = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  assert.equal(again.structuredContent!.alreadySet, true)
  assert.ok(again.content[0].text.startsWith('Already set: ') && again.content[0].text.includes(`It ${ends}. [AL`), again.content[0].text)

  const listed = (await call(c, 'list_alerts')).content[0].text
  assert.ok(listed.includes(`reaches 6/1 or longer [${set.structuredContent!.alert.alertId}]: ${ends}.`), listed)
})

test('an alert on a bet lasts until the bet settles, with a year as the backstop, and says so', async () => {
  await customer('g2', 'GB')
  const c = await connect({ token: tokenFor('g2', 'generic', EVERYTHING) })
  const bet = await placed(c, ['E1|ml|away'], 10)
  const before = Date.now()
  const set = await call(c, 'create_alert', { kind: 'bet_settled', betId: bet.betId })
  assert.equal(set.isError, undefined, set.content[0].text)
  const expiresAt = set.structuredContent!.alert.expiresAt
  // A future that settles in five months is still watched: not the 90 days it used to be.
  assert.ok(Date.parse(expiresAt) >= before + 365 * DAY - 60_000 && Date.parse(expiresAt) <= Date.now() + 365 * DAY, expiresAt)
  const ends = `stops waiting when the bet settles, or on ${readable(expiresAt, 'Europe/London')} if it hasn't settled by then`
  assert.ok(set.content[0].text.includes(`It ${ends}. [AL`), set.content[0].text)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const cash = await call(c, 'create_alert', { kind: 'cash_out_value', betId: bet.betId, amount: offer.amount.minor / 100 + 5 })
  assert.equal(cash.isError, undefined, cash.content[0].text)
  // Each waiting alert in the list says when it stops.
  const waiting = (await call(c, 'list_alerts')).content[0].text.split('\n').filter((l) => /\[AL\w+\]/.test(l))
  assert.equal(waiting.length, 2)
  for (const line of waiting) assert.match(line, /\[AL\w+\]: stops waiting when the bet settles, or on \w{3}, \w{3} \d{1,2}, 20\d\d, \d{1,2}:\d{2} [AP]M \S+ if it hasn't settled by then\.$/)
})

// ── 2. A team name that matches more than one game ───────────────────────────────────────────

const extraGame = (id: string, home: string, away: string, hours: number): Event => ({
  ...structuredClone(odds.events[1]),
  id,
  name: `${away} @ ${home}`,
  home: { name: home, shortName: home.split(' ').at(-1) },
  away: { name: away, shortName: away.split(' ').at(-1) },
  startsAt: new Date(Date.now() + hours * 3600e3).toISOString(),
})

test('get_event_markets by team name names every other game it matched, in the text, and says to check which is meant', async () => {
  odds.events.push(extraGame('E4', 'Philadelphia Eagles', 'Dallas Cowboys', 120))
  const c = await connect()
  const r = await call(c, 'get_event_markets', { team: 'Eagles' })
  assert.equal(r.isError, undefined, r.content[0].text)
  const text = r.content[0].text
  assert.equal(r.structuredContent!.event.id, 'E2')
  const kickoff = new Date(odds.events[3].startsAt).toLocaleString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
  assert.ok(text.includes(`"Eagles" also matches: Dallas Cowboys @ Philadelphia Eagles (${kickoff}) [E4].`), text)
  assert.match(text, /These prices are for Pittsburgh Steelers @ Philadelphia Eagles only: check with the customer which game they mean before quoting any of them\./)
  // Said before the prices, so a model reading the text top down meets it first.
  assert.ok(text.indexOf('also matches') < text.indexOf('Money Line'), text)

  // One match: nothing to check.
  assert.doesNotMatch((await call(c, 'get_event_markets', { team: 'Broncos' })).content[0].text, /also matches/)
})

// ── 4. A jurisdiction override that does not read fails closed ──────────────────────────────

test('JURISDICTION_OVERRIDES that is set and does not read is a health problem, and leaves only odds on', async () => {
  const { GET: health } = await import('../app/api/health/route')
  const was = process.env.JURISDICTION_OVERRIDES
  const set = (v: string | undefined) => (v === undefined ? delete process.env.JURISDICTION_OVERRIDES : (process.env.JURISDICTION_OVERRIDES = v))
  try {
    const bad = ['{"GB":{"place_in_play":"no"}', '[]', 'null', '"GB"', '{"GB":"no"}', '{"GB":{"place_inplay":"no"}}', '{"GB":{"place_in_play":"No"}}', '{"GB":{"place_in_play":false}}']
    for (const value of bad) {
      set(value)
      const problem = configProblems().find((p) => p.startsWith('JURISDICTION_OVERRIDES'))
      assert.ok(problem, `${value} is reported`)
      const res = health()
      assert.equal(res.status, 503, value)
      assert.ok((await res.json()).problems.includes(problem))
      // Everything an override could restrict is off; odds stay on.
      const gb = availability({ jurisdiction: 'GB', locationVerified: true })
      assert.deepEqual(gb.can, { view_odds: true, view_account: false, place_pre_match: false, place_in_play: false, cash_out: false, promotions: false }, value)
      assert.match(gb.reasons.join(' '), /only odds are available through an assistant/)
    }

    // Through the tools: the slip can be priced, but not placed; the account can't be read; odds can.
    set('{"GB":{"place_in_play":"no"')
    await customer('g4', 'GB')
    const c = await connect({ token: tokenFor('g4', 'generic', EVERYTHING) })
    const markets = await call(c, 'get_event_markets', { eventId: 'E1' })
    assert.equal(markets.isError, undefined, markets.content[0].text)
    const q = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 10 })).structuredContent!.quote
    assert.match((await call(c, 'place_bet', { quoteId: q.quoteId })).content[0].text, /^JURISDICTION_BLOCKED/)
    assert.match((await call(c, 'get_balance')).content[0].text, /^JURISDICTION_BLOCKED/)
    assert.match((await call(c, 'list_alerts')).content[0].text, /^JURISDICTION_BLOCKED/)

    // Unset, blank, or a well-formed value: no problem, and the override applies as written.
    for (const value of [undefined, '', '   ', '{}', '{"GB":{"place_in_play":"no"}}']) {
      set(value)
      assert.equal(configProblems().find((p) => p.startsWith('JURISDICTION_OVERRIDES')), undefined, String(value))
    }
    assert.equal(availability({ jurisdiction: 'GB', locationVerified: true }).can.place_in_play, false)
    assert.equal(availability({ jurisdiction: 'GB', locationVerified: true }).can.place_pre_match, true)
  } finally {
    set(was)
  }
})

// ── 3. The sandbox checks each leg as the bet commits (the cases the contract's hooks can't reach) ──

async function legOf(selectionId: string): Promise<QuotedLeg> {
  const r = (await odds.resolveSelections([selectionId])).get(selectionId)!
  return { selectionId, eventId: r.event.id, marketId: r.market.id, eventName: r.event.name, label: r.selection.label, price: r.selection.price, inPlay: r.event.status === 'in_play', startsAt: r.event.startsAt, line: r.selection.line }
}
function single(leg: QuotedLeg): Quote {
  const stake = money(200, 'GBP')
  return { quoteId: `QGAPS${crypto.randomUUID().slice(0, 8)}`, status: 'pending_approval', betType: 'single', legs: [leg], betCount: 1, stakePerBet: stake, totalStake: stake, combinedPrice: leg.price, potentialReturn: returnFor(stake, leg.price), createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(), warnings: [] }
}

test('sandbox placeBet: a pre-match leg past its start by the clock, a moved line or a finished event is refused; a longer price is placed at the price given', async () => {
  await customer('g5', 'GB')
  const caller = { userId: 'g5', scopes: [] }
  const place = (leg: QuotedLeg) => providers.betting.placeBet(caller, { quote: single(leg), legs: [leg], idempotencyKey: crypto.randomUUID(), channel: 'assistant:test' })
  const refused = async (leg: QuotedLeg, code: string) => {
    const cash = (await providers.account.getBalance(caller)).total.minor
    await assert.rejects(place(leg), (e: { code?: string }) => e.code === code)
    assert.equal((await providers.account.getBalance(caller)).total.minor, cash, 'nothing was staked')
    assert.deepEqual(await providers.betting.listBets(caller, { status: 'all', limit: 5 }), [], 'nothing was placed')
  }

  // The feed still says pre-match, but the start time has passed: the clock wins.
  const leg = await legOf('E1|ml|away')
  odds.events[0].startsAt = new Date(Date.now() - 60_000).toISOString()
  await refused(leg, 'QUOTE_EXPIRED')
  odds.events[0].startsAt = START[0].startsAt

  // The leg was priced on another line.
  await refused({ ...(await legOf('E1|total|over')), line: 45.5 }, 'PRICE_CHANGED')

  // The event is over.
  const finished = await legOf('E3|ml|home')
  odds.events[2].status = 'finished'
  await refused(finished, 'SELECTION_SUSPENDED')
  odds.events[2].status = START[2].status

  // Longer than the leg says: placed, at the price it was given.
  const given = await legOf('E2|ml|home')
  odds.prices['E2|ml|home'] = 3.25
  const bet = await place(given)
  assert.equal(bet.legs[0].price.decimal, 2.75)
})
