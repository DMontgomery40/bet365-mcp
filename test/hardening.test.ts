// Hardening: rate limits per customer, locks that outlive slow work, storage and sign-in in
// production with real accounts, the development sign-in's fetch of a client's metadata document,
// and results too large to send.
import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { ALL, EVERYTHING, PLATFORMS, call, config, configProblems, connect, customer, getStore, handleMcp, install, providers, reset, tokenFor } from './helpers'
import { FixtureOdds } from './fixtures'
import { MEMORY_STORE_WARNING, withLock } from '../src/store'
import { isPublicAddress } from '../src/auth/publicAddress'
import { cashOut, editBet, placeBet, setAutoCashOut } from '../src/tools/betting'
import type { ToolContext } from '../src/tools/define'

const ENV = ['NODE_ENV', 'BET365_ACCOUNT_PROVIDER', 'AUTH_ISSUER', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'RATE_LIMIT_READS_PER_MINUTE', 'RATE_LIMIT_WRITES_PER_MINUTE']
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]))
const env = process.env as Record<string, string | undefined>
function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete env[k] : (env[k] = v)
}

beforeEach(() => {
  setEnv(saved)
  reset()
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Counting is per clock minute: don't start a counting test in the last seconds of one. */
async function freshMinute() {
  const left = 60_000 - (Date.now() % 60_000)
  if (left < 5_000) await sleep(left + 50)
}

// ── 1. Rate limits ───────────────────────────────────────────────────────────────────────────────

test('rate limits: each signed-in customer has a budget a minute for changes, and a larger one for looking', async () => {
  setEnv({ RATE_LIMIT_WRITES_PER_MINUTE: '2', RATE_LIMIT_READS_PER_MINUTE: '3' })
  await customer('r1')
  await customer('r2')
  const c = await connect({ token: tokenFor('r1', 'generic', EVERYTHING) })
  await freshMinute()
  for (let i = 0; i < 2; i++) assert.equal((await call(c, 'set_odds_format', { format: 'decimal' })).isError, undefined)
  const refused = await call(c, 'set_odds_format', { format: 'american' })
  assert.equal(refused.isError, true)
  const m = /^RATE_LIMITED: Too many changes from this account through the assistant this minute\. Nothing was done\. Try again in (\d+) seconds?\.$/.exec(refused.content[0].text)
  assert.ok(m, refused.content[0].text)
  assert.ok(Number(m[1]) >= 1 && Number(m[1]) <= 60)
  assert.equal((refused._meta!['com.bet365/error'] as { code: string }).code, 'RATE_LIMITED')
  // The tool did not run.
  assert.equal((await providers.account.getAccount({ userId: 'r1', scopes: [] })).oddsFormat, 'decimal')

  // Looking has its own budget, still open, and then it closes too.
  for (let i = 0; i < 3; i++) assert.equal((await call(c, 'get_account')).isError, undefined)
  assert.match((await call(c, 'get_account')).content[0].text, /^RATE_LIMITED: Too many requests /)
  // Another customer is counted on their own.
  assert.equal((await call(await connect({ token: tokenFor('r2') }), 'get_account')).isError, undefined)
  // Calls with no customer are not counted: they all come from the AI host's servers.
  const anonymous = await connect()
  for (let i = 0; i < 6; i++) assert.equal((await call(anonymous, 'list_sports')).isError, undefined)
})

test("rate limits: the budgets must be whole numbers above 0; anything else stops the tools and shows in health, it never lifts the limit", async () => {
  assert.deepEqual([config.readsPerMinute, config.writesPerMinute], [120, 20], 'the defaults')
  for (const bad of ['0', '-1', '1,000', '2.5', 'unlimited']) {
    setEnv({ RATE_LIMIT_WRITES_PER_MINUTE: bad })
    assert.ok(configProblems().some((p) => p.startsWith('RATE_LIMIT_WRITES_PER_MINUTE must be a whole number')), bad)
  }
  setEnv({ RATE_LIMIT_WRITES_PER_MINUTE: '0' })
  await customer('r3')
  const c = await connect({ token: tokenFor('r3', 'generic', EVERYTHING) })
  const errors = mock.method(console, 'error', () => {})
  try {
    const r = await call(c, 'set_odds_format', { format: 'american' })
    assert.equal(r.isError, true)
    assert.match(r.content[0].text, /^UPSTREAM_UNAVAILABLE: .*Nothing was changed/)
  } finally {
    errors.mock.restore()
  }
  assert.notEqual((await providers.account.getAccount({ userId: 'r3', scopes: [] })).oddsFormat, 'american')
})

test('rate limits: a store that fails while counting lets the call through, and says so in the log', async () => {
  setEnv({ RATE_LIMIT_READS_PER_MINUTE: '1' })
  await customer('r4')
  const c = await connect({ token: tokenFor('r4') })
  getStore().incr = async () => {
    throw new Error('store down')
  }
  const errors = mock.method(console, 'error', () => {})
  try {
    for (let i = 0; i < 3; i++) assert.equal((await call(c, 'get_account')).isError, undefined)
    assert.ok(errors.mock.calls.some((e) => /rate limit not counted/.test(String(e.arguments[0]))))
  } finally {
    errors.mock.restore()
  }
})

test('the counter: one more each call, and it ends with its window', async () => {
  const store = getStore()
  assert.equal(await store.incr('n', 0.2), 1)
  assert.equal(await store.incr('n', 0.2), 2, 'counting does not push the expiry back')
  await sleep(250)
  assert.equal(await store.incr('n', 0.2), 1)
})

test('Redis over REST: the count and its expiry are one script, so a counter can never be left without an expiry', async () => {
  setEnv({ KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 't' })
  // A fresh copy of the store module, which picks Redis from the environment.
  const path = '../src/store/index.ts?redis'
  const fresh = await import(path)
  const sent: unknown[][] = []
  const fetchMock = mock.method(globalThis, 'fetch', async (_url: unknown, init: { body: string }) => {
    sent.push(JSON.parse(init.body))
    return Response.json({ result: 1 })
  })
  try {
    assert.equal(await fresh.getStore().incr('rate:x', 60), 1)
    assert.equal(await fresh.getStore().extendIfEquals('lock:x', 'me', 15), true)
  } finally {
    fetchMock.mock.restore()
  }
  assert.equal(sent.length, 2, 'one request each')
  assert.equal(sent[0][0], 'EVAL')
  assert.match(String(sent[0][1]), /INCR.*EXPIRE/)
  assert.deepEqual(sent[0].slice(2), [1, 'b365mcp:rate:x', 60])
  assert.equal(sent[1][0], 'EVAL')
  assert.match(String(sent[1][1]), /GET.*==.*EXPIRE/)
  assert.deepEqual(sent[1].slice(2), [1, 'b365mcp:lock:x', '"me"', 15])
})

// ── 2. Locks ─────────────────────────────────────────────────────────────────────────────────────

test('a lock is kept while slow work runs: a second caller waits for the first to finish', async () => {
  const order: string[] = []
  const first = withLock('slow', async () => {
    order.push('first in')
    await sleep(1500) // more than twice the lock's expiry
    order.push('first out')
  }, 0.6)
  await sleep(50)
  const second = withLock('slow', async () => {
    order.push('second in')
  }, 0.6)
  await Promise.all([first, second])
  assert.deepEqual(order, ['first in', 'first out', 'second in'])
})

test('a lock is released as soon as its holder finishes, and nothing renews it afterwards', async () => {
  assert.equal(await withLock('quick', async () => 'done', 0.3), 'done')
  assert.equal(await getStore().get('lock:quick'), null)
  const started = Date.now()
  await withLock('quick', async () => {}, 0.3)
  assert.ok(Date.now() - started < 90, 'the next caller got in on its first try')
  await sleep(250) // longer than the renewal interval
  assert.equal(await getStore().get('lock:quick'), null)
})

test("a crashed holder's lock still expires, and only its owner can extend it", async () => {
  // What a holder leaves behind when its process dies mid-work: the lock, with nobody renewing it.
  await getStore().setIfAbsent('lock:crashed', 'dead-owner', 0.4)
  assert.equal(await getStore().extendIfEquals('lock:crashed', 'someone-else', 60), false)
  const started = Date.now()
  assert.equal(await withLock('crashed', async () => 'in', 0.4), 'in')
  const waited = Date.now() - started
  assert.ok(waited >= 300 && waited < 1500, `waited ${waited} ms`)
})

test('a holder whose lock is gone is told once in the log and carries on', async () => {
  const errors = mock.method(console, 'error', () => {})
  try {
    const result = await withLock('stolen', async () => {
      await getStore().del('lock:stolen')
      await sleep(800)
      return 'finished'
    }, 0.6)
    assert.equal(result, 'finished')
    assert.equal(errors.mock.calls.filter((e) => /lost the lock lock:stolen/.test(String(e.arguments[0]))).length, 1)
  } finally {
    errors.mock.restore()
  }
})

// ── 3. Storage in production ─────────────────────────────────────────────────────────────────────

const caller = { userId: 'p1', scopes: ALL.split(' '), clientId: 'test', host: 'generic' }
const ctx = (): ToolContext => ({ caller, platform: PLATFORMS.generic, providers })
const moneyCalls = () => [
  placeBet.run({ quoteId: 'Q1' }, ctx()),
  cashOut.run({ betId: 'B1', offerId: 'O1' }, ctx()),
  editBet.run({ betId: 'B1', removeSelectionIds: ['E1|ml|home'] }, ctx()),
  setAutoCashOut.run({ betId: 'B1', amount: 5 }, ctx()),
]

test('production with no shared store: a warning with the sandbox; with real accounts a failing health check and no money actions', async () => {
  const { GET: health } = await import('../app/api/health/route')
  const warn = mock.method(console, 'warn', () => {})
  try {
    setEnv({ NODE_ENV: 'production', BET365_ACCOUNT_PROVIDER: 'sandbox', KV_REST_API_URL: undefined, KV_REST_API_TOKEN: undefined, UPSTASH_REDIS_REST_URL: undefined, UPSTASH_REDIS_REST_TOKEN: undefined })
    getStore()
    getStore()
    assert.deepEqual(warn.mock.calls.map((c) => c.arguments[0]), [`[bet365-mcp] ${MEMORY_STORE_WARNING}`], 'logged once')
    let res = health()
    let body = await res.json()
    assert.equal(res.status, 200, 'a warning never fails the health check')
    assert.deepEqual(body.warnings, [MEMORY_STORE_WARNING])
    assert.equal(body.problems, undefined)
    assert.match(body.warnings[0], /quotes, approvals, idempotency keys and limits .* lost on restart and not shared between instances/)
    // The sandbox still takes bets: past the store check, the made-up quote is simply not found.
    for (const r of moneyCalls()) await assert.rejects(r, (e: { code: string }) => e.code !== 'NOT_WIRED')

    setEnv({ BET365_ACCOUNT_PROVIDER: 'internal', AUTH_ISSUER: 'https://login.bet365.test' })
    res = health()
    body = await res.json()
    assert.equal(res.status, 503)
    assert.equal(body.warnings, undefined)
    assert.ok(body.problems.some((p: string) => p.startsWith(MEMORY_STORE_WARNING) && /place a bet twice/.test(p)))
    for (const r of moneyCalls()) await assert.rejects(r, (e: { code: string; message: string }) => e.code === 'NOT_WIRED' && /shared store/.test(e.message))

    // With a shared store configured, neither.
    setEnv({ KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 't' })
    assert.equal(health().status, 200)
    assert.equal((await health().json()).warnings, undefined)
    for (const r of moneyCalls()) await assert.rejects(r, (e: { code: string }) => e.code !== 'NOT_WIRED')
    // A URL without its token is not a shared store: the server would use memory.
    setEnv({ KV_REST_API_TOKEN: undefined })
    assert.equal(health().status, 503)
    // Upstash Redis REST env vars also activate the shared Redis store.
    setEnv({ KV_REST_API_URL: undefined, KV_REST_API_TOKEN: undefined, UPSTASH_REDIS_REST_URL: 'https://upstash.test', UPSTASH_REDIS_REST_TOKEN: 'ut' })
    assert.equal(health().status, 200)
    assert.equal((await health().json()).store, 'redis')
  } finally {
    warn.mock.restore()
  }
})

// ── 4. The development sign-in with real accounts ────────────────────────────────────────────────

test('real accounts and no AUTH_ISSUER: the development sign-in answers 404, its tokens are refused, and health says why', async () => {
  const dev = await import('../src/auth/devServer')
  const routes = () => [
    dev.authorizationServerMetadata(),
    dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] }) })),
    dev.authorizePage(new Request('https://mcp.test/oauth/authorize?client_id=x')),
    dev.authorizeDecision(new Request('https://mcp.test/oauth/authorize', { method: 'POST', body: new URLSearchParams({ csrf: 'x' }) })),
    dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token' }) })),
  ]
  const withToken = () =>
    handleMcp(
      new Request('https://mcp.test/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${tokenFor('d1')}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_sports', arguments: {} } }),
      }),
      PLATFORMS.generic,
    )
  // The sandbox: the development sign-in works as before.
  assert.deepEqual((await Promise.all(routes())).map((r) => r.status === 404), [false, false, false, false, false])
  assert.equal((await withToken()).status, 200)
  assert.ok(!configProblems().some((p) => /AUTH_ISSUER/.test(p)))

  setEnv({ BET365_ACCOUNT_PROVIDER: 'internal' })
  assert.deepEqual((await Promise.all(routes())).map((r) => r.status), [404, 404, 404, 404, 404])
  const refused = await withToken()
  assert.equal(refused.status, 401)
  assert.match(refused.headers.get('www-authenticate')!, /error="invalid_token"/)
  assert.ok(configProblems().some((p) => /^AUTH_ISSUER is not set and BET365_ACCOUNT_PROVIDER is internal/.test(p)))
  // Protected Resource Metadata still answers, as it does with AUTH_ISSUER set.
  assert.equal(dev.protectedResourceMetadata('/mcp').status, 200)
})

