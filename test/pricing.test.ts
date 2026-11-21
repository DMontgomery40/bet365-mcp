// Pricing at approval and the rules around it: a same game parlay priced again by bet365's pricer,
// a slip price with no return, Edit Bet's kept legs priced as the slip they make, bonus bets under
// the per-slip caps, a price-change policy that says what it is, an edit in flight never called
// failed, the small ones (a rejected bet in a list, lost answers in the pending list, Decline on
// something unconfirmed, an unknown sport), a return too large to pay exactly, and whole days.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { money, parlayDecimal, parlayReturn, price, returnFor } from '../src/canonical/price'
import type { BettingProvider, ResolvedSelection } from '../src/providers/types'
import { approveLink, approveOnPage as pressApprove, call, config, confirmGet, confirmPost, connect, customer, getStore, install, link, odds, placed, providers, quoteAndRequest, reset, sandbox, signDevBrowserId, tokenFor } from './helpers'

const PRICES = { ...odds.prices }
const EVENTS = odds.events.map((e) => ({ ...e }))
const realResolve = odds.resolveSelections.bind(odds)

beforeEach(() => {
  reset()
  odds.prices = { ...PRICES }
  odds.events = EVENTS.map((e) => ({ ...e }))
  odds.resolveSelections = realResolve
  delete (odds as any).priceSameGameParlay
  delete process.env.ASSISTANT_MAX_STAKE
})

const THREE = ['E1|ml|away', 'E2|ml|away', 'E3|ml|home']
const SGP = ['E1|ml|home', 'E1|total|over']

/** bet365's correlation pricer, for the test: 80% of the product of the legs. */
const pricer = (legs: ResolvedSelection[]) => price(parlayDecimal(legs.map((l) => l.selection.price)) * 0.8)
const withPricer = () => ((odds as any).priceSameGameParlay = async (legs: ResolvedSelection[]) => pricer(legs))

/** The sandbox betting service behind a front the test controls (as in money-recovery.test.ts). */
function controlled(extra: Partial<BettingProvider['capabilities']> = {}) {
  const real = new sandbox.SandboxBetting(odds)
  const methods = ['placeBet', 'findByIdempotencyKey', 'getBet', 'listBets', 'getCashOutOffer', 'cashOut', 'setAutoCashOut', 'editBet'] as const
  const front = { name: real.name, capabilities: { ...real.capabilities, ...extra } } as BettingProvider & Record<string, unknown>
  for (const m of methods) (front as Record<string, unknown>)[m] = (real[m] as (...a: unknown[]) => unknown).bind(real)
  install({ betting: front })
  return { real, front }
}

const lostAnswer = <F extends (...a: any[]) => Promise<any>>(real: F) =>
  (async (...a: any[]) => {
    await real(...a)
    throw new Error('socket hang up')
  }) as unknown as F
const lookupDown = async (): Promise<never> => {
  throw new Error('lookup timed out')
}

async function editStored<T>(key: string, change: (v: T) => T) {
  await getStore().set(key, change((await getStore().get<T>(key))!))
}

