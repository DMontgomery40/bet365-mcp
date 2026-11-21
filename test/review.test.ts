// Bet history that can be paged and filtered, the betting review built from it, and the rules for
// the occasional offer of that review on hosts without cards.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { PLATFORMS, approveLink, call, connect, customer, getStore, odds, placed, reset, sandbox, tokenFor } from './helpers'
import { MAX_SETTLED_PAGES, SETTLED_PAGE_SIZE, SUGGESTION_BACKOFF_DAYS, SUGGESTION_GAP_DAYS, allowSuggestionsAgain } from '../src/suggestions'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  delete process.env.ASSISTANT_SUGGESTIONS
})

const withHistory = (id: string) => customer(id, 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, { history: true })
const DAY = 864e5

test('settled bets can be paged to the end and narrowed by sport, result and date', async () => {
  await withHistory('h1')
  const c = await connect({ token: tokenFor('h1') })
  const all: any[] = []
  let cursor: string | undefined
  for (let page = 0; page < 10; page++) {
    const r = (await call(c, 'list_bets', { status: 'settled', limit: 50, cursor })).structuredContent!
    all.push(...r.bets)
    cursor = r.nextCursor
    if (!cursor) break
  }
  assert.ok(all.length >= 110, `a season of settled bets (${all.length})`)
  assert.equal(new Set(all.map((b) => b.betId)).size, all.length, 'no bet appears on two pages')
  assert.deepEqual(all.map((b) => b.placedAt), [...all.map((b) => b.placedAt)].sort().reverse(), 'newest first')

  const soccer = (await call(c, 'list_bets', { sport: 'soccer', status: 'settled', limit: 50 })).structuredContent!.bets
  assert.ok(soccer.length > 0 && soccer.every((b: any) => b.legs.some((l: any) => l.sport === 'soccer')))
  const lost = (await call(c, 'list_bets', { result: 'lost', limit: 50 })).structuredContent!.bets
  assert.ok(lost.length > 0 && lost.every((b: any) => b.status === 'lost'), 'a result filter means settled bets')
  const mid = all[Math.floor(all.length / 2)].placedAt.slice(0, 10)
  const early = (await call(c, 'list_bets', { status: 'settled', to: mid, limit: 50 })).structuredContent!.bets
  assert.ok(early.length > 0 && early.every((b: any) => b.placedAt.slice(0, 10) <= mid))

  // Each line of text carries the price, the stake, how it ended and the id.
  const text = (await call(c, 'list_bets', { status: 'settled', limit: 3 })).content[0].text
  assert.match(text, /^H\d+ \w+: .+ at \d+\/\d+, stake £[\d.]+, (won|lost|void|cashed out).*placed \d{4}-\d\d-\d\d \[H\w+\]/)
  assert.match(text, /There may be more: call again with cursor "\S+\|\S+"/)
  assert.match((await call(c, 'list_bets', { status: 'settled', cursor: 'page 2' })).content[0].text, /not one this server issued/)
  // Every bet in the list can be looked up, the synthetic season included.
  assert.equal((await call(c, 'get_bet_status', { betId: all[0].betId })).structuredContent!.bet.reference, all[0].reference)
})

