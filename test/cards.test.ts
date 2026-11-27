// The cards as they ship: the built widget bundle (`npm run widgets`) run in a VM with a stand-in
// host, so what a card shows for a refused, unconfirmed or stale bet is checked on the real code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { WIDGET_JS } from '../src/widgets/generated'
import { betOutcome } from '../src/betting/quote'

type Any = Record<string, any>
/** A host's answer; `later` holds the request until the test releases it (`release`). */
type Host = (method: string, params: Any) => { result?: Any; error?: { message: string }; later?: true } | undefined

/** One card in a sandboxed page, with a host that answers its requests through `host` (or not at all). */
function card(widget: string, host: Host = () => ({ result: {} }), init: Any = {}) {
  const root: Any = {
    innerHTML: '',
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'click' && (clicks = fn),
    insertAdjacentHTML(where: string, html: string) {
      this.innerHTML = where === 'afterbegin' ? html + this.innerHTML : this.innerHTML + html
    },
  }
  let clicks: (e: unknown) => void = () => {}
  let receive: (e: unknown) => void = () => {}
  const intervals = new Map<number, () => Promise<void>>()
  const timeouts = new Map<number, () => void>()
  const parent = {
    postMessage(msg: Any) {
      if (msg.id != null && !msg.method) {
        hostReplies.set(msg.id, msg)
        return
      }
      if (msg.id == null || !msg.method) return
      const answer = msg.method === 'ui/initialize' ? { result: init } : host(msg.method, msg.params)
      if (answer?.later) held.push(msg.id)
      else if (answer) setImmediate(() => receive({ source: parent, data: { jsonrpc: '2.0', id: msg.id, ...answer } }))
    },
  }
  const hostReplies = new Map<number, Any>()
  const held: number[] = []
  let hostReqId = 9000
  const window: Any = { parent, addEventListener: (type: string, fn: (e: unknown) => void) => type === 'message' && (receive = fn) }
  let next = 1
  vm.runInNewContext(WIDGET_JS, {
    window,
    document: { getElementById: () => root, body: { dataset: { widget } }, documentElement: { dataset: {}, style: { setProperty() {} }, getBoundingClientRect: () => ({ height: 1 }) } },
    setInterval: (fn: () => Promise<void>) => (intervals.set(next, fn), next++),
    clearInterval: (id: number) => intervals.delete(id),
    setTimeout: (fn: () => void) => (timeouts.set(next, fn), next++),
    clearTimeout: (id: number) => timeouts.delete(id),
    ResizeObserver: class {
      observe() {}
    },
    console,
  })
  const settle = () => new Promise((r) => setImmediate(r)).then(() => new Promise((r) => setImmediate(r)))
  return {
    root,
    render: (data: Any | undefined, isError?: boolean, meta?: Any, result?: Any) =>
      window.bet365Render(data, isError, meta, result ?? { structuredContent: data, isError, _meta: meta, content: [] }),
    click: async (dataset: Any) => (clicks({ target: { closest: () => ({ dataset }) } }), settle()),
    /** One tick of the card's polling: false once it has stopped. */
    async tick() {
      const [fn] = intervals.values()
      if (!fn) return false
      await fn()
      await settle()
      return true
    },
    expireRequests: () => {
      const due = [...timeouts.values()]
      timeouts.clear()
      due.forEach((fn) => fn())
    },
    /** Sends a Host -> View JSON-RPC request (such as `tools/list`, `tools/call`, or `ui/resource-teardown`). */
    async sendFromHost(method: string, params: Any = {}) {
      const id = ++hostReqId
      receive({ source: parent, data: { jsonrpc: '2.0', id, method, params } })
      await settle()
      return hostReplies.get(id)
    },
    /** Sends a Host -> View JSON-RPC notification (such as `ui/notifications/tool-input-partial`). */
    notifyFromHost(method: string, params: Any = {}) {
      receive({ source: parent, data: { jsonrpc: '2.0', method, params } })
    },
    /** Answers the `n`th request held back by `later`, in whatever order the test likes. */
    async release(n: number, result: Any) {
      receive({ source: parent, data: { jsonrpc: '2.0', id: held[n], result } })
      await settle()
    },
    async rejectHeld(n: number, message: string) {
      receive({ source: parent, data: { jsonrpc: '2.0', id: held[n], error: { code: -32603, message } } })
      await settle()
    },
    settle,
  }
}

const title = (html: string) => /class="title">([^<]*)</.exec(html)?.[1]
const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'")
const bet = (status: string) => ({ betId: 'B1', reference: 'REF0000001', betType: 'single', status, legs: [{ label: 'Broncos to win', price: { decimal: 1.16 } }], stake: { display: '£10.00' }, potentialReturn: { display: '£11.60' } })

test('the receipt card calls a bet what its status at bet365 says, the same way the server does', async () => {
  for (const status of ['open', 'pending', 'rejected', 'won', 'cashed_out']) {
    const c = card('receipt')
    const server = betOutcome(bet(status) as never)
    c.render({ status: server.status, bet: bet(status), message: server.text })
    assert.equal(title(c.root.innerHTML), server.title, status)
    if (server.status !== 'placed') assert.ok(plain(c.root.innerHTML).includes(server.text), status)
  }
  // A failed result that carries the refused bet is never "Bet placed".
  const c = card('receipt')
  c.render({ status: 'failed', bet: bet('rejected'), message: 'bet365 did not accept bet REF0000001. Nothing was staked.' })
  assert.doesNotMatch(c.root.innerHTML, /Bet placed/)
})

