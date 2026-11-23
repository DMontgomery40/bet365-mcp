// The cards as they ship: the built widget bundle (`npm run widgets`) run in a VM with a stand-in
// host, so what a card shows for a refused, unconfirmed or stale bet is checked on the real code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { WIDGET_JS } from '../src/widgets/generated'
import { betOutcome } from '../src/betting/quote'

type Any = Record<string, any>
type Host = (method: string, params: Any) => { result?: Any; error?: { message: string } } | undefined

/** One card in a sandboxed page, with a host that answers its requests through `host` (or not at all). */
function card(widget: string, host: Host = () => ({ result: {} })) {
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
  const timeouts: (() => void)[] = []
  const parent = {
    postMessage(msg: Any) {
      if (msg.id == null || !msg.method) return
      const answer = msg.method === 'ui/initialize' ? { result: {} } : host(msg.method, msg.params)
      if (answer) setImmediate(() => receive({ source: parent, data: { jsonrpc: '2.0', id: msg.id, ...answer } }))
    },
  }
  const window: Any = { parent, addEventListener: (type: string, fn: (e: unknown) => void) => type === 'message' && (receive = fn) }
  let next = 1
  vm.runInNewContext(WIDGET_JS, {
    window,
    document: { getElementById: () => root, body: { dataset: { widget } }, documentElement: { dataset: {}, style: { setProperty() {} }, getBoundingClientRect: () => ({ height: 1 }) } },
    setInterval: (fn: () => Promise<void>) => (intervals.set(next, fn), next++),
    clearInterval: (id: number) => intervals.delete(id),
    setTimeout: (fn: () => void) => (timeouts.push(fn), 0),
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
    expireRequests: () => timeouts.splice(0).forEach((fn) => fn()),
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
