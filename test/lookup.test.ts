// sports_lookup and stop_sports_cards: a sports question answered with the facts, bet365's card
// beside it, and the cases where the card carries no markets (src/sportsCards.ts).
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { PLATFORMS, call, connect as connectAny, customer, getStore, handleMcp, odds, providers, reset, sandbox, tokenFor, type Profile, type Result } from './helpers'
import { CARD_META_KEY, sportsLookup, stopSportsCards } from '../src/tools/lookup'
import { allowSportsCardsAgain, quietSportsCards, sportsCardsHeld } from '../src/sportsCards'
import { allowSuggestionsAgain } from '../src/suggestions'
import { showPrice } from '../src/canonical/price'
import type { Caller } from '../src/providers/types'
import { cardsOf, describeTool, type ToolContext } from '../src/tools/define'

const EVENTS = odds.events.map((e) => ({ ...e }))
const CAPS = { ...odds.capabilities }
const realFindProps = odds.findPlayerProps.bind(odds)
const realGetMarkets = odds.getMarkets.bind(odds)
const DAY = 864e5

beforeEach(() => {
  reset()
  odds.events = EVENTS.map((e) => ({ ...e }))
  ;(odds as any).capabilities = { ...CAPS }
  odds.findPlayerProps = realFindProps
  odds.getMarkets = realGetMarkets
})

/**
 * A client as the hosted Claude apps are: one that declares MCP Apps on /mcp and /mcp/claude, so it
 * is served the card and told so (one that says nothing about cards gets the lines as well:
 * test/access-fixes.test.ts). Other endpoints, and options this doesn't take, get the helper's client.
 */
const APPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }
const connect = (opts: Parameters<typeof connectAny>[0] = {}) => {
  const platform = opts.platform ?? PLATFORMS.generic
  return (platform.id === 'generic' || platform.id === 'claude') && !opts.elicitation && !opts.onElicit ? clientWith(platform, APPS, opts.token) : connectAny(opts)
}
const lookup = (c: Awaited<ReturnType<typeof connect>>, args: Record<string, unknown>) => call(c, 'sports_lookup', args)
const card = (r: Result) => r._meta?.[CARD_META_KEY] as { markets: Record<string, any[]>; priceRegion: string; inPlayPrices: boolean; notes: string[]; helpline?: { name: string } } | undefined
const caller = (id: string): Caller => ({ userId: id, scopes: [] })
/** The tool run directly, for a host that shows no cards (or one that does), with or without a customer. */
const direct = (args: Record<string, unknown>, opts: { caller?: Caller | null; cards?: boolean; platform?: (typeof PLATFORMS)[keyof typeof PLATFORMS] } = {}) =>
  sportsLookup.run(args as never, { caller: opts.caller ?? null, platform: opts.platform ?? PLATFORMS.generic, providers, ...(opts.cards === undefined ? {} : { cards: opts.cards }) } as ToolContext) as Promise<Result>
/** Every way a price could be written: all three formats of every selection on the card. */
const priceStrings = (markets: Record<string, any[]>) => Object.values(markets).flat().flatMap((m) => m.selections.flatMap((s: any) => [String(s.price.decimal), s.price.decimal.toFixed(2), s.price.american, s.price.fractional].filter(Boolean)))
const live = (i = 0, inPlay = { score: { home: 10, away: 7 }, clock: '08:12', period: 'Q2' }) => {
  odds.events[i] = { ...odds.events[i], status: 'in_play', startsAt: new Date(Date.now() - 3600e3).toISOString(), inPlay }
}
/** Nothing that draws attention to betting. */
const QUIET = /bet365|odds|price|market|\bbet|wager|gambl|stop_sports_cards|card/i

// ── Each kind of lookup ──────────────────────────────────────────────────────────────────────

test('a team gives its next game: the facts in the text and the structured result, start time as an instant and as local time', async () => {
  await customer('t1', 'CA-ON')
  const r = await lookup(await connect({ token: tokenFor('t1') }), { teamName: 'broncos' })
  assert.equal(r.isError, undefined, r.content[0].text)
  const s = r.structuredContent!
  assert.deepEqual(s.matched, { kind: 'team', name: 'Denver Broncos' })
  assert.equal(s.fixture.eventId, 'E1')
  assert.equal(s.fixture.status, 'pre_match')
  assert.equal(s.fixture.startsAt, odds.events[0].startsAt)
  assert.equal(s.timeZone, 'America/Toronto')
  assert.match(s.fixture.localStartTime, /E[SD]T$/)
  assert.match(r.content[0].text, /^Denver Broncos, next game: Las Vegas Raiders @ Denver Broncos \(NFL\), starts .*E[SD]T \[E1\]\./)
})

