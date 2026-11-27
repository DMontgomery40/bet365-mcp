// Who is shown bet365's prices: one rule, in src/prices.ts, for the sports card and every tool that
// returns a price. A line on a game is public information, so prices are withheld only where the
// effective grade for viewing odds is "no", or when a signed-in customer's availability can't be read.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { EVERYTHING, PLATFORMS, call, connect, customer, install, odds, providers, reset, sandbox, tokenFor, type Result } from './helpers'
import { price } from '../src/canonical/price'
import type { Market, Race } from '../src/canonical/schemas'
import { availability } from '../src/jurisdiction'
import { CARD_META_KEY } from '../src/tools/lookup'

const CAPS = { ...odds.capabilities }
const EVENTS = odds.events.map((e) => ({ ...e }))
const soon = (h: number) => new Date(Date.now() + h * 3600e3).toISOString()

const FUTURE: Market = {
  id: 'F1', eventId: 'F', type: 'futures', name: 'NFL Champion', period: 'full_game', status: 'open', inPlay: false, isMainLine: true, sameGameParlayEligible: false, cashOutEligible: false,
  selections: [{ id: 'F1|den', marketId: 'F1', eventId: 'F', name: 'Denver Broncos', label: 'Denver Broncos to win the NFL Championship', price: price(12), status: 'open' }],
}
const RACE: Race = {
  id: 'R1', meetingId: 'M1', course: 'Ascot', name: 'Handicap Chase', startsAt: soon(3), eachWay: { places: 3, fraction: '1/5' }, status: 'open',
  runners: [
    { id: 'R1|1', number: 1, name: 'Northern Light', jockey: 'A Rider', price: price(3.5), status: 'runner' },
    { id: 'R1|2', number: 2, name: 'Second Wind', jockey: 'B Rider', price: price(6), status: 'runner' },
  ],
}

const HISTORY = [{ at: soon(-2), price: price(1.2) }, { at: soon(-1), price: price(1.16) }]

beforeEach(() => {
  reset()
  odds.events = EVENTS.map((e) => ({ ...e }))
  // Every kind of price this server returns: futures, price history, racing and boosts as well as games.
  ;(odds as any).capabilities = { ...CAPS, futures: true, priceHistory: true, racing: true }
  ;(odds as any).getFutures = async () => [FUTURE]
  ;(odds as any).getPriceHistory = async () => structuredClone(HISTORY)
  ;(odds as any).listMeetings = async () => [{ id: 'M1', course: 'Ascot', country: 'UK', date: RACE.startsAt.slice(0, 10), races: [{ id: 'R1', name: RACE.name, startsAt: RACE.startsAt }] }]
  ;(odds as any).getRace = async (id: string) => (id === 'R1' ? structuredClone(RACE) : null)
  install({ promotions: new sandbox.SandboxPromotions(odds) })
  delete process.env.JURISDICTION_OVERRIDES
})

/** Every tool that returns a price as an answer, with arguments that find something in the fixtures. */
const ODDS_TOOLS: [string, Record<string, unknown>][] = [
  ['search_events', { query: 'broncos' }],
  ['get_event_markets', { eventId: 'E1' }],
  ['get_player_props', { player: 'Bo Nix' }],
  ['search_markets', { query: 'money line' }],
  ['get_futures', {}],
  ['get_price_history', { selectionId: 'E1|ml|home' }],
  ['get_alternate_lines', { eventId: 'E1', type: 'spread' }],
  ['get_bet_boosts', {}],
  ['get_racecard', { raceId: 'R1' }],
]

const WASHINGTON = "bet365 can't show odds through an assistant in Washington: transmitting betting information online can be a felony in Washington."
const card = (r: Result) => r._meta?.[CARD_META_KEY] as { markets: Record<string, unknown[]> } | undefined
/** A selection id from the fixtures (E1|ml|home), a runner id, or a price line in the text. */
const PRICED_TEXT = /E\d\|[a-z]|R1\|\d|F1\||Prices: |\b\d+\.\d\d\b/

