// Alerts the customer asks for: what can be set and by whom, that each one triggers once and says
// only what happened, and what a time-out or a self-exclusion does to them.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { EVERYTHING, PLATFORMS, approveLink, call, connect, customer, getStore, install, odds, placed, reset, sandbox, tokenFor } from './helpers'
import { InternalAlerts } from '../src/providers/internal'

// Some tests here set more alerts in a second than one customer may make changes in a minute. The
// rate limit is not what they test (test/hardening.test.ts does), so it is set out of their way.
process.env.RATE_LIMIT_WRITES_PER_MINUTE = '1000'

const START = odds.events.map((e) => e.startsAt)
beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.events.forEach((e, i) => Object.assign(e, { startsAt: START[i], status: 'pre_match' }))
})

const everything = (id: string, platform = 'generic') => connect({ token: tokenFor(id, platform, EVERYTHING), platform: PLATFORMS[platform as 'generic'] })
const alerts = async (c: Awaited<ReturnType<typeof connect>>, args: Record<string, unknown> = {}) => (await call(c, 'list_alerts', args)).structuredContent!
/** Nothing an alert says may read as a push to bet. */
const NUDGE = /bet now|place a bet|back it|don't miss|hurry|great price|https?:/i

test('a bet settling and a cash out value: set once, told once, in words that only state what happened', async () => {
  await customer('a1')
  const c = await everything('a1')
  const bet = await placed(c, ['E1|ml|away'], 10)

  const settled = await call(c, 'create_alert', { kind: 'bet_settled', betId: bet.reference })
  assert.equal(settled.structuredContent!.alert.status, 'active')
  assert.equal(settled.structuredContent!.alert.betId, bet.betId, 'found by the reference on the receipt')
  assert.match(settled.content[0].text, /Alert set: Bet \w+ settles\. bet365 will tell the customer once, by a notification from the bet365 app.*nothing is posted here/)
  // Asking again (a retry, or the customer repeating themselves) does not make a second alert.
  const again = await call(c, 'create_alert', { kind: 'bet_settled', betId: bet.betId })
  assert.equal(again.structuredContent!.alreadySet, true)
  assert.equal(again.structuredContent!.alert.alertId, settled.structuredContent!.alert.alertId)

  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const cash = await call(c, 'create_alert', { kind: 'cash_out_value', betId: bet.betId, amount: offer.amount.minor / 100 + 5 })
  assert.equal(cash.isError, undefined, cash.content[0].text)
  // A value it has already reached, or can never reach, is refused with the reason.
  assert.match((await call(c, 'create_alert', { kind: 'cash_out_value', betId: bet.betId, amount: 0.5 })).content[0].text, /ALERT_NOT_AVAILABLE: .*already/)
  assert.match((await call(c, 'create_alert', { kind: 'cash_out_value', betId: bet.betId, amount: 5000 })).content[0].text, /ALERT_NOT_AVAILABLE: .*can't reach/)

  let now = await alerts(c)
  assert.equal(now.alerts.filter((a: any) => a.status === 'active').length, 2)
  assert.deepEqual(now.triggered, [])

  // The bet is cashed out: the settle alert triggers, and the cash out alert can no longer happen.
  const out = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  await approveLink(out.structuredContent!.approveUrl)
  now = await alerts(c)
  assert.equal(now.triggered.length, 1)
  assert.match(now.triggered[0].message, /^Bet \w+ has settled: cashed out, returned £[\d.]+\.$/)
  assert.doesNotMatch(now.triggered[0].message, NUDGE)
  assert.deepEqual(now.alerts.map((a: any) => a.status).sort(), ['expired', 'triggered'])
  // Once. Reading again tells nothing new, and a time filter narrows what comes back.
  assert.equal((await alerts(c)).triggered.length, 1)
  assert.deepEqual((await alerts(c, { since: new Date(Date.now() + 60_000).toISOString() })).triggered, [])
  assert.match((await call(c, 'list_alerts', { since: 'yesterday' })).content[0].text, /is not a time/)
  assert.match((await call(c, 'create_alert', { kind: 'bet_settled', betId: bet.betId })).content[0].text, /already settled/)
})

test('a price alert waits for the price or longer, and reports it in the odds format of the account', async () => {
  await customer('a2', 'GB')
  const c = await everything('a2')
  assert.match((await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '5.0' })).content[0].text, /ALERT_NOT_AVAILABLE: Las Vegas Raiders to win is already 9\/2, which is 4\/1 or longer\. No alert was set\./)
  assert.match((await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: 'evens-ish' })).content[0].text, /doesn't read as odds/)
  assert.match((await call(c, 'create_alert', { kind: 'price', selectionId: 'E9|ml|away', price: '7.0' })).content[0].text, /SELECTION_NOT_FOUND/)

  const set = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '6/1' })
  assert.equal(set.structuredContent!.alert.description, 'Las Vegas Raiders to win (Las Vegas Raiders @ Denver Broncos) reaches 6/1 or longer')
  assert.equal(set.structuredContent!.alert.expiresAt, odds.events[0].startsAt, 'it ends when the game starts')

  odds.prices['E1|ml|away'] = 6.5 // not there yet
  assert.deepEqual((await alerts(c)).triggered, [])
  odds.prices['E1|ml|away'] = 7.5
  const now = await alerts(c)
  assert.equal(now.triggered[0].message, 'Las Vegas Raiders to win (Las Vegas Raiders @ Denver Broncos) is now 13/2.')
  assert.doesNotMatch(now.triggered[0].message, NUDGE)
  odds.prices['E1|ml|away'] = 9
  assert.equal((await alerts(c)).triggered.length, 1, 'one alert tells the customer once')
})

