// What a customer has told the assistant to stop (the sports cards, offers) and the quiet period
// after gambling_harm_support are kept in the store. On a deployment that serves real accounts
// without a shared store (`realAccountsWithoutSharedStore` in src/config.ts) the store forgets
// them, so nothing that depends on them is trusted to it; the sandbox on the memory store is unchanged.
import { test, beforeEach, mock } from 'node:test'
import assert from 'node:assert/strict'
import { PLATFORMS, customer, getStore, providers, reset } from './helpers'
import { CARD_META_KEY, sportsLookup, stopSportsCards } from '../src/tools/lookup'
import { getEventMarkets } from '../src/tools/odds'
import { stopSuggestions } from '../src/tools/account'
import { gamblingHarmSupport } from '../src/tools/support'
import { sportsCardsHeld } from '../src/sportsCards'
import type { Caller } from '../src/providers/types'
import type { ToolContext } from '../src/tools/define'

const ENV = ['NODE_ENV', 'BET365_ACCOUNT_PROVIDER', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]))
const env = process.env as Record<string, string | undefined>
function setEnv(vars: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(vars)) v === undefined ? delete env[k] : (env[k] = v)
}
/** Real accounts, production, no shared store: the condition. */
const forgetful = () => setEnv({ NODE_ENV: 'production', BET365_ACCOUNT_PROVIDER: 'internal', KV_REST_API_URL: undefined, KV_REST_API_TOKEN: undefined, UPSTASH_REDIS_REST_URL: undefined, UPSTASH_REDIS_REST_TOKEN: undefined })
/** The development sandbox in production on the memory store: a warning, and everything works as before. */
const sandboxInProduction = () => setEnv({ BET365_ACCOUNT_PROVIDER: 'sandbox' })

beforeEach(() => {
  setEnv(saved)
  reset()
  // Production on the memory store warns once; that warning is tested in test/hardening.test.ts.
  mock.method(console, 'warn', () => {})
})

const caller = (id: string): Caller => ({ userId: id, scopes: [] })
/** A tool run as the server runs it, on a host with cards or one without, with or without a customer. */
const ctx = (who: Caller | null, cards = true): ToolContext => ({ caller: who, platform: cards ? PLATFORMS.generic : PLATFORMS.grok, providers, cards })
type R = { content: { text: string }[]; structuredContent?: Record<string, any>; _meta?: Record<string, unknown>; isError?: boolean }
const run = async (tool: { run: (a: never, c: ToolContext) => Promise<unknown> }, args: Record<string, unknown>, c: ToolContext) => (await tool.run(args as never, c)) as R
/** Nothing that draws attention to betting, or that blames the customer. */
const QUIET = /bet365|odds|price|market|\bbet|wager|gambl|stop_sports_cards|card|turned|you chose/i

test("the sports card shows a signed-in customer no markets, as a fault on bet365's side; signed out, and on the sandbox, nothing changes", async () => {
  await customer('k1', 'GB')
  forgetful()
  for (const cards of [true, false]) {
    const r = await run(sportsLookup, { teamName: 'broncos' }, ctx(caller('k1'), cards))
    assert.equal(r.isError, undefined, r.content[0].text)
    assert.equal(r.structuredContent!.fixture.eventId, 'E1', 'the question is still answered')
    assert.deepEqual(r.structuredContent!.markets, { shownOn: 'none', count: 0, reason: 'check_failed' }, 'a check bet365 could not make, not anything the customer did')
    assert.equal(r._meta?.[CARD_META_KEY], undefined)
    assert.equal(r.structuredContent!.mainLines, undefined)
    assert.doesNotMatch(r.content[0].text, QUIET)
  }
  // Someone not signed in has no choices to keep: prices, as everywhere.
  assert.equal((await run(sportsLookup, { teamName: 'broncos' }, ctx(null))).structuredContent!.markets.shownOn, 'card')

  sandboxInProduction()
  assert.equal((await run(sportsLookup, { teamName: 'broncos' }, ctx(caller('k1')))).structuredContent!.markets.shownOn, 'card', 'the sandbox keeps working')
  forgetful()
  setEnv({ KV_REST_API_URL: 'https://redis.test', KV_REST_API_TOKEN: 't' })
  assert.equal((await run(sportsLookup, { teamName: 'broncos' }, ctx(caller('k1')))).structuredContent!.markets.shownOn, 'card', 'and so do real accounts with a shared store')
})