// ── 5. The metadata document fetch ───────────────────────────────────────────────────────────────

test('which addresses count as public', () => {
  const table: [string, boolean][] = [
    ['8.8.8.8', true],
    ['93.184.216.34', true],
    ['172.32.0.1', true],
    ['100.128.0.1', true],
    ['0.0.0.0', false],
    ['10.1.2.3', false],
    ['100.64.0.1', false],
    ['100.127.255.255', false],
    ['127.0.0.1', false],
    ['127.255.255.254', false],
    ['169.254.169.254', false],
    ['172.16.0.1', false],
    ['172.31.255.255', false],
    ['192.0.2.1', false],
    ['192.168.1.1', false],
    ['198.18.0.1', false],
    ['224.0.0.1', false],
    ['255.255.255.255', false],
    ['2606:4700:4700::1111', true],
    ['2a00:1450:4009:81f::200e', true],
    ['::', false],
    ['::1', false],
    ['[::1]', false],
    ['fe80::1', false],
    ['fe80::1%eth0', false],
    ['fc00::1', false],
    ['fd12:3456::1', false],
    ['ff02::1', false],
    ['2001:db8::1', false],
    ['2001::1', false],
    ['2002:a00:1::1', false],
    ['::127.0.0.1', false],
    ['::ffff:8.8.8.8', true],
    ['::ffff:127.0.0.1', false],
    ['::ffff:7f00:1', false],
    ['::ffff:10.0.0.1', false],
    ['::ffff:169.254.169.254', false],
    ['::ffff:100.64.0.1', false],
    ['64:ff9b::808:808', true],
    ['64:ff9b::a00:1', false],
    ['localhost', false],
    ['example.com', false],
    ['1.2.3', false],
    ['', false],
  ]
  for (const [address, expected] of table) assert.equal(isPublicAddress(address), expected, address)
})