test('an event alert triggers inside its window and never once the event has started', async () => {
  await customer('a3')
  const c = await everything('a3')
  const set = await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 60 })
  assert.equal(set.structuredContent!.alert.description, 'Las Vegas Raiders @ Denver Broncos starts in 60 minutes')
  assert.deepEqual((await alerts(c)).triggered, [])
  odds.events[0].startsAt = new Date(Date.now() + 45 * 60_000).toISOString()
  assert.match((await alerts(c)).triggered[0].message, /^Las Vegas Raiders @ Denver Broncos starts in 45 minutes\.$/)

  // Too close to the start to be worth setting; and one that was waiting when the game began just ends.
  assert.match((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 60 })).content[0].text, /starts in less than 60 minutes/)
  await call(c, 'create_alert', { kind: 'event_start', eventId: 'E2', minutesBefore: 30 })
  Object.assign(odds.events[1], { status: 'in_play' })
  const after = await alerts(c)
  assert.equal(after.triggered.length, 1)
  assert.equal(after.alerts.find((a: any) => a.eventId === 'E2').status, 'expired')
})

test('which alerts a customer may set is bet365\'s answer for that customer, and the answer can be none', async () => {
  await customer('a4')
  const c = await everything('a4')
  assert.deepEqual((await alerts(c)).kinds, ['bet_settled', 'cash_out_value', 'event_start', 'price'])
  // No consent to be contacted about betting: alerts about their own bets only.
  await sandbox.setSandboxSuggestionsAllowed('a4', false)
  assert.deepEqual((await alerts(c)).kinds, ['bet_settled', 'cash_out_value'])
  const refused = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  assert.match(refused.content[0].text, /ALERT_NOT_AVAILABLE: price alerts are not available on this account/)
  assert.equal(refused.isError, true)

  // Not wired to bet365 yet: nothing can be set, and the tool says so instead of pretending.
  install({ alerts: new InternalAlerts() })
  await customer('a5')
  const d = await everything('a5')
  assert.match((await call(d, 'create_alert', { kind: 'event_start', eventId: 'E1' })).content[0].text, /ALERT_NOT_AVAILABLE/)
  assert.match((await call(d, 'list_alerts')).content[0].text, /NOT_WIRED/)
})