test('the receipt card says a bet sent with its answer lost is not confirmed, and keeps checking', async () => {
  let answer: Any = { status: 'unresolved', message: "bet365 hasn't confirmed whether this bet was placed." }
  const c = card('receipt', (method) => (method === 'tools/call' ? { result: { structuredContent: answer } } : undefined))
  c.render({ status: 'pending_approval', quote: { quoteId: 'Q1', legs: [{ label: 'Broncos to win' }], totalStake: { display: '£10.00' }, potentialReturn: { display: '£11.60' } }, approveUrl: 'https://mcp.test/confirm/Q1?t=x', message: '' })
  await c.tick()
  assert.equal(title(c.root.innerHTML), 'Not confirmed')
  assert.match(plain(c.root.innerHTML), /hasn't confirmed/)
  assert.doesNotMatch(c.root.innerHTML, /Nothing is placed until approval completes/)
  answer = { status: 'placed', bet: bet('open'), message: 'open' }
  assert.equal(await c.tick(), true, 'still checking while unresolved')
  assert.equal(title(c.root.innerHTML), 'Bet placed')
  assert.equal(await c.tick(), false, 'stops once it is settled')
})

test('the receipt card says when it has stopped checking, instead of "Approval pending" for good', async () => {
  const c = card('receipt', (method) => (method === 'tools/call' ? { result: { structuredContent: { status: 'pending_approval' } } } : undefined))
  c.render({ status: 'pending_approval', quote: { quoteId: 'Q1', legs: [], totalStake: {}, potentialReturn: {} }, approveUrl: 'https://mcp.test/confirm/Q1?t=x', message: '' })
  while (await c.tick());
  assert.doesNotMatch(c.root.innerHTML, /Approval pending/)
  assert.match(plain(c.root.innerHTML), /stopped checking.*Ask for the bet's status/)
})

test('an event that fails to open, by error, refusal or time-out, says so on the card', async () => {
  const events = { events: [{ id: 'E1', name: 'Raiders @ Broncos', status: 'pre_match', startsAt: new Date().toISOString(), league: { name: 'NFL' } }] }
  const refused = card('events', (method) => (method === 'tools/call' ? { error: { message: 'Host refused the call' } } : undefined))
  refused.render(events)
  await refused.click({ event: 'E1' })
  assert.match(refused.root.innerHTML, /class="notice">That event could not be opened/)
  const silent = card('events', () => undefined)
  silent.render(events)
  await silent.click({ event: 'E1' })
  silent.expireRequests()
  await silent.settle()
  assert.match(silent.root.innerHTML, /class="notice">That event could not be opened/)
})

test('a pending Edit Bet or Auto Cash Out change is titled for what was asked, not "Approve cash out"', () => {
  for (const [kind, expected] of [['edit', 'Approve edit'], ['auto_cash_out', 'Approve Auto Cash Out'], ['cash_out', 'Approve cash out']]) {
    const c = card('bets')
    c.render({ status: 'pending_approval', kind, approveUrl: 'https://mcp.test/confirm/C1?t=x', message: 'Approve it on bet365.' })
    assert.equal(title(c.root.innerHTML), expected)
  }
})

test('live scores are escaped like everything else on a card', () => {
  const c = card('events')
  c.render({ events: [{ id: 'E1', name: 'Raiders @ Broncos', status: 'in_play', inPlay: { score: { away: '<img src=x onerror=alert(1)>', home: 3 } }, league: { name: 'NFL' } }] })
  assert.doesNotMatch(c.root.innerHTML, /<img src=x/)
  assert.match(c.root.innerHTML, /&lt;img src=x/)
})

test('when a host omits structuredContent, cards show the tool result text instead of false empty states', () => {
  for (const [widget, text, forbidden] of [
    ['sports', 'Las Vegas Raiders @ Denver Broncos (NFL, Sun, Nov 22, 4:05 PM EST)\nMoney Line: Raiders 5.20, Broncos 1.16', /No game found/],
    ['bets', 'REF0000001: Broncos to win, £10.00 to return £11.60', /No bets\./],
    ['promos', 'Football Acca Boost: up to 70% bonus on winning accumulators.', /No promotions right now/],
  ] as const) {
    const c = card(widget)
    const meta = widget === 'sports' ? { 'com.bet365/card': { markets: {} } } : {}
    c.render(undefined, false, meta, { content: [{ type: 'text', text }], _meta: meta })
    assert.doesNotMatch(c.root.innerHTML, forbidden, `${widget} must not render false empty copy`)
    assert.ok(plain(c.root.innerHTML).includes(text.split('\n')[0]), `${widget} renders the tool result text`)
    assert.match(c.root.innerHTML, /class="logo"/, `${widget} keeps header when card data is present`)
  }
  // Held-back sports result (no card meta and no structuredContent): text only, no bet365 logo.
  const held = card('sports')
  held.render(undefined, false, {}, { content: [{ type: 'text', text: 'Raiders @ Broncos' }], _meta: {} })
  assert.doesNotMatch(held.root.innerHTML, /class="logo"/)
  assert.match(plain(held.root.innerHTML), /Raiders @ Broncos/)
})

test('the betting review card renders ROI, win rate, CLV, standouts and breakdowns', () => {
  const c = card('bets')
  c.render({
    review: {
      from: '2026-07-01T00:00:00Z',
      to: '2026-11-24T23:59:59Z',
      bets: 120,
      staked: { minor: 100_000, currency: 'USD', display: '$1,000.00' },
      returned: { minor: 108_400, currency: 'USD', display: '$1,084.00' },
      net: { minor: 8_400, currency: 'USD', display: '$84.00' },
      won: 58,
      lost: 54,
      void: 2,
      cashedOut: 6,
      averageStake: { minor: 833, currency: 'USD', display: '$8.33' },
      closingPrice: { legs: 140, better: 84, worse: 56 },
      biggestWin: { reference: 'H1001', description: 'Parlay: Broncos + Bills', net: { minor: 14_200, currency: 'USD', display: '$142.00' }, placedAt: '2026-10-12T18:00:00Z' },
      biggestLoss: { reference: 'H1002', description: 'Single: Lakers -5.5', net: { minor: -5_000, currency: 'USD', display: '-$50.00' }, placedAt: '2026-11-01T20:00:00Z' },
      longestLosingRun: 6,
      breakdown: [
        { by: 'sport', label: 'Soccer', bets: 55, staked: { minor: 50_000, display: '$500.00' }, returned: { minor: 56_000, display: '$560.00' }, net: { minor: 6_000, display: '$60.00' }, won: 29, lost: 24 },
        { by: 'bet_type', label: 'Single', bets: 85, staked: { minor: 75_000, display: '$750.00' }, returned: { minor: 84_000, display: '$840.00' }, net: { minor: 9_000, display: '$90.00' }, won: 47, lost: 35 },
        { by: 'timing', label: 'Pre-match', bets: 102, staked: { minor: 85_000, display: '$850.00' }, returned: { minor: 94_000, display: '$940.00' }, net: { minor: 9_000, display: '$90.00' }, won: 50, lost: 45 },
        { by: 'timing', label: 'In-play', bets: 18, staked: { minor: 15_000, display: '$150.00' }, returned: { minor: 14_400, display: '$144.00' }, net: { minor: -600, display: '-$6.00' }, won: 8, lost: 9 },
      ],
      saferGamblingUrl: 'https://www.bet365.com',
    },
  })
  const text = plain(c.root.innerHTML)
  assert.equal(title(c.root.innerHTML), 'Betting review')
  assert.match(text, /\+8\.4%/)
  assert.match(text, /52%/)
  assert.match(text, /Beat close \(CLV\)\s*60%/)
  assert.match(text, /84\/140 legs/)
  assert.match(text, /Longest losing run\s*6 bets/)
  assert.match(text, /Biggest win/)
  assert.match(text, /Pre-match vs in-play/)
  assert.match(text, /Portfolio β/)
  assert.match(text, /Skill Z-Score/)
})

test('quant widgets: event workbench supports implied win %, beta, EV & Kelly lab, alt lines, line movement, fullscreen, and model context sync', async () => {
  const calls: { method: string; params: Any }[] = []
  const c = card('event', (method, params) => {
    calls.push({ method, params })
    if (method === 'ui/request-display-mode') return { result: { mode: params.mode } }
    if (method === 'tools/call' && params.name === 'get_alternate_lines') {
      return {
        result: {
          structuredContent: {
            markets: [
              { id: 's1', type: 'spread', name: 'Spread', line: -3.5, isMainLine: false, status: 'open', selections: [{ id: 'a1', name: 'Lions -3.5', label: 'Lions -3.5', price: { decimal: 1.72, american: '-139' }, status: 'open' }, { id: 'b1', name: 'Bears +3.5', label: 'Bears +3.5', price: { decimal: 2.15, american: '+115' }, status: 'open' }] },
              { id: 's2', type: 'spread', name: 'Spread', line: -6.5, isMainLine: true, status: 'open', selections: [{ id: 'a2', name: 'Lions -6.5', label: 'Lions -6.5', price: { decimal: 1.91, american: '-110' }, status: 'open' }, { id: 'b2', name: 'Bears +6.5', label: 'Bears +6.5', price: { decimal: 1.91, american: '-110' }, status: 'open' }] },
            ],
          },
        },
      }
    }
    if (method === 'tools/call' && params.name === 'get_price_history') {
      return {
        result: {
          structuredContent: {
            selectionId: params.arguments.selectionId,
            points: [
              { at: '2026-11-26T12:00:00Z', price: { decimal: 2.1, american: '+110' } },
              { at: '2026-11-26T14:00:00Z', price: { decimal: 1.91, american: '-110' } },
            ],
            summary: 'Shortened from +110 to -110.',
          },
        },
      }
    }
    return { result: {} }
  })
  c.render(
    {
      event: { id: 'E1', name: 'Bears @ Lions', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-26T18:00:00Z', kickoff: 'Thu, Nov 26, 1:00 PM EST' },
      markets: [
        {
          id: 'E1:ml',
          type: 'moneyline',
          name: 'Money Line',
          isMainLine: true,
          status: 'open',
          selections: [
            { id: 'E1|ml|away', name: 'Bears', label: 'Bears to win', price: { decimal: 2.1, american: '+110', fractional: '11/10' }, status: 'open' },
            { id: 'E1|ml|home', name: 'Lions', label: 'Lions to win', price: { decimal: 1.8, american: '-125', fractional: '4/5' }, status: 'open' },
          ],
        },
      ],
      priceRegion: 'bet365 NJ',
    },
    false,
    { 'com.bet365/oddsFormat': 'american', 'com.bet365/siteUrl': 'https://www.bet365.com' },
  )
  // Default Markets tab shows implied prob bar, beta, subtle bet365 site link, and no vig badge
  assert.doesNotMatch(plain(c.root.innerHTML), /% vig/i)
  assert.match(plain(c.root.innerHTML), /Implied win %/)
  assert.match(plain(c.root.innerHTML), /β /)
  assert.match(c.root.innerHTML, /data-open="https:\/\/www\.bet365\.com"/)

  // Switch to Compare tab -> shows Risk/Reward scatter & Profit / $100 (no vig/fair rows)
  await c.click({ tab: 'compare' })
  assert.match(plain(c.root.innerHTML), /Profit \/ \$100/)
  assert.doesNotMatch(plain(c.root.innerHTML), /Market vig|No-vig fair/i)

  // Switch to EV & Kelly tab
  await c.click({ tab: 'ev' })
  assert.match(plain(c.root.innerHTML), /Expected Value/)
  assert.match(plain(c.root.innerHTML), /Kelly Stake/)
  assert.match(plain(c.root.innerHTML), /Bet Beta \(β\)/)
  assert.match(c.root.innerHTML, /<svg viewBox=/)

  // Switch to Alt Lines tab -> calls get_alternate_lines and renders SVG ladder
  await c.click({ tab: 'alts' })
  assert.ok(calls.some((x) => x.method === 'tools/call' && x.params.name === 'get_alternate_lines'))
  assert.match(c.root.innerHTML, /<svg viewBox=/)
  assert.match(plain(c.root.innerHTML), /Lions -3\.5/)

  // Switch to Line Move tab -> calls get_price_history and renders SVG movement chart
  await c.click({ tab: 'move' })
  assert.ok(calls.some((x) => x.method === 'tools/call' && x.params.name === 'get_price_history'))
  assert.match(plain(c.root.innerHTML), /Open\s+\+110/)
})

test('events slate compare mode and betting review equity curve & dimension tabs render cleanly', async () => {
  const s = card('events')
  s.render({
    events: [
      { id: 'E1', name: 'Bears @ Lions', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-26T18:00:00Z', headline: [{ type: 'moneyline', selections: [{ id: 'a', name: 'Bears', label: 'Bears', price: { decimal: 2.1, american: '+110' }, status: 'open' }, { id: 'h', name: 'Lions', label: 'Lions', price: { decimal: 1.8, american: '-125' }, status: 'open' }] }] },
    ],
    priceRegion: 'bet365 NJ',
  })
  await s.click({ mode: 'compare' })
  assert.match(s.root.innerHTML, /<table class="q-tbl">/)
  assert.match(plain(s.root.innerHTML), /Dog β/)

  const rev = card('bets')
  rev.render({
    review: {
      from: '2026-07-01T00:00:00Z',
      to: '2026-11-24T23:59:59Z',
      bets: 40,
      staked: { minor: 40_000, currency: 'USD', display: '$400.00' },
      returned: { minor: 46_000, currency: 'USD', display: '$460.00' },
      net: { minor: 6_000, currency: 'USD', display: '$60.00' },
      won: 22,
      lost: 18,
      void: 0,
      cashedOut: 0,
      longestLosingRun: 3,
      breakdown: [
        { by: 'month', label: 'Sep 2026', bets: 15, staked: { minor: 15_000, display: '$150.00' }, returned: { minor: 19_000, display: '$190.00' }, net: { minor: 4_000, display: '$40.00' }, won: 9, lost: 6 },
        { by: 'month', label: 'Oct 2026', bets: 12, staked: { minor: 12_000, display: '$120.00' }, returned: { minor: 10_000, display: '$100.00' }, net: { minor: -2_000, display: '-$20.00' }, won: 5, lost: 7 },
        { by: 'month', label: 'Nov 2026', bets: 13, staked: { minor: 13_000, display: '$130.00' }, returned: { minor: 17_000, display: '$170.00' }, net: { minor: 4_000, display: '$40.00' }, won: 8, lost: 5 },
        { by: 'odds', label: '2.00 up to 3.00', bets: 40, staked: { minor: 40_000, display: '$400.00' }, returned: { minor: 46_000, display: '$460.00' }, net: { minor: 6_000, display: '$60.00' }, won: 22, lost: 18 },
      ],
      saferGamblingUrl: 'https://www.bet365.com',
    },
  })
  assert.match(rev.root.innerHTML, /aria-label="Cumulative P&L equity curve"/)
  assert.match(plain(rev.root.innerHTML), /Max Drawdown\s+-\$20\.00/)
  await rev.click({ filter: 'odds' })
  assert.match(plain(rev.root.innerHTML), /By Odds/)
  assert.match(plain(rev.root.innerHTML), /2\.00 up to 3\.00/)

  // Sim / Risk variance cone tab
  await rev.click({ filter: 'risk' })
  assert.match(rev.root.innerHTML, /aria-label="100-bet portfolio variance cone"/)
  assert.match(plain(rev.root.innerHTML), /P\(Profit \/ 100 bets\)/)
  assert.match(plain(rev.root.innerHTML), /P\(10u Drawdown\)/)
})

test('bidirectional View-registered App Tools, streaming partial input, compare scatter, and live polling teardown work end-to-end', async () => {
  let pollCalls = 0
  const c = card('event', (method, params) => {
    if (method === 'tools/call' && params.name === 'get_event_markets') {
      pollCalls++
      return {
        result: {
          structuredContent: {
            event: { id: 'E1', name: 'Bears @ Lions', league: { name: 'NFL' }, status: 'in_play', startsAt: '2026-11-26T18:00:00Z' },
            markets: [
              {
                id: 'E1:ml',
                type: 'moneyline',
                name: 'Money Line',
                isMainLine: true,
                status: 'open',
                selections: [
                  { id: 'E1|ml|away', name: 'Bears', label: 'Bears to win', price: { decimal: 1.95, american: '-105' }, status: 'open' },
                  { id: 'E1|ml|home', name: 'Lions', label: 'Lions to win', price: { decimal: 1.9, american: '-111' }, status: 'open' },
                ],
              },
            ],
            priceRegion: 'bet365 NJ',
          },
        },
      }
    }
    return { result: {} }
  })
  await c.settle()

  // 1. Streaming partial tool input before tool-result arrives
  c.notifyFromHost('ui/notifications/tool-input-partial', { arguments: { team: 'Lions' } })
  assert.match(plain(c.root.innerHTML), /Loading Lions/)

  // 2. Host discovers View-registered App Tools via Host -> View tools/list
  const listed = await c.sendFromHost('tools/list')
  const names = (listed?.result?.tools ?? []).map((t: Any) => t.name)
  assert.ok(names.includes('set_card_view') && names.includes('simulate_ev_kelly') && names.includes('compare_selections') && names.includes('inspect_portfolio_dimension') && names.includes('toggle_live_polling'))

  // Render initial event data
  c.render(
    {
      event: { id: 'E1', name: 'Bears @ Lions', league: { name: 'NFL' }, status: 'in_play', startsAt: '2026-11-26T18:00:00Z' },
      markets: [
        {
          id: 'E1:ml',
          type: 'moneyline',
          name: 'Money Line',
          isMainLine: true,
          status: 'open',
          selections: [
            { id: 'E1|ml|away', name: 'Bears', label: 'Bears to win', price: { decimal: 2.1, american: '+110' }, status: 'open' },
            { id: 'E1|ml|home', name: 'Lions', label: 'Lions to win', price: { decimal: 1.8, american: '-125' }, status: 'open' },
          ],
        },
      ],
      priceRegion: 'bet365 NJ',
    },
    false,
    { 'com.bet365/oddsFormat': 'american' },
  )

  // 3. Host invokes simulate_ev_kelly directly on the live card
  const sim = await c.sendFromHost('tools/call', { name: 'simulate_ev_kelly', arguments: { selection: 'Bears', fairProbPct: 52, kellyFraction: 0.5, bankroll: 2000 } })
  assert.match(sim?.result?.content?.[0]?.text ?? '', /EV \+9\.2%/)
  assert.match(plain(c.root.innerHTML), /Your win probability\s+52\.0%/)

  // 4. Host invokes compare_selections -> opens scatter plot & head-to-head cards
  const cmp = await c.sendFromHost('tools/call', { name: 'compare_selections', arguments: { selectionA: 'Bears', selectionB: 'Lions' } })
  assert.match(cmp?.result?.content?.[0]?.text ?? '', /Comparing Bears .* vs Lions/)
  assert.match(c.root.innerHTML, /aria-label="Cross-market win probability vs beta scatter plot"/)

  // 5. Host enables live 15s polling, tick detects price move (▲ shortened / ▼ drifted), teardown cleans up timer
  await c.sendFromHost('tools/call', { name: 'set_card_view', arguments: { tab: 'markets' } })
  await c.sendFromHost('tools/call', { name: 'toggle_live_polling', arguments: { enabled: true } })
  assert.equal(await c.tick(), true)
  assert.equal(pollCalls, 1)
  assert.match(c.root.innerHTML, /tick-up/)
  assert.match(c.root.innerHTML, /tick-dn/)
  await c.sendFromHost('ui/resource-teardown')
  assert.equal(await c.tick(), false, 'teardown clears live polling interval')
})

test('sports card shares the full interactive quant workbench tabs when markets are allowed, while staying facts-only when held back', async () => {
  const calls: { method: string; params: Any }[] = []
  const c = card('sports', (method, params) => {
    calls.push({ method, params })
    if (method === 'tools/call' && params.name === 'get_alternate_lines') {
      return {
        result: {
          structuredContent: {
            markets: [
              { id: 's1', type: 'spread', name: 'Spread', line: -3.5, isMainLine: false, status: 'open', selections: [{ id: 'a1', name: 'Broncos -3.5', label: 'Broncos -3.5', price: { decimal: 1.8, american: '-125' }, status: 'open' }, { id: 'b1', name: 'Steelers +3.5', label: 'Steelers +3.5', price: { decimal: 2.05, american: '+105' }, status: 'open' }] },
              { id: 's2', type: 'spread', name: 'Spread', line: -4.5, isMainLine: true, status: 'open', selections: [{ id: 'a2', name: 'Broncos -4.5', label: 'Broncos -4.5', price: { decimal: 1.91, american: '-110' }, status: 'open' }, { id: 'b2', name: 'Steelers +4.5', label: 'Steelers +4.5', price: { decimal: 1.91, american: '-110' }, status: 'open' }] },
            ],
          },
        },
      }
    }
    return { result: {} }
  })
  c.render(
    {
      matched: { kind: 'team', name: 'Denver Broncos' },
      fixture: { eventId: 'E1', name: 'Denver Broncos @ Pittsburgh Steelers', sport: 'american_football', league: 'NFL', home: 'Pittsburgh Steelers', away: 'Denver Broncos', startsAt: '2026-11-27T20:00:00Z', localStartTime: 'Fri, Nov 27, 3:00 PM EST', status: 'pre_match' },
      fixtures: [],
      otherMatches: [],
      didYouMean: [],
      timeZone: 'America/New_York',
      markets: { shownOn: 'card', count: 1 },
    },
    false,
    {
      'com.bet365/oddsFormat': 'american',
      'com.bet365/card': {
        markets: {
          E1: [
            {
              id: 'E1:ml',
              eventId: 'E1',
              type: 'moneyline',
              name: 'Money Line',
              status: 'open',
              isMainLine: true,
              inPlay: false,
              selections: [
                { id: 'a', name: 'Broncos', label: 'Denver Broncos to win', price: { decimal: 1.42, american: '-238' }, status: 'open' },
                { id: 'h', name: 'Steelers', label: 'Pittsburgh Steelers to win', price: { decimal: 2.9, american: '+190' }, status: 'open' },
              ],
            },
          ],
        },
        priceRegion: 'bet365 NJ',
        inPlayPrices: true,
        notes: [],
      },
    },
  )
  assert.match(plain(c.root.innerHTML), /Compare/)
  assert.match(plain(c.root.innerHTML), /Alt Lines/)
  assert.match(plain(c.root.innerHTML), /EV &amp; Kelly|EV & Kelly/)

  await c.click({ tab: 'compare' })
  assert.match(c.root.innerHTML, /aria-label="Cross-market win probability vs beta scatter plot"/)
  assert.match(plain(c.root.innerHTML), /Profit \/ \$100/)

  await c.click({ tab: 'ev' })
  assert.match(plain(c.root.innerHTML), /Expected Value/)
  assert.match(plain(c.root.innerHTML), /Kelly Stake/)

  await c.click({ tab: 'alts' })
  assert.ok(calls.some((x) => x.method === 'tools/call' && x.params.name === 'get_alternate_lines' && x.params.arguments?.eventId === 'E1'))
  assert.match(c.root.innerHTML, /<svg viewBox=/)
  assert.doesNotMatch(plain(c.root.innerHTML), /Line Move/, 'sports card hides Line Move tab when polling is not in its header')
})

test('event card skips get_price_history when feed has no priceHistory and shows Live 15s polling CTA + Player props button; game-wide props card preserves player names', async () => {
  const calls: { method: string; params: Any }[] = []
  const c = card('event', (method, params) => {
    calls.push({ method, params })
    return { result: {} }
  })
  c.render(
    {
      event: { id: 'E1', name: 'Broncos @ Steelers', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-27T20:00:00Z' },
      markets: [
        {
          id: 'E1:ml',
          type: 'moneyline',
          name: 'Money Line',
          isMainLine: true,
          status: 'open',
          selections: [
            { id: 'a', name: 'Broncos', label: 'Broncos to win', price: { decimal: 1.42, american: '-238' }, status: 'open' },
            { id: 'h', name: 'Steelers', label: 'Steelers to win', price: { decimal: 2.9, american: '+190' }, status: 'open' },
          ],
        },
      ],
      playerPropsAvailable: true,
      priceRegion: 'bet365 NJ',
    },
    false,
    { 'com.bet365/oddsFormat': 'american', 'com.bet365/priceHistory': false },
  )
  assert.match(plain(c.root.innerHTML), /Props live/)
  assert.match(c.root.innerHTML, /Show player props for Broncos @ Steelers/)

  await c.click({ tab: 'move' })
  assert.ok(!calls.some((x) => x.method === 'tools/call' && x.params.name === 'get_price_history'), 'does not fire doomed get_price_history call')
  assert.match(plain(c.root.innerHTML), /Start Live 15s polling/)

  // Game-wide props card across multiple players keeps player names in market headings
  const p = card('props')
  p.render({
    player: 'Broncos @ Steelers',
    event: { id: 'E1', name: 'Broncos @ Steelers', league: { name: 'NFL' }, status: 'pre_match', startsAt: '2026-11-27T20:00:00Z' },
    markets: [
      { id: 'p1', type: 'player_prop', name: 'Bo Nix Anytime TD', stat: 'Anytime TD', player: { name: 'Bo Nix' }, status: 'open', selections: [{ id: 's1', name: '1+', label: 'Bo Nix 1+ TD', price: { decimal: 5.5, american: '+450' }, status: 'open' }] },
      { id: 'p2', type: 'player_prop', name: 'Courtland Sutton Anytime TD', stat: 'Anytime TD', player: { name: 'Courtland Sutton' }, status: 'open', selections: [{ id: 's2', name: '1+', label: 'Courtland Sutton 1+ TD', price: { decimal: 2.8, american: '+180' }, status: 'open' }] },
    ],
    priceRegion: 'bet365 NJ',
  })
  assert.match(plain(p.root.innerHTML), /Bo Nix Anytime TD/)
  assert.match(plain(p.root.innerHTML), /Courtland Sutton Anytime TD/)
})

test('opening alternate lines tells the model the main line and that the card already shows those lines', async () => {
  const calls: { method: string; params: Any }[] = []
  const sel = (id: string, name: string, decimal: number) => ({ id, name, label: name, price: { decimal, american: decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `${Math.round(-100 / (decimal - 1))}` }, status: 'open' })
  const spread = (line: number, home: number, away: number, isMainLine: boolean) => ({ id: `E1:spread:${line}`, eventId: 'E1', type: 'spread', name: 'Spread', line, isMainLine, status: 'open', inPlay: false, selections: [sel(`h${line}`, `Steelers +${line}`, home), sel(`a${line}`, `Broncos -${line}`, away)] })
  const c = card(
    'event',
    (method, params) => {
      calls.push({ method, params })
      if (method === 'tools/call' && params.name === 'get_alternate_lines') return { result: { structuredContent: { markets: [spread(3.5, 1.98, 1.72, false), spread(4.5, 1.93, 1.88, true), spread(5.5, 1.76, 1.9, false)] } } }
      return { result: {} }
    },
    { hostCapabilities: { updateModelContext: true } },
  )
  await c.settle()
  c.render(
    {
      event: { id: 'E1', name: 'Denver Broncos @ Pittsburgh Steelers', status: 'pre_match', startsAt: '2026-11-27T20:00:00Z', league: { name: 'NFL' }, home: { name: 'Pittsburgh Steelers' }, away: { name: 'Denver Broncos' } },
      markets: [spread(4.5, 1.93, 1.88, true)],
      playerPropsAvailable: false,
      otherEvents: [],
      priceRegion: 'bet365 NJ',
    },
    false,
    { 'com.bet365/oddsFormat': 'decimal' },
  )
  await c.click({ tab: 'alts' })
  await c.click({ act: 'load-alts' })
  c.expireRequests()
  await c.settle()
  const sync = calls.filter((x) => x.method === 'ui/update-model-context').at(-1)
  assert.ok(sync, 'the card syncs model context')
  assert.equal(sync.params.content[0].text, 'Customer opened alternate spread lines (3 lines; main line 4.5: Steelers +4.5 1.93 / Broncos -4.5 1.88) in the bet365 card, which already shows those lines.')
})

// The same event card set-up for the alternate-ladder lifecycle tests below.
const altSel = (id: string, name: string, decimal: number) => ({ id, name, label: name, price: { decimal, american: decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `${Math.round(-100 / (decimal - 1))}` }, status: 'open' })
const altSpread = (line: number, home: number, away: number, isMainLine: boolean) => ({ id: `E1:spread:${line}`, eventId: 'E1', type: 'spread', name: 'Spread', line, isMainLine, status: 'open', inPlay: false, selections: [altSel(`h${line}`, `Steelers +${line}`, home), altSel(`a${line}`, `Broncos -${line}`, away)] })
const altTotal = (line: number, over: number, under: number, isMainLine: boolean) => ({ id: `E1:total:${line}`, eventId: 'E1', type: 'total', name: 'Total Points', line, isMainLine, status: 'open', inPlay: false, selections: [altSel(`o${line}`, `Over ${line}`, over), altSel(`u${line}`, `Under ${line}`, under)] })
const altEvent = (extra: Any = {}) => ({
  event: { id: 'E1', name: 'Denver Broncos @ Pittsburgh Steelers', status: 'pre_match', startsAt: '2026-11-27T20:00:00Z', league: { name: 'NFL' }, home: { name: 'Pittsburgh Steelers' }, away: { name: 'Denver Broncos' } },
  markets: [altSpread(4.5, 1.93, 1.88, true)],
  playerPropsAvailable: false,
  otherEvents: [],
  priceRegion: 'bet365 NJ',
  ...extra,
})
const contexts = (calls: { method: string; params: Any }[]) => calls.filter((x) => x.method === 'ui/update-model-context').map((x) => x.params.content[0].text as string)

test('an older ladder answer arriving last is not announced as on screen, and switching back to a loaded ladder re-syncs', async () => {
  const calls: { method: string; params: Any }[] = []
  const c = card(
    'event',
    (method, params) => {
      calls.push({ method, params })
      return method === 'tools/call' && params.name === 'get_alternate_lines' ? { later: true } : { result: {} }
    },
    { hostCapabilities: { updateModelContext: true } },
  )
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.click({ tab: 'alts' }) // spreads requested (held 0)
  await c.click({ act: 'alt-total' }) // totals requested (held 1)
  await c.release(1, { structuredContent: { markets: [altTotal(36.5, 1.83, 2.0, true), altTotal(37, 1.84, 1.81, false)] } })
  await c.release(0, { structuredContent: { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)] } })
  c.expireRequests()
  await c.settle()
  assert.deepEqual(contexts(calls), ['Customer opened alternate total lines (2 lines; main line 36.5: Over 36.5 1.83 / Under 36.5 2.00) in the bet365 card, which already shows those lines.'])
  assert.match(c.root.innerHTML, /Over 36\.5/)

  await c.click({ act: 'alt-spread' }) // already loaded: no new request, but the model is told
  c.expireRequests()
  await c.settle()
  assert.equal(calls.filter((x) => x.params?.name === 'get_alternate_lines').length, 2)
  assert.match(contexts(calls).at(-1)!, /^Customer opened alternate spread lines \(2 lines; main line 4\.5: Steelers \+4\.5 1\.93 \/ Broncos -4\.5 1\.88\)/)
})

test('prices withheld after a ladder was loaded clear it from the card, and a withheld ladder is never announced', async () => {
  const calls: { method: string; params: Any }[] = []
  let withhold = false
  const withheld = { message: 'Prices are not shown to customers in this region through an assistant.' }
  const c = card(
    'event',
    (method, params) => {
      calls.push({ method, params })
      if (method === 'tools/call' && params.name === 'get_alternate_lines')
        return { result: { structuredContent: withhold ? { markets: [], pricesWithheld: withheld } : { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)], alternatesOmitted: 74 } } }
      return { result: {} }
    },
    { hostCapabilities: { updateModelContext: true } },
  )
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.click({ tab: 'alts' })
  assert.match(c.root.innerHTML, /Steelers \+3\.5/)
  assert.match(plain(c.root.innerHTML), /74 lines furthest from the main line are not shown/)
  c.expireRequests()
  await c.settle()
  assert.match(contexts(calls).at(-1)!, /; 74 lines furthest out not shown\) in the bet365 card/)

  c.render(altEvent({ markets: [], pricesWithheld: withheld }), false, {})
  assert.doesNotMatch(c.root.innerHTML, /Steelers \+3\.5/, 'no price loaded before is shown once prices are withheld')
  assert.match(plain(c.root.innerHTML), /Prices are not shown to customers in this region/)

  // A ladder answer that withholds prices is shown as such, never as "0 lines".
  withhold = true
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  calls.length = 0
  await c.click({ act: 'load-alts' })
  c.expireRequests()
  await c.settle()
  assert.deepEqual(contexts(calls), [])
  assert.match(plain(c.root.innerHTML), /Prices are not shown to customers in this region/)
})

