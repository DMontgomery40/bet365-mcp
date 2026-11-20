// Every switch in one place. Each one is an env var, so bet365 moves from development to its
// own services by changing configuration, not code.
//
//   BET365_ODDS_PROVIDER      dev-feed | internal        where prices come from
//   BET365_ACCOUNT_PROVIDER   sandbox  | internal        account, balance, bets, promos, limits, location
//   ODDS_FEED_URL             base URL of the dev odds feed (dev-feed only)
//   PUBLIC_BASE_URL           this server's public origin, e.g. https://mcp.bet365.com
//   AUTH_ISSUER               OAuth authorization server. Unset: the built-in development sign-in.
//   AUTH_SIGNING_SECRET       HMAC secret for development tokens, quote links and request state
//   CONFIRMATION_MODE         url | form | app            how customers confirm bets (see src/tools/confirm.ts)
//   ASSISTANT_MAX_STAKE       per-bet stake cap through assistants, major units (default 1000)
//   ASSISTANT_DAILY_STAKE     daily total cap through assistants, major units (default 2500)
//   BET365_APP_URL            bet365's own site/app, for deep links
//   KV_REST_API_URL / _TOKEN  Redis (Upstash / Vercel KV) for quotes, idempotency and the sandbox
import { DevFeedOdds } from './providers/dev-feed/odds.js'
import { InternalAccounts, InternalBetting, InternalLocation, InternalOdds, InternalPromotions, InternalSaferGambling } from './providers/internal/index.js'
import { SandboxAccounts, SandboxBetting, SandboxLocation, SandboxPromotions, SandboxSaferGambling } from './providers/sandbox/index.js'
import type { AccountLinks, Providers } from './providers/types.js'

const env = (name: string, fallback?: string) => process.env[name]?.trim() || fallback

export const config = {
  get oddsProvider() {
    return env('BET365_ODDS_PROVIDER', 'dev-feed') as 'dev-feed' | 'internal'
  },
  get accountProvider() {
    return env('BET365_ACCOUNT_PROVIDER', 'sandbox') as 'sandbox' | 'internal'
  },
  get baseUrl() {
    return env('PUBLIC_BASE_URL') ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3365')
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
  get signingSecret() {
    const s = env('AUTH_SIGNING_SECRET')
    if (s) return s
    if (process.env.NODE_ENV === 'production' && process.env.VERCEL) throw new Error('AUTH_SIGNING_SECRET must be set in production')
    return 'local-development-secret-not-for-production'
  },
  get confirmationMode() {
    return env('CONFIRMATION_MODE', 'url') as 'url' | 'form' | 'app'
  },
  get maxStakeMinor() {
    return Math.round(Number(env('ASSISTANT_MAX_STAKE', '1000')) * 100)
  },
  get dailyStakeMinor() {
    return Math.round(Number(env('ASSISTANT_DAILY_STAKE', '2500')) * 100)
  },
  /** Quotes are short-lived: prices move. In-play quotes are shorter still. */
  quoteTtlSeconds: { preMatch: 120, inPlay: 20 },
}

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
  const odds = config.oddsProvider === 'internal' ? new InternalOdds() : new DevFeedOdds(env('ODDS_FEED_URL') ?? missing('ODDS_FEED_URL'))
  providers =
    config.accountProvider === 'internal'
      ? { odds, account: new InternalAccounts(), betting: new InternalBetting(), promotions: new InternalPromotions(), saferGambling: new InternalSaferGambling(), location: new InternalLocation() }
      : { odds, account: new SandboxAccounts(), betting: new SandboxBetting(odds), promotions: new SandboxPromotions(odds), saferGambling: new SandboxSaferGambling(), location: new SandboxLocation() }
  return providers
}

/** Tests swap in their own providers. */
export function setProviders(p: Providers | null) {
  providers = p
}

function missing(name: string): never {
  throw new Error(`${name} is not set. See .env.example.`)
}