test('scopes: alerts need the preferences permission, and alerts about bets need permission to see bets', async () => {
  await customer('a6')
  const full = await everything('a6')
  const bet = await placed(full, ['E1|ml|away'], 10)
  await call(full, 'create_alert', { kind: 'bet_settled', betId: bet.betId })
  await call(full, 'create_alert', { kind: 'event_start', eventId: 'E3' })

  const looking = await connect({ token: tokenFor('a6', 'generic', 'account:read bets:read') })
  assert.match((await call(looking, 'list_alerts')).content[0].text, /INSUFFICIENT_SCOPE.*account:preferences/)
  assert.match((await call(looking, 'create_alert', { kind: 'event_start', eventId: 'E1' })).content[0].text, /INSUFFICIENT_SCOPE/)

  const noBets = await connect({ token: tokenFor('a6', 'generic', 'account:read account:preferences') })
  assert.match((await call(noBets, 'create_alert', { kind: 'bet_settled', betId: bet.betId })).content[0].text, /INSUFFICIENT_SCOPE.*bets:read/)
  const seen = await alerts(noBets)
  assert.deepEqual(seen.alerts.map((a: any) => a.kind), ['event_start'], 'an alert about a bet is not shown to a connection that cannot see bets')
  const betAlert = (await alerts(full)).alerts.find((a: any) => a.kind === 'bet_settled')
  assert.equal((await call(noBets, 'delete_alert', { alertId: betAlert.alertId })).structuredContent!.removed, false)
  assert.equal((await alerts(full)).alerts.length, 2)
})

test('removing, the cap, and every platform has the tools', async () => {
  await customer('a7')
  const c = await everything('a7', 'grok')
  const first = (await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 5 })).structuredContent!.alert
  for (let m = 6; m < 25; m++) assert.equal((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: m })).isError, undefined)
  assert.match((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 30 })).content[0].text, /ALERT_NOT_AVAILABLE: This account already has 20 alerts waiting/)
  const removed = await call(c, 'delete_alert', { alertId: first.alertId })
  assert.equal(removed.content[0].text, 'Removed: Las Vegas Raiders @ Denver Broncos starts in 5 minutes.')
  assert.equal((await call(c, 'delete_alert', { alertId: first.alertId })).structuredContent!.removed, false, 'safe to repeat')
  assert.equal((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 30 })).isError, undefined)
  assert.match((await call(c, 'list_alerts')).content[0].text, /Nothing has triggered since .*\nWaiting:\n.*\[AL\w+\]/)
  for (const p of ['generic', 'claude', 'chatgpt'] as const) {
    const names = (await (await connect({ platform: PLATFORMS[p] })).listTools()).tools.map((t) => t.name)
    for (const tool of ['create_alert', 'list_alerts', 'delete_alert']) assert.ok(names.includes(tool), `${p} lists ${tool}`)
  }
})