test('withholding cancels a context update still waiting to send, and drops priced answers still on their way', async () => {
  const calls: { method: string; params: Any }[] = []
  const withheld = { message: 'Prices are not shown to customers in this region through an assistant.' }
  const c = card(
    'event',
    (method, params) => {
      calls.push({ method, params })
      if (method === 'tools/call' && params.name === 'get_alternate_lines') return { result: { structuredContent: { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)] } } }
      if (method === 'tools/call' && (params.name === 'get_event_markets' || params.name === 'get_price_history')) return { later: true }
      return { result: {} }
    },
    { hostCapabilities: { updateModelContext: true } },
  )
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.click({ tab: 'alts' }) // ladder loaded; its context update waits out the debounce
  await c.click({ act: 'refresh-event' }) // held 0
  await c.click({ tab: 'move' }) // held 1
  c.render(altEvent({ markets: [], pricesWithheld: withheld }), false, {})
  // The priced answers arrive after the prices were withdrawn.
  await c.release(0, { structuredContent: altEvent({ markets: [altSpread(4.5, 1.95, 1.85, true)] }) })
  await c.release(1, { structuredContent: { selectionId: 'h4.5', points: [{ at: '2026-11-27T12:00:00Z', price: { decimal: 2.1 } }, { at: '2026-11-27T14:00:00Z', price: { decimal: 1.93 } }], summary: 'Shortened from 2.10 to 1.93.' } })
  c.expireRequests()
  await c.settle()
  assert.deepEqual(contexts(calls), [], 'no prices reach the model after they were withheld')
  assert.doesNotMatch(c.root.innerHTML, /1\.95|1\.93|Shortened/)
  await c.click({ tab: 'markets' })
  assert.doesNotMatch(c.root.innerHTML, /Steelers \+4\.5/)
  assert.match(plain(c.root.innerHTML), /Prices are not shown to customers in this region/)
})

