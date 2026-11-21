// /mcp/chatgpt: ChatGPT (and Codex) plugins. Source: docs/research/openai.md (checked 2026-11-20).
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'

export const chatgpt: PlatformProfile = {
  id: 'chatgpt',
  name: 'ChatGPT',

  // All tools are available for synthetic development accounts. This does not establish that a
  // real-money gambling connector is permitted on ChatGPT; see docs/research/openai.md.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,       // odds and the account only, if OpenAI's review asks for that
  // tools: ODDS_TOOLS,             // odds only

  // Mixed auth: public tools declare `noauth`, account tools `oauth2` with scopes; a protected
  // tool called logged out returns `_meta["mcp/www_authenticate"]` to show the link UI.
  auth: 'result-challenge',
  // auth: 'required',

  // ChatGPT reads each tool's scopes from `securitySchemes` and asks for them when the tool is
  // first used, so the HTTP step-up challenge does not apply here.
  consent: 'all-at-sign-in',

  widgets: 'mcp-apps',

  toolMeta: (t) => {
    const schemes = t.scope ? [{ type: 'oauth2', scopes: [t.scope] }] : t.optionalAuth ? [{ type: 'noauth' }, { type: 'oauth2', scopes: [] }] : [{ type: 'noauth' }]
    return {
      securitySchemes: schemes, // `_meta.securitySchemes` is the back-compat mirror of the top-level field
      'openai/toolInvocation/invoking': INVOKING[t.name] ?? 'Checking bet365…',
      'openai/toolInvocation/invoked': 'Done',
      ...(t.widget ? { 'openai/outputTemplate': `ui://bet365/${t.widget}.html` } : {}), // compatibility alias for _meta.ui.resourceUri
      // The cards call these two themselves: the events card opens an event, and the receipt card
      // checks whether a pending bet has been approved.
      ...(CARD_CALLS.has(t.name) ? { 'openai/widgetAccessible': true } : {}),
    }
  },
  authChallengeInResult: (error) => ({
    'mcp/www_authenticate': [`Bearer error="${error}", error_description="Sign in to bet365"`],
  }),
  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  oauthRedirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  listing: {
    directory: 'ChatGPT Plugin Directory (replaced the App Directory 2026-07-09)',
    status: 'Prototype only. No public listing or exception has been obtained.',
    policy: 'Current OpenAI policy prohibits real-money gambling, including custom connectors, without an explicit approved exception. Financial-trading examples do not grant a sportsbook exception.',
    sources: ['https://developers.openai.com/plugins', 'https://openai.com/policies/usage-policies'],
  },
}

const CARD_CALLS = new Set(['get_event_markets', 'get_bet_status'])

const INVOKING: Record<string, string> = {
  search_events: 'Finding events…',
  get_event_markets: 'Getting odds…',
  get_player_props: 'Getting player props…',
  get_balance: 'Checking your balance…',
  list_bets: 'Getting your bets…',
}
