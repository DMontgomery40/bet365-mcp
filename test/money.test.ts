// The money paths, at the points where they went wrong: Edit Bet outside the assistant allowance,
// a game that kicked off between quote and approval, a success reported as a failure, stake caps
// that failed open, and cash outs and edits approved inside the tool call.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Bet365Error } from '../src/canonical/errors'
import { ALL, PLATFORMS, approveLink, approveOnPage, call, configProblems, connect, customer, getStore, install, odds, placed, providers, quoteAndRequest, reset, sandbox, tokenFor } from './helpers'

beforeEach(() => {
  reset()
  odds.prices['E1|ml|away'] = 5.5
  odds.prices['E1|ml|home'] = 1.16
  for (const e of odds.events) e.status = 'pre_match'
})

const THREE = ['E1|ml|away', 'E2|ml|away', 'E3|ml|home']

test('Edit Bet is held to the assistant allowance, when asked for and again at approval', async () => {
  await customer('c1', 'GB', { enabled: true, perBetMinor: 2_500, perDayMinor: 10_000 })
  const c = await connect({ token: tokenFor('c1') })
  const bet = await placed(c, THREE, 25)

  // Within the allowance: the edit can be requested.
  const ok = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(ok.structuredContent!.status, 'pending_approval', ok.content[0].text)

  // The customer turns assistant betting off before approving: the approval is refused and the
  // original bet is untouched (not cashed out).
  await sandbox.setSandboxAllowance('c1', { enabled: false })
  await assert.rejects(approveLink(ok.structuredContent!.approveUrl), /assistants is off/)
  assert.equal((await call(c, 'get_bet_status', { betId: bet.betId })).structuredContent!.bet.status, 'open')

  // And with it off, a new edit isn't even offered for approval.
  const refused = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.match(refused.content[0].text, /ASSISTANT_STAKE_CAP.*off/)

  // On again at £25 a slip, but the bet is now worth far more than that: still refused.
  await sandbox.setSandboxAllowance('c1', { enabled: true, perBetMinor: 2_500, perDayMinor: 10_000 })
  odds.prices['E1|ml|away'] = 1.2
  const over = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.match(over.content[0].text, /ASSISTANT_STAKE_CAP.*a slip/)
  const bets = (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets
  assert.deepEqual(bets.map((b: any) => b.status), ['open'], 'one bet, still open, nothing re-staked')
})

test('Edit Bet is one operation: when the betting service refuses, the bet is not cashed out', async () => {
  await customer('d1')
  const c = await connect({ token: tokenFor('d1') })
  const bet = await placed(c, THREE, 10)
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  const real = providers.betting.editBet!.bind(providers.betting)
  providers.betting.editBet = async () => {
    throw new Bet365Error('STAKE_TOO_HIGH', 'bet365 will accept up to £5.00 on this bet.')
  }
  const page = await approveOnPage('d1', edit.structuredContent!.approveUrl)
  providers.betting.editBet = real
  assert.equal(page.status, 400)
  assert.match(page.text, /Nothing was placed or changed/)
  const bets = (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets
  assert.deepEqual(bets.map((b: any) => [b.status, b.legs.length]), [['open', 3]], 'the original bet is whole')
  const bal = (await call(c, 'get_account')).structuredContent!.balance
  assert.equal(bal.total.minor, 50_000 - 1_000, 'no cash-out money arrived')
})

test('without a betting service that can edit, edit_bet says so and never cashes out by itself', async () => {
  await customer('d2')
  const c = await connect({ token: tokenFor('d2') })
  const bet = await placed(c, THREE, 10)
  const betting = providers.betting
  install({ betting: Object.assign(Object.create(Object.getPrototypeOf(betting)), betting, { editBet: undefined }) })
  const r = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.match(r.content[0].text, /BET_TYPE_NOT_SUPPORTED.*Edit Bet is not available/)
  assert.equal((await call(c, 'get_bet_status', { betId: bet.betId })).structuredContent!.bet.status, 'open')
})

test('a game that kicked off, a suspended market or a moved line stops a bet at approval', async () => {
  await customer('b1')
  const c = await connect({ token: tokenFor('b1') })

  // Kick-off between the quote and the approval, where in-play betting isn't allowed.
  await call(c, 'set_safer_gambling_limit', { action: 'no_in_play_through_assistant' })
  const started = await quoteAndRequest(c, ['E2|ml|home'], 10)
  odds.events[1].status = 'in_play'
  await assert.rejects(approveLink(started.p.structuredContent!.approveUrl), /has started since this was quoted/)
  odds.events[1].status = 'pre_match'

  // The market is suspended while its selection still reads open.
  const suspended = await quoteAndRequest(c, ['E2|total|over'], 10)
  const real = odds.resolveSelections.bind(odds)
  odds.resolveSelections = async (ids: string[]) => {
    const m = await real(ids)
    for (const v of m.values()) v.market = { ...v.market, status: 'suspended' }
    return m
  }
  await assert.rejects(approveLink(suspended.p.structuredContent!.approveUrl), /Suspended/)

  // The line moved and the price didn't.
  odds.resolveSelections = real
  const moved = await quoteAndRequest(c, ['E1|total|over'], 10)
  odds.resolveSelections = async (ids: string[]) => {
    const m = await real(ids)
    for (const v of m.values()) v.selection = { ...v.selection, line: 45.5, label: 'Over 45.5' }
    return m
  }
  await assert.rejects(approveLink(moved.p.structuredContent!.approveUrl), /line moved.*Over 45\.5/)
  odds.resolveSelections = real

  assert.equal((await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.length, 0, 'nothing was placed')
})

test('the assistant is told why an approval failed, and is not handed another link for a dead quote', async () => {
  await customer('f1')
  const c = await connect({ token: tokenFor('f1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  odds.prices['E1|ml|home'] = 1.1
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /Prices moved/)
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'failed')
  assert.match(status.content[0].text, /Not placed: Prices moved.*Quote the slip again/)
  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(again.structuredContent!.status, 'failed')
  assert.equal(again.structuredContent!.approveUrl, undefined)
  assert.deepEqual((await call(c, 'list_pending_approvals')).structuredContent!.pending, [])
})

test('once the bet is placed, a failure to write it down is not reported as "nothing was placed"', async () => {
  await customer('g1')
  const c = await connect({ token: tokenFor('g1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const store = getStore() as any
  const realPush = store.push.bind(store)
  store.push = async (key: string, value: any, max?: number) => {
    if (key.startsWith('audit:')) throw new Error('store LPUSH failed: 503')
    return realPush(key, value, max)
  }
  const page = await approveOnPage('g1', p.structuredContent!.approveUrl)
  assert.equal(page.status, 200)
  assert.match(page.text, /Bet placed/)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')

  // The same for a cash out.
  const bet = (await call(c, 'list_bets')).structuredContent!.bets[0]
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const req = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })
  const cashed = await approveOnPage('g1', req.structuredContent!.approveUrl)
  store.push = realPush
  assert.equal(cashed.status, 200)
  assert.match(cashed.text, /Cashed out/)
  assert.equal((await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId })).structuredContent!.status, 'cashed_out')
})

test('a betting service that placed the bet and then failed to answer: the bet is found, not doubled', async () => {
  await customer('g2')
  const c = await connect({ token: tokenFor('g2') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const real = providers.betting.placeBet.bind(providers.betting)
  providers.betting.placeBet = async (caller, input) => {
    await real(caller, input)
    throw new Error('socket hang up')
  }
  const done = await approveLink(p.structuredContent!.approveUrl)
  providers.betting.placeBet = real
  assert.equal(done.bet.stake.minor, 1000)
  assert.equal((await call(c, 'get_bet_status', { quoteId: q.quoteId })).structuredContent!.status, 'placed')
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 1)
})

test('a fault that says nothing about the bet leaves the same quote approvable', async () => {
  await customer('g3')
  const c = await connect({ token: tokenFor('g3') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const real = providers.betting.placeBet.bind(providers.betting)
  providers.betting.placeBet = async () => {
    throw new Bet365Error('UPSTREAM_UNAVAILABLE')
  }
  const page = await approveOnPage('g3', p.structuredContent!.approveUrl)
  assert.match(page.text, /couldn't confirm what happened/)
  providers.betting.placeBet = real
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'unresolved')
  assert.match(status.content[0].text, /hasn't confirmed whether this bet was placed/)
  const retry = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal((await approveLink(retry.structuredContent!.approveUrl)).bet.stake.minor, 1000)
})

test('a stake cap that does not parse stops betting; it never removes the cap', async () => {
  await customer('e1', 'GB', { enabled: true, perBetMinor: 10_000_000, perDayMinor: 10_000_000 })
  const store = getStore()
  await store.set('acct:e1', { ...(await store.get<any>('acct:e1')), cashMinor: 10_000_000 })
  const c = await connect({ token: tokenFor('e1') })
  process.env.ASSISTANT_MAX_STAKE = '1,000'
  try {
    const r = await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5000 })
    assert.equal(r.isError, true)
    assert.match(configProblems().join(' '), /ASSISTANT_MAX_STAKE must be a plain positive amount/)
  } finally {
    delete process.env.ASSISTANT_MAX_STAKE
  }
  assert.deepEqual(configProblems(), [])
  assert.match((await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 5000 })).content[0].text, /ASSISTANT_STAKE_CAP/)
})

test('a quote says up front when the daily allowance, a limit or the balance would stop it', async () => {
  await customer('w1', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 15_000 })
  const c = await connect({ token: tokenFor('w1') })
  await placed(c, ['E1|ml|home'], 100)
  const overDay = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E2|ml|away' }], stake: 80 })).structuredContent!.quote
  assert.ok(overDay.warnings.some((w: string) => /Over today's assistant allowance \(£50\.00 left of £150\.00\)/.test(w)), overDay.warnings.join(' | '))
  await call(c, 'set_safer_gambling_limit', { action: 'set_limit', limitType: 'wager', period: 'day', amount: 110 })
  const overLimit = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E2|ml|away' }], stake: 30 })).structuredContent!.quote
  assert.ok(overLimit.warnings.some((w: string) => /daily wager limit.*refused at approval/.test(w)), overLimit.warnings.join(' | '))
})

test('a cash out approved inside the tool call comes back as cashed out, full or partial', async () => {
  await customer('h1')
  const plain = await connect({ token: tokenFor('h1') })
  const bet = await placed(plain, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const c = await connect({ token: tokenFor('h1'), elicitation: 'url', onElicit: async (p) => (await approveLink(p.url!), { action: 'accept' }) })

  const offer1 = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const part = await call(c, 'cash_out', { betId: bet.betId, offerId: offer1.offerId, amount: 6 })
  assert.equal(part.isError, undefined, part.content[0].text)
  assert.equal(part.structuredContent!.status, 'cashed_out')
  assert.match(part.content[0].text, /Cashed out £6\.00 of/)

  const offer2 = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const full = await call(c, 'cash_out', { betId: bet.betId, offerId: offer2.offerId })
  assert.equal(full.isError, undefined, full.content[0].text)
  assert.equal(full.structuredContent!.status, 'cashed_out')
  assert.equal(full.structuredContent!.bet.status, 'cashed_out')
  // Asking again for the same offer reports the same cash out; it doesn't look for another.
  assert.equal((await call(c, 'cash_out', { betId: bet.betId, offerId: offer2.offerId })).structuredContent!.status, 'cashed_out')
})

test('cash_out only acts on an offer the customer was just shown, and each request is its own', async () => {
  await customer('i1')
  const c = await connect({ token: tokenFor('i1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  assert.match((await call(c, 'cash_out', { betId: bet.betId, offerId: 'latest', amount: 5 })).content[0].text, /CASH_OUT_UNAVAILABLE.*get_cash_out_offer/)
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.reference })).structuredContent!.offer // by the receipt reference
  const five = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount: 5 })
  await approveLink(five.structuredContent!.approveUrl)
  // A different amount on the same offer is a different request, not a replay of the first.
  const fifty = await call(c, 'cash_out', { betId: bet.betId, offerId: offer.offerId, amount: 50 })
  assert.equal(fifty.structuredContent!.status, 'pending_approval', fifty.content[0].text)
  assert.notEqual(fifty.structuredContent!.approveUrl.split('?')[0], five.structuredContent!.approveUrl.split('?')[0])
})

test('Edit Bet and Auto Cash Out approved inside the tool call report what happened, once', async () => {
  await customer('a1')
  const plain = await connect({ token: tokenFor('a1') })
  const bet = await placed(plain, THREE, 10)
  const c = await connect({ token: tokenFor('a1'), elicitation: 'url', onElicit: async (p) => (await approveLink(p.url!), { action: 'accept' }) })

  const auto = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 20 })
  assert.equal(auto.structuredContent!.status, 'set', auto.content[0].text)
  assert.equal((await call(plain, 'get_bet_status', { betId: bet.betId })).structuredContent!.bet.autoCashOutAt.minor, 2000)
  assert.deepEqual((await call(plain, 'list_pending_approvals')).structuredContent!.pending, [], 'no second request left behind')

  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(edit.isError, undefined, edit.content[0].text)
  assert.equal(edit.structuredContent!.status, 'edited')
  assert.equal(edit.structuredContent!.bet.legs.length, 2)
  const bets = (await call(plain, 'list_bets', { status: 'all' })).structuredContent!.bets
  assert.deepEqual(bets.map((b: any) => b.status).sort(), ['cashed_out', 'open'], 'edited once: the old bet closed, one new bet')
  // The re-stake is the same money: it doesn't count again towards the daily allowance.
  assert.equal((await call(plain, 'get_account', { view: 'allowance' })).structuredContent!.allowance.usedToday.minor, 1000)
})

test('approving an Auto Cash Out rule says a rule was set, not that money was cashed out', async () => {
  await customer('k1')
  const c = await connect({ token: tokenFor('k1') })
  const bet = await placed(c, ['E1|ml|away'], 10)
  const auto = await call(c, 'set_auto_cash_out', { betId: bet.betId, amount: 20 })
  assert.match((await call(c, 'list_pending_approvals')).structuredContent!.pending[0].summary, /Auto Cash Out on .* at £20\.00/)
  const page = await approveOnPage('k1', auto.structuredContent!.approveUrl)
  assert.match(page.text, /Auto Cash Out set.*Nothing has been cashed out now/)
  assert.doesNotMatch(page.text, /to your balance/)
})

test('a host that passes only the text of results can price, place and check a parlay', async () => {
  await customer('t1')
  const c = await connect({ token: tokenFor('t1') })
  const ids = (text: string) => [...text.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1])
  const events = (await call(c, 'search_events', { sport: 'NFL' })).content[0].text
  const [e1, e2] = ids(events).filter((id) => /^E\d$/.test(id))
  assert.deepEqual([e1, e2], ['E1', 'E2'])
  const markets1 = (await call(c, 'get_event_markets', { eventId: e1 })).content[0].text
  const markets2 = (await call(c, 'get_event_markets', { eventId: e2 })).content[0].text
  // A GB account reads fractional odds, so that is how the text prices them.
  const pick = (text: string, name: string) => new RegExp(`${name} \\d+/\\d+ \\[([^\\]]+)\\]`).exec(text)![1]
  const legs = [pick(markets1, 'Broncos'), pick(markets2, 'Steelers')]
  assert.deepEqual(legs, ['E1|ml|home', 'E2|ml|away'])
  const quote = (await call(c, 'quote_bet_slip', { betType: 'parlay', legs: legs.map((selectionId) => ({ selectionId })), stake: 10 })).content[0].text
  const quoteId = /Quote (Q\w+)/.exec(quote)![1]
  const place = (await call(c, 'place_bet', { quoteId })).content[0].text
  await approveLink(/https:\/\/\S+/.exec(place)![0])
  const status = (await call(c, 'get_bet_status', { quoteId })).content[0].text
  const betId = ids(status).at(-1)!
  assert.match((await call(c, 'get_cash_out_offer', { betId })).content[0].text, /Cash out|unavailable/)
  assert.match((await call(c, 'list_bets')).content[0].text, new RegExp(`\\[${betId}\\]`))
})