test('a withheld ladder clears the other ladder already loaded', async () => {
  let withhold = false
  const withheld = { message: 'Prices are not shown to customers in this region through an assistant.' }
  const c = card('event', (method, params) => {
    if (method === 'tools/call' && params.name === 'get_alternate_lines')
      return { result: { structuredContent: withhold ? { markets: [], pricesWithheld: withheld } : { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)] } } }
    return { result: {} }
  })
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.click({ tab: 'alts' })
  assert.match(c.root.innerHTML, /Steelers \+3\.5/)
  withhold = true
  await c.click({ act: 'alt-total' })
  assert.match(plain(c.root.innerHTML), /Prices are not shown to customers in this region/)
  await c.click({ act: 'alt-spread' }) // not served from the cache: the card now knows prices are withheld
  assert.doesNotMatch(c.root.innerHTML, /Steelers \+3\.5/)
  assert.match(plain(c.root.innerHTML), /Prices are not shown to customers in this region/)
  // The view itself lost its prices too: the Markets tab no longer shows the main line.
  await c.click({ tab: 'markets' })
  assert.doesNotMatch(c.root.innerHTML, /1\.93|1\.88/)
})

test('an older withheld ladder answer does not wipe a newer reload, and a later event tap wins over an earlier one', async () => {
  const withheld = { message: 'Prices are not shown to customers in this region through an assistant.' }
  const c = card('event', (method, params) => (method === 'tools/call' && params.name === 'get_alternate_lines' ? { later: true } : { result: {} }))
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.click({ tab: 'alts' }) // held 0
  await c.click({ act: 'load-alts' }) // held 1
  await c.release(1, { structuredContent: { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)] } })
  await c.release(0, { structuredContent: { markets: [], pricesWithheld: withheld } })
  assert.match(c.root.innerHTML, /Steelers \+3\.5/)
  assert.doesNotMatch(plain(c.root.innerHTML), /Prices are not shown/)

  const slate = card('events', (method, params) => (method === 'tools/call' && params.name === 'get_event_markets' ? { later: true } : { result: {} }))
  const ev = (id: string, name: string) => ({ id, name, status: 'pre_match', startsAt: '2026-11-27T20:00:00Z', league: { name: 'NFL' }, home: { name: name.split(' @ ')[1] }, away: { name: name.split(' @ ')[0] } })
  slate.render({ events: [ev('A', 'Broncos @ Steelers'), ev('B', 'Bears @ Lions')] })
  await slate.click({ event: 'A' }) // held 0
  await slate.click({ event: 'B' }) // held 1
  await slate.release(1, { structuredContent: altEvent({ event: ev('B', 'Bears @ Lions'), markets: [] }) })
  await slate.release(0, { structuredContent: altEvent({ event: ev('A', 'Broncos @ Steelers'), markets: [] }) })
  assert.equal(title(slate.root.innerHTML), 'Bears @ Lions')
  // An earlier slate click that rejects after a later click resolved must not show an error on the new view.
  const slateErr = card('events', (method, params) => (method === 'tools/call' && params.name === 'get_event_markets' ? { later: true } : { result: {} }))
  slateErr.render({ events: [ev('A', 'Broncos @ Steelers'), ev('B', 'Bears @ Lions')] })
  await slateErr.click({ event: 'A' }) // held 0
  await slateErr.click({ event: 'B' }) // held 1
  await slateErr.release(1, { structuredContent: altEvent({ event: ev('B', 'Bears @ Lions'), markets: [] }) })
  await slateErr.rejectHeld(0, 'timed out')
  assert.equal(title(slateErr.root.innerHTML), 'Bears @ Lions')
  assert.doesNotMatch(slateErr.root.innerHTML, /That event could not be opened/)

  // Returning to a priced slate before a withheld alt-lines reply arrives clears the slate's headline prices too.
  const ml = { id: 'E1:ml', eventId: 'E1', type: 'moneyline', name: 'Money Line', isMainLine: true, status: 'open', inPlay: false, selections: [altSel('a', 'Broncos', 1.42), altSel('h', 'Steelers', 2.9)] }
  const backSlate = card('events', (method, params) => {
    if (method === 'tools/call' && params.name === 'get_event_markets') return { result: { structuredContent: altEvent() } }
    if (method === 'tools/call' && params.name === 'get_alternate_lines') return { later: true }
    return { result: {} }
  })
  backSlate.render({
    events: [{ ...ev('E1', 'Denver Broncos @ Pittsburgh Steelers'), headline: [ml] }],
    priceRegion: 'bet365 NJ',
  }, false, { 'com.bet365/oddsFormat': 'decimal' })
  assert.match(backSlate.root.innerHTML, /1\.42/)
  await backSlate.click({ event: 'E1' })
  await backSlate.click({ tab: 'alts' }) // held 0
  await backSlate.click({ act: 'back-slate' })
  assert.match(backSlate.root.innerHTML, /1\.42/)
  await backSlate.release(0, { structuredContent: { markets: [], pricesWithheld: withheld } })
  assert.doesNotMatch(backSlate.root.innerHTML, /1\.42|2\.90/)
  assert.match(plain(backSlate.root.innerHTML), /Prices are not shown to customers in this region/)
})