test('a player gives their next game and that player’s markets for it', async () => {
  const r = await lookup(await connect(), { playerName: 'Bo Nix' })
  const s = r.structuredContent!
  assert.deepEqual(s.matched, { kind: 'player', name: 'Bo Nix' })
  assert.equal(s.fixture.eventId, 'E1')
  assert.match(r.content[0].text, /^Bo Nix, next game: .*\[E1\]/)
  const markets = card(r)!.markets.E1
  assert.ok(markets.length && markets.every((m) => m.type === 'player_prop' && m.player.name === 'Bo Nix'), 'only that player’s markets')
  assert.match(r.content[0].text, /bet365's card for Bo Nix is shown with 1 market for this game/)
})

test('a player’s live game is preferred to a later one, and its score is read fresh', async () => {
  live(0)
  // The player search carries an older copy of the event, as a provider's cache might.
  odds.findPlayerProps = async (q) => {
    const r = await realFindProps(q as never)
    return { ...r, matches: r.matches.map((m) => ({ ...m, event: { ...EVENTS[0] } })) }
  }
  const s = (await lookup(await connect(), { playerName: 'Bo Nix' })).structuredContent!
  assert.equal(s.fixture.status, 'in_play')
  assert.deepEqual(s.fixture.score, { home: 10, away: 7 })
})

test('a player with no exact match passes on the close names', async () => {
  odds.findPlayerProps = (async () => ({ matches: [], didYouMean: ['Bo Nix', 'Bo Jackson'] })) as never
  const r = await lookup(await connect(), { playerName: 'Bo Nicks' })
  assert.deepEqual(r.structuredContent!.didYouMean, ['Bo Nix', 'Bo Jackson'])
  assert.equal(r.structuredContent!.matched, null)
  assert.match(r.content[0].text, /No exact match for "Bo Nicks"\. Did you mean: Bo Nix, Bo Jackson\?/)
})

test('a fixture id gives that game with its main markets', async () => {
  const r = await lookup(await connect(), { eventId: 'E3' })
  assert.deepEqual(r.structuredContent!.matched, { kind: 'fixture', name: 'Fulham @ Manchester City' })
  assert.deepEqual(card(r)!.markets.E3.map((m) => m.type), ['result_1x2'])
  const missing = await lookup(await connect(), { eventId: 'NOPE' })
  assert.equal(missing.isError, true)
  assert.match(missing.content[0].text, /NOT_FOUND: No fixture with the id "NOPE"/)
})

test('a league or a sport alone gives what is live, then what is coming up, soonest first, with headline markets', async () => {
  live(1, { score: { home: 3, away: 0 }, clock: '12:00', period: 'Q1' })
  const nfl = await lookup(await connect(), { leagueName: 'NFL' })
  const s = nfl.structuredContent!
  assert.deepEqual(s.matched, { kind: 'league', name: 'NFL' })
  assert.deepEqual(s.fixtures.map((f: any) => f.eventId), ['E2', 'E1'], 'the live game first')
  assert.equal(s.fixture, null)
  assert.match(nfl.content[0].text, /NFL, live now: Pittsburgh Steelers @ Philadelphia Eagles \(NFL\), live: Pittsburgh Steelers 0, Philadelphia Eagles 3 \(Q1 12:00\) \[E2\]\.\nNFL, coming up: Las Vegas Raiders @ Denver Broncos/)
  assert.deepEqual(Object.values(card(nfl)!.markets).map((ms) => ms.map((m) => m.type)), [['moneyline'], ['moneyline']])

  const soccer = await lookup(await connect(), { sport: 'soccer' })
  assert.deepEqual(soccer.structuredContent!.matched, { kind: 'sport', name: 'Soccer' })
  assert.deepEqual(soccer.structuredContent!.fixtures.map((f: any) => f.eventId), ['E3'])
  // The league is checked here even when a provider ignores it (the fixture provider does).
  assert.deepEqual((await lookup(await connect(), { leagueName: 'Premier League' })).structuredContent!.fixtures.map((f: any) => f.eventId), ['E3'])
  assert.match((await lookup(await connect(), { sport: 'quidditch' })).content[0].text, /No sport called "quidditch"/)
})

test('with nothing to look up it refuses with a clear tool error', async () => {
  const r = await lookup(await connect(), {})
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /NOT_FOUND: Say what to look up: a playerName, teamName, leagueName, sport or eventId/)
})

test('a team name that matches more than one game: the first is answered and the others are named, with ids and start times', async () => {
  odds.events.push({ ...EVENTS[0], id: 'E4', name: 'Denver Broncos @ Kansas City Chiefs', home: { name: 'Kansas City Chiefs', shortName: 'Chiefs' }, away: { name: 'Denver Broncos', shortName: 'Broncos' }, startsAt: new Date(Date.now() + 9 * DAY).toISOString() })
  const r = await lookup(await connect(), { teamName: 'Broncos' })
  const s = r.structuredContent!
  assert.equal(s.fixture.eventId, 'E1', 'the next one')
  assert.deepEqual(s.otherMatches.map((o: any) => [o.eventId, o.startsAt]), [['E4', odds.events[3].startsAt]])
  assert.match(r.content[0].text, /"Broncos" also matches: Denver Broncos @ Kansas City Chiefs \(.* UTC\) \[E4\]\. Check with the customer which game they mean/)
})

