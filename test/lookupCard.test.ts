// The sports card as it ships: the built widget bundle (`npm run widgets`) run in a VM with a
// stand-in host, as in cards.test.ts, fed what sports_lookup returns.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { WIDGET_JS } from '../src/widgets/generated'
import { SAMPLES } from '../src/site/samples'
import { call, connect, reset } from './helpers'

type Any = Record<string, any>

/** One card in a sandboxed page. Every request it makes of the host is recorded. */
function card(widget: string) {
  const asked: { method: string; params: Any }[] = []
  const root: Any = { innerHTML: '', addEventListener: (type: string, fn: (e: unknown) => void) => type === 'click' && (clicks = fn) }
  let clicks: (e: unknown) => void = () => {}
  let receive: (e: unknown) => void = () => {}
  const parent = {
    postMessage(msg: Any) {
      if (msg.id == null || !msg.method) return
      if (msg.method !== 'ui/initialize') asked.push({ method: msg.method, params: msg.params })
      setImmediate(() => receive({ source: parent, data: { jsonrpc: '2.0', id: msg.id, result: {} } }))
    },
  }
  const window: Any = { parent, addEventListener: (type: string, fn: (e: unknown) => void) => type === 'message' && (receive = fn) }
  vm.runInNewContext(WIDGET_JS, {
    window,
    document: { getElementById: () => root, body: { dataset: { widget } }, documentElement: { dataset: {}, style: { setProperty() {} }, getBoundingClientRect: () => ({ height: 1 }) } },
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: () => 0,
    ResizeObserver: class {
      observe() {}
    },
    console,
  })
  return {
    root,
    asked,
    render: (data: Any, meta?: Any) => window.bet365Render(data, false, meta, { structuredContent: data, _meta: meta, content: [] }),
    gallery: (sample: unknown) => window.bet365Render(sample),
    click: async (dataset: Any) => {
      clicks({ target: { closest: () => ({ dataset }) } })
      await new Promise((r) => setImmediate(r))
    },
  }
}

const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const asks = (html: string) => [...html.matchAll(/data-ask="([^"]*)"/g)].map((m) => m[1].replace(/&#39;/g, "'"))
const LOGO = /<img src="data:image\/png/

const fixture = (over: Any = {}) => ({ eventId: 'E1', name: 'Las Vegas Raiders @ Denver Broncos', sport: 'american_football', league: 'NFL', home: 'Denver Broncos', away: 'Las Vegas Raiders', startsAt: '2026-11-22T21:05:00Z', localStartTime: 'Sun, Nov 22, 4:05 PM EST', status: 'pre_match', ...over })
const price = (decimal: number, american: string, fractional: string) => ({ decimal, american, fractional })
const ml = { id: 'E1:ml', eventId: 'E1', type: 'moneyline', name: 'Money Line', status: 'open', isMainLine: true, inPlay: false, selections: [{ id: 'a', name: 'Raiders', label: 'Las Vegas Raiders to win', price: price(5.5, '+450', '9/2'), status: 'open' }, { id: 'h', name: 'Broncos', label: 'Denver Broncos to win', price: price(1.16, '-625', '4/25'), status: 'open' }] }
const prop = { id: 'E1:prop', eventId: 'E1', type: 'player_prop', name: 'Bo Nix TD Passes Over/Under 1.5', stat: 'TD Passes', line: 1.5, player: { name: 'Bo Nix' }, status: 'open', inPlay: false, selections: [{ id: 'o', name: 'Over 1.5', label: 'Bo Nix Over 1.5 TD Passes', price: price(2.25, '+125', '5/4'), status: 'open' }] }
const data = (over: Any = {}) => ({ matched: { kind: 'team', name: 'Denver Broncos' }, fixture: fixture(), fixtures: [], otherMatches: [], didYouMean: [], timeZone: 'America/New_York', markets: { shownOn: 'card', count: 1 }, ...over })
const meta = (markets: Any, over: Any = {}) => ({ 'com.bet365/card': { markets, priceRegion: 'Synthetic demo', inPlayPrices: true, notes: [], ...over }, 'com.bet365/oddsFormat': 'american' })