test('a client that sends no resource indicator gets a token for its own platform endpoint', async () => {
  const dev = await import('../src/auth/devServer')
  const { createHash, randomBytes } = await import('node:crypto')
  const { handleMcp } = await import('../src/http/mcp')
  const flow = async (redirect: string) => {
    const reg = await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Client' }) }))).json()
    const verifier = randomBytes(32).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const page = await dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=S256&state=s&scope=${encodeURIComponent('account:read bets:read')}`))
    const csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]
    const nonce = /consent_nonce=([\w-]+)/.exec(page.headers.get('set-cookie')!)![1]
    const decision = await dev.authorizeDecision(new Request('https://mcp.test/oauth/authorize', { method: 'POST', headers: { cookie: `consent_nonce=${nonce}` }, body: new URLSearchParams({ csrf, jurisdiction: 'GB', decision: 'allow' }) }))
    const code = new URL(decision.headers.get('location')!).searchParams.get('code')!
    const tok = await (await dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: reg.client_id, code_verifier: verifier }) }))).json()
    const hit = async (platform: keyof typeof PLATFORMS) =>
      (await handleMcp(new Request(`https://mcp.test/mcp${platform === 'generic' ? '' : `/${platform}`}`, { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), PLATFORMS[platform])).status
    return { generic: await hit('generic'), claude: await hit('claude'), chatgpt: await hit('chatgpt'), grok: await hit('grok'), gemini: await hit('gemini') }
  }
  // Each platform's own callback gets a token for that platform's endpoint, and for no other.
  assert.deepEqual(await flow('https://grok.com/connectors-oauth-exchange-code/'), { generic: 401, claude: 401, chatgpt: 401, grok: 200, gemini: 401 })
  assert.deepEqual(await flow('https://claude.ai/api/mcp/auth_callback'), { generic: 401, claude: 200, chatgpt: 401, grok: 401, gemini: 401 })
  assert.deepEqual(await flow('https://antigravity.google/oauth-callback'), { generic: 401, claude: 401, chatgpt: 401, grok: 401, gemini: 200 })
  assert.deepEqual(await flow('https://oauth-redirect.googleusercontent.com/r/bet365-demo'), { generic: 401, claude: 401, chatgpt: 401, grok: 401, gemini: 200 })
  assert.deepEqual(await flow('https://example.com/callback'), { generic: 200, claude: 401, chatgpt: 401, grok: 401, gemini: 401 })
  void ALL
})

