// Development switches in one place. The internal providers, external token verification and
// approval flow still require implementation before connection to bet365 services.
//
//   BET365_ODDS_PROVIDER      dev-feed | internal        where prices come from
//   BET365_ACCOUNT_PROVIDER   sandbox  | internal        account, balance, bets, promos, limits, location
//   ODDS_FEED_URL             base URL of the dev odds feed (dev-feed only)
//   PUBLIC_BASE_URL           exact internal corporate dev origin
//   MCP_ALLOWED_ORIGINS       hostnames of browser-based MCP clients allowed to call /mcp (see src/http/mcp.ts)
//   AUTH_ISSUER               OAuth authorization server. Unset: the built-in development sign-in.
//   AUTH_SIGNING_SECRET       HMAC secret for development tokens, quote links and request state
//   CONFIRMATION_MODE         url | form | app            how customers confirm bets (see src/tools/confirm.ts)
//   ASSISTANT_MAX_STAKE       per-bet stake cap through assistants, major units (default 1000)
//   ASSISTANT_DAILY_STAKE     daily total cap through assistants, major units (default 2500)
//   ASSISTANT_SUGGESTIONS     on | off   the occasional offer of a betting review (see src/suggestions.ts)
//   SUGGESTION_BETTING_REVIEW_TEXT   the wording of that offer
//   BET365_APP_URL            bet365's own site/app, for deep links
//   KV_REST_API_URL / _TOKEN  approved Redis REST store for quotes, idempotency and the sandbox
import { DevFeedOdds } from './providers/dev-feed/odds'
import { resolveSigningSecret } from './auth/devSecret'
import { InternalAccounts, InternalAlerts, InternalBetting, InternalLocation, InternalOdds, InternalPromotions, InternalSaferGambling } from './providers/internal'
import { SandboxAccounts, SandboxBetting, SandboxLocation, SandboxPromotions, SandboxSaferGambling } from './providers/sandbox'
import { SandboxAlerts } from './providers/sandbox/alerts'
import { accountProviderMode, oddsProviderMode } from './providers/mode'
import { allowedDeploymentHost } from './http/siteAccess'
import type { AccountLinks, Providers } from './providers/types'

const env = (name: string, fallback?: string) => process.env[name]?.trim() || fallback

/**
 * A stake cap from the environment, in minor units. A value that doesn't read as a plain amount
 * ("1,000", "£1000") stops betting with an error; it must never quietly remove the cap.
 */
function stakeCap(name: string, fallback: string): number {
  const raw = env(name, fallback)!
  if (!/^\d+(\.\d{1,2})?$/.test(raw) || !(Number(raw) > 0))
    throw new Error(`${name} must be a plain positive amount such as 1000, with no commas or currency signs (got "${raw}")`)
  return Math.round(Number(raw) * 100)
}

export const config = {
  get oddsProvider() {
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
      if (url.protocol !== 'https:' || !allowedDeploymentHost(url.hostname, 'production', process.env.CORPORATE_DEV_HOSTS))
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
  get signingSecret() {
    return resolveSigningSecret(process.env.AUTH_SIGNING_SECRET, process.env.NODE_ENV)
  },
  get confirmationMode() {
    return env('CONFIRMATION_MODE', 'url') as 'url' | 'form' | 'app'
  },
  get maxStakeMinor() {
    return stakeCap('ASSISTANT_MAX_STAKE', '1000')
  },
  get dailyStakeMinor() {
    return stakeCap('ASSISTANT_DAILY_STAKE', '2500')
  },
  /** The occasional offer of a betting review on hosts without cards. `off` switches it off for everyone. */
  get suggestions() {
    return env('ASSISTANT_SUGGESTIONS', 'on') !== 'off'
  },
  /** What the assistant may say when it makes that offer. bet365 owns this wording. */
  get suggestionText() {
    return env('SUGGESTION_BETTING_REVIEW_TEXT', 'Want me to break down how your bets have gone this season?')!
  },
  /** Quotes are short-lived: prices move. In-play quotes are shorter still. */
  quoteTtlSeconds: { preMatch: 120, inPlay: 20 },
}

/** Settings that would stop the server working properly, for the health check. */
export function configProblems(): string[] {
  const problems: string[] = []
  for (const read of [() => config.maxStakeMinor, () => config.dailyStakeMinor])
    try {
      read()
    } catch (e) {
      problems.push((e as Error).message)
    }
  return problems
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
      ? { odds, account: new InternalAccounts(), betting: new InternalBetting(), promotions: new InternalPromotions(), saferGambling: new InternalSaferGambling(), location: new InternalLocation(), alerts: new InternalAlerts() }
      : { odds, account: new SandboxAccounts(), betting: new SandboxBetting(odds), promotions: new SandboxPromotions(odds), saferGambling: new SandboxSaferGambling(), location: new SandboxLocation(), alerts: new SandboxAlerts(odds) }
  return providers
}

/** Tests swap in their own providers. */
export function setProviders(p: Providers | null) {
  providers = p
}

function missing(name: string): never {
  throw new Error(`${name} is not set. See .env.example.`)
}