test('the betting review adds up the same bets, and states the net result plainly', async () => {
  await withHistory('h2')
  const c = await connect({ token: tokenFor('h2') })
  const all: any[] = []
  let cursor: string | undefined
  do {
    const r = (await call(c, 'list_bets', { status: 'settled', limit: 50, cursor })).structuredContent!
    all.push(...r.bets)
    cursor = r.nextCursor
  } while (cursor)
  const staked = all.reduce((s, b) => s + b.stake.minor, 0)
  const returned = all.reduce((s, b) => s + (b.returned?.minor ?? 0), 0)

  const r = await call(c, 'get_betting_review')
  const review = r.structuredContent!.review
  assert.equal(review.bets, all.length)
  assert.equal(review.staked.minor, staked)
  assert.equal(review.returned.minor, returned)
  assert.equal(review.net.minor, returned - staked)
  assert.equal(review.won + review.lost + review.void + review.cashedOut, all.length)
  // Every way of splitting the bets adds back up to the same totals.
  for (const by of ['sport', 'market', 'bet_type', 'odds', 'stake', 'month', 'timing']) {
    const groups = review.breakdown.filter((g: any) => g.by === by)
    assert.ok(groups.length >= 1, by)
    assert.equal(groups.reduce((s: number, g: any) => s + g.bets, 0), all.length, `${by} covers every bet`)
    assert.equal(groups.reduce((s: number, g: any) => s + g.net.minor, 0), review.net.minor, `${by} nets to the total`)
  }
  assert.ok(review.closingPrice.legs > 0 && review.closingPrice.better + review.closingPrice.worse <= review.closingPrice.legs)
  assert.ok(review.longestLosingRun >= 1)
  assert.match(r.content[0].text, /^Betting review, .* settled bets\. Staked £[\d,.]+, returned £[\d,.]+, net result [+-]?-?£[\d,.]+\./)
  assert.match(r.content[0].text, /By sport: .*Soccer \d+ bets, net/)
  assert.match(r.content[0].text, /safer gambling tools: https:/)
  assert.doesNotMatch(r.content[0].text, /should|recommend|try betting|next bet/i, 'facts about past bets, no advice')

  // One sport, one period.
  const soccer = (await call(c, 'get_betting_review', { sport: 'football (soccer)' })).structuredContent!.review
  assert.ok(soccer.bets > 0 && soccer.bets < review.bets)
  const none = await call(c, 'get_betting_review', { from: '2020-01-01', to: '2020-02-01' })
  assert.match(none.content[0].text, /^No settled bets from 1 Jan 2020 to 1 Feb 2020/)
  assert.match((await call(c, 'get_betting_review', { from: 'last tuesday' })).content[0].text, /Couldn't read "last tuesday" as a date/)
})

test('the statement and the activity summary agree with the bet history', async () => {
  await withHistory('h3')
  const c = await connect({ token: tokenFor('h3') })
  const year = (await call(c, 'get_activity_summary', { period: 'year' })).structuredContent!.summary
  const review = (await call(c, 'get_betting_review')).structuredContent!.review
  assert.equal(year.staked.minor, review.staked.minor)
  assert.equal(year.returned.minor, review.returned.minor)
  assert.equal(year.betCount, review.bets)
  assert.equal(year.deposits.minor - year.withdrawals.minor + year.net.minor, 50_000)
})

test('a bet placed now carries what the review groups by, and a partial cash out keeps the original stake', async () => {
  await customer('p1')
  const c = await connect({ token: tokenFor('p1') })
  const bet = await placed(c, ['E1|total|over'], 100)
  assert.deepEqual([bet.legs[0].sport, bet.legs[0].league, bet.legs[0].marketType, bet.legs[0].line], ['american_football', 'NFL', 'total', 44.5])
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  await approveLink((await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount: 20 })).structuredContent!.approveUrl)
  const after = (await call(c, 'get_bet_status', { betId: bet.betId })).structuredContent!.bet
  assert.equal(after.status, 'partially_cashed_out')
  assert.equal(after.originalStake.minor, 10_000)
  assert.ok(after.stake.minor < 10_000)
  // Not settled yet, so the review leaves it out and says there is an open bet.
  const review = await call(c, 'get_betting_review')
  assert.equal(review.structuredContent!.review.bets, 0)
  assert.match(review.content[0].text, /No settled bets .* 1 open bet\./)
})

// ── The occasional offer ─────────────────────────────────────────────────────

