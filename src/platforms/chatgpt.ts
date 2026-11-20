// /mcp/chatgpt: ChatGPT (and Codex) plugins. Source: docs/research/openai.md (checked 2026-11-20).
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'

export const chatgpt: PlatformProfile = {
  id: 'chatgpt',
  name: 'ChatGPT',

  // Plugin guidelines §5.2: plugins "may not be used to sell, promote, facilitate, or meaningfully
  // enable … Real-money gambling services, … sportsbook wagers". The Usage Policies bar "real money
  // gambling" in developer mode too, plugins must suit ages 13-17, and listings can't advertise
  // promotions. A bet365-branded connector of any kind likely falls under "promote" or "facilitate",
  // so this endpoint ships switched off. Each option below is ready for a written exception.
  disabled: "OpenAI's plugin guidelines (§5.2) and Usage Policies don't allow real-money gambling connectors without a written exception from OpenAI.",
  tools: NO_BETTING_TOOLS,
  // tools: ODDS_TOOLS,             // narrowest: odds only
  // tools: ALL_TOOLS,              // only under a written partner exception that covers wagering

  // Mixed auth: public tools declare `noauth`, account tools `oauth2` with scopes; a protected
  // tool called logged out returns `_meta["mcp/www_authenticate"]` to show the link UI.
  auth: 'result-challenge',
  // auth: 'required',

  widgets: 'mcp-apps',

  toolMeta: (t) => {
    const schemes = t.scope ? [{ type: 'oauth2', scopes: [t.scope] }] : t.optionalAuth ? [{ type: 'noauth' }, { type: 'oauth2', scopes: [] }] : [{ type: 'noauth' }]
    return {
      securitySchemes: schemes, // `_meta.securitySchemes` is the back-compat mirror of the top-level field
      'openai/toolInvocation/invoking': INVOKING[t.name] ?? 'Checking bet365…',
      'openai/toolInvocation/invoked': 'Done',
      ...(t.widget ? { 'openai/outputTemplate': `ui://bet365/${t.widget}.html` } : {}), // compatibility alias for _meta.ui.resourceUri
    }
  },
  authChallengeInResult: (error) => ({
    'mcp/www_authenticate': [`Bearer error="${error}", error_description="Sign in to bet365"`],
  }),
  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  listing: {
    directory: 'ChatGPT Plugin Directory (replaced the App Directory 2026-07-09)',
    status: 'Switched off: blocked by policy without a written exception from OpenAI (§5.2 and the Usage Policies cover developer mode too).',
    policy: 'Plugin guidelines §5.2 (no sportsbook wagers, no money transfers), ages 13-17 suitability, no promotions in listings, no ads.',
    sources: ['https://developers.openai.com/plugins', 'https://openai.com/policies/usage-policies'],
  },
}

const INVOKING: Record<string, string> = {
  search_events: 'Finding events…',
  get_event_markets: 'Getting odds…',
  get_player_props: 'Getting player props…',
  get_balance: 'Checking your balance…',
  list_bets: 'Getting your bets…',
}
