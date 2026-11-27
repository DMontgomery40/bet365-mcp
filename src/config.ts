// Development switches in one place. The internal providers, external token verification and
// approval flow still require implementation before connection to bet365 services.
//
//   BET365_ODDS_PROVIDER      odds-api-io | dev-feed | internal   where prices come from
//   BET365_ACCOUNT_PROVIDER   sandbox  | internal                 account, balance, bets, promos, limits, location
//   ODDS_API_KEY              Odds-API.io v3 API key (aliases: ODDS_API_IO_KEY, UPDATED_ODDS_KEY); auto-enables odds-api-io when BET365_ODDS_PROVIDER is unset
//   ODDS_API_BOOKMAKER        bookmaker name on Odds-API.io (default: "bet365 NJ")
//   ODDS_API_LIVE_PROPS_BOOKMAKER  optional fallback bookmaker for live in-play player props when primary omits them (default: "Kalshi"; set "off" to disable)
//   OPENWEATHER_API_KEY       OpenWeatherMap API key for stadium kickoff weather badges (falls back to free Open-Meteo when unset)
//   BET365_WEATHER            set to "off" to disable stadium weather badges entirely
//   ODDS_FEED_URL             base URL of the legacy dev odds feed (dev-feed only)
//   PUBLIC_BASE_URL           exact internal corporate dev origin
//   MCP_ALLOWED_ORIGINS       hostnames of browser-based MCP clients allowed to call /mcp (see src/http/mcp.ts)
//   AUTH_ISSUER               OAuth authorization server. Unset: the built-in development sign-in.
//   AUTH_SIGNING_SECRET       HMAC secret for development tokens, quote links and request state
//   CHATGPT_UI_DOMAIN         the dedicated HTTPS origin OpenAI gives ChatGPT cards (`_meta.ui.domain`); unset: none sent
//   ASSISTANT_MAX_STAKE       per-bet stake cap through assistants, major units of the account's currency (default 1000)
//   ASSISTANT_DAILY_STAKE     daily total cap through assistants, major units of the account's currency (default 2500)
//   RATE_LIMIT_READS_PER_MINUTE    calls to read-only tools per signed-in customer a minute (default 120)
//   RATE_LIMIT_WRITES_PER_MINUTE   calls to every other tool per signed-in customer a minute (default 20)
//   ASSISTANT_SUGGESTIONS     on | off | a list of kinds (betting_review,team_news): the occasional offers (see src/suggestions.ts)
//   SUGGESTION_BETTING_REVIEW_TEXT   the wording of the betting review offer
//   SUGGESTION_TEAM_NEWS_TEXT        the wording of the team news offer
//   JURISDICTION_OVERRIDES    reviewed grades by jurisdiction (src/jurisdiction); a value that doesn't read leaves only odds on
//   BET365_APP_URL            bet365's own site/app, for deep links
//   KV_REST_API_URL / _TOKEN  approved Redis REST store for quotes, idempotency, rate limits and the sandbox
//                             (required in production with real accounts; see configProblems)
import { DevFeedOdds } from './providers/dev-feed/odds'
import { OddsApiIoOdds } from './providers/odds-api-io/odds'
import { resolveSigningSecret } from './auth/devSecret'
import { InternalAccounts, InternalAlerts, InternalBetting, InternalLocation, InternalOdds, InternalPromotions, InternalSaferGambling } from './providers/internal'
import { SandboxAccounts, SandboxBetting, SandboxLocation, SandboxPromotions, SandboxSaferGambling } from './providers/sandbox'
import { SandboxAlerts } from './providers/sandbox/alerts'
import { accountProviderMode, oddsProviderMode } from './providers/mode'
import { allowedDeploymentHost } from './http/siteAccess'
import { MEMORY_STORE_WARNING, memoryStoreInProduction } from './store'
import { overridesProblem } from './jurisdiction'
import type { AccountLinks, Providers } from './providers/types'