const grok = (id: string) => connect({ platform: PLATFORMS.grok, token: tokenFor(id, 'grok') })
const offered = async (c: Awaited<ReturnType<typeof connect>>, tool = 'list_bets', args: Record<string, unknown> = { status: 'settled', limit: 2 }) => {
  const r = await call(c, tool, args)
  return { suggestion: r.structuredContent!.suggestion, text: r.content[0].text }
}
/** Move everything the server remembers about this customer's offers into the past, as if that many days had gone by. */
async function daysPass(id: string, days: number) {
  const back = (iso?: string) => (iso ? new Date(Date.parse(iso) - days * DAY).toISOString() : undefined)
  const s = (await getStore().get<any>(`suggest:${id}`))!
  const kinds = Object.fromEntries(Object.entries<any>(s.kinds ?? {}).map(([kind, k]) => [kind, { ...k, lastShownAt: back(k.lastShownAt), uptakeAt: back(k.uptakeAt) }]))
  await getStore().set(`suggest:${id}`, { ...s, lastShownAt: back(s.lastShownAt), kinds })
}

test('on a host without cards the offer appears once, then not again for a week', async () => {
  await withHistory('s1')
  const c = await grok('s1')
  const first = await offered(c)
  assert.deepEqual(first.suggestion, { kind: 'betting_review', say: 'Want me to break down how your bets have gone this season?', tool: 'get_betting_review' })
  assert.match(first.text, /Optional, once: .*"Want me to break down how your bets have gone this season\?".*stop_suggestions turns them off/)
  assert.equal((await offered(c)).suggestion, undefined, 'not on the very next call')
  assert.equal((await offered(c, 'get_activity_summary', {})).suggestion, undefined, 'nor on the other tool that can carry it')
  await daysPass('s1', SUGGESTION_GAP_DAYS - 1)
  assert.equal((await offered(c)).suggestion, undefined, 'not after six days')
  await daysPass('s1', 2)
  assert.ok((await offered(c, 'get_activity_summary', {})).suggestion, 'again after a week')
})

test('three offers nobody takes up, and it goes quiet for two months; taking one up resets that', async () => {
  await withHistory('s2')
  const c = await grok('s2')
  for (let i = 0; i < 3; i++) {
    assert.ok((await offered(c)).suggestion, `offer ${i + 1}`)
    await daysPass('s2', SUGGESTION_GAP_DAYS + 1)
  }
  assert.equal((await offered(c)).suggestion, undefined, 'three ignored: a week is no longer enough')
  await daysPass('s2', SUGGESTION_BACKOFF_DAYS)
  assert.ok((await offered(c)).suggestion, 'one more after two months')
  // This time the customer asks for the review.
  await call(c, 'get_betting_review')
  await daysPass('s2', SUGGESTION_GAP_DAYS + 1)
  assert.ok((await offered(c)).suggestion, 'back to weekly once an offer was wanted')
})

test('the customer can stop the offers; the assistant has no way to turn them back on', async () => {
  await withHistory('s3')
  const c = await grok('s3')
  assert.match((await call(c, 'stop_suggestions')).content[0].text, /No more offers/)
  assert.equal((await offered(c)).suggestion, undefined)
  const tools = (await c.listTools()).tools.map((t) => t.name)
  assert.ok(tools.includes('stop_suggestions') && !tools.some((t) => /suggestion/.test(t) && t !== 'stop_suggestions'), 'one tool, and it only stops them')
  // Coming back on is bet365's to offer, in its own app.
  await allowSuggestionsAgain('s3')
  assert.ok((await offered(c)).suggestion)
  // Hosts with cards never carry the offer, so they don't list the tool either.
  const claudeTools = (await (await connect({ platform: PLATFORMS.claude, token: tokenFor('s3', 'claude') })).listTools()).tools.map((t) => t.name)
  assert.ok(!claudeTools.includes('stop_suggestions') && claudeTools.includes('get_betting_review'))
})

test('no offer unless bet365 allows it for this customer, and none when the switch is off', async () => {
  await withHistory('s4')
  const c = await grok('s4')
  await sandbox.setSandboxSuggestionsAllowed('s4', false) // no marketing consent, or a flag on the account
  assert.equal((await offered(c)).suggestion, undefined)
  await sandbox.setSandboxSuggestionsAllowed('s4', true)
  process.env.ASSISTANT_SUGGESTIONS = 'off'
  assert.equal((await offered(c)).suggestion, undefined)
  delete process.env.ASSISTANT_SUGGESTIONS
  assert.ok((await offered(c)).suggestion)
})

