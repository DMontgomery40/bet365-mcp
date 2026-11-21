// bet365's internal providers (src/providers/internal) are stubs until they are wired, so the
// provider contract is not run against them: every clause would fail on NOT_WIRED. This checks the
// other half instead: every method either throws NOT_WIRED or gives the documented fail-closed
// answer, and nothing is advertised. A method that starts doing something else has been wired, and
// must then be checked with the contract (template at the bottom), not taken on trust.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBet365Error } from '../../src/canonical/errors'
import { InternalAccounts, InternalAlerts, InternalBetting, InternalLocation, InternalOdds, InternalPromotions, InternalSaferGambling } from '../../src/providers/internal'
import type { Caller } from '../../src/providers/types'

/** The only answers a stub may give instead of NOT_WIRED: each says no, or names a configured link. */
const FAIL_CLOSED: Record<string, (value: unknown) => void> = {
  // No offers until marketing consent and the account's flags are wired (AccountProvider.suggestionsAllowed).
  'InternalAccounts.suggestionsAllowed': (v) => assert.equal(v, false),
  // No alert kinds until contact preferences and account state are wired (AlertsProvider.kindsFor).
  'InternalAlerts.kindsFor': (v) => assert.deepEqual(v, []),
  // Deep links into bet365's own pages, from configuration; no customer data, no service call.
  'InternalAccounts.links': (v) => {
    for (const url of Object.values(v as Record<string, string>)) new URL(url)
  },
}

test('every internal provider method throws NOT_WIRED or gives the documented fail-closed answer, and nothing is advertised', async () => {
  const caller: Caller = { userId: 'contract-stub', scopes: [] }
  const stubs = [new InternalOdds(), new InternalAccounts(), new InternalBetting(), new InternalPromotions(), new InternalSaferGambling(), new InternalLocation(), new InternalAlerts()]
  const problems: string[] = []
  let checked = 0
  for (const stub of stubs) {
    const proto = Object.getPrototypeOf(stub) as Record<string, unknown>
    for (const method of Object.getOwnPropertyNames(proto).filter((m) => m !== 'constructor' && typeof proto[m] === 'function')) {
      const name = `${stub.constructor.name}.${method}`
      checked++
      let outcome: { value: unknown } | { error: unknown }
      try {
        // The stubs ignore their arguments; a caller and two empty objects fit every signature.
        outcome = { value: await (proto[method] as (...a: unknown[]) => unknown).call(stub, caller, {}, {}) }
      } catch (error) {
        outcome = { error }
      }
      const failClosed = FAIL_CLOSED[name]
      if (failClosed) {
        if ('error' in outcome) problems.push(`${name} threw ${String(outcome.error)}; it should answer ${name.endsWith('links') ? 'with links' : 'no'}`)
        else {
          try {
            failClosed(outcome.value)
          } catch {
            problems.push(`${name} answered ${JSON.stringify(outcome.value)}: wired? Then run the provider contract against it`)
          }
        }
      } else if (!('error' in outcome) || !isBet365Error(outcome.error) || outcome.error.code !== 'NOT_WIRED')
        problems.push(`${name} ${'error' in outcome ? `threw ${String(outcome.error)}` : `returned ${JSON.stringify(outcome.value)}`} instead of NOT_WIRED: wired? Then run the provider contract against it`)
    }
  }
  const odds = new InternalOdds().capabilities
  for (const [k, v] of Object.entries(odds)) if (Array.isArray(v) ? v.length : v) problems.push(`InternalOdds.capabilities.${k} is advertised`)
  const betting = new InternalBetting().capabilities
  if (betting.betTypes.length || betting.maxLegs) problems.push('InternalBetting.capabilities advertises bet types')
  if (new InternalAlerts().maxActive) problems.push('InternalAlerts.maxActive is above 0')
  assert.ok(checked >= 40, `only ${checked} stub methods found`)
  assert.deepEqual(problems, [])
})

// ── Once bet365's providers are wired ──────────────────────────────────────────────────────────
// Run the same contract the sandbox passes (test/contract/sandbox.test.ts) against them, in a file
// of its own, e.g. test/contract/bet365.test.ts, and `npm run test:contract`. Point it only at a
// bet365 test environment: it places, cashes out, edits and settles bets on the customers it is given.
// Every member is documented on ContractSubject and ContractHooks in ./suite.ts.
//
// import { providerContract } from './suite'
// import { InternalAccounts, InternalAlerts, InternalBetting, InternalLocation, InternalOdds, InternalPromotions, InternalSaferGambling } from '../../src/providers/internal'
// import { testCustomers, trading, settlement, customerTools } from './bet365-test-environment' // yours: thin clients for your test tools
//
// const odds = new InternalOdds()
// providerContract('bet365 (test environment)', {
//   providers: { odds, account: new InternalAccounts(), betting: new InternalBetting(), promotions: new InternalPromotions(), saferGambling: new InternalSaferGambling(), location: new InternalLocation(), alerts: new InternalAlerts() },
//   // Open pre-match selections on two or more quiet test events, e.g. from your trading test tools.
//   selections: (process.env.CONTRACT_SELECTION_IDS ?? '').split(','),
//   // A new test account each call: active, verified, betting allowed, funded with a modest balance, nothing else.
//   customer: () => testCustomers.create({ funded: 100_00, verified: true }),
//   // Optional: a test account with settled bets in the past, two of them from one slip.
//   customerWithHistory: () => testCustomers.createWithHistory(),
//   // Alerts and settlement happen in your services' own time: keep looking for up to this long.
//   eventuallyMs: 30_000,
//   hooks: {
//     settleBet: (c, betId, result) => settlement.settle(c.userId, betId, result),
//     movePrice: (selectionId, direction) => trading.nudge(selectionId, direction),
//     suspendSelection: (selectionId) => trading.suspend(selectionId),
//     startEvent: (eventId) => trading.goInPlay(eventId),
//     withdrawContactConsent: (c) => customerTools.setMarketingConsent(c.userId, false),
//     selfExclude: (c) => customerTools.selfExclude(c.userId),
//     endSelfExclusion: (c) => customerTools.endSelfExclusion(c.userId),
//     endTimeOut: (c) => customerTools.endTimeOut(c.userId),
//   },
//   // While wiring: clauses not kept yet, each with why. They run and report as todo.
//   knownGaps: {
//     // 'edit.min-value': 'Edit Bet ignores minValue until EB-123 ships',
//   },
// })