test('the development sign-in fetches a client metadata document only from a public HTTPS host, only JSON, and never more than it allows', { timeout: 10_000 }, async () => {
  const dev = await import('../src/auth/devServer')
  const redirect = 'https://client.example/cb'
  const authorize = async (clientId: string) =>
    (await dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', state: 's', resource: 'https://mcp.test/mcp' })}`))).status
  const ADDRESSES: Record<string, { address: string; family: number }[]> = {
    'public.example': [{ address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1::1', family: 6 }],
    'private.example': [{ address: '10.0.0.5', family: 4 }],
    'mixed.example': [{ address: '93.184.216.34', family: 4 }, { address: '::ffff:127.0.0.1', family: 6 }],
    'metadata.example': [{ address: 'fd00:ec2::254', family: 6 }],
  }
  const looked: string[] = []
  const lookup = mock.method(dns.promises, 'lookup', (async (host: string) => {
    looked.push(host)
    if (!ADDRESSES[host]) throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' })
    return ADDRESSES[host]
  }) as never)
  let pulled = 0
  const fetched: string[] = []
  const doc = (url: string) => JSON.stringify({ client_id: url, client_name: 'Client', redirect_uris: [redirect] })
  const fetchMock = mock.method(globalThis, 'fetch', (async (input: string, init: RequestInit) => {
    fetched.push(input)
    assert.equal(init.redirect, 'error')
    assert.ok(init.signal, 'with a timeout')
    if (input.endsWith('/html')) return new Response(doc(input), { headers: { 'content-type': 'text/html' } })
    if (input.endsWith('/huge'))
      return new Response(new ReadableStream({ pull: (c) => { pulled++; c.enqueue(new Uint8Array(4096).fill(32)) } }), { headers: { 'content-type': 'application/json' } })
    return new Response(doc(input), { headers: { 'content-type': 'application/json; charset=utf-8' } })
  }) as never)
  try {
    // Refused before anything is resolved or fetched.
    for (const url of ['https://user:pw@public.example/c', 'https://93.184.216.34/c', 'https://[2606:2800:220:1::1]/c', 'https://localhost/c', 'https://0x7f000001/c', 'https://'])
      assert.equal(await authorize(url), 400, url)
    assert.deepEqual([looked, fetched], [[], []])
    // Refused when any address the name has is not public, or it has none.
    for (const url of ['https://private.example/c', 'https://mixed.example/c', 'https://metadata.example/c', 'https://nowhere.example/c']) assert.equal(await authorize(url), 400, url)
    assert.deepEqual(fetched, [])
    // Fetched, but not JSON, or far too big: refused, and the big one is not read to the end.
    assert.equal(await authorize('https://public.example/html'), 400)
    assert.equal(await authorize('https://public.example/huge'), 400)
    assert.ok(pulled < 20, `stopped reading after ${pulled} chunks`)
    // A public host with a proper document: the consent page.
    assert.equal(await authorize('https://public.example/client.json'), 200)
  } finally {
    lookup.mock.restore()
    fetchMock.mock.restore()
  }
})

// ── 6. Results too large to send ─────────────────────────────────────────────────────────────────

test('a result too large to send is a tool error asking for less, never part of a typed object', async () => {
  class FloodOdds extends FixtureOdds {
    async getMarkets(id: string, q: Parameters<FixtureOdds['getMarkets']>[1] = {}) {
      const [first] = await super.getMarkets(id, q)
      return Array.from({ length: 3000 }, (_, i) => ({ ...first, id: `${first.id}:${i}` }))
    }
  }
  const c = await connect()
  const fits = await call(c, 'get_event_markets', { eventId: 'E1' })
  assert.equal(fits.isError, undefined)
  assert.ok(fits.structuredContent!.markets.length > 0)

  install({ odds: new FloodOdds() })
  const r = await call(c, 'get_event_markets', { eventId: 'E1' })
  assert.equal(r.isError, true)
  assert.equal(r.structuredContent, undefined)
  assert.equal(r.content[0].text, 'RESULT_TOO_LARGE: The answer is too large to send. Ask for less: fewer events or markets, a shorter period, or a smaller limit.')
  assert.ok(JSON.stringify(r).length < PLATFORMS.generic.limits.maxResultChars)

  // A change has already happened by the time its result is measured: it is never reported as an error.
  await customer('big1')
  const signedIn = await connect({ token: tokenFor('big1', 'generic', EVERYTHING) })
  const real = providers.account.setOddsFormat.bind(providers.account)
  providers.account.setOddsFormat = async (who, format) => ({ ...(await real(who, format)), notes: 'x'.repeat(200_000) }) as never
  const changed = await call(signedIn, 'set_odds_format', { format: 'american' })
  assert.equal(changed.isError, undefined, changed.content[0].text)
  assert.equal(changed.content[0].text, 'Odds will show as american.')
})