/** An answer with no prices in it anywhere, that says why in its text and in `pricesWithheld`. */
function withheld(r: Result, tool: string, reason: string, message: string | RegExp) {
  assert.equal(r.isError, undefined, `${tool}: an answer, not an error: ${r.content[0].text}`)
  const s = r.structuredContent!
  assert.equal(s.pricesWithheld?.reason, reason, `${tool}: the reason`)
  if (typeof message === 'string') assert.equal(s.pricesWithheld.message, message, tool)
  else assert.match(s.pricesWithheld.message, message, tool)
  assert.ok(r.content[0].text.includes(s.pricesWithheld.message), `${tool}: the text says why`)
  assert.doesNotMatch(JSON.stringify(s), /"price"|"boostedPrice"|"selections"|"eachWay"/, `${tool}: no price anywhere in the structured result`)
  assert.doesNotMatch(r.content[0].text, PRICED_TEXT, `${tool}: no price or selection id in the text`)
  assert.equal(card(r), undefined)
}

/** An answer with prices in it, and nothing withheld. */
function priced(r: Result, tool: string) {
  assert.equal(r.isError, undefined, `${tool}: ${r.content[0].text}`)
  assert.equal(r.structuredContent!.pricesWithheld, undefined, tool)
  // Boosts are also promotions: where those are off for a signed-in customer the list is empty, for that reason.
  const noBoosts = Array.isArray(r.structuredContent!.boosts) && !r.structuredContent!.boosts.length
  if (!noBoosts) assert.match(JSON.stringify(r.structuredContent), /"price"|"boostedPrice"/, `${tool}: prices`)
}

// ── Washington: graded "no" for viewing odds ─────────────────────────────────────────────────

test('a signed-in Washington account gets no prices from the sports lookup or from any odds tool, with the reason', async () => {
  await customer('wa1', 'US-WA')
  const c = await connect({ token: tokenFor('wa1') })

  const lookup = await call(c, 'sports_lookup', { teamName: 'broncos' })
  assert.deepEqual(lookup.structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'not_offered_here' })
  assert.equal(card(lookup), undefined)
  const textOnly = await call(await connect({ platform: PLATFORMS.grok, token: tokenFor('wa1', 'grok'), textOnly: true }), 'sports_lookup', { teamName: 'broncos' })
  assert.deepEqual(textOnly.structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'not_offered_here' })
  assert.equal(textOnly.structuredContent!.mainLines, undefined)

  for (const [tool, args] of ODDS_TOOLS) withheld(await call(c, tool, args), tool, 'not_offered_here', WASHINGTON)
})

test('where prices are withheld, an odds tool still gives what is not a price: the games, start times, score, player and runners', async () => {
  await customer('wa2', 'US-WA')
  const c = await connect({ token: tokenFor('wa2') })

  const events = await call(c, 'search_events', { query: 'broncos' })
  assert.deepEqual(events.structuredContent!.events.map((e: any) => [e.id, e.headline]), [['E1', []]])
  assert.match(events.content[0].text, /^Las Vegas Raiders @ Denver Broncos \(NFL, .*\) \[E1\]\n/)
  assert.equal(events.structuredContent!.availability.can.view_odds, false)

  odds.events[0] = { ...odds.events[0], status: 'in_play', startsAt: soon(-1), inPlay: { score: { home: 10, away: 7 }, clock: '08:12' } }
  const game = await call(c, 'get_event_markets', { team: 'broncos' })
  assert.equal(game.structuredContent!.event.id, 'E1')
  assert.deepEqual(game.structuredContent!.event.inPlay.score, { home: 10, away: 7 })
  assert.deepEqual(game.structuredContent!.markets, [])
  assert.equal(game.structuredContent!.playerPropsAvailable, false)
  assert.match(game.content[0].text, /^Las Vegas Raiders @ Denver Broncos \(NFL, LIVE Las Vegas Raiders 7-10 Denver Broncos\) \[E1\]\n/)

  const props = await call(c, 'get_player_props', { player: 'bow nicks' })
  assert.equal(props.structuredContent!.player, 'Bo Nix')
  assert.equal(props.structuredContent!.event.id, 'E1')
  assert.deepEqual(props.structuredContent!.markets, [])

  const race = await call(c, 'get_racecard', { raceId: 'R1' })
  assert.deepEqual(race.structuredContent!.race.runners.map((r: any) => [r.number, r.name, r.jockey]), [[1, 'Northern Light', 'A Rider'], [2, 'Second Wind', 'B Rider']])
  assert.match(race.content[0].text, /1\. Northern Light, A Rider\n2\. Second Wind, B Rider\n/)
})

