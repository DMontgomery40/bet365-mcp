// The rules the review found could be got round: a stop on offers undone by a write without the
// lock, an offer nobody could refuse, alerts that outlived a closed account or could never happen,
// a filter widened to everything, a payout rounded past what a number holds, and a sign-in that
// granted what it did not show.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { EVERYTHING, FixtureOdds, PLATFORMS, SandboxAlerts, call, config, connect, customer, getStore, install, odds, providers, reset, sandbox, tokenFor } from './helpers'
import { allowSuggestionsAgain, quietSuggestions, recordReviewUptake, stopSuggestions } from '../src/suggestions'
import { stopSuggestions as stopTool } from '../src/tools/account'
import { priceFromAmerican, priceFromFractional } from '../src/canonical/price'
import type { Event } from '../src/canonical/schemas'
import type { Store } from '../src/store'

// Several tests here make more changes in a second than one customer may in a minute; the rate
// limit is not what they test (test/hardening.test.ts does).
process.env.RATE_LIMIT_WRITES_PER_MINUTE = '1000'

const START = odds.events.map((e) => ({ startsAt: e.startsAt, status: e.status }))
beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.prices['E1|ml|home'] = 1.16
  odds.events.forEach((e, i) => Object.assign(e, START[i]))
  delete process.env.ASSISTANT_SUGGESTIONS
})

const withHistory = (id: string) => customer(id, 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, { history: true })
const grok = (id: string, scope?: string) => connect({ platform: PLATFORMS.grok, token: tokenFor(id, 'grok', scope) })
type Client = Awaited<ReturnType<typeof connect>>
const reviewOffer = async (c: Client) => (await call(c, 'list_bets', { status: 'settled', limit: 2 })).structuredContent?.suggestion
const teamNewsOffer = async (c: Client) => (await call(c, 'get_event_markets', { eventId: 'E3' })).structuredContent?.suggestion
const as = (userId: string) => ({ userId, scopes: [] })

/** Swaps store methods for one test and puts them back. */
function intercept(over: Partial<Pick<Store, 'get' | 'set' | 'push' | 'setIfAbsent'>>) {
  const store = getStore()
  const real = { get: store.get.bind(store), set: store.set.bind(store), push: store.push.bind(store), setIfAbsent: store.setIfAbsent.bind(store) }
  Object.assign(store, over)
  return { real, restore: () => Object.assign(store, real) }
}

/** As if every quiet period this customer has were over, wherever it is kept. */
async function quietEnds(id: string) {
  const store = getStore()
  const s = await store.get<Record<string, unknown>>(`suggest:${id}`)
  if (s?.quietUntil) await store.set(`suggest:${id}`, { ...s, quietUntil: new Date(Date.now() - 1000).toISOString() })
  await store.del(`suggest-quiet:${id}`)
}

// ── 1. A stop on offers can never be undone, and a quiet period never lost ─────────────────

test('a stop that completes between the read and the write of a quiet period kept without the lock is never undone', async () => {
  await withHistory('o1')
  const c = await grok('o1')
  let lockFails = true
  let stopInTheGap = true
  const beforeWrite = async (key: string) => {
    if (stopInTheGap && key.startsWith('suggest') && key.endsWith(':o1')) {
      stopInTheGap = false
      await stopSuggestions(as('o1'))
    }
  }
  const { real, restore } = intercept({
    // The quiet period's attempt at the lock fails (the store refusing, or the lock busy).
    setIfAbsent: async (key: string, value: unknown, ttl?: number) => {
      if (key === 'lock:suggest:o1' && lockFails) {
        lockFails = false
        throw new Error('store unavailable')
      }
      return real.setIfAbsent(key, value, ttl)
    },
    // The customer's stop runs to completion after whatever the fallback read, before its write lands.
    set: async (key: string, value: unknown, ttl?: number) => {
      await beforeWrite(key)
      return real.set(key, value, ttl)
    },
    push: async (key: string, value: unknown, max?: number) => {
      await beforeWrite(key)
      return real.push(key, value, max)
    },
  })
  try {
    await quietSuggestions(as('o1'), 30)
  } finally {
    restore()
  }
  assert.equal(stopInTheGap, false, 'the stop landed inside the window')
  await quietEnds('o1')
  assert.equal(await reviewOffer(c), undefined, 'the quiet period is over and the stop still holds')
  assert.equal(await teamNewsOffer(c), undefined)
  // Only bet365's own surface turns them back on; then nothing else is holding them.
  await allowSuggestionsAgain('o1')
  assert.ok(await reviewOffer(c))
})