const env = (name: string, fallback?: string) => process.env[name]?.trim() || fallback
const oddsApiKey = () => env('ODDS_API_KEY') ?? env('ODDS_API_IO_KEY') ?? env('UPDATED_ODDS_KEY')

/**
 * A stake cap from the environment, in major units of whichever currency the account holds (1000 is
 * £1,000 for a sterling account and 1,000 pesos for a Chilean one); it is turned into that
 * currency's minor units where it is applied (src/betting/quote.ts). A value that doesn't read as a
 * plain amount ("1,000", "£1000") stops betting with an error; it must never quietly remove the cap.
 */
function stakeCap(name: string, fallback: string): number {
  const raw = env(name, fallback)!
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || !(Number(raw) > 0))
    throw new Error(`${name} must be a plain positive amount such as 1000, with no commas or currency signs (got "${raw}")`)
  return Number(raw)
}

/**
 * A rate limit from the environment: calls a minute, a whole number above 0. Like a stake cap, a
 * value that doesn't read as one (or 0) stops the tools with an error rather than lifting the limit.
 */
function perMinute(name: string, fallback: string): number {
  const raw = env(name, fallback)!
  if (!/^\d+$/.test(raw) || !(Number(raw) > 0)) throw new Error(`${name} must be a whole number of calls a minute above 0, such as ${fallback} (got "${raw}")`)
  return Number(raw)
}

export const config = {
  get oddsProvider() {
    if (!process.env.BET365_ODDS_PROVIDER?.trim() && oddsApiKey()) return 'odds-api-io' as const
    return oddsProviderMode(process.env.BET365_ODDS_PROVIDER)
  },
  get accountProvider() {
    return accountProviderMode(process.env.BET365_ACCOUNT_PROVIDER)
  },
  get baseUrl() {
    const configured = env('PUBLIC_BASE_URL')
    if (process.env.NODE_ENV === 'production') {
      if (!configured) throw new Error('PUBLIC_BASE_URL is required in production')
      const url = new URL(configured)
      if (url.protocol !== 'https:' || !allowedDeploymentHost(url.hostname, 'production', process.env.CORPORATE_DEV_HOSTS, process.env.ALLOW_PUBLIC_HOSTS))
        throw new Error('PUBLIC_BASE_URL must be an allowed corporate dev HTTPS host')
    }
    return configured ?? 'http://localhost:3365'
  },
  get mcpUrl() {
    return `${this.baseUrl}/mcp`
  },
  get issuer() {
    return env('AUTH_ISSUER') ?? this.baseUrl
  },
  get usingDevAuth() {
    return !env('AUTH_ISSUER')
  },
  /** Whether the built-in development sign-in works: without AUTH_ISSUER, and never in front of real accounts. */
  get devSignIn() {
    return this.usingDevAuth && this.accountProvider !== 'internal'
  },
  get signingSecret() {
    return resolveSigningSecret(process.env.AUTH_SIGNING_SECRET, process.env.NODE_ENV)
  },
  /**
   * `_meta.ui.domain` on ChatGPT's card resources: OpenAI's reference calls it the "Dedicated origin
   * for hosted components (required when submitting a plugin with UI; must be unique per plugin)"
   * (https://developers.openai.com/plugins/reference). bet365 chooses it, so it is configuration.
   * Unset: nothing is sent and ChatGPT uses its own default origin. A value that is not a bare HTTPS
   * origin (a path, `http:`, a typo) is never sent as written: reading a card fails with this error
   * and /api/health lists it.
   */
  get chatgptUiDomain(): string | undefined {
    const raw = env('CHATGPT_UI_DOMAIN')
    if (!raw) return undefined
    let url: URL | null = null
    try {
      url = new URL(raw)
    } catch {}
    if (!url || url.protocol !== 'https:' || url.origin !== raw.replace(/\/$/, '').toLowerCase())
      throw new Error(`CHATGPT_UI_DOMAIN must be an HTTPS origin such as https://cards.example.com, with no path (got "${raw}")`)
    return url.origin
  },
  /** Major units of the account's currency (`stakeCap`). */
  get maxStake() {
    return stakeCap('ASSISTANT_MAX_STAKE', '1000')
  },
  /** Major units of the account's currency (`stakeCap`). */
  get dailyStake() {
    return stakeCap('ASSISTANT_DAILY_STAKE', '2500')
  },
  /** Rate limits per signed-in customer (see `src/server.ts`). Read-only tools get a larger budget. */
  get readsPerMinute() {
    return perMinute('RATE_LIMIT_READS_PER_MINUTE', '120')
  },
  get writesPerMinute() {
    return perMinute('RATE_LIMIT_WRITES_PER_MINUTE', '20')
  },
  /**
   * Which occasional offers exist on hosts without cards: `on` (all of them), `off` (none), or a
   * comma-separated list of kinds. A name that isn't a kind is ignored, so a typo offers less, never more.
   */
  get suggestionKinds(): string[] {
    const raw = env('ASSISTANT_SUGGESTIONS', 'on')!.toLowerCase()
    const all = ['betting_review', 'team_news']
    if (raw === 'on') return all
    return raw.split(',').map((s) => s.trim()).filter((s) => all.includes(s))
  },
  /** What the assistant may say when it offers a betting review. bet365 owns this wording. */
  get suggestionText() {
    return env('SUGGESTION_BETTING_REVIEW_TEXT', 'Want me to break down how your bets have gone this season?')!
  },
  /** What the assistant may say when it offers a team-news check. bet365 owns this wording. */
  get teamNewsText() {
    return env('SUGGESTION_TEAM_NEWS_TEXT', 'Want me to check the latest team news for this game?')!
  },
  /** Quotes are short-lived: prices move. In-play quotes are shorter still. */
  quoteTtlSeconds: { preMatch: 120, inPlay: 20 },
}