test('before the game: the answer first, then the main markets in the customer’s odds format, team news, the footer and the quiet control', async () => {
  const c = card('sports')
  c.render(data(), meta({ E1: [ml] }, { helpline: { name: '1-800-GAMBLER', phone: '1-800-426-2537' } }))
  const html = c.root.innerHTML
  const text = plain(html)
  assert.match(html, LOGO)
  assert.ok(text.indexOf('Denver Broncos') < text.indexOf('Las Vegas Raiders @ Denver Broncos') && text.indexOf('Sun, Nov 22, 4:05 PM EST') < text.indexOf('Money Line'), 'the answer leads')
  assert.match(text, /Next game/)
  assert.match(text, /Raiders \+450 Broncos -625/, 'American, as the customer reads them')
  assert.match(text, /Prices: Synthetic demo\. Odds can change\. Help: 1-800-GAMBLER 1-800-426-2537/)
  assert.deepEqual(asks(html), ['Check the latest team news for Las Vegas Raiders @ Denver Broncos', 'Please stop showing me bet365 cards when I ask about sports'])
  assert.match(text, /Don't show these cards/)

  // Tapping a price puts a sentence in the customer's message box; it never calls a tool.
  await c.click({ say: 'Denver Broncos to win' })
  await c.click({ ask: 'Please stop showing me bet365 cards when I ask about sports' })
  assert.deepEqual(c.asked.map((a) => [a.method, a.params.content?.[0]?.text]), [
    ['ui/message', 'Add Denver Broncos to win to a bet slip'],
    ['ui/message', 'Please stop showing me bet365 cards when I ask about sports'],
  ])
})

test('a live game: LIVE with the score in the order the game is named, and the clock; no team news', () => {
  const c = card('sports')
  c.render(data({ fixture: fixture({ status: 'in_play', score: { home: 10, away: 7 }, clock: '08:12', period: 'Q2' }) }), meta({ E1: [{ ...ml, inPlay: true }] }))
  const text = plain(c.root.innerHTML)
  assert.match(text, /Playing now/)
  assert.match(text, /LIVE Las Vegas Raiders 7 · Denver Broncos 10 · Q2 08:12/)
  assert.match(c.root.innerHTML, /class="live">LIVE/)
  assert.doesNotMatch(text, /team news/)
  assert.match(text, /Raiders \+450/)
})

test('a player: that player’s markets for the game, named by the stat', () => {
  const c = card('sports')
  c.render(data({ matched: { kind: 'player', name: 'Bo Nix' } }), meta({ E1: [prop] }))
  const text = plain(c.root.innerHTML)
  assert.match(text, /^Bo Nix Next game Las Vegas Raiders @ Denver Broncos/)
  assert.match(text, /TD Passes 1\.5 Over 1\.5 \+125/)
})

test('a league: each game, live first, with its headline prices', () => {
  const c = card('sports')
  const games = [fixture({ eventId: 'E2', name: 'Pittsburgh Steelers @ Philadelphia Eagles', home: 'Philadelphia Eagles', away: 'Pittsburgh Steelers', status: 'in_play', score: { home: 3, away: 0 } }), fixture()]
  c.render(data({ matched: { kind: 'league', name: 'NFL' }, fixture: null, fixtures: games }), meta({ E1: [ml] }))
  const text = plain(c.root.innerHTML)
  assert.match(text, /NFL 1 live · 1 coming up/)
  assert.match(text, /Pittsburgh Steelers @ Philadelphia Eagles NFL · LIVE Pittsburgh Steelers 0 · Philadelphia Eagles 3 Las Vegas Raiders @ Denver Broncos NFL · Sun, Nov 22, 4:05 PM EST Raiders \+450/)
})

test('with the markets held back, the card shows the fixture and the score only: no logo, no prices, nothing about betting', () => {
  assert.doesNotMatch(card('sports').root.innerHTML, LOGO, 'not even while it loads')
  for (const f of [fixture(), fixture({ status: 'in_play', score: { home: 10, away: 7 }, clock: '08:12' })] as Any[]) {
    const c = card('sports')
    // What the server sends then: the facts, and no card data (only the odds format every card gets).
    c.render(data({ fixture: f, markets: { shownOn: 'none', count: 0, reason: 'support_period' } }), { 'com.bet365/oddsFormat': 'american' })
    const html = c.root.innerHTML
    assert.doesNotMatch(html, LOGO)
    assert.doesNotMatch(plain(html), /bet365|odds|price|bet\b|help|card|team news|support|Money Line|\+450/i)
    assert.deepEqual(asks(html), [])
    assert.match(plain(html), /Denver Broncos .*Las Vegas Raiders @ Denver Broncos NFL/)
    if (f.score) assert.match(plain(html), /LIVE Las Vegas Raiders 7 · Denver Broncos 10 · 08:12/)
  }
})

test('nothing found, or a near miss, says so', () => {
  const c = card('sports')
  c.render(data({ matched: null, fixture: null, didYouMean: ['Bo Nix', 'Bo Jackson'], markets: { shownOn: 'none', count: 0, reason: 'none_listed' } }), meta({}))
  assert.match(plain(c.root.innerHTML), /No exact match\. Did you mean Bo Nix, Bo Jackson\?/)
  c.render(data({ matched: null, fixture: null, markets: { shownOn: 'none', count: 0, reason: 'none_listed' } }), meta({}))
  assert.match(plain(c.root.innerHTML), /No live or upcoming game found\./)
})

test('everything put on the card is escaped', () => {
  const x = '<img src=x onerror=alert(1)>'
  const hostile = {
    ...ml,
    name: x,
    selections: [{ id: x, name: x, label: `${x}"`, price: { decimal: x, american: x, fractional: x }, status: 'open' }],
  }
  const variants = [
    data({ matched: { kind: 'team', name: x }, fixture: fixture({ name: x, league: x, localStartTime: x }) }),
    data({ matched: { kind: 'player', name: x }, fixture: fixture({ name: `${x} @ ${x}`, home: x, away: x, league: x, status: 'in_play', score: { home: x, away: x }, clock: x, period: x }) }),
    data({ matched: { kind: 'league', name: x }, fixture: null, fixtures: [fixture({ name: x, league: x, localStartTime: x })] }),
    data({ matched: null, fixture: null, didYouMean: [x] }),
  ]
  for (const d of variants)
    for (const m of [meta({ E1: [hostile, { ...prop, stat: x, line: x, selections: hostile.selections }] }, { priceRegion: x, notes: [x], helpline: { name: x, phone: x, url: x } }), undefined]) {
      const c = card('sports')
      c.render(d, m)
      assert.doesNotMatch(c.root.innerHTML, /<img src=x/)
      assert.doesNotMatch(c.root.innerHTML, /"[^"]*"\s+onerror/, 'no attribute broken out of')
    }
})

test('nothing about promotions reaches the card, whatever the card data carries', () => {
  const c = card('sports')
  const boosted = { ...ml, boost: { label: 'Bet Boost' }, selections: ml.selections.map((s) => ({ ...s, boostedPrice: price(9.9, '+890', '89/10') })) }
  c.render(data(), meta({ E1: [boosted] }, { promotions: [{ title: 'Parlay Boost' }], bonusBets: [{ amount: { display: '$10.00' } }] }))
  assert.doesNotMatch(plain(c.root.innerHTML), /boost|promotion|bonus|\+890|\$10\.00/i)
})

test('what the server sends renders on the card, and the gallery sample is a whole result', async () => {
  reset()
  const r = await call(await connect(), 'sports_lookup', { teamName: 'broncos' })
  const c = card('sports')
  c.render(r.structuredContent!, r._meta)
  const text = plain(c.root.innerHTML)
  assert.match(text, /Denver Broncos Next game Las Vegas Raiders @ Denver Broncos NFL/)
  assert.match(text, /Raiders 5\.50 Broncos 1\.16/, 'decimal for someone not signed in')

  const g = card('sports')
  g.gallery(SAMPLES.sports)
  assert.match(plain(g.root.innerHTML), /Denver Broncos .*Money Line Raiders 5\.50 Broncos 1\.16 .*Spread/)
})