const unescape = (t: string) => t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&')
const approveOnPage = async (userId: string, url: string) => {
  const r = await pressApprove(userId, url)
  return { ...r, text: unescape(r.text) }
}
const cookie = (userId: string) => `dev_sub=${signDevBrowserId(userId, config.signingSecret)}`
/** The development approval page as the signed-in customer sees it: its text, and its HTML. */
async function viewPage(userId: string, url: string) {
  const { id, token } = link(url)
  const html = await (await confirmGet(id, token, new Request(`https://mcp.test/confirm/${id}?t=${token}`, { headers: { cookie: cookie(userId) } }))).text()
  return { html, text: unescape(html.replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) }
}
async function declineOnPage(userId: string, url: string) {
  const { id, token } = link(url)
  const res = await confirmPost(id, new Request(`https://mcp.test/confirm/${id}`, { method: 'POST', headers: { cookie: cookie(userId), 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams({ t: token, decision: 'decline' }) }))
  return { status: res.status, text: unescape((await res.text()).replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) }
}
const sgpSlip = (legs: string[], stake: number, extra: Record<string, unknown> = {}) => ({ betType: 'same_game_parlay', legs: legs.map((selectionId) => ({ selectionId })), stake, ...extra })
const allBets = async (c: Awaited<ReturnType<typeof connect>>) => (await call(c, 'list_bets', { status: 'all' })).structuredContent!.bets

// ── 1. A same game parlay is priced again at approval ───────────────────────────────────────────

test('a same game parlay is priced again by bet365’s pricer at approval, and the policy applies to that combined price', async () => {
  withPricer()
  await customer('sg1')
  const c = await connect({ token: tokenFor('sg1') })
  const q = await call(c, 'quote_bet_slip', sgpSlip(SGP, 10))
  assert.equal(q.isError, undefined, q.content[0].text)
  const quote = q.structuredContent!.quote
  assert.equal(quote.combinedPrice.decimal, 1.7354)
  assert.equal(quote.potentialReturn.minor, 1735)
  const p = await call(c, 'place_bet', { quoteId: quote.quoteId, priceChange: 'accept_better' })

  // A leg lengthens: the pricer's combined price is now 2.32. The page says so, and approving places it there.
  odds.prices['E1|total|over'] = 2.5
  const shown = (await viewPage('sg1', p.structuredContent!.approveUrl)).text
  assert.match(shown, /same game parlay has moved: now .*returning £23\.20 \(quoted .*returning £17\.35\)/)
  assert.match(shown, /price for the whole same game parlay that counts/)
  const done = await approveLink(p.structuredContent!.approveUrl)
  assert.equal(done.bet.price!.decimal, 2.32)
  assert.equal(done.bet.potentialReturn.minor, 2320)

  // Worse for the customer: stopped, even under accept_better.
  const worse = await quoteAndRequest(c, SGP, 10, 'same_game_parlay')
  await call(c, 'place_bet', { quoteId: worse.q.quoteId, priceChange: 'accept_better' })
  odds.prices['E1|total|over'] = 1.5
  await assert.rejects(approveLink(worse.p.structuredContent!.approveUrl), /PRICE_CHANGED|same game parlay moved/)

  // Better, under reject: stopped.
  const strict = await quoteAndRequest(c, SGP, 10, 'same_game_parlay')
  odds.prices['E1|total|over'] = 1.9
  await assert.rejects(approveLink(strict.p.structuredContent!.approveUrl), /same game parlay moved/)
  assert.equal((await allBets(c)).length, 1, 'only the first was placed')
})

test('a same game parlay that can’t be priced again at approval is not placed', async () => {
  withPricer()
  await customer('sg2')
  const c = await connect({ token: tokenFor('sg2') })
  const { p } = await quoteAndRequest(c, SGP, 10, 'same_game_parlay')
  delete (odds as any).priceSameGameParlay
  assert.match((await viewPage('sg2', p.structuredContent!.approveUrl)).text, /couldn't price this same game parlay again/)
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /NOT_PRICED_BY_PROVIDER|Same game parlays are priced by bet365/)
  assert.equal((await allBets(c)).length, 0)
})

// ── 2. A slip price with no return ──────────────────────────────────────────────────────────────

test('a slip service answer with a combined price and no return has its return worked out from that price', async () => {
  await customer('ps1')
  const { front } = controlled({ betTypes: ['single', 'parlay', 'same_game_parlay', 'round_robin', 'system'] })
  const c = await connect({ token: tokenFor('ps1') })
  front.priceSlip = async () => ({ combinedPrice: price(3.0) })
  const q = await call(c, 'quote_bet_slip', sgpSlip(SGP, 10))
  assert.equal(q.isError, undefined, q.content[0].text)
  assert.equal(q.structuredContent!.quote.potentialReturn.minor, 3000)
  const p = await call(c, 'place_bet', { quoteId: q.structuredContent!.quote.quoteId })
  assert.equal((await approveLink(p.structuredContent!.approveUrl)).bet.potentialReturn.minor, 3000)

  // A bonus bet whose stake isn't returned: 30.00 less the 10.00 bonus stake, never below nothing.
  const bonusBetId = (await getStore().get<any>('acct:ps1'))!.bonusBets[0].id
  const bonus = await call(c, 'quote_bet_slip', sgpSlip(SGP, 10, { bonusBetId }))
  assert.equal(bonus.isError, undefined, bonus.content[0].text)
  assert.equal(bonus.structuredContent!.quote.potentialReturn.minor, 2000)

  // Neither a price nor a return: refused.
  front.priceSlip = async () => ({})
  assert.match((await call(c, 'quote_bet_slip', sgpSlip(SGP, 10))).content[0].text, /NOT_PRICED_BY_PROVIDER.*did not return a price/)
})

// ── 3. Edit Bet prices the kept legs as the slip they make ──────────────────────────────────────

test('Edit Bet prices kept legs from one game with the same game parlay pricer, shows that return, and holds bet365 to it', async () => {
  withPricer()
  await customer('ed1')
  const c = await connect({ token: tokenFor('ed1') })
  const { p } = await quoteAndRequest(c, [...SGP, 'E1|prop:nix:td|over'], 10, 'same_game_parlay')
  const bet = (await approveLink(p.structuredContent!.approveUrl)).bet

  // Nothing to price them with: the edit is refused, with the reason.
  delete (odds as any).priceSameGameParlay
  const refused = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E1|total|over'] })
  assert.match(refused.content[0].text, /NOT_PRICED_BY_PROVIDER.*can't be edited here/)

  withPricer()
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E1|prop:nix:td|over'] })
  assert.equal(edit.structuredContent!.status, 'pending_approval', edit.content[0].text)
  const req = (await getStore().get<any>(`edit-req:${link(edit.structuredContent!.approveUrl).id}`))!
  const kept = [price(1.16), price(1.87)]
  const priced = returnFor(req.offerAmount, price(parlayDecimal(kept) * 0.8))
  assert.equal(req.expectedReturn.minor, priced.minor, 'the pricer’s figure')
  assert.notEqual(req.expectedReturn.minor, parlayReturn(req.offerAmount, kept).minor, 'not the product of the legs')
  assert.ok(edit.content[0].text.includes(`to return ${priced.display}`), edit.content[0].text)
  assert.ok((await viewPage('ed1', edit.structuredContent!.approveUrl)).text.includes(`New potential return ${priced.display}`))

  let sent: any
  const real = providers.betting.editBet!.bind(providers.betting)
  providers.betting.editBet = async (caller, input) => ((sent = input), real(caller, input))
  await approveLink(edit.structuredContent!.approveUrl)
  assert.equal(sent.minReturn.minor, priced.minor, 'bet365 is held to the return the customer was shown')
})

// ── 4. Bonus bets under the per-slip caps ───────────────────────────────────────────────────────

test('a bonus bet is held to the per-slip allowance and ASSISTANT_MAX_STAKE, at quote and at approval; the daily budget counts cash only', async () => {
  await customer('bb1', 'GB', { enabled: true, perBetMinor: 2_500, perDayMinor: 5_000 })
  await editStored<any>('acct:bb1', (a) => ({ ...a, bonusBets: [{ ...a.bonusBets[0], amount: money(10_000, 'GBP') }] }))
  const bonusBetId = (await getStore().get<any>('acct:bb1'))!.bonusBets[0].id
  const c = await connect({ token: tokenFor('bb1') })
  const slip = { betType: 'single', legs: [{ selectionId: 'E1|ml|away' }], stake: 100, bonusBetId }
  assert.match((await call(c, 'quote_bet_slip', slip)).content[0].text, /ASSISTANT_STAKE_CAP.*£25\.00 a slip/)

  process.env.ASSISTANT_MAX_STAKE = '50'
  await sandbox.setSandboxAllowance('bb1', { enabled: true, perBetMinor: 20_000, perDayMinor: 5_000 })
  assert.match((await call(c, 'quote_bet_slip', slip)).content[0].text, /ASSISTANT_STAKE_CAP.*most per slip is £50\.00/)
  delete process.env.ASSISTANT_MAX_STAKE

  // Within the per-slip caps, and over the day's £50.00: a bonus bet uses none of the day's budget.
  const q = await call(c, 'quote_bet_slip', slip)
  assert.equal(q.isError, undefined, q.content[0].text)
  assert.ok(!q.structuredContent!.quote.warnings.some((w: string) => /today's assistant allowance/.test(w)))
  const p = await call(c, 'place_bet', { quoteId: q.structuredContent!.quote.quoteId })

  // The allowance is lowered before approval: the bonus bet is refused there too.
  await sandbox.setSandboxAllowance('bb1', { enabled: true, perBetMinor: 2_500, perDayMinor: 5_000 })
  await assert.rejects(approveLink(p.structuredContent!.approveUrl), /allowance of £25\.00 a slip/)
  assert.equal((await allBets(c)).length, 0)

  const again = await quoteAndRequest(c, ['E1|ml|away'], 10)
  await sandbox.setSandboxAllowance('bb1', { enabled: true, perBetMinor: 20_000, perDayMinor: 5_000 })
  const bonusQuote = await call(c, 'quote_bet_slip', slip)
  const bonusPlace = await call(c, 'place_bet', { quoteId: bonusQuote.structuredContent!.quote.quoteId })
  assert.equal((await approveLink(bonusPlace.structuredContent!.approveUrl)).bet.stake.minor, 10_000)
  await approveLink(again.p.structuredContent!.approveUrl)
  assert.equal((await call(c, 'get_assistant_allowance')).structuredContent!.allowance.usedToday.minor, 1_000, 'the cash bet only')
})

// ── 5. The price-change policy says what it is ──────────────────────────────────────────────────

test('place_bet returns the price-change policy in force, switches it until an approval is tried, and then keeps it and says so', async () => {
  await customer('pc1')
  const c = await connect({ token: tokenFor('pc1') })
  const q = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }], stake: 10 })).structuredContent!.quote
  const first = await call(c, 'place_bet', { quoteId: q.quoteId })
  assert.equal(first.structuredContent!.priceChange, 'reject')

  const switched = await call(c, 'place_bet', { quoteId: q.quoteId, priceChange: 'accept_better' })
  assert.equal(switched.structuredContent!.priceChange, 'accept_better')
  assert.match(switched.content[0].text, /policy is now accept_better .*changed from reject/)

  // An approval is tried and doesn't go through (a fault before bet365 was asked): the policy stays.
  odds.resolveSelections = async () => {
    throw new Error('feed timeout')
  }
  await assert.rejects(approveLink(switched.structuredContent!.approveUrl))
  odds.resolveSelections = realResolve
  const kept = await call(c, 'place_bet', { quoteId: q.quoteId, priceChange: 'reject' })
  assert.equal(kept.structuredContent!.status, 'pending_approval', kept.content[0].text)
  assert.equal(kept.structuredContent!.priceChange, 'accept_better')
  assert.match(kept.content[0].text, /stays accept_better: the customer has already tried to approve/)
  // And it is the one approval uses: a better price goes through.
  odds.prices['E1|ml|home'] = 1.2
  assert.equal((await approveLink(kept.structuredContent!.approveUrl)).bet.legs[0].price.decimal, 1.2)
})