/** Settings that would stop the server working properly, for the health check. */
export function configProblems(): string[] {
  const problems: string[] = []
  for (const read of [() => config.maxStake, () => config.dailyStake, () => config.chatgptUiDomain, () => config.readsPerMinute, () => config.writesPerMinute])
    try {
      read()
    } catch (e) {
      problems.push((e as Error).message)
    }
  if (realAccountsWithoutSharedStore())
    problems.push(`${MEMORY_STORE_WARNING} With real accounts (BET365_ACCOUNT_PROVIDER=internal) a lost idempotency record could place a bet twice, so betting, cash out and Edit Bet are refused until a shared store is configured.`)
  // A jurisdiction override that doesn't read could have been one that tightens a rule: it turns off
  // everything but odds (src/jurisdiction) and fails the health check, never just goes missing.
  const overrides = overridesProblem()
  if (overrides) problems.push(overrides)
  // Only when the dev feed or direct Odds-API.io provider is what serves odds here (tests swap their own provider in).
  if (config.oddsProvider === 'odds-api-io' && !oddsApiKey() && getProviders().odds instanceof OddsApiIoOdds)
    problems.push('ODDS_API_KEY is not set and BET365_ODDS_PROVIDER is odds-api-io: every tool that needs odds answers that Odds-API.io is unavailable. See .env.example.')
  if (config.oddsProvider === 'dev-feed' && !env('ODDS_FEED_URL') && getProviders().odds instanceof DevFeedOdds)
    problems.push('ODDS_FEED_URL is not set and BET365_ODDS_PROVIDER is dev-feed: every tool that needs odds answers that the odds feed is unavailable. See .env.example.')
  if (config.usingDevAuth && config.accountProvider === 'internal')
    problems.push('AUTH_ISSUER is not set and BET365_ACCOUNT_PROVIDER is internal: the development sign-in is switched off in front of real accounts, so nobody can sign in. Set AUTH_ISSUER to bet365\'s issuer.')
  return problems
}