test('no offer is made where the store forgets', async () => {
  // E3 starts within two days, so a text host would offer this customer a team-news check.
  await customer('k2', 'GB', { enabled: true, perBetMinor: 10_000, perDayMinor: 50_000 }, { history: true })
  forgetful()
  const r = await run(getEventMarkets, { eventId: 'E3' }, ctx(caller('k2'), false))
  assert.equal(r.structuredContent!.suggestion, undefined)
  assert.doesNotMatch(r.content[0].text, /Optional, once/)
  // The same call on the sandbox makes the offer: it is the store, not the customer, that stopped it.
  sandboxInProduction()
  assert.equal((await run(getEventMarkets, { eventId: 'E3' }, ctx(caller('k2'), false))).structuredContent!.suggestion?.kind, 'team_news')
})

test("the stop tools say plainly that the choice was not saved, and what does stop them now, never that it was", async () => {
  await customer('k3', 'GB')
  forgetful()
  for (const [tool, what] of [[stopSportsCards, /stops bet365's cards and prices on sports answers straight away/], [stopSuggestions, /stops offers of extra help, .* straight away/]] as const) {
    const r = await run(tool, {}, ctx(caller('k3'), false))
    assert.equal(r.isError, undefined)
    assert.equal(r.structuredContent!.stopped, false)
    assert.equal(r.content[0].text, r.structuredContent!.message)
    assert.match(r.content[0].text, /^Not saved: bet365 can't keep this choice through an assistant right now, because of a fault on bet365's side, so nothing was changed\./)
    assert.match(r.content[0].text, what)
    assert.match(r.content[0].text, /\(https:\/\/www\.bet365\.com\)/, 'with the link to the account')
    assert.doesNotMatch(r.content[0].text, /No more|turned off\b|saved\.|stopped\./i, 'never that it was saved')
  }
  // Nothing was written that a later instance could half-remember.
  assert.equal(await getStore().get('sports-cards-off:k3'), null)
  assert.equal(await getStore().get('suggest-off:k3'), null)
  assert.equal(await sportsCardsHeld('k3'), null)

  // On the sandbox both are saved as before.
  sandboxInProduction()
  assert.equal((await run(stopSportsCards, {}, ctx(caller('k3')))).structuredContent!.stopped, true)
  assert.equal((await run(stopSuggestions, {}, ctx(caller('k3'), false))).structuredContent!.stopped, true)
  assert.equal(await sportsCardsHeld('k3'), 'turned_off')
})

test('gambling_harm_support answers in full where the store forgets, even when every store call fails', async () => {
  await customer('k4', 'GB')
  forgetful()
  const store = getStore() as unknown as Record<string, unknown>
  const originals = Object.fromEntries(['get', 'set', 'setIfAbsent', 'del', 'delIfEquals', 'extendIfEquals', 'incr', 'push', 'list', 'commit'].map((k) => [k, store[k]]))
  for (const k of Object.keys(originals)) store[k] = async () => {
    throw new Error('store down')
  }
  const error = mock.method(console, 'error', () => {})
  try {
    const first = await run(gamblingHarmSupport, { jurisdiction: 'GB' }, ctx(caller('k4'), false))
    assert.equal(first.isError, undefined)
    assert.equal(first.structuredContent!.ask.length, 8, 'every need offered')
    assert.match(first.structuredContent!.helpline.name, /National Gambling Helpline/)
    assert.match(first.content[0].text, /^Ask the customer, gently/)
    for (const need of ['urgent', 'talk_now', 'meetings', 'block_gambling', 'take_a_break', 'set_limits', 'money_help', 'someone_else']) {
      const r = await run(gamblingHarmSupport, { need, jurisdiction: 'GB' }, ctx(caller('k4'), false))
      assert.equal(r.isError, undefined, need)
      assert.ok(r.structuredContent!.steps.length, need)
    }
  } finally {
    Object.assign(store, originals)
    error.mock.restore()
  }
})