test('Google Connected Apps keeps a non-rotating refresh token and accepts client_id via Authorization: Basic', async () => {
  const dev = await import('../src/auth/devServer')
  const { createHash, randomBytes } = await import('node:crypto')
  const redirect = 'https://oauth-redirect.googleusercontent.com/r/bet365-demo'
  const reg = await (await dev.register(new Request('https://mcp.test/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [redirect], client_name: 'Google' }) }))).json()
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const page = await dev.authorizePage(new Request(`https://mcp.test/oauth/authorize?response_type=code&client_id=${encodeURIComponent(reg.client_id)}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=S256&state=s&scope=${encodeURIComponent('account:read')}`))
  const csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]
  const nonce = /consent_nonce=([\w-]+)/.exec(page.headers.get('set-cookie')!)![1]
  const decision = await dev.authorizeDecision(new Request('https://mcp.test/oauth/authorize', { method: 'POST', headers: { cookie: `consent_nonce=${nonce}` }, body: new URLSearchParams({ csrf, jurisdiction: 'GB', decision: 'allow' }) }))
  const code = new URL(decision.headers.get('location')!).searchParams.get('code')!
  const basic = `Basic ${Buffer.from(`${encodeURIComponent(reg.client_id)}:`).toString('base64')}`
  const first = await (await dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', headers: { authorization: basic }, body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: verifier }) }))).json()
  assert.ok(first.access_token && first.refresh_token)
  // First and second refresh with the exact same refresh token both succeed and return the same refresh_token.
  const r1 = await (await dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', headers: { authorization: basic }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: first.refresh_token }) }))).json()
  assert.equal(r1.refresh_token, first.refresh_token)
  const r2 = await (await dev.token(new Request('https://mcp.test/oauth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', client_id: reg.client_id, refresh_token: first.refresh_token }) }))).json()
  assert.equal(r2.refresh_token, first.refresh_token)
  assert.ok(r2.access_token)
})

// ── Edge cases found in review ───────────────────────────────────────────────

const lostAnswer = <F extends (...a: any[]) => Promise<any>>(real: F) =>
  (async (...a: any[]) => {
    await real(...a)
    throw new Error('socket hang up')
  }) as unknown as F

test('a pre-match quote is refused once its start time has passed, even if the feed still says pre-match', async () => {
  await customer('st1')
  const c = await connect({ token: tokenFor('st1') })
  const { p } = await quoteAndRequest(c, ['E2|ml|home'], 10)
  const was = odds.events[1].startsAt
  odds.events[1].startsAt = new Date(Date.now() - 60_000).toISOString()
  try {
    await assert.rejects(approveLink(p.structuredContent!.approveUrl), /due to start by now/)
  } finally {
    odds.events[1].startsAt = was
  }
  assert.equal((await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.length, 0)
})

test('a slip of several bets is only placed at the quoted prices, even when a price got better', async () => {
  await customer('mb1')
  const c = await connect({ token: tokenFor('mb1') })
  const q = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E2|ml|away' }], stake: 10 })).structuredContent!.quote
  const p = await call(c, 'place_bet', { quoteId: q.quoteId, priceChange: 'accept_better' })
  odds.prices['E1|ml|home'] = 1.2
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /slip of several bets is only placed at the prices quoted/)
})

test('a cash out that went through with its answer lost is found on the next approval, not called a failure', async () => {
  await customer('la1')
  const c = await connect({ token: tokenFor('la1') })
  const bet = await placed(c, ['E1|ml|away'], 100)
  odds.prices['E1|ml|away'] = 3.0
  const offer = (await call(c, 'get_cash_out_offer', { betId: bet.betId })).structuredContent!.offer
  const args = { betId: bet.betId, offerId: offer.offerId }
  const first = await call(c, 'cash_out', args)
  const real = providers.betting.cashOut.bind(providers.betting)
  providers.betting.cashOut = lostAnswer(real)
  const page = await approveOnPage('la1', first.structuredContent!.approveUrl)
  providers.betting.cashOut = real
  assert.match(page.text, /couldn't confirm what happened/)
  // Declining now can't claim nothing happened.
  const { decline, link } = await import('./helpers')
  const again = await call(c, 'cash_out', args)
  assert.equal(again.structuredContent!.status, 'unresolved')
  const d = link(again.structuredContent!.approveUrl)
  await assert.rejects(decline(d.id, d.token), /may already have gone through/)
  // Approving again repeats the same call: bet365 answers with what it already did.
  const retry = await call(c, 'cash_out', args)
  const done = await approveOnPage('la1', retry.structuredContent!.approveUrl)
  assert.equal(done.status, 200)
  assert.match(done.text, /Cashed out/)
  assert.equal((await call(c, 'cash_out', args)).structuredContent!.status, 'cashed_out')
  const tx = (await call(c, 'get_transactions', { type: 'cash_out' })).structuredContent!.transactions
  assert.equal(tx.length, 1, 'cashed out once')
})

test('an edit that went through with its answer lost is found on the next approval', async () => {
  await customer('la2')
  const c = await connect({ token: tokenFor('la2') })
  const bet = await placed(c, THREE, 10)
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  const realEdit = providers.betting.editBet!.bind(providers.betting)
  const realFind = providers.betting.findByIdempotencyKey.bind(providers.betting)
  providers.betting.editBet = lostAnswer(realEdit)
  providers.betting.findByIdempotencyKey = async () => {
    throw new Error('socket hang up')
  }
  const page = await approveOnPage('la2', edit.structuredContent!.approveUrl)
  providers.betting.editBet = realEdit
  assert.match(page.text, /couldn't confirm what happened/)
  const pending = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.equal(pending.length, 1, 'still waiting, as far as we know')
  providers.betting.findByIdempotencyKey = realFind
  const done = await approveOnPage('la2', pending[0].approveUrl)
  assert.equal(done.status, 200)
  assert.match(done.text, /Bet edited/)
  const bets = (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets
  assert.deepEqual(bets.map((b: any) => b.status).sort(), ['cashed_out', 'open'], 'edited once')
})

test('a bet that was placed with its answer lost is reported placed, never "expired, quote again"', async () => {
  await customer('la3')
  const c = await connect({ token: tokenFor('la3') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const realPlace = providers.betting.placeBet.bind(providers.betting)
  const realFind = providers.betting.findByIdempotencyKey.bind(providers.betting)
  providers.betting.placeBet = lostAnswer(realPlace)
  providers.betting.findByIdempotencyKey = async () => null // the lookup misses too, for now
  const page = await approveOnPage('la3', p.structuredContent!.approveUrl)
  providers.betting.placeBet = realPlace
  providers.betting.findByIdempotencyKey = realFind
  assert.match(page.text, /couldn't confirm what happened/)
  // The quote runs out before anyone looks again.
  const rec = (await getStore().get<any>(`quote:${q.quoteId}`))!
  await getStore().set(`quote:${q.quoteId}`, { ...rec, quote: { ...rec.quote, expiresAt: new Date(Date.now() - 1000).toISOString() } })
  const again = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(again.structuredContent!.status, 'placed', again.content[0].text)
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 1)
})

test('a bet bet365 rejected stays failed: looking it up never turns it into a placed bet', async () => {
  await customer('rj1')
  const c = await connect({ token: tokenFor('rj1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const realPlace = providers.betting.placeBet.bind(providers.betting)
  const realFind = providers.betting.findByIdempotencyKey.bind(providers.betting)
  const rejected = { betId: 'BREJ', reference: 'REJ0000001', betType: 'single', status: 'rejected', legs: [], stake: { minor: 1000, currency: 'GBP', display: '£10.00' }, potentialReturn: { minor: 1160, currency: 'GBP', display: '£11.60' }, placedAt: new Date().toISOString() } as never
  providers.betting.placeBet = async () => rejected
  providers.betting.findByIdempotencyKey = async () => rejected
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /did not accept this bet/)
  const status = await call(c, 'get_bet_status', { quoteId: q.quoteId })
  assert.equal(status.structuredContent!.status, 'failed')
  assert.equal((await call(c, 'place_bet', { quoteId: q.quoteId })).structuredContent!.status, 'failed')
  providers.betting.placeBet = realPlace
  providers.betting.findByIdempotencyKey = realFind
})

test('pressing Approve twice never shows "nothing was placed" for a bet the first press placed', async () => {
  await customer('dp1')
  const c = await connect({ token: tokenFor('dp1') })
  const { p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const url = p.structuredContent!.approveUrl
  const pages = await Promise.all([approveOnPage('dp1', url), approveOnPage('dp1', url)])
  for (const page of pages) assert.doesNotMatch(page.text, /Nothing was placed/)
  assert.ok(pages.some((page) => /Bet placed/.test(page.text)))
  assert.equal((await call(c, 'list_bets')).structuredContent!.bets.length, 1)
})

test("an edit can't stake more than the per-slip allowance when the bet's value rises at the last moment", async () => {
  await customer('mv1', 'GB', { enabled: true, perBetMinor: 2_500, perDayMinor: 10_000 })
  const c = await connect({ token: tokenFor('mv1') })
  const bet = await placed(c, THREE, 25)
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
  const real = providers.betting.editBet!.bind(providers.betting)
  providers.betting.editBet = async (caller, input) => {
    odds.prices['E1|ml|away'] = 1.2 // the value jumps after the checks and before bet365 values it
    return real(caller, input)
  }
  await assert.rejects(approveLink(edit.structuredContent!.approveUrl), /value rose/)
  providers.betting.editBet = real
  assert.deepEqual((await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets.map((b: any) => b.status), ['open'])
})

test("an edit re-stakes the same money, so it doesn't need room in the day's allowance", async () => {
  await customer('da1', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 10_000 })
  const c = await connect({ token: tokenFor('da1') })
  const bet = await placed(c, THREE, 60) // £40 of the day's £100 left; the bet is worth about £57
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
  assert.equal((await approveLink(edit.structuredContent!.approveUrl)).kind, 'edit')
  assert.equal((await call(c, 'get_account', { view: 'allowance' })).structuredContent!.allowance.usedToday.minor, 6000)
})

test('a teaser can be approved: its lines and price are the teaser table’s, not the live legs’', async () => {
  const { price } = await import('../src/canonical/price')
  ;(odds as any).priceTeaser = async (legs: any[], points: number) => ({
    legs: legs.map((l) => ({ ...l, selection: { ...l.selection, line: l.selection.line + points, label: `${l.selection.label} (teased ${points})` } })),
    price: price(1.83),
  })
  try {
    await customer('tz1')
    const c = await connect({ token: tokenFor('tz1') })
    const q = await call(c, 'quote_bet_slip', { betType: 'teaser', teaserPoints: 6, legs: [{ selectionId: 'E1|spread|home' }, { selectionId: 'E2|total|over' }], stake: 10 })
    assert.equal(q.isError, undefined, q.content[0].text)
    const p = await call(c, 'place_bet', { quoteId: q.structuredContent!.quote.quoteId })
    const done = await approveLink(p.structuredContent!.approveUrl)
    assert.equal(done.bet.betType, 'teaser')
    assert.equal(done.bet.potentialReturn.minor, 1830)
  } finally {
    delete (odds as any).priceTeaser
  }
})