/** Settings that work but lose something, for the health check. They don't change its status. */
export function configWarnings(): string[] {
  return memoryStoreInProduction() && config.accountProvider !== 'internal' ? [MEMORY_STORE_WARNING] : []
}

/**
 * Production with real accounts and only the in-memory store. Money actions depend on idempotency
 * records surviving a restart and being shared between instances; without that a retried call
 * could act twice, so `place_bet`, `cash_out`, `edit_bet` and `set_auto_cash_out` refuse.
 *
 * The same holds for what a customer has told the assistant to stop: `stop_sports_cards`, the quiet
 * period after `gambling_harm_support` (src/sportsCards.ts) and `stop_suggestions`
 * (src/suggestions.ts). Those are kept in the store, so here the next instance, or this one after
 * a restart, would not know them and would show markets or make an offer to someone who said no.
 * So under this condition the sports card shows a signed-in customer no markets (`check_failed`),
 * no offer is made, and the two stop tools say the choice could not be saved (`choiceNotSaved`).
 * `gambling_harm_support` still answers in full. The development sandbox (any account provider but
 * `internal`) works on the memory store.
 */
export const realAccountsWithoutSharedStore = () => config.accountProvider === 'internal' && memoryStoreInProduction()

/**
 * What a stop tool says when the choice can't be kept (`realAccountsWithoutSharedStore`): plainly
 * not saved, and the one thing that does stop them now, which is the assistant's own switch for
 * the connector. Never that it was saved, and no promise of a setting in bet365's app: there is
 * none for this yet (bet365: if you add one, name it here). `what` names what they asked to stop,
 * as the customer would say it; `appLink` is where the customer reaches bet365 about their account.
 */
export const choiceNotSaved = (what: string, appLink?: string) =>
  `Not saved: bet365 can't keep this choice through an assistant right now, because of a fault on bet365's side, so nothing was changed. Turning the bet365 connector off in this assistant's settings stops ${what} straight away. The customer can also ask again here later, or contact bet365 through its own app${appLink ? ` (${appLink})` : ''}.`

export function bet365Links(): AccountLinks {
  const app = env('BET365_APP_URL', 'https://www.bet365.com')!
  // bet365: replace these with your deep links into the account, cashier and safer gambling pages.
  return {
    account: env('BET365_LINK_ACCOUNT', app)!,
    deposit: env('BET365_LINK_DEPOSIT', app)!,
    withdraw: env('BET365_LINK_WITHDRAW', app)!,
    saferGambling: env('BET365_LINK_SAFER_GAMBLING', app)!,
    openBets: env('BET365_LINK_OPEN_BETS', app)!,
  }
}

let providers: Providers | null = null

export function getProviders(): Providers {
  if (providers) return providers
  // Without ODDS_FEED_URL the dev feed is still built, and says it is unavailable when asked for
  // odds, so the tools that need none (the calculators, harm support) keep working; health lists it.
  const odds =
    config.oddsProvider === 'internal'
      ? new InternalOdds()
      : config.oddsProvider === 'odds-api-io'
        ? new OddsApiIoOdds(oddsApiKey() ?? '', env('ODDS_API_BOOKMAKER', 'bet365 NJ')!, fetch, env('ODDS_FEED_LABEL'), env('ODDS_API_LIVE_PROPS_BOOKMAKER', 'Kalshi')!)
        : new DevFeedOdds(env('ODDS_FEED_URL') ?? '')
  providers =
    config.accountProvider === 'internal'
      ? { odds, account: new InternalAccounts(), betting: new InternalBetting(), promotions: new InternalPromotions(), saferGambling: new InternalSaferGambling(), location: new InternalLocation(), alerts: new InternalAlerts() }
      : { odds, account: new SandboxAccounts(), betting: new SandboxBetting(odds), promotions: new SandboxPromotions(odds), saferGambling: new SandboxSaferGambling(), location: new SandboxLocation(), alerts: new SandboxAlerts(odds) }
  return providers
}

/** Tests swap in their own providers. */
export function setProviders(p: Providers | null) {
  providers = p
}