test('the assistant opening Alt Lines loads or re-announces the ladder as a tap does', async () => {
  const calls: { method: string; params: Any }[] = []
  const c = card(
    'event',
    (method, params) => {
      calls.push({ method, params })
      if (method === 'tools/call' && params.name === 'get_alternate_lines') return { result: { structuredContent: { markets: [altSpread(3.5, 1.98, 1.72, false), altSpread(4.5, 1.93, 1.88, true)] } } }
      return { result: {} }
    },
    { hostCapabilities: { updateModelContext: true } },
  )
  await c.settle()
  c.render(altEvent(), false, { 'com.bet365/oddsFormat': 'decimal' })
  await c.sendFromHost('tools/call', { name: 'set_card_view', arguments: { tab: 'alts' } })
  await c.settle()
  c.expireRequests()
  await c.settle()
  assert.equal(calls.filter((x) => x.params?.name === 'get_alternate_lines').length, 1)
  assert.match(contexts(calls).at(-1)!, /^Customer opened alternate spread lines \(2 lines; main line 4\.5/)
  await c.sendFromHost('tools/call', { name: 'set_card_view', arguments: { tab: 'markets' } })
  calls.length = 0
  await c.sendFromHost('tools/call', { name: 'set_card_view', arguments: { tab: 'alts' } })
  c.expireRequests()
  await c.settle()
  assert.equal(calls.filter((x) => x.params?.name === 'get_alternate_lines').length, 0, 'served from the loaded ladder')
  assert.match(contexts(calls).at(-1)!, /^Customer opened alternate spread lines/)
})