test('no offer after a safer-gambling tool, at a used-up limit, or after a recent loss', async () => {
  // Any safer-gambling tool: quiet for a month.
  await withHistory('q1')
  const q1 = await grok('q1')
  await call(q1, 'get_safer_gambling_status')
  assert.equal((await offered(q1)).suggestion, undefined)
  const quiet = (await getStore().get<any>('suggest:q1')).quietUntil
  assert.ok(Date.parse(quiet) - Date.now() > 29 * DAY)

  // Gambling-harm support: quiet for three months.
  await withHistory('q2')
  const q2 = await grok('q2')
  await call(q2, 'gambling_harm_support', { need: 'set_limits' })
  assert.equal((await offered(q2)).suggestion, undefined)
  assert.ok(Date.parse((await getStore().get<any>('suggest:q2')).quietUntil) - Date.now() > 89 * DAY)

  // A limit that is used up, set directly so no safer-gambling tool is involved.
  await withHistory('q3')
  const q3 = await grok('q3')
  await placed(await connect({ token: tokenFor('q3') }), ['E1|ml|home'], 10)
  await getStore().set('safer:q3', { limits: [{ type: 'wager', period: 'day', amount: { minor: 1000, currency: 'GBP' } }], selfExcluded: false, realityCheckMinutes: 60 })
  assert.equal((await offered(q3)).suggestion, undefined)

  // A bet that lost an hour ago, though it was placed months back (a future, say) and so is
  // nowhere near the top of the customer's recent bets.
  const settled = (id: string, status: string, returnedMinor: number) => ({ betId: id, reference: `${id}REF`, betType: 'single', status, legs: [], stake: { minor: 1000, currency: 'GBP' }, potentialReturn: { minor: 2000, currency: 'GBP' }, returned: { minor: returnedMinor, currency: 'GBP' }, placedAt: new Date(Date.now() - 200 * DAY).toISOString(), settledAt: new Date(Date.now() - 3600e3).toISOString() })
  const addBet = async (user: string, bet: { betId: string }) => {
    await getStore().set(`bet:${user}:${bet.betId}`, bet)
    await getStore().push(`bets:${user}`, bet)
  }
  await withHistory('q4')
  await addBet('q4', settled('BLOST', 'lost', 0))
  assert.equal((await offered(await grok('q4'))).suggestion, undefined)

  // A cash out for less than was staked is a loss too.
  await withHistory('q5')
  await addBet('q5', settled('BCASH', 'cashed_out', 600))
  assert.equal((await offered(await grok('q5'))).suggestion, undefined)

  // A win an hour ago doesn't stop it.
  await withHistory('q6')
  await addBet('q6', settled('BWON', 'won', 2000))
  assert.ok((await offered(await grok('q6'))).suggestion)
})

test('bets that share a timestamp are neither skipped by paging nor missed by the review', async () => {
  await customer('tie')
  const c = await connect({ token: tokenFor('tie') })
  const at = new Date(Date.now() - 5 * DAY).toISOString()
  for (const n of [1, 2, 3, 4, 5]) {
    const bet = { betId: `BTIE${n}`, reference: `TIE${n}`, betType: 'single', status: 'lost', legs: [], stake: { minor: 1000, currency: 'GBP' }, potentialReturn: { minor: 2000, currency: 'GBP' }, returned: { minor: 0, currency: 'GBP' }, placedAt: at, settledAt: at }
    await getStore().set(`bet:tie:${bet.betId}`, bet)
    await getStore().push('bets:tie', bet)
  }
  const seen: string[] = []
  let cursor: string | undefined
  do {
    const r = (await call(c, 'list_bets', { status: 'settled', limit: 2, cursor })).structuredContent!
    seen.push(...r.bets.map((b: any) => b.betId))
    cursor = r.nextCursor
  } while (cursor)
  assert.deepEqual(seen.sort(), ['BTIE1', 'BTIE2', 'BTIE3', 'BTIE4', 'BTIE5'])
  const review = (await call(c, 'get_betting_review')).structuredContent!.review
  assert.equal(review.bets, 5)
  assert.equal(review.net.minor, -5000)
})