test('where prices are withheld, a bet slip or a price alert is refused with the reason, before anything is priced or set', async () => {
  // Washington's account is off too, so a price alert there stops at that first; an override that
  // withholds only odds shows the alert's own check.
  await customer('wa3', 'US-WA')
  const c = await connect({ token: tokenFor('wa3', 'generic', EVERYTHING) })
  const slip = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5 })
  assert.equal(slip.isError, true)
  assert.equal(slip.content[0].text, `JURISDICTION_BLOCKED: ${WASHINGTON}`)

  process.env.JURISDICTION_OVERRIDES = '{"GB":{"view_odds":"no"}}'
  try {
    await customer('gb9', 'GB')
    const gb = await connect({ token: tokenFor('gb9', 'generic', EVERYTHING) })
    const alert = await call(gb, 'create_alert', { kind: 'price', selectionId: 'E1|ml|home', price: '2.0' })
    assert.equal(alert.isError, true)
    assert.equal(alert.content[0].text, "JURISDICTION_BLOCKED: bet365 can't show odds through an assistant in Great Britain. No alert was set.")
    assert.equal((await call(gb, 'list_alerts')).structuredContent!.alerts.length, 0)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

// ── "unclear", no row, and not signed in: prices shown ──────────────────────────────────────

test('an account in an "unclear" jurisdiction gets prices from the sports lookup and the odds tools, as someone not signed in does', async () => {
  for (const code of ['AT', 'MT', 'XX-INTL']) {
    await customer(`u-${code}`, code)
    const c = await connect({ token: tokenFor(`u-${code}`) })
    const lookup = await call(c, 'sports_lookup', { teamName: 'broncos' })
    assert.notEqual(lookup.structuredContent!.markets.shownOn, 'none', code)
    assert.ok(card(lookup)!.markets.E1.length, code)
    for (const [tool, args] of ODDS_TOOLS) priced(await call(c, tool, args), `${code} ${tool}`)
  }
})

test('someone not signed in gets prices from the sports lookup and every odds tool', async () => {
  const c = await connect()
  assert.ok(card(await call(c, 'sports_lookup', { teamName: 'broncos' }))!.markets.E1.length)
  for (const [tool, args] of ODDS_TOOLS) priced(await call(c, tool, args), tool)
  assert.ok((await call(c, 'get_bet_boosts', {})).structuredContent!.boosts.length, 'boosts too')
})

test('an account whose jurisdiction has no row: prices, the account and promotions shown, betting and cash out off', async () => {
  const a = availability({ jurisdiction: 'ZZ', locationVerified: false })
  assert.deepEqual(a.can, { view_odds: true, view_account: true, place_pre_match: false, place_in_play: false, cash_out: false, promotions: true })
  assert.match(a.reasons.join(' '), /no rules on record for ZZ, so betting and cash out are not available/)
  await customer('z1', 'ZZ')
  const c = await connect({ token: tokenFor('z1') })
  assert.notEqual((await call(c, 'sports_lookup', { teamName: 'broncos' })).structuredContent!.markets.shownOn, 'none')
  priced(await call(c, 'get_event_markets', { eventId: 'E1' }), 'get_event_markets')
})

test('betting and cash out stay off in an "unclear" jurisdiction, on either provider; odds, the account and promotions do not', async () => {
  const was = process.env.BET365_ACCOUNT_PROVIDER
  try {
    for (const provider of ['sandbox', 'internal']) {
      process.env.BET365_ACCOUNT_PROVIDER = provider
      for (const code of ['AT', 'MT']) {
        const a = availability({ jurisdiction: code, locationVerified: true })
        assert.deepEqual(a.can, { view_odds: true, view_account: true, place_pre_match: false, place_in_play: false, cash_out: false, promotions: true }, `${provider} ${code}`)
      }
      // Texas: odds unclear, betting graded "no".
      assert.deepEqual(availability({ jurisdiction: 'US-TX', locationVerified: true }).can, { view_odds: true, view_account: true, place_pre_match: false, place_in_play: false, cash_out: false, promotions: false }, provider)
    }
  } finally {
    if (was === undefined) delete process.env.BET365_ACCOUNT_PROVIDER
    else process.env.BET365_ACCOUNT_PROVIDER = was
  }
  // Through the tools: a priced slip, the reason it can't be placed, and the balance.
  await customer('at2', 'AT')
  const c = await connect({ token: tokenFor('at2', 'generic', EVERYTHING) })
  const slip = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5 })
  assert.equal(slip.isError, undefined, slip.content[0].text)
  assert.match(slip.content[0].text, /Placing this through an assistant is not available here: Austria: not available through an assistant: placing pre-match bets \(legal position unclear\)/)
  assert.match((await call(c, 'place_bet', { quoteId: slip.structuredContent!.quote.quoteId })).content[0].text, /^JURISDICTION_BLOCKED/)
  assert.equal((await call(c, 'get_account')).isError, undefined)
  // Texas grades promotions "no": no boosts there, and the prices are not withheld for it.
  await customer('tx2', 'US-TX')
  const tx = await connect({ token: tokenFor('tx2', 'generic', EVERYTHING) })
  const boosts = await call(tx, 'get_bet_boosts', {})
  assert.deepEqual(boosts.structuredContent!.boosts, [])
  assert.equal(boosts.structuredContent!.pricesWithheld, undefined)
  assert.match(boosts.content[0].text, /^Boosts are not available through an assistant here/)
})