test('the several-bets exception is stated in the tool, the field and on the approval page', async () => {
  await customer('pc2')
  const c = await connect({ token: tokenFor('pc2') })
  const tool = (await c.listTools()).tools.find((t) => t.name === 'place_bet')!
  assert.match(tool.description!, /several bets .*only placed at the quoted prices/)
  assert.match(JSON.stringify(tool.inputSchema), /several bets .*only ever placed at the quoted prices/)
  const q = (await call(c, 'quote_bet_slip', { betType: 'single', legs: [{ selectionId: 'E1|ml|home' }, { selectionId: 'E2|ml|away' }], stake: 10 })).structuredContent!.quote
  const p = await call(c, 'place_bet', { quoteId: q.quoteId, priceChange: 'accept_better' })
  assert.match(p.content[0].text, /a slip of several bets is only placed at the quoted prices/)
  const shown = (await viewPage('pc2', p.structuredContent!.approveUrl)).text
  assert.match(shown, /several bets, so it is only placed at the prices shown/)
  assert.doesNotMatch(shown, /placed at the new price/)
})

// ── 6. An edit in flight is never recorded as failed ────────────────────────────────────────────

test('an edit sent to bet365 stays unresolved when approved again while the lookup finds nothing yet', async () => {
  await customer('fl1')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('fl1') })
  const bet = await placed(c, THREE, 10)
  const args = { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] }
  const edit = await call(c, 'edit_bet', args)
  front.editBet = lostAnswer(real.editBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  assert.match((await approveOnPage('fl1', edit.structuredContent!.approveUrl)).text, /couldn't confirm what happened/)
  front.editBet = real.editBet.bind(real)

  // bet365 answers the lookup, "none", while the edit is still in flight; the customer approves again.
  front.findByIdempotencyKey = async () => null
  const listed = (await call(c, 'list_pending_approvals')).structuredContent!.pending
  assert.equal(listed.length, 1)
  const again = await approveOnPage('fl1', listed[0].approveUrl)
  assert.equal(again.status, 400)
  assert.match(again.text, /hasn't confirmed whether this edit was made/)
  assert.doesNotMatch(again.text, /Nothing was placed or changed/)
  assert.equal((await getStore().get<any>(`edit-req:${link(listed[0].approveUrl).id}`))!.status, 'pending_approval')
  assert.equal((await call(c, 'edit_bet', args)).structuredContent!.status, 'unresolved')

  front.findByIdempotencyKey = real.findByIdempotencyKey.bind(real)
  assert.equal((await call(c, 'edit_bet', args)).structuredContent!.status, 'edited')
})

// ── 7. Small ones ───────────────────────────────────────────────────────────────────────────────

test('a bet bet365 rejected is listed as not placed, and one it has not accepted as not accepted yet', async () => {
  await customer('bl1')
  const c = await connect({ token: tokenFor('bl1') })
  const rejected = await placed(c, ['E1|ml|home'], 10)
  const pending = await placed(c, ['E2|ml|away'], 10)
  await editStored<any>(`bet:bl1:${rejected.betId}`, (b) => ({ ...b, status: 'rejected' }))
  await editStored<any>(`bet:bl1:${pending.betId}`, (b) => ({ ...b, status: 'pending' }))
  const lines = (await call(c, 'list_bets', { status: 'all' })).content[0].text.split('\n')
  const line = (betId: string) => lines.find((l) => l.includes(`[${betId}]`))!
  assert.match(line(rejected.betId), /not placed: bet365 did not accept it/)
  assert.doesNotMatch(line(rejected.betId), /placed \d{4}/)
  assert.match(line(pending.betId), /not accepted yet/)
  assert.doesNotMatch(line(pending.betId), /placed \d{4}/)
})

test('list_pending_approvals looks up a bet or an edit whose answer was lost before listing it as waiting', async () => {
  await customer('pa1')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('pa1') })
  const bet = await placed(c, THREE, 10)
  const { p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  const edit = await call(c, 'edit_bet', { betId: bet.betId, removeSelectionIds: ['E3|ml|home'] })
  front.placeBet = lostAnswer(real.placeBet.bind(real))
  front.editBet = lostAnswer(real.editBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  await approveOnPage('pa1', p.structuredContent!.approveUrl)
  await approveOnPage('pa1', edit.structuredContent!.approveUrl)
  assert.equal((await call(c, 'list_pending_approvals')).structuredContent!.pending.length, 2, 'not confirmed either way while bet365 is silent')
  front.findByIdempotencyKey = real.findByIdempotencyKey.bind(real)
  assert.deepEqual((await call(c, 'list_pending_approvals')).structuredContent!.pending, [], 'bet365 made both')
})

test('Decline on a request bet365 hasn’t confirmed either way does not use up the link', async () => {
  await customer('dc1')
  const { real, front } = controlled()
  const c = await connect({ token: tokenFor('dc1') })
  const { q, p } = await quoteAndRequest(c, ['E1|ml|home'], 10)
  front.placeBet = lostAnswer(real.placeBet.bind(real))
  front.findByIdempotencyKey = lookupDown
  await approveOnPage('dc1', p.structuredContent!.approveUrl)
  const url = (await call(c, 'place_bet', { quoteId: q.quoteId })).structuredContent!.approveUrl
  assert.doesNotMatch((await viewPage('dc1', url)).html, /value="decline"/, 'nothing to decline until bet365 answers')
  const declined = await declineOnPage('dc1', url)
  assert.match(declined.text, /can't be declined now/)
  front.findByIdempotencyKey = real.findByIdempotencyKey.bind(real)
  const after = await approveOnPage('dc1', url)
  assert.equal(after.status, 200, after.text)
  assert.match(after.text, /Bet placed/)
})

test('list_bets says when a sport matches nothing, rather than listing every sport', async () => {
  await customer('sp1')
  const c = await connect({ token: tokenFor('sp1') })
  await placed(c, ['E1|ml|home'], 10)
  const r = await call(c, 'list_bets', { status: 'all', sport: 'quidditch' })
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /^NOT_FOUND: Found nothing for "quidditch": it doesn't match a sport bet365 offers, so no bets were listed\. Ask for one of these instead: .*Soccer.*; or leave the sport out/)
})

// ── 8. A return too large to pay exactly ────────────────────────────────────────────────────────

test('a stake whose return is too large to pay exactly is refused as STAKE_TOO_HIGH, not as a fault to retry', async () => {
  const r = await call(await connect(), 'quote_bet_slip', { betType: 'parlay', legs: THREE.map((selectionId) => ({ selectionId })), stake: 5e13 })
  assert.equal(r.isError, true)
  assert.match(r.content[0].text, /^STAKE_TOO_HIGH: .*smaller stake or fewer legs/)
  assert.doesNotMatch(r.content[0].text, /try again|UPSTREAM_UNAVAILABLE/i)
})

// ── 9. Whole days in the account's time zone ────────────────────────────────────────────────────

test('a bare date is a whole day in the account’s time zone, for list_bets and the betting review; a timestamp is exact', async () => {
  await customer('dt1')
  const c = await connect({ token: tokenFor('dt1') })
  const late = await placed(c, ['E1|ml|home'], 10)
  const early = await placed(c, ['E2|ml|away'], 10)
  // 15:00 UTC on 21 November is the afternoon of the 21st in London; 03:00 UTC is still the 20th in New York.
  await editStored<any>(`bet:dt1:${late.betId}`, (b) => ({ ...b, placedAt: '2025-11-21T15:00:00.000Z', status: 'lost', returned: money(0, 'GBP'), settledAt: '2025-11-21T17:00:00.000Z' }))
  await editStored<any>(`bet:dt1:${early.betId}`, (b) => ({ ...b, placedAt: '2025-11-21T03:00:00.000Z', status: 'lost', returned: money(0, 'GBP'), settledAt: '2025-11-21T05:00:00.000Z' }))
  const ids = async (args: Record<string, unknown>) => (await call(c, 'list_bets', { status: 'all', ...args })).structuredContent!.bets.map((b: any) => b.betId).sort()

  assert.deepEqual(await ids({ to: '2025-11-21' }), [late.betId, early.betId].sort(), 'up to the 21st takes in all of the 21st')
  const review = await call(c, 'get_betting_review', { from: '2025-11-21', to: '2025-11-21' })
  assert.equal(review.structuredContent!.review.bets, 2, review.content[0].text)
  assert.match(review.content[0].text, /^Betting review, 21 Nov 2025 to 21 Nov 2025/)
  assert.deepEqual(await ids({ to: '2025-11-21T03:30:00Z' }), [early.betId], 'a timestamp is exact')

  await editStored<any>('acct:dt1', (a) => ({ ...a, jurisdiction: 'US-NJ' }))
  assert.deepEqual(await ids({ from: '2025-11-21', to: '2025-11-21' }), [late.betId], 'in New York the early bet was on the 20th')
  assert.deepEqual(await ids({ from: '2025-11-20', to: '2025-11-20' }), [early.betId])
})