test('hosts that show cards carry a button instead, so their results never carry the offer', async () => {
  await withHistory('s5')
  for (const platform of [PLATFORMS.claude, PLATFORMS.chatgpt]) {
    const c = await connect({ platform, token: tokenFor('s5', platform.id) })
    const r = await offered(c)
    assert.equal(r.suggestion, undefined, platform.id)
    assert.doesNotMatch(r.text, /Optional, once/)
  }
  // And an account with nothing to review is never offered a review.
  await customer('s6')
  assert.equal((await offered(await grok('s6'))).suggestion, undefined)
})

// ── The team-news offer ──────────────────────────────────────────────────────────────────────

const lookedUp = async (c: Awaited<ReturnType<typeof connect>>, eventId: string) => {
  const r = await call(c, 'get_event_markets', { eventId })
  return { suggestion: r.structuredContent!.suggestion, text: r.content[0].text }
}

test('team news is offered on a game that starts soon, in neutral words, and shares the weekly gap with the review', async () => {
  await withHistory('n1')
  const c = await grok('n1')
  // E2 starts in 50 hours: too far off for "late" news. E3 starts in 26.
  assert.equal((await lookedUp(c, 'E2')).suggestion, undefined)
  const first = await lookedUp(c, 'E3')
  assert.deepEqual(first.suggestion, { kind: 'team_news', say: 'Want me to check the latest team news for this game?' })
  assert.match(first.text, /Optional, once: .*"Want me to check the latest team news for this game\?" If they say yes, look with your own search and report only what an official or a named source has said, with the source and when; do not suggest a bet\..*stop_suggestions/)
  assert.doesNotMatch(first.text, /edge|before you (decide|bet)|value/i)
  // One offer of any kind a week: no second team-news offer, and no review offer either.
  assert.equal((await lookedUp(c, 'E3')).suggestion, undefined)
  assert.equal((await offered(c)).suggestion, undefined)
  await daysPass('n1', SUGGESTION_GAP_DAYS + 1)
  assert.equal((await offered(c)).suggestion.kind, 'betting_review')
  assert.equal((await lookedUp(c, 'E3')).suggestion, undefined, 'and the review offer uses up the week in turn')
})

test('team news: never on a bet slip, never once the game has started, never for someone not signed in', async () => {
  await withHistory('n2')
  const c = await grok('n2')
  const quoted = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E3|ml|home' }], stake: 5 })
  assert.equal(quoted.structuredContent!.suggestion, undefined)
  assert.doesNotMatch(quoted.content[0].text, /Optional, once/)
  const e3 = odds.events[2]
  const was = { status: e3.status, startsAt: e3.startsAt }
  try {
    Object.assign(e3, { status: 'in_play' })
    assert.equal((await lookedUp(c, 'E3')).suggestion, undefined)
  } finally {
    Object.assign(e3, was)
  }
  // Hosts with cards carry the button on the event card instead; a logged-out caller gets neither offer.
  assert.equal((await lookedUp(await connect({ platform: PLATFORMS.claude, token: tokenFor('n2', 'claude') }), 'E3')).suggestion, undefined)
  assert.equal((await lookedUp(await connect(), 'E3')).suggestion, undefined)
  assert.ok((await lookedUp(c, 'E3')).suggestion, 'none of those used up the offer')
})