// ── Where the prices go ──────────────────────────────────────────────────────────────────────

test('where a card is served, prices go to the card only: none in the structured result or the text', async () => {
  for (const args of [{ teamName: 'broncos' }, { playerName: 'Bo Nix' }, { leagueName: 'NFL' }, { eventId: 'E3' }]) {
    const r = await lookup(await connect(), args)
    const markets = card(r)!.markets
    assert.ok(Object.keys(markets).length, `${JSON.stringify(args)}: the card has markets`)
    const structured = JSON.stringify(r.structuredContent)
    assert.doesNotMatch(structured, /"price"|"decimal"|"american"|"fractional"|"selections"/, 'no prices in structuredContent')
    for (const ms of Object.values(markets)) for (const m of ms) for (const s of m.selections) {
      assert.ok(!structured.includes(s.id), `no selection id ${s.id} in structuredContent`)
      assert.ok(!r.content[0].text.includes(s.id), `no selection id ${s.id} in the text`)
    }
    for (const p of priceStrings(markets)) assert.ok(!r.content[0].text.includes(p), `${JSON.stringify(args)}: no price ${p} in the text`)
    assert.match(r.content[0].text, /bet365's card for .* is shown with .*; prices are given only if the customer asks\./)
    assert.equal(r.structuredContent!.markets.shownOn, 'card')
    assert.equal(r.structuredContent!.markets.count, Object.values(markets).flat().length)
  }
})

test('where a card is served, structuredContent has no lines, prices note, account notes or notice, and no selection ids', async () => {
  for (const args of [{ teamName: 'broncos' }, { playerName: 'Bo Nix' }, { leagueName: 'NFL' }, { eventId: 'E3' }]) {
    await customer('sc-card', 'GB')
    const signedIn = await lookup(await connect({ token: tokenFor('sc-card') }), args)
    for (const r of [signedIn, await lookup(await connect(), args)]) {
      const s = r.structuredContent!
      assert.equal(s.markets.shownOn, 'card', JSON.stringify(args))
      for (const k of ['mainLines', 'pricesNote', 'accountNotes', 'stopNotice']) assert.equal(s[k], undefined, `${JSON.stringify(args)}: no ${k} with a card`)
      const structured = JSON.stringify(s)
      assert.doesNotMatch(structured, /"price"|"decimal"|"american"|"fractional"|"selections"|\[E\d\|/)
      for (const ms of Object.values(card(r)!.markets)) for (const m of ms) for (const sel of m.selections) assert.ok(!structured.includes(sel.id), `no selection id ${sel.id}`)
    }
  }
})

test('where no card is served, structuredContent carries the same lines, prices line and first-time notice as the text, for a host that gives the model only structuredContent', async () => {
  const TEXT_NOTICE = "The customer can ask to stop seeing bet365's prices with sports answers: stop_sports_cards turns them off."
  await customer('sc1', 'GB')
  const grok = await connect({ platform: PLATFORMS.grok, token: tokenFor('sc1', 'grok') })
  for (const [args, first] of [[{ teamName: 'broncos' }, true], [{ playerName: 'Bo Nix' }, false], [{ sport: 'american football' }, false]] as const) {
    const r = await lookup(grok, args)
    const s = r.structuredContent!
    const text = r.content[0].text
    assert.equal(s.markets.shownOn, 'text')
    assert.ok(Array.isArray(s.mainLines) && s.mainLines.length, JSON.stringify(args))
    assert.equal(s.mainLines.length, s.markets.count)
    assert.ok(text.includes(`bet365's main lines:\n${s.mainLines.join('\n')}\n${s.pricesNote}`), `${JSON.stringify(args)}: the same lines and prices line as the text`)
    assert.ok(s.pricesNote.startsWith(`Prices: ${odds.priceRegion}. The id in [brackets] after each price is its selection id.`), s.pricesNote)
    assert.ok(s.mainLines.some((l: string) => /\[E\d\|/.test(l)), 'the selection ids, as in the text')
    // The first-time notice, once, in both.
    if (first) {
      assert.equal(s.stopNotice, TEXT_NOTICE)
      assert.ok(text.includes(TEXT_NOTICE))
    } else {
      assert.equal(s.stopNotice, undefined)
      assert.ok(!text.includes(TEXT_NOTICE))
    }
    assert.equal(sportsLookup.output!.safeParse(s).success, true, 'matches the declared outputSchema')
  }
  assert.match((await lookup(grok, { teamName: 'broncos' })).structuredContent!.mainLines[0], /^Money Line: Raiders 9\/2 \[E1\|ml\|away\]/)

  // Not signed in: the lines and prices line, with no notice.
  const anon = await direct({ teamName: 'broncos' }, { cards: false })
  assert.equal(anon.structuredContent!.markets.shownOn, 'text')
  assert.ok(anon.content[0].text.includes(anon.structuredContent!.mainLines.join('\n')))
  assert.equal(anon.structuredContent!.stopNotice, undefined)
  assert.equal(anon.structuredContent!.accountNotes, undefined)
})

test('where no card is served, the text carries the main lines in the customer’s odds format, with selection ids, and where to get more', async () => {
  await customer('n1', 'GB') // fractional
  const grok = await connect({ platform: PLATFORMS.grok, token: tokenFor('n1', 'grok') })
  const r = await lookup(grok, { teamName: 'broncos' })
  assert.equal(card(r), undefined, 'no card data where no card is shown')
  assert.equal(r.structuredContent!.markets.shownOn, 'text')
  assert.match(r.content[0].text, /Money Line: Raiders 9\/2 \[E1\|ml\|away\], Broncos 4\/25 \[E1\|ml\|home\]/)
  assert.match(r.content[0].text, /More: get_event_markets with eventId E1, get_player_props/)
  // The lines are also in structuredContent's mainLines and pricesNote (tested below); nowhere else in it.
  const { mainLines, pricesNote, accountNotes, stopNotice, ...facts } = r.structuredContent!
  assert.ok(mainLines.length && pricesNote)
  assert.doesNotMatch(JSON.stringify(facts), /"price"|E1\|ml/)
  const player = await lookup(grok, { playerName: 'Bo Nix' })
  assert.match(player.content[0].text, /Bo Nix TD Passes Over\/Under 1\.5: Over 1\.5 5\/4 \[E1\|prop:nix:td\|over\]/)
  assert.match(player.content[0].text, /get_player_props for Bo Nix's other markets/)
  // A handful, not everything.
  const list = await lookup(grok, { sport: 'american football' })
  assert.ok(list.structuredContent!.markets.count <= 5)
  assert.match(list.content[0].text, /Las Vegas Raiders @ Denver Broncos: Money Line: Raiders 9\/2 \[E1\|ml\|away\]/)
})

test("whether a card is served follows the request's negotiated answer, and the profile's default where the tool runs outside the server", async () => {
  const base = { caller: null, providers } as unknown as ToolContext
  assert.equal(cardsOf({ ...base, platform: PLATFORMS.generic }), true)
  assert.equal(cardsOf({ ...base, platform: PLATFORMS.grok }), false)
  assert.equal(cardsOf({ ...base, platform: PLATFORMS.generic, cards: false }), false)
  assert.equal(cardsOf({ ...base, platform: PLATFORMS.grok, cards: true }), true)
  const textOnly = await direct({ teamName: 'broncos' }, { cards: false })
  assert.match(textOnly.content[0].text, /Broncos 1\.16 \[E1\|ml\|home\]/, 'decimal for someone not signed in')
  assert.equal(card(textOnly), undefined)
  assert.ok(card(await direct({ teamName: 'broncos' }, { platform: PLATFORMS.grok, cards: true }))!.markets.E1)
})

test('someone not signed in sees the prices, on the card and in the text where there is no card', async () => {
  const r = await lookup(await connect(), { teamName: 'broncos' })
  assert.equal(r.structuredContent!.markets.shownOn, 'card')
  assert.deepEqual(card(r)!.markets.E1.map((m) => m.type), ['moneyline', 'spread', 'total'])
  assert.deepEqual(card(r)!.notes, [], 'no invitation to sign in on the card')
  assert.equal(card(r)!.helpline, undefined)
  assert.equal(r._meta!['com.bet365/oddsFormat'], 'decimal')
  assert.match((await direct({ eventId: 'E3' }, { cards: false })).content[0].text, /Full Time Result|Money Line: Fulham 9\.50/)
})

test('a signed-in customer’s card carries the help line for where they are', async () => {
  await customer('h1', 'GB')
  const r = await lookup(await connect({ token: tokenFor('h1') }), { teamName: 'broncos' })
  assert.match(card(r)!.helpline!.name, /National Gambling Helpline/)
})

// ── In play ──────────────────────────────────────────────────────────────────────────────────

test('a live game shows the score and clock, with in-play prices when the odds service has them', async () => {
  live(0)
  const r = await lookup(await connect(), { teamName: 'broncos' })
  const s = r.structuredContent!
  assert.equal(s.fixture.status, 'in_play')
  assert.deepEqual([s.fixture.score, s.fixture.clock, s.fixture.period], [{ home: 10, away: 7 }, '08:12', 'Q2'])
  assert.match(r.content[0].text, /^Denver Broncos, playing now: Las Vegas Raiders @ Denver Broncos \(NFL\), live: Las Vegas Raiders 7, Denver Broncos 10 \(Q2 08:12\) \[E1\]/)
  assert.ok(card(r)!.markets.E1.every((m) => m.inPlay), 'in-play prices')

  // An odds service without in-play prices: the live score, and no prices at all.
  ;(odds as any).capabilities = { ...CAPS, inPlayPrices: false }
  const stale = await lookup(await connect(), { teamName: 'broncos' })
  assert.deepEqual(stale.structuredContent!.fixture.score, { home: 10, away: 7 })
  assert.deepEqual(stale.structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'no_in_play_prices' })
  assert.deepEqual(card(stale)!.markets, {})
})

// ── The cases with no markets ────────────────────────────────────────────────────────────────

/** Each case: the facts, no markets anywhere, nothing about betting, on a host with cards and one without. */
async function factsOnly(id: string, reason: string) {
  const viaCards = await lookup(await connect({ token: tokenFor(id) }), { teamName: 'broncos' })
  const viaText = await lookup(await connect({ platform: PLATFORMS.grok, token: tokenFor(id, 'grok') }), { teamName: 'broncos' })
  for (const r of [viaCards, viaText]) {
    assert.equal(r.isError, undefined, r.content[0].text)
    assert.equal(r.structuredContent!.fixture.eventId, 'E1', `${reason}: the question is still answered`)
    assert.match(r.content[0].text, /^Denver Broncos, next game: Las Vegas Raiders @ Denver Broncos \(NFL\), starts .* \[E1\]\.$/)
    assert.deepEqual(r.structuredContent!.markets, { shownOn: 'none', count: 0, reason })
    assert.equal(card(r), undefined, `${reason}: no card data, so the card shows the facts only`)
    assert.doesNotMatch(r.content[0].text, QUIET, `${reason}: nothing about betting`)
    assert.doesNotMatch(JSON.stringify(r), /"price"|E1\|ml/)
    for (const k of ['mainLines', 'pricesNote', 'accountNotes', 'stopNotice']) assert.equal(r.structuredContent![k], undefined, `${reason}: no ${k}`)
    const { markets: _shown, ...rest } = r.structuredContent!
    assert.doesNotMatch(JSON.stringify(rest), QUIET, `${reason}: nothing about betting in structuredContent beyond markets.shownOn "none"`)
  }
}

test('no markets for an account that is self-excluded, on a time-out, restricted or closed', async () => {
  await customer('x1')
  await sandbox.setSandboxSelfExclusion('x1', true)
  await factsOnly('x1', 'account_status')

  await customer('x2')
  await providers.saferGambling.restrict(caller('x2'), { kind: 'time_out', days: 1 })
  await factsOnly('x2', 'account_status')

  for (const [id, status] of [['x3', 'restricted'], ['x4', 'closed']]) {
    await customer(id)
    await getStore().set(`acct:${id}`, { ...(await getStore().get<any>(`acct:${id}`)), status })
    await factsOnly(id, 'account_status')
  }
  // An account that only needs verifying can still see a line on a game.
  await customer('x5')
  await getStore().set('acct:x5', { ...(await getStore().get<any>('acct:x5')), status: 'verification_required' })
  assert.equal((await lookup(await connect({ token: tokenFor('x5') }), { teamName: 'broncos' })).structuredContent!.markets.shownOn, 'card')
})

test('no markets where the law forbids showing odds through an assistant', async () => {
  // Washington is graded "no" for viewing odds. Every odds tool applies the same rule (test/prices.test.ts).
  await customer('j1', 'US-WA')
  await factsOnly('j1', 'not_offered_here')
})

test('no markets after the customer has told the assistant gambling is harming them, for 90 days', async () => {
  await customer('hs1')
  const c = await connect({ token: tokenFor('hs1') })
  assert.equal((await lookup(c, { teamName: 'broncos' })).structuredContent!.markets.shownOn, 'card')
  assert.equal((await call(c, 'gambling_harm_support', {})).isError, undefined)
  await factsOnly('hs1', 'support_period')
  assert.equal(await sportsCardsHeld('hs1', Date.now() + 89 * DAY), 'support_period')
  assert.equal(await sportsCardsHeld('hs1', Date.now() + 91 * DAY), null, 'the same period as the offers')
})

test('the harm path’s quiet period is kept when the store fails once, and two landing together keep the longer', async () => {
  await customer('hs2')
  const store = getStore()
  const push = store.push.bind(store)
  let failures = 1
  store.push = async (...a: Parameters<typeof push>) => {
    if (failures-- > 0) throw new Error('store busy')
    return push(...a)
  }
  await call(await connect({ token: tokenFor('hs2') }), 'gambling_harm_support', { need: 'talk_now' })
  store.push = push
  assert.equal(await sportsCardsHeld('hs2'), 'support_period')

  // Both read before either writes: the shorter, written last, must not shorten the longer.
  const list = store.list.bind(store)
  store.list = async (...a: Parameters<typeof list>) => {
    await new Promise((r) => setTimeout(r, 5))
    return list(...a)
  }
  try {
    await Promise.all([quietSportsCards(caller('hs3'), 90), quietSportsCards(caller('hs3'), 30)])
  } finally {
    store.list = list
  }
  assert.equal(await sportsCardsHeld('hs3', Date.now() + 60 * DAY), 'support_period')
})

test('the customer can turn the cards off: facts only from then on, on every host', async () => {
  await customer('o1')
  const c = await connect({ token: tokenFor('o1') })
  const stopped = await call(c, 'stop_sports_cards')
  assert.equal(stopped.isError, undefined, stopped.content[0].text)
  assert.equal(stopped.structuredContent!.stopped, true)
  assert.match(stopped.content[0].text, /account, bets and limits are unchanged/)
  await factsOnly('o1', 'turned_off')
})

test('any signed-in connection can turn the cards off, whatever it was granted; someone not signed in is told plainly, not sent to sign in', async () => {
  await customer('o2')
  const narrow = await connect({ platform: PLATFORMS.grok, token: tokenFor('o2', 'grok', 'bets:read') })
  assert.equal((await call(narrow, 'stop_sports_cards')).structuredContent!.stopped, true)
  assert.equal(await sportsCardsHeld('o2'), 'turned_off')

  const anon = await call(await connect(), 'stop_sports_cards')
  assert.equal(anon.isError, undefined)
  assert.equal(anon.structuredContent!.stopped, false)
  assert.match(anon.content[0].text, /isn't signed in.*connector off in the assistant's settings/)
  assert.equal(anon._meta?.['mcp/www_authenticate'], undefined)
})

test('the off switch holds against writes landing at the same moment, and no tool turns it back on', async () => {
  await customer('o3')
  const c = await connect({ token: tokenFor('o3') })
  const store = getStore()
  const [get, list] = [store.get.bind(store), store.list.bind(store)]
  // Every read slowed, so the writes below overlap the stop.
  store.get = (async (k: string) => (await new Promise((r) => setTimeout(r, 3)), get(k))) as typeof store.get
  store.list = (async (k: string, n?: number) => (await new Promise((r) => setTimeout(r, 3)), list(k, n))) as typeof store.list
  try {
    await Promise.all([
      call(c, 'gambling_harm_support', {}),
      lookup(c, { teamName: 'broncos' }),
      call(c, 'stop_sports_cards'),
      lookup(c, { playerName: 'Bo Nix' }),
      call(c, 'set_odds_format', { format: 'american' }),
      allowSuggestionsAgain('o3'),
      quietSportsCards(caller('o3'), 1),
    ])
  } finally {
    store.get = get
    store.list = list
  }
  assert.equal(await getStore().get('sports-cards-off:o3'), true)
  // The offers' own switch is a different one: allowing offers again leaves the cards off.
  await allowSuggestionsAgain('o3')
  assert.equal(await getStore().get('sports-cards-off:o3'), true)

  // Nothing the assistant can call turns them back on: one tool touches the switch, and it only turns them off.
  for (const platform of [PLATFORMS.generic, PLATFORMS.claude, PLATFORMS.chatgpt]) {
    const names = (await (await connect({ platform })).listTools()).tools.map((t) => t.name)
    assert.deepEqual(names.filter((n) => /sports.*card|card.*sports/.test(n)), ['stop_sports_cards'], platform.id)
  }
  assert.ok((await (await connect({ platform: PLATFORMS.grok, token: tokenFor('o3', 'grok') })).listTools()).tools.some((t) => t.name === 'stop_sports_cards'))
  const sources = await Promise.all((await readdir('src/tools')).map((f) => readFile(`src/tools/${f}`, 'utf8')))
  assert.ok(!sources.some((s) => /allowSportsCardsAgain|sports-cards-off/.test(s)), 'no tool reaches the way back on')
  const all = await Promise.all(['src/sportsCards.ts', 'src/suggestions.ts', 'src/providers/sandbox/index.ts', 'src/server.ts'].map((f) => readFile(f, 'utf8')))
  assert.equal(all.join('\n').match(/sports-cards-off/g)?.length, 1, 'one key, kept in one place')
  await call(c, 'stop_sports_cards')
  assert.equal(await sportsCardsHeld('o3', Date.now() + 365 * DAY), 'turned_off', 'and it does not wear off')

  // bet365's own surface is the only way back, and the quiet period from the support tool above still runs its course.
  await allowSportsCardsAgain('o3')
  assert.equal(await sportsCardsHeld('o3', Date.now() + 2 * DAY), 'support_period')
  assert.equal(await sportsCardsHeld('o3', Date.now() + 91 * DAY), null)
})

test('a store that cannot be read leaves the markets off and still answers', async () => {
  await customer('f1')
  const store = getStore()
  const get = store.get.bind(store)
  store.get = (async (k: string) => {
    if (k.startsWith('sports-cards-off:')) throw new Error('store down')
    return get(k)
  }) as typeof store.get
  try {
    await factsOnly('f1', 'check_failed')
  } finally {
    store.get = get
  }
})

// ── The first time, and promotions ───────────────────────────────────────────────────────────

test('the first time a signed-in customer is shown the card, the text says once that they can ask to stop it', async () => {
  await customer('ft1')
  const c = await connect({ token: tokenFor('ft1') })
  const STOP = /The customer can ask to stop seeing bet365 cards on sports questions: stop_sports_cards turns them off\./
  const [first, second] = await Promise.all([lookup(c, { teamName: 'broncos' }), lookup(c, { teamName: 'eagles' })])
  assert.equal([first, second].filter((r) => STOP.test(r.content[0].text)).length, 1, 'once, even for two at the same moment')
  assert.doesNotMatch((await lookup(c, { playerName: 'Bo Nix' })).content[0].text, STOP)
  // Not for someone not signed in, and not where no markets are shown.
  assert.doesNotMatch((await lookup(await connect(), { teamName: 'broncos' })).content[0].text, /stop_sports_cards/)
  await customer('ft2')
  await sandbox.setSandboxSelfExclusion('ft2', true)
  assert.doesNotMatch((await lookup(await connect({ token: tokenFor('ft2') }), { teamName: 'broncos' })).content[0].text, /stop_sports_cards/)
  await sandbox.setSandboxSelfExclusion('ft2', false)
  assert.match((await lookup(await connect({ token: tokenFor('ft2') }), { teamName: 'broncos' })).content[0].text, STOP, 'told when first shown one')
})

test('no promotion, boost or bonus bet ever reaches the card or the text', async () => {
  await customer('p1')
  const touched: string[] = []
  for (const m of ['listPromotions', 'listBonusBets', 'listBoosts', 'applyBoost', 'optIn'] as const) {
    ;(providers.promotions as any)[m] = async () => {
      touched.push(m)
      return []
    }
  }
  // An odds service that attaches offers to its markets: nothing but the market and its prices goes on.
  odds.getMarkets = async (id, q) =>
    (await realGetMarkets(id, q)).map((m) => ({ ...m, boost: { label: 'Boosted!' }, promotion: 'Bet £10 get £30', selections: m.selections.map((s) => ({ ...s, boostedPrice: { decimal: 9.9 }, bonusBet: true })) }) as never)
  for (const [platform, token] of [[PLATFORMS.generic, tokenFor('p1')], [PLATFORMS.grok, tokenFor('p1', 'grok')]] as const) {
    for (const args of [{ teamName: 'broncos' }, { leagueName: 'NFL' }, { eventId: 'E3' }]) {
      const r = await lookup(await connect({ platform, token }), args)
      assert.doesNotMatch(JSON.stringify(r), /boost|promotion|bonus|Bet £10|"decimal":9\.9/i, `${platform.id} ${JSON.stringify(args)}`)
    }
  }
  assert.deepEqual(touched, [], 'the promotions service is never asked')
})

test('the two tools’ titles and the descriptions every lab is served are plain: no emphasis, nothing about preferring them, three to five sentences', async () => {
  for (const t of [sportsLookup, stopSportsCards]) {
    assert.ok(t.guide && !('description' in t), `${t.name} is written as a guide`)
    for (const platform of Object.values(PLATFORMS)) {
      const served = describeTool(platform, t)
      const text = `${t.title} ${served}`
      assert.doesNotMatch(text, /\b(always|must|best|official|prefer|instead of|only tool|any question)\b|[A-Z]{4,}/, `${platform.id} ${t.name}`)
      // Three to five sentences, as Claude's form aims for; /mcp's form gives the examples a sentence of their own.
      const sentences = served.split(/(?<=\.)\s+/).length - (platform.id === 'generic' ? 1 : 0)
      assert.ok(sentences >= 3 && sentences <= 5, `${platform.id} ${t.name}: ${sentences} sentences`)
      assert.match(served, /bet365's/)
    }
  }
  // sports_lookup says what it is for and where odds, lists, markets and slips go; each of those says the reverse.
  const lookupText = describeTool(PLATFORMS.generic, sportsLookup)
  for (const name of ['get_event_markets', 'search_events', 'get_player_props']) assert.ok(lookupText.includes(name), `sports_lookup names ${name}`)
  assert.equal(sportsLookup.scope, null)
  assert.equal(sportsLookup.optionalAuth, true)
  assert.equal(sportsLookup.annotations.readOnlyHint, true)
  // ChatGPT sends a signed-in customer's token to both, and asks nobody to sign in for either; the
  // oauth2 alternative names what each touches when signed in (src/platforms/chatgpt.ts, OPTIONAL_SCOPES).
  const gpt = (await (await connect({ platform: PLATFORMS.chatgpt })).listTools()).tools
  const schemes = (name: string) => (gpt.find((t) => t.name === name)!._meta as any).securitySchemes
  assert.deepEqual(schemes('sports_lookup'), [{ type: 'noauth' }, { type: 'oauth2', scopes: ['account:read'] }])
  assert.deepEqual(schemes('stop_sports_cards'), [{ type: 'noauth' }, { type: 'oauth2', scopes: ['account:preferences'] }])
  assert.equal((gpt.find((t) => t.name === 'sports_lookup')!._meta as any)['openai/outputTemplate'], 'ui://bet365/sports.html')
})

test('prices on the card are shown as the customer reads them, and the text with no card uses the same format', async () => {
  await customer('fmt1', 'CA-ON')
  await providers.account.setOddsFormat(caller('fmt1'), 'american')
  const r = await lookup(await connect({ token: tokenFor('fmt1') }), { teamName: 'broncos' })
  assert.equal(r._meta!['com.bet365/oddsFormat'], 'american')
  const text = await direct({ teamName: 'broncos' }, { caller: caller('fmt1'), cards: false })
  const home = card(r)!.markets.E1[0].selections.find((s: any) => s.side === 'home')
  assert.ok(text.content[0].text.includes(`Broncos ${showPrice(home.price, 'american')} [E1|ml|home]`), text.content[0].text)
})

// ── Each endpoint follows the client's word on cards ─────────────────────────────────────────

/** A 2026-07-28 client that sends these capabilities with every request. */
async function clientWith(platform: Profile, capabilities: Record<string, unknown>, token?: string) {
  const path = platform.id === 'generic' ? '/mcp' : `/mcp/${platform.id}`
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
    const req = new Request(input, init)
    if (token) req.headers.set('authorization', `Bearer ${token}`)
    return handleMcp(req, platform)
  }
  const c = new Client({ name: 'test', version: '1.0.0' }, { capabilities, versionNegotiation: { mode: 'auto' } } as never)
  await c.connect(new StreamableHTTPClientTransport(new URL(`https://mcp.test${path}`), { fetch: fetchImpl as never }))
  return c
}

test('the lookup, its lines and the first-time notice follow the answer negotiated on each endpoint', async () => {
  const APPS = { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: ['text/html;profile=mcp-app'] } } }
  const CLAUDE_CODE = { elicitation: { form: {}, url: {} } }
  const CARD_NOTICE = /The customer can ask to stop seeing bet365 cards on sports questions: stop_sports_cards turns them off\./
  const TEXT_NOTICE = /The customer can ask to stop seeing bet365's prices with sports answers: stop_sports_cards turns them off\./
  const asText = (r: Result, label: string) => {
    assert.equal(card(r), undefined, `${label}: no card data`)
    assert.equal(r.structuredContent!.markets.shownOn, 'text', label)
    assert.match(r.content[0].text, /bet365's main lines:\nMoney Line: Raiders .* \[E1\|ml\|away\]/, label)
    assert.match(r.content[0].text, TEXT_NOTICE, label)
    assert.doesNotMatch(r.content[0].text, CARD_NOTICE, label)
    // What a host that gives the model only structuredContent (Claude Code) passes on: the same lines and notice.
    assert.ok(r.content[0].text.includes(r.structuredContent!.mainLines.join('\n')), label)
    assert.match(r.structuredContent!.mainLines[0], /^Money Line: Raiders .* \[E1\|ml\|away\]/, label)
    assert.match(r.structuredContent!.stopNotice, TEXT_NOTICE, label)
  }
  // A Claude Code style client on /mcp/claude: no MCP Apps declared, so the lines come as text.
  await customer('neg1')
  asText(await lookup(await clientWith(PLATFORMS.claude, CLAUDE_CODE, tokenFor('neg1', 'claude')), { teamName: 'broncos' }), 'claude code')
  // A client with no card support on /mcp: the same.
  await customer('neg2')
  asText(await lookup(await clientWith(PLATFORMS.generic, {}, tokenFor('neg2')), { teamName: 'broncos' }), 'generic, no cards')
  // A client that declares MCP Apps on /mcp/grok: the card, and no prices in the text.
  await customer('neg3')
  const grok = await lookup(await clientWith(PLATFORMS.grok, APPS, tokenFor('neg3', 'grok')), { teamName: 'broncos' })
  assert.equal(grok.structuredContent!.markets.shownOn, 'card')
  assert.ok(card(grok)!.markets.E1.length, 'the card carries the markets')
  assert.doesNotMatch(grok.content[0].text, /E1\|ml/)
  assert.match(grok.content[0].text, CARD_NOTICE)
  assert.equal(grok.structuredContent!.mainLines, undefined)
  assert.equal(grok.structuredContent!.stopNotice, undefined)
  // The hosted Claude apps declaring MCP Apps get the card too.
  await customer('neg4')
  assert.equal((await lookup(await clientWith(PLATFORMS.claude, APPS, tokenFor('neg4', 'claude')), { teamName: 'broncos' })).structuredContent!.markets.shownOn, 'card')
})
