// Bet history that can be paged and filtered, the betting review built from it, and the rules for
// the occasional offer of that review on hosts without cards.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { PLATFORMS, approveLink, call, connect, customer, getStore, odds, placed, reset, sandbox, tokenFor } from './helpers'
import { SUGGESTION_BACKOFF_DAYS, SUGGESTION_GAP_DAYS, allowSuggestionsAgain } from '../src/suggestions'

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
  assert.ok(early.length > 0 && early.every((b: any) => b.placedAt < mid))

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
  assert.equal(year.deposits.minor, 4 * 15_000 + 50_000)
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
/** Move the customer's last offer into the past, as if that many days had gone by. */
async function daysPass(id: string, days: number) {
  const s = (await getStore().get<any>(`suggest:${id}`))!
  await getStore().set(`suggest:${id}`, { ...s, lastShownAt: new Date(Date.parse(s.lastShownAt) - days * DAY).toISOString(), ...(s.uptakeAt ? { uptakeAt: new Date(Date.parse(s.uptakeAt) - days * DAY).toISOString() } : {}) })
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