test('team news obeys every rule the review offer does, and has its own switch', async () => {
  // bet365 has not said yes for this customer.
  await withHistory('n3')
  await sandbox.setSandboxSuggestionsAllowed('n3', false)
  assert.equal((await lookedUp(await grok('n3'), 'E3')).suggestion, undefined)
  // The customer stopped offers: that covers every kind.
  await withHistory('n4')
  const stopped = await grok('n4')
  await call(stopped, 'stop_suggestions')
  assert.equal((await lookedUp(stopped, 'E3')).suggestion, undefined)
  // A safer-gambling tool was used.
  await withHistory('n5')
  const careful = await grok('n5')
  await call(careful, 'get_safer_gambling_status')
  assert.equal((await lookedUp(careful, 'E3')).suggestion, undefined)

  // The switch: only the review, only team news, or nothing. A typo offers less, never more.
  await withHistory('n6')
  const c = await grok('n6')
  process.env.ASSISTANT_SUGGESTIONS = 'betting_review'
  assert.equal((await lookedUp(c, 'E3')).suggestion, undefined)
  process.env.ASSISTANT_SUGGESTIONS = 'team-news'
  assert.equal((await lookedUp(c, 'E3')).suggestion, undefined)
  assert.equal((await offered(c)).suggestion, undefined)
  process.env.ASSISTANT_SUGGESTIONS = 'team_news'
  assert.equal((await offered(c)).suggestion, undefined)
  process.env.SUGGESTION_TEAM_NEWS_TEXT = 'Shall I look up the team news?'
  try {
    assert.equal((await lookedUp(c, 'E3')).suggestion.say, 'Shall I look up the team news?')
  } finally {
    delete process.env.SUGGESTION_TEAM_NEWS_TEXT
  }
})

test('team news cannot be seen being taken up, so it just gets rarer: three times, then two months', async () => {
  await withHistory('n7')
  const c = await grok('n7')
  for (let i = 0; i < 3; i++) {
    assert.ok((await lookedUp(c, 'E3')).suggestion, `offer ${i + 1}`)
    await daysPass('n7', SUGGESTION_GAP_DAYS + 1)
  }
  assert.equal((await lookedUp(c, 'E3')).suggestion, undefined)
  // The review is its own kind: team news going quiet does not silence it.
  assert.equal((await offered(c)).suggestion.kind, 'betting_review')
  await daysPass('n7', SUGGESTION_BACKOFF_DAYS)
  assert.ok((await lookedUp(c, 'E3')).suggestion, 'once more after two months')
})

test('the event card has a button for team news before the game, and none once it is live', async () => {
  const { WIDGETS } = await import('../src/widgets')
  const html = WIDGETS.find((w) => w.name === 'event')!.html()
  assert.match(html, /Check team news/)
  assert.match(html, /Check the latest team news for /)
  assert.match(html, /status\s*===?\s*"pre_match"/)
})

test('offers and calls arriving at once: one offer, and a stop or a quiet period is never undone', async () => {
  // Four results at once on a host without cards carry one offer between them.
  await withHistory('r1')
  const c = await grok('r1')
  const at_once = await Promise.all([offered(c), lookedUp(c, 'E3'), offered(c, 'get_activity_summary', {}), lookedUp(c, 'E3')])
  assert.equal(at_once.filter((r) => r.suggestion).length, 1)

  // "Stop" arriving while an offer is being worked out still stops them, whichever finishes first.
  for (const id of ['r2', 'r3', 'r4', 'r5']) {
    await withHistory(id)
    const g = await grok(id)
    await Promise.all([offered(g), call(g, 'stop_suggestions'), lookedUp(g, 'E3')])
    assert.equal(await getStore().get<any>(`suggest-off:${id}`), true, id)
  }
  // The same for the quiet period after gambling-harm support.
  for (const id of ['r6', 'r7', 'r8']) {
    await withHistory(id)
    const g = await grok(id)
    await Promise.all([offered(g), call(g, 'gambling_harm_support', { need: 'set_limits' }), offered(g, 'get_activity_summary', {})])
    assert.ok(Date.parse((await getStore().get<any>(`suggest:${id}`)).quietUntil) - Date.now() > 89 * DAY, id)
  }
})