// ── Overrides ────────────────────────────────────────────────────────────────────────────────

test('an override grading a "yes" jurisdiction "no" for odds withholds them on the card and in every odds tool', async () => {
  await customer('gb1', 'GB')
  const c = await connect({ token: tokenFor('gb1') })
  assert.notEqual((await call(c, 'sports_lookup', { teamName: 'broncos' })).structuredContent!.markets.shownOn, 'none')
  process.env.JURISDICTION_OVERRIDES = '{"GB":{"view_odds":"no"}}'
  try {
    assert.deepEqual((await call(c, 'sports_lookup', { teamName: 'broncos' })).structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'not_offered_here' })
    for (const [tool, args] of ODDS_TOOLS) withheld(await call(c, tool, args), tool, 'not_offered_here', "bet365 can't show odds through an assistant in Great Britain.")
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('an override grading an "unclear" jurisdiction "yes" for odds changes nothing anyone can see', async () => {
  await customer('at3', 'AT')
  const c = await connect({ token: tokenFor('at3') })
  const seen = async () => {
    const lookup = await call(c, 'sports_lookup', { teamName: 'broncos' })
    const results: Record<string, unknown> = { sports_lookup: lookup.structuredContent, card: card(lookup) }
    for (const [tool, args] of ODDS_TOOLS) {
      const r = await call(c, tool, args)
      results[tool] = { text: r.content[0].text, structured: r.structuredContent }
    }
    return results
  }
  // The once-only stop notice goes with the first showing: take it out of the comparison.
  await call(c, 'sports_lookup', { teamName: 'broncos' })
  const before = await seen()
  process.env.JURISDICTION_OVERRIDES = '{"AT":{"view_odds":"yes"}}'
  try {
    const after = await seen()
    for (const name of Object.keys(before)) assert.deepEqual(after[name], before[name], name)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

test('JURISDICTION_OVERRIDES that does not read keeps odds at their research grade under the same rule', () => {
  process.env.JURISDICTION_OVERRIDES = '[]'
  try {
    assert.equal(availability({ jurisdiction: 'GB', locationVerified: true }).can.view_odds, true)
    assert.equal(availability({ jurisdiction: 'AT', locationVerified: true }).can.view_odds, true, 'unclear: shown')
    const wa = availability({ jurisdiction: 'US-WA', locationVerified: true })
    assert.equal(wa.can.view_odds, false, '"no": withheld')
    assert.match(wa.reasons.join(' '), /^Washington: betting and cash out are off through an assistant right now.*Also not available here: viewing odds \(transmitting betting information online can be a felony in Washington\)/)
  } finally {
    delete process.env.JURISDICTION_OVERRIDES
  }
})

// ── A check that fails ───────────────────────────────────────────────────────────────────────

test("when a signed-in customer's availability can't be read, no tool shows prices, and each still answers", async () => {
  await customer('cf1', 'GB')
  const getAccount = providers.account.getAccount.bind(providers.account)
  providers.account.getAccount = async (caller) => {
    if (caller.userId === 'cf1') throw new Error('account service down')
    return getAccount(caller)
  }
  const error = console.error
  console.error = () => {}
  try {
    const c = await connect({ token: tokenFor('cf1') })
    assert.deepEqual((await call(c, 'sports_lookup', { teamName: 'broncos' })).structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'check_failed' })
    for (const [tool, args] of ODDS_TOOLS) withheld(await call(c, tool, args), tool, 'check_failed', /^bet365 couldn't check what can be shown for this account just now, so no odds are shown\. That is a fault on bet365's side/)
    const slip = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5 })
    assert.match(slip.content[0].text, /^UPSTREAM_UNAVAILABLE: bet365 couldn't check/)
  } finally {
    console.error = error
  }
})