test('a quiet period kept without the lock is not lost to a locked write that read the state before it', async () => {
  await withHistory('o2')
  const c = await grok('o2')
  let armed = true
  let lockFails = false
  const { real, restore } = intercept({
    // Inside the uptake's lock, just after it has read the offer state: a safer-gambling tool is
    // used, cannot have the lock, and records the quiet period without it.
    get: (async (key: string) => {
      const value = await real.get(key)
      if (armed && key === 'suggest:o2') {
        armed = false
        lockFails = true
        try {
          await quietSuggestions(as('o2'), 30)
        } finally {
          lockFails = false
        }
      }
      return value
    }) as Store['get'],
    setIfAbsent: async (key: string, value: unknown, ttl?: number) => {
      if (lockFails && key === 'lock:suggest:o2') throw new Error('busy')
      return real.setIfAbsent(key, value, ttl)
    },
  })
  try {
    await recordReviewUptake(as('o2')) // then writes what it read, plus the uptake
  } finally {
    restore()
  }
  assert.equal(armed, false, 'the quiet period was written inside the window')
  assert.equal(await reviewOffer(c), undefined, 'the quiet period holds')
  await quietEnds('o2')
  assert.ok(await reviewOffer(c), 'and it was the quiet period holding the offer back')
})

// ── 2. Whoever can be shown an offer can stop them ───────────────────────────────────────────

test('any signed-in connection shown an offer can stop offers, whatever it was granted', async () => {
  // Only allowed to see bets: offered a review, and able to say no.
  await withHistory('o3')
  const betsOnly = await grok('o3', 'bets:read')
  assert.ok(await reviewOffer(betsOnly))
  const stopped = await call(betsOnly, 'stop_suggestions')
  assert.equal(stopped.isError, undefined, stopped.content[0].text)
  assert.equal(stopped.structuredContent!.stopped, true)
  assert.equal(await teamNewsOffer(betsOnly), undefined)

  // Only display preferences: a game it looks up can carry the team-news offer, so it can stop that too.
  await withHistory('o4')
  const prefsOnly = await grok('o4', 'account:preferences')
  assert.ok(await teamNewsOffer(prefsOnly))
  assert.equal((await call(prefsOnly, 'stop_suggestions')).isError, undefined)

  // Under step-up consent the HTTP layer asks for nothing more before a "no".
  const grokProfile = PLATFORMS.grok as { consent: string }
  const consent = grokProfile.consent
  grokProfile.consent = 'step-up'
  try {
    await withHistory('o5')
    const r = await call(await grok('o5', 'bets:read'), 'stop_suggestions')
    assert.equal(r.isError, undefined, r.content[0].text)
  } finally {
    grokProfile.consent = consent
  }

  // Nobody signed in has offers to stop, and is told to sign in.
  await assert.rejects(stopTool.run({}, { caller: null, platform: PLATFORMS.grok, providers }) as Promise<unknown>, { code: 'NOT_SIGNED_IN' })
})

test('no offer on a connection that cannot call stop_suggestions', async () => {
  await withHistory('o6')
  const grokProfile = PLATFORMS.grok as { tools: readonly string[] }
  const tools = grokProfile.tools
  grokProfile.tools = tools.filter((t) => t !== 'stop_suggestions')
  try {
    const c = await grok('o6')
    assert.equal(await reviewOffer(c), undefined)
    assert.equal(await teamNewsOffer(c), undefined)
  } finally {
    grokProfile.tools = tools
  }
  assert.ok(await reviewOffer(await grok('o6')), 'the same customer where the stop is listed')
})

// ── 3. Closing the account deletes its alerts ────────────────────────────────────────────────