test('what an earlier version stored about offers still counts, and a lost bonus bet is a loss', async () => {
  // The first version kept one kind, with its fields at the top level: three ignored, ten days ago.
  await withHistory('r9')
  await getStore().set('suggest:r9', { lastShownAt: new Date(Date.now() - 10 * DAY).toISOString(), ignored: 3 })
  assert.equal((await offered(await grok('r9'))).suggestion, undefined, 'still inside the two months')
  // A bonus bet that lost an hour ago cost no cash, and is still a bet that just lost.
  await withHistory('r10')
  const bonus = { betId: 'BBONUS', reference: 'BBONUSREF', betType: 'single', status: 'lost', legs: [], stake: { minor: 1000, currency: 'GBP' }, potentialReturn: { minor: 2000, currency: 'GBP' }, returned: { minor: 0, currency: 'GBP' }, bonusBetUsed: true, placedAt: new Date(Date.now() - 90 * DAY).toISOString(), settledAt: new Date(Date.now() - 3600e3).toISOString() }
  await getStore().set('bet:r10:BBONUS', bonus)
  await getStore().push('bets:r10', bonus)
  assert.equal((await offered(await grok('r10'))).suggestion, undefined)
})

test('a recent loss is found however many bets settled in the day, and too many to read means no offer', async () => {
  const bet = (id: string, status: string, returnedMinor: number, placedDaysAgo: number) => ({ betId: id, reference: `${id}REF`, betType: 'single', status, legs: [], stake: { minor: 1000, currency: 'GBP' }, potentialReturn: { minor: 2000, currency: 'GBP' }, returned: { minor: returnedMinor, currency: 'GBP' }, placedAt: new Date(Date.now() - placedDaysAgo * DAY).toISOString(), settledAt: new Date(Date.now() - 3600e3).toISOString() })
  const add = async (user: string, b: { betId: string }) => {
    await getStore().set(`bet:${user}:${b.betId}`, b)
    await getStore().push(`bets:${user}`, b, 10_000)
  }
  // More wins than one page, all placed after the one loss, so the loss is on a later page.
  await withHistory('l1')
  await add('l1', bet('BLOSS', 'lost', 0, 200))
  for (let i = 0; i < SETTLED_PAGE_SIZE + 10; i++) await add('l1', bet(`BW${i}`, 'won', 2000, 1 + i / 1000))
  assert.equal((await offered(await grok('l1'))).suggestion, undefined)

  // More settled in the day than the pages read: no offer, even with nothing but wins.
  await withHistory('l2')
  for (let i = 0; i <= SETTLED_PAGE_SIZE * MAX_SETTLED_PAGES; i++) await add('l2', bet(`BW${i}`, 'won', 2000, 1 + i / 10_000))
  assert.equal((await offered(await grok('l2'))).suggestion, undefined)

  // A few wins, all read: the offer still comes.
  await withHistory('l3')
  for (let i = 0; i < 5; i++) await add('l3', bet(`BW${i}`, 'won', 2000, 1 + i / 1000))
  assert.ok((await offered(await grok('l3'))).suggestion)
})

test('the quiet period after a safer-gambling tool is kept when the lock cannot be had', async () => {
  await withHistory('q7')
  const q7 = await grok('q7')
  const store = getStore()
  const setIfAbsent = store.setIfAbsent.bind(store)
  store.setIfAbsent = async (key, value, ttl) => {
    if (key === 'lock:suggest:q7') throw new Error('store unavailable')
    return setIfAbsent(key, value, ttl)
  }
  try {
    assert.equal((await call(q7, 'get_safer_gambling_status')).isError, undefined)
  } finally {
    store.setIfAbsent = setIfAbsent
  }
  assert.ok(Date.parse((await getStore().list<string>('suggest-quiet:q7'))[0]) - Date.now() > 29 * DAY)
  assert.equal((await offered(q7)).suggestion, undefined)
})
