// /mcp/chatgpt: ChatGPT (and Codex) plugins. Source: docs/research/openai.md (checked 2026-11-20).
import type { PlatformProfile } from './types.js'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools.js'

export const chatgpt: PlatformProfile = {
  id: 'chatgpt',
  name: 'ChatGPT',

  // Real money already moves through MCP in ChatGPT: the Robinhood MCP places real trades, even
  // though plugin guidelines §5.2 lists "investment trades" next to "sportsbook wagers" as
  // prohibited. So that list governs what OpenAI lists and approves, not what a connector can do:
  // a public listing needs OpenAI's sign-off as a partner, as Robinhood's did. The endpoint is on
  // with every tool, and every bet is still approved by the customer on bet365.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,       // odds and the account only, if OpenAI's review asks for that
  // tools: ODDS_TOOLS,             // odds only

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
    status: "On. A public listing needs OpenAI's sign-off as a partner, the route Robinhood's real-money trading MCP took; customers can add it as a connector meanwhile.",
    policy: 'Plugin guidelines §5.2 list sportsbook wagers and investment trades alike; Robinhood shows the partner route. Also: no promotions in listings, no ads.',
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