test('closing the account deletes its alerts and their log, as self-exclusion does; reopening brings nothing back', async () => {
  await customer('c1')
  const c = await connect({ token: tokenFor('c1', 'generic', EVERYTHING) })
  // One alert that has told the customer (so there is a log), and one waiting.
  await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '6.0' })
  odds.prices['E1|ml|away'] = 6.5
  assert.equal((await call(c, 'list_alerts')).structuredContent!.triggered.length, 1)
  assert.equal((await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|home', price: '1.5' })).isError, undefined)

  const account = (await getStore().get<Record<string, unknown>>('acct:c1'))!
  await getStore().set('acct:c1', { ...account, status: 'closed' })
  const closed = (await call(c, 'list_alerts')).structuredContent!
  assert.deepEqual([closed.alerts, closed.triggered], [[], []])

  // Reopened, with the waiting alert's price now reached: nothing fires, nothing comes back.
  await getStore().set('acct:c1', { ...account, status: 'active' })
  odds.prices['E1|ml|home'] = 1.6
  const reopened = (await call(c, 'list_alerts')).structuredContent!
  assert.deepEqual([reopened.alerts, reopened.triggered], [[], []])
})

// ── 4. Alerts only on what can still happen, and only on a price that can be had ─────────────

test('an alert is refused on an event whose start time has passed, whatever the feed still says', async () => {
  await customer('c2')
  const c = await connect({ token: tokenFor('c2', 'generic', EVERYTHING) })
  const e1 = odds.events[0]
  for (const startsAt of [new Date(Date.now() - 60_000).toISOString(), 'not a time']) {
    Object.assign(e1, { startsAt, status: 'pre_match' })
    const priceAlert = await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })
    assert.match(priceAlert.content[0].text, /^ALERT_NOT_AVAILABLE: .*has started/, startsAt)
    const startAlert = await call(c, 'create_alert', { kind: 'event_start', eventId: 'E1', minutesBefore: 5 })
    assert.match(startAlert.content[0].text, /^ALERT_NOT_AVAILABLE: .*has already started/, startsAt)
  }
  Object.assign(e1, START[0])
  assert.deepEqual((await call(c, 'list_alerts')).structuredContent!.alerts, [])
})

test('a price alert does not trigger on an open selection in a suspended market', async () => {
  await customer('c3')
  const c = await connect({ token: tokenFor('c3', 'generic', EVERYTHING) })
  assert.equal((await call(c, 'create_alert', { kind: 'price', selectionId: 'E1|ml|away', price: '7.0' })).isError, undefined)
  odds.prices['E1|ml|away'] = 8
  const real = odds.resolveSelections.bind(odds)
  odds.resolveSelections = async (ids: string[]) => new Map([...(await real(ids))].map(([id, r]) => [id, { ...r, market: { ...r.market, status: 'suspended' as const } }]))
  try {
    const now = (await call(c, 'list_alerts')).structuredContent!
    assert.deepEqual(now.triggered, [])
    assert.equal(now.alerts[0].status, 'active')
  } finally {
    delete (odds as Partial<InstanceType<typeof FixtureOdds>>).resolveSelections
  }
  assert.equal((await call(c, 'list_alerts')).structuredContent!.triggered.length, 1, 'once the market is open again')
})

// ── 5. The review answers for the sport named, and counts every open bet ─────────────────────