test('a time-out holds alerts and a self-exclusion deletes them; neither account can set a new one', async () => {
  await customer('a8')
  const c = await everything('a8')
  await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  await call(c, 'set_safer_gambling_limit', { action: 'time_out', days: 1 })
  odds.prices['E1|ml|away'] = 8
  let now = await alerts(c)
  assert.deepEqual(now.triggered, [], 'nothing is sent during a time-out, even when the price is reached')
  assert.equal(now.alerts[0].status, 'paused')
  assert.deepEqual(now.kinds, [])
  assert.match((await call(c, 'list_alerts')).content[0].text, /on hold: nothing is sent while the account is on a time-out/)
  assert.match((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1' })).content[0].text, /TIMED_OUT/)

  // The time-out ends: the alert is waiting again and can trigger.
  await getStore().set('safer:a8', { limits: [], selfExcluded: false, realityCheckMinutes: 60 })
  now = await alerts(c)
  assert.equal(now.triggered.length, 1)

  // Self-exclusion: gone, including what was waiting, and nothing comes back afterwards.
  await call(c, 'create_alert', { kind: 'event_start', eventId: 'E3' })
  await getStore().set('safer:a8', { limits: [], selfExcluded: true, realityCheckMinutes: 60 })
  now = await alerts(c)
  assert.deepEqual([now.alerts, now.triggered, now.kinds], [[], [], []])
  assert.match((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1' })).content[0].text, /SELF_EXCLUDED/)
  await getStore().set('safer:a8', { limits: [], selfExcluded: false, realityCheckMinutes: 60 })
  assert.deepEqual((await alerts(c)).alerts, [], 'an exclusion ending does not bring alerts back')
})

test('calls arriving at once: the same alert is set once, and the cap holds', async () => {
  await customer('a9')
  const c = await everything('a9')
  // A host retrying, or a model calling in parallel: one alert, and every caller is told about that one.
  const same = await Promise.all(Array.from({ length: 6 }, () => call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 45 })))
  assert.equal(new Set(same.map((r) => r.structuredContent!.alert.alertId)).size, 1)
  assert.equal(same.filter((r) => r.structuredContent!.alreadySet === false).length, 1)
  assert.equal((await alerts(c)).alerts.length, 1)
  // Twenty-five different ones at once: never more than twenty waiting, and every refusal is told so.
  // (How many get in before the cap depends on timing: a caller that cannot get the customer's lock
  // in time is refused too, so the count is checked against what was actually set.)
  const many = await Promise.all(Array.from({ length: 25 }, (_, i) => call(c, 'create_alert', { kind: 'event_start', eventId: 'E2', minutesBefore: 100 + i })))
  const set = many.filter((r) => !r.isError).length
  const waiting = (await alerts(c)).alerts.filter((a: any) => a.status === 'active').length
  assert.equal(waiting, 1 + set)
  assert.ok(waiting <= 20 && set < 25, `${waiting} waiting, ${set} set`)
  // With the lock free again, the cap itself is exact.
  for (let i = 0; waiting + i < 20; i++) assert.equal((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E2', minutesBefore: 200 + i })).isError, undefined)
  assert.match((await call(c, 'create_alert', { kind: 'event_start', eventId: 'E2', minutesBefore: 300 })).content[0].text, /already has 20 alerts waiting/)
})

test('what ends an alert is something known; a lookup that comes back empty leaves it waiting', async () => {
  await customer('a10')
  const c = await everything('a10')
  await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  // The odds service answers without this selection for a moment.
  delete odds.prices['E1|ml|away']
  assert.equal((await alerts(c)).alerts[0].status, 'active')
  odds.prices['E1|ml|away'] = 8
  assert.equal((await alerts(c)).triggered.length, 1, 'and it still triggers once the service is back')
  // A price nobody offers could never be reached.
  assert.match((await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|home', price: '1e19' })).content[0].text, /ALERT_NOT_AVAILABLE: .*longer than any price/)
})

test('withdrawing consent holds alerts about betting; a self-exclusion clears the record of what was sent', async () => {
  await customer('a11')
  const c = await everything('a11')
  await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  // The customer no longer agrees to be contacted about betting: the price is reached and nothing is sent.
  await sandbox.setSandboxSuggestionsAllowed('a11', false)
  odds.prices['E1|ml|away'] = 8
  let now = await alerts(c)
  assert.deepEqual([now.triggered.length, now.alerts[0].status], [0, 'paused'])
  await sandbox.setSandboxSuggestionsAllowed('a11', true)
  now = await alerts(c)
  assert.equal(now.triggered.length, 1)

  // The alert is removed, so nothing is waiting; a self-exclusion still clears what was sent.
  await call(c, 'delete_alert', { alertId: now.alerts[0].alertId })
  assert.equal((await alerts(c)).triggered.length, 1)
  await getStore().set('safer:a11', { limits: [], selfExcluded: true, realityCheckMinutes: 60 })
  assert.deepEqual((await alerts(c)).triggered, [])
  await getStore().set('safer:a11', { limits: [], selfExcluded: false, realityCheckMinutes: 60 })
  assert.deepEqual((await alerts(c)).triggered, [])
})

test('an alert on hold counts as already set, and creating one holds the lock long enough for a slow service', async () => {
  await customer('a12')
  const c = await everything('a12')
  // A service that holds an alert itself (paused) while the kind can still be set.
  const now = new Date().toISOString()
  const event = odds.events.find((e) => e.id === 'E1')!
  const held = { alertId: 'ALHELD0001', kind: 'event_start' as const, status: 'paused' as const, description: 'held', eventId: 'E1', minutesBefore: 45, createdAt: now, expiresAt: event.startsAt }
  let created = 0
  install({ alerts: { maxActive: 20, delivery: 'the app', kindsFor: async () => ['event_start'], listAlerts: async () => [held], createAlert: async () => (created++, held), deleteAlert: async () => {}, getAlertLog: async () => [] } })
  const store = getStore()
  const setIfAbsent = store.setIfAbsent.bind(store)
  const ttls: number[] = []
  store.setIfAbsent = async (key, value, ttl) => {
    if (key === 'lock:alert-set:a12') ttls.push(ttl ?? 0)
    return setIfAbsent(key, value, ttl)
  }
  try {
    const r = await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 45 })
    assert.equal(r.structuredContent!.alreadySet, true, r.content[0].text)
    assert.equal(created, 0, 'no second alert next to the one on hold')
    assert.deepEqual(ttls, [30])
  } finally {
    store.setIfAbsent = setIfAbsent
  }
})

test("a waiting price alert is shown in the account's odds format of today, wherever its description appears", async () => {
  await customer('a20', 'GB')
  const c = await everything('a20')
  const set = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '6/1' })
  assert.match(set.structuredContent!.alert.description, / reaches 6\/1 or longer$/)
  // The customer switches to decimal: the description written in fractional is shown in decimal.
  await call(c, 'set_odds_format', { format: 'decimal' })
  const listed = await call(c, 'list_alerts')
  assert.match(listed.content[0].text, /\nWaiting:\nLas Vegas Raiders to win \(Las Vegas Raiders @ Denver Broncos\) reaches 7\.00 or longer \[AL\w+\]/)
  assert.equal(listed.structuredContent!.alerts[0].description, 'Las Vegas Raiders to win (Las Vegas Raiders @ Denver Broncos) reaches 7.00 or longer')
  const again = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
  assert.equal(again.structuredContent!.alreadySet, true)
  assert.match(again.content[0].text, /^Already set: Las Vegas Raiders to win \(Las Vegas Raiders @ Denver Broncos\) reaches 7\.00 or longer\./)
  assert.match(again.structuredContent!.alert.description, / reaches 7\.00 or longer$/)
  await call(c, 'set_odds_format', { format: 'american' })
  const removed = await call(c, 'delete_alert', { alertId: set.structuredContent!.alert.alertId })
  assert.equal(removed.content[0].text, 'Removed: Las Vegas Raiders to win (Las Vegas Raiders @ Denver Broncos) reaches +600 or longer.')
})

test('a cash out alert is refused on a bet whose cash out is not on offer, with the reason', async () => {
  await customer('a21')
  const c = await everything('a21')
  const bet = await placed(c, ['E1|ml|away'], 10)
  // The selection drops out of the feed: the sandbox suspends cash out, as bet365 does.
  delete odds.prices['E1|ml|away']
  const r = await call(c, 'create_alert', { kind: 'cash_out_value', betId: bet.betId, amount: 15 })
  assert.equal(r.isError, true)
  assert.equal(r.content[0].text, `ALERT_NOT_AVAILABLE: Cash out isn't available on bet ${bet.reference} right now. A selection is suspended, so cash out is suspended for now. An alert on its value might never go off, so no alert was set.`)
  assert.deepEqual((await alerts(c)).alerts, [])
  // An alert on the bet settling doesn't depend on cash out, and can still be set.
  assert.equal((await call(c, 'create_alert', { kind: 'bet_settled', betId: bet.betId })).isError, undefined)
})