test('a sport the customer named that matches none is answered as such, never with every sport', async () => {
  await withHistory('v1')
  const c = await connect({ token: tokenFor('v1') })
  const r = await call(c, 'get_betting_review', { sport: 'pickleball' })
  assert.equal(r.isError, true)
  assert.equal(r.structuredContent, undefined, 'no review of the whole season')
  assert.match(r.content[0].text, /^NOT_FOUND: Found nothing for "pickleball": it doesn't match a sport bet365 offers, so no bets were reviewed\. Ask for one of these instead: Soccer, .*Table Tennis.*; or leave the sport out to review every sport\.$/)
  // A sport that matches still narrows it.
  const all = (await call(c, 'get_betting_review')).structuredContent!.review
  const soccer = (await call(c, 'get_betting_review', { sport: 'football (soccer)' })).structuredContent!.review
  assert.ok(soccer.bets > 0 && soccer.bets < all.bets)
})

test('the review counts every open bet, not the first page of them', async () => {
  await customer('v2')
  const c = await connect({ token: tokenFor('v2') })
  for (let i = 0; i < 120; i++) {
    const bet = { betId: `BOPEN${i}`, reference: `OPEN${i}`, betType: 'single', status: 'open', legs: [], stake: { minor: 100, currency: 'GBP' }, potentialReturn: { minor: 200, currency: 'GBP' }, placedAt: new Date(Date.now() - (i + 1) * 60_000).toISOString() }
    await getStore().set(`bet:v2:${bet.betId}`, bet)
    await getStore().push('bets:v2', bet, 10_000)
  }
  const r = await call(c, 'get_betting_review')
  assert.equal(r.structuredContent!.review.openBets, 120)
  assert.match(r.content[0].text, /120 open bets\./)
})

// ── 6. A payout too large to hold exactly is refused, never rounded ──────────────────────────

/** Nineteen more games, each with one selection at `decimal`. */
function manyGames(decimal: number) {
  const many = new FixtureOdds()
  for (let i = 10; i < 29; i++) {
    const id = `E${i}`
    many.events.push({ id, sport: 'soccer', league: { name: 'Test League' }, name: `Away ${i} @ Home ${i}`, home: { name: `Home ${i}`, shortName: `H${i}` }, away: { name: `Away ${i}`, shortName: `A${i}` }, startsAt: new Date(Date.now() + 30 * 3600e3).toISOString(), status: 'pre_match', marketCount: 1 } satisfies Event)
    many.prices[`${id}|ml|home`] = decimal
  }
  install({ odds: many, betting: new sandbox.SandboxBetting(many), alerts: new SandboxAlerts(many) })
  return Array.from({ length: 19 }, (_, i) => ({ selectionId: `E${i + 10}|ml|home` }))
}
// A return too large to pay exactly reaches the model as STAKE_TOO_HIGH (not a fault to retry); its own words go only to the log.
const refusedWithoutAFigure = (r: { isError?: boolean; structuredContent?: unknown; content: { text: string }[] }) => {
  assert.equal(r.isError, true, r.content[0].text)
  assert.match(r.content[0].text, /^STAKE_TOO_HIGH: /, 'refused by the server, not by input validation')
  assert.equal(r.structuredContent, undefined)
  assert.doesNotMatch(r.content[0].text, /\d{6,}|\d{1,3}(,\d{3}){3,}/, 'no figure in the refusal')
}

test('the returns calculator and a quote refuse a return too large to pay exactly', async () => {
  // 11p on 19 independent legs at 7.0 is exactly 125387847039104573p, past what a number holds.
  refusedWithoutAFigure(await call(await connect(), 'calculate_returns', { stake: 0.11, odds: Array(19).fill('7.0') }))
  await customer('p1')
  const c = await connect({ token: tokenFor('p1') })
  refusedWithoutAFigure(await call(c, 'quote_bet_slip', { betType: 'parlay', legs: manyGames(7), stake: 0.11 }))
})

test('a slip whose returns each fit but whose total does not is refused too', async () => {
  // A round robin of 11 legs at 30.0 by 10s at 10p: each of the 11 parlays returns
  // 5904900000000000p, which fits; together they return 64953900000000000p, which does not.
  await customer('p2')
  const c = await connect({ token: tokenFor('p2') })
  refusedWithoutAFigure(await call(c, 'quote_bet_slip', { betType: 'round_robin', legs: manyGames(30).slice(0, 11), stake: 0.1, roundRobinSizes: [10] }))
})

// ── 7. The development sign-in grants only what it shows ─────────────────────────────────────

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'
async function signIn() {
  const dev = await import('../src/auth/devServer')
  const reg = (await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: 'Client' }) }))).json()) as { client_id: string }
  const verifier = randomBytes(32).toString('base64url')
  const base = new URLSearchParams({ response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 'st8', resource: 'https://mcp.test/mcp/claude' })
  const authorize = (extra: string) => dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?${base}${extra}`))
  return { dev, reg, verifier, authorize }
}
const sentBack = (res: Response) => {
  assert.equal(res.status, 302)
  const back = new URL(res.headers.get('location')!)
  assert.equal(back.origin + back.pathname, REDIRECT)
  assert.equal(back.searchParams.get('state'), 'st8')
  assert.equal(back.searchParams.get('iss'), config.issuer)
  return back.searchParams.get('error')
}

test('development sign-in: scopes asked for by name, none of them supported, are invalid_scope, not the default grant', async () => {
  const { authorize } = await signIn()
  assert.equal(sentBack(await authorize('&scope=unknown-scope')), 'invalid_scope')
  assert.equal(sentBack(await authorize('&scope=')), 'invalid_scope', 'a scope parameter naming nothing asks for nothing')
  // Absent, the endpoint's list; named, what is named and supported.
  assert.match(await (await authorize('')).text(), /Place bets you confirm/)
  const named = await (await authorize(`&scope=${encodeURIComponent('account:read unknown-scope')}`)).text()
  assert.match(named, /See your account, balance/)
  assert.doesNotMatch(named, /Place bets you confirm|See your open and settled bets/)
})

test('development sign-in: a parameter given twice is refused, and the grant shown is the grant made', async () => {
  const { dev, reg, verifier, authorize } = await signIn()
  // The page would show the first value and the form would carry the last.
  assert.equal(sentBack(await authorize('&scope=account:read&scope=bets:place')), 'invalid_request')
  assert.equal(sentBack(await authorize('&resource=https%3A%2F%2Fmcp.test%2Fmcp%2Fchatgpt')), 'invalid_request')
  // Until the client and its redirect URI are settled, nothing is redirected.
  assert.equal((await authorize(`&client_id=${encodeURIComponent(reg.client_id)}`)).status, 400)
  assert.equal((await authorize('&redirect_uri=https%3A%2F%2Fevil.example%2Fcb')).status, 400)

  // One clean request, all the way to a token: it holds exactly the scopes the page listed.
  const page = await authorize(`&scope=${encodeURIComponent('bets:read unknown-scope account:read')}`)
  const html = await page.text()
  assert.deepEqual([...html.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => m[1]).sort(), ['See your account, balance, statement and activity', 'See your open and settled bets and cash out values'])
  const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1]
  const nonce = /consent_nonce=([\w-]+)/.exec(page.headers.get('set-cookie')!)![1]
  const decision = await dev.authorizeDecision(new Request('https://mcp.test/oauth/authorize', { method: 'POST', headers: { cookie: `consent_nonce=${nonce}` }, body: new URLSearchParams({ csrf, jurisdiction: 'GB', decision: 'allow' }) }))
  const code = new URL(decision.headers.get('location')!).searchParams.get('code')!
  const tok = (await (await dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, code_verifier: verifier }) }))).json()) as { scope: string }
  assert.deepEqual(tok.scope.split(' ').sort(), ['account:read', 'bets:read'])
})

// ── 8. Price history compares true prices ────────────────────────────────────────────────────

test('price history reads a move between prices that round to the same decimal', async () => {
  const at = (h: number) => new Date(Date.now() - h * 3600e3).toISOString()
  const history = (from: string, to: string) => {
    const feed = new FixtureOdds()
    const points = [{ at: at(2), price: from.includes('/') ? priceFromFractional(from) : priceFromAmerican(from) }, { at: at(1), price: to.includes('/') ? priceFromFractional(to) : priceFromAmerican(to) }]
    install({ odds: Object.assign(feed, { capabilities: { ...feed.capabilities, priceHistory: true }, getPriceHistory: async () => points }) })
  }
  await customer('h1', 'US-NJ')
  const c = await connect({ token: tokenFor('h1') })
  const summary = async () => (await call(c, 'get_price_history', { selectionId: 'S1' })).structuredContent!.summary as string
  history('-201', '-202') // both 1.50 in decimal
  assert.match(await summary(), /^Shortened from -201 to -202 /)
  history('-202', '-201')
  assert.match(await summary(), /^Drifted from -202 to -201 /)
  history('10/11', '-110') // the same price, two ways
  assert.match(await summary(), /^Held from -110 to -110 /)
})
