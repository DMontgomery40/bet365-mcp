// `/mcp/chatgpt` profile for ChatGPT and Codex plugins (Streamable HTTP, MCP Apps UI, and mixed
// OAuth triggered from tool metadata and tool-result `_meta` rather than HTTP 401). As of 21
// November 2026 ChatGPT reads server `instructions`, uses installed plugins "when they're relevant"
// or when @-mentioned, asks before write actions by default (tools without `readOnlyHint` count as
// writes), and speaks both 2026-07-28 and `initialize`. Adding a custom server is on the web; the
// help centre gives full MCP to Business and Enterprise/Edu and read/fetch only to Pro
// (https://help.openai.com/en/articles/12584461). ChatGPT against Claude and Grok, row by row:
// docs/per-lab.md. Prototype only; see docs/research/mcp-protocol.md (F-O1 to F-O7) and
// docs/research/openai.md.
// - Auth & `mcp/www_authenticate`: https://developers.openai.com/plugins/build/auth#triggering-authentication-ui
// - Tool `_meta` fields: https://developers.openai.com/plugins/reference#_meta-fields-on-tool-descriptor
// - MCP Apps UI in ChatGPT: https://developers.openai.com/plugins/build/chatgpt-ui#start-with-mcp-apps
// - Plugin guidelines & annotations: https://developers.openai.com/plugins/plugin-guidelines#correct-annotation
import type { PlatformProfile } from './types'
import type { Scope } from '../auth/scopes'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'
import { CATEGORIES, HOUSEKEEPING, MCP_FORM_INSTRUCTIONS, RULES, SPORTS_SEQUENCE, join, oneLine, quoted } from './text'

export const chatgpt: PlatformProfile = {
  id: 'chatgpt',
  name: 'ChatGPT',

  // Server instructions: "ChatGPT and Codex use these instructions alongside tool metadata. Use
  // server instructions for guidance that applies across tools, such as required tool sequences
  // ... Keep the most important details in the first 512 characters. Do not repeat every tool
  // description or try to change the model's personality."
  // (https://developers.openai.com/plugins/build/mcp-server#create-the-server; docs/research/tool-descriptions.md, B1).
  // So the sports sequence and the rules that protect the customer come first, inside 512
  // characters (test/descriptions.test.ts holds that), and what the connector covers follows.
  instructions: oneLine([SPORTS_SEQUENCE.short, ...RULES, `This connector covers ${CATEGORIES}.`, HOUSEKEEPING].join(' ')),
  // instructions: MCP_FORM_INSTRUCTIONS, // the MCP specification's form, as /mcp and /mcp/grok

  // Descriptions: "start with 'Use this when…' and call out disallowed cases ('Do not use for
  // reminders')" (https://developers.openai.com/plugins/guides/optimize-metadata); "State what the
  // tool does. Explain when to use it. Distinguish it from similar tools. Call out important limits
  // or prerequisites." (https://developers.openai.com/plugins/plan/tools); and each description
  // "explicitly and accurately explains its purpose and behavior, when to use it, and any relevant
  // limitations or side effects", without "overly broad triggering beyond the explicit user intent"
  // (https://developers.openai.com/plugins/plugin-guidelines, 6.1). Text OpenAI stores "excludes
  // control characters, Unicode line or paragraph separators, and unsupported invisible formatting
  // characters" (https://developers.openai.com/plugins/deploy/submission-errors), so it is one line.
  describe: (g) => join(`Use this when ${g.when}, for example ${quoted(g.examples)}`, g.returns, g.caveats, `Do not use for ${g.notFor}`, g.next),

  // All tools are available for synthetic development accounts. As of 21 November 2026, OpenAI's
  // Plugin Guidelines §5.2 list "Real-money gambling services, casino credits, sportsbook wagers"
  // (and, in the same list, "investment trades") among what a plugin may not "sell, promote,
  // facilitate, or meaningfully enable" (https://developers.openai.com/plugins/plugin-guidelines);
  // the Usage Policies list "real money gambling" and allow "case-by-case exceptions" for specific
  // partners (https://openai.com/policies/usage-policies/). A real-money connector needs OpenAI's
  // approval or such an exception, and none has been obtained; this profile serves the synthetic
  // prototype only (see docs/research/openai.md).
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,       // odds and the account only, if OpenAI's review asks for that
  // tools: ODDS_TOOLS,             // odds only

  // ChatGPT's mixed-auth flow is the opposite of Claude's: public tools declare `noauth`, account
  // tools declare `oauth2` with scopes (and optional-auth tools, every tool that shows a price
  // among them, declare both), and an
  // unauthenticated call returns an `isError: true` tool result with `_meta["mcp/www_authenticate"]`
  // so ChatGPT opens the account-linking UI. OpenAI requires `error` and `error_description` in it;
  // it also carries `resource_metadata` (this endpoint's RFC 9728 metadata URL, from which ChatGPT
  // finds the authorization server) and `scope`, as in OpenAI's own example.
  auth: 'result-challenge',
  // auth: 'required',

  // ChatGPT starts sign-in from tool results, not HTTP status, so the pre-SDK HTTP 403 step-up
  // challenge in `src/http/mcp.ts` does not apply here; whether it requests scopes tool by tool is
  // not verified. OpenAI asks each `oauth2` scheme to "include the scopes you will request so the
  // consent screen is accurate" (https://developers.openai.com/plugins/build/auth); optional-auth
  // tools below list the scopes they read when signed in (`OPTIONAL_SCOPES`).
  consent: 'all-at-sign-in',

  // ChatGPT renders standard MCP Apps `ui://` cards over the same `ui/*` bridge as Claude ("fully
  // compatible with the MCP Apps spec", https://developers.openai.com/plugins/changelog). It
  // supports `inline` and `fullscreen` but not `pip`, and "Some tools, interactive views, or apps
  // may be available only on desktop, web, or mobile"
  // (https://help.openai.com/en/articles/20001256-plugins-in-chatgpt-and-codex). Result `_meta` is
  // "Delivered only to the component. Hidden from the model." (https://developers.openai.com/plugins/reference).
  // Cards are attached whatever the client declares: ChatGPT also reads its own `openai/*` keys
  // (`openai/outputTemplate` below), which a capabilities check would not see.
  widgets: 'mcp-apps',
  cardMode: 'always',
  // cardMode: 'negotiate',         // follow the client's declared MCP Apps capability, as /mcp does

  // OpenAI vendor `_meta` keys on `tools/list` descriptors (as of November 2026):
  // - `securitySchemes`: `noauth` for public tools, `oauth2` with the tool's scope for account
  //   tools, and both for a tool that works signed out and does more signed in: "Declaring both
  //   noauth and oauth2 tells ChatGPT it can start with anonymous calls but that linking unlocks
  //   privileged behavior" (https://developers.openai.com/plugins/build/auth#triggering-authentication-ui),
  //   its `oauth2` listing the scopes that tool reads when signed in (`OPTIONAL_SCOPES`). Placed under `_meta` only. OpenAI treats the top-level tool field as
  //   primary and `_meta.securitySchemes` as a "Back-compat mirror for clients that only read
  //   _meta", but SDK 2.4's `registerTool` reads only `title`, `description`, `inputSchema`,
  //   `outputSchema`, `annotations`, `icons`, `scopeChallenge` and `_meta` from a tool's config and
  //   builds each `tools/list` entry from a fixed set of fields, so a top-level field cannot be
  //   sent without replacing the SDK's own `tools/list` handler.
  // - `openai/toolInvocation/invoking` and `.../invoked`: short status labels (<= 64 chars).
  // - `openai/outputTemplate`: OpenAI compatibility alias for standard `_meta.ui.resourceUri`.
  // - `openai/widgetAccessible`: legacy OpenAI compatibility flag (default false) allowing cards to
  //   invoke `get_event_markets` and `get_bet_status` via `tools/call`; standard MCP Apps uses `_meta.ui.visibility`.
  toolMeta: (t) => {
    const schemes = t.scope ? [{ type: 'oauth2', scopes: [t.scope] }] : t.optionalAuth ? [{ type: 'noauth' }, { type: 'oauth2', scopes: OPTIONAL_SCOPES[t.name] ?? ['account:read'] }] : [{ type: 'noauth' }]
    return {
      securitySchemes: schemes, // only here: the SDK drops a top-level `securitySchemes` (see above)
      'openai/toolInvocation/invoking': INVOKING[t.name] ?? 'Checking bet365…',
      'openai/toolInvocation/invoked': 'Done',
      ...(t.widget ? { 'openai/outputTemplate': `ui://bet365/${t.widget}.html` } : {}), // compatibility alias for _meta.ui.resourceUri
      // The cards call these two themselves: the events card opens an event, and the receipt card
      // checks whether a pending bet has been approved.
      ...(CARD_CALLS.has(t.name) ? { 'openai/widgetAccessible': true } : {}),
    }
  },
  authChallengeInResult: (error, { resourceMetadataUrl, scopes }) => ({
    'mcp/www_authenticate': [`Bearer resource_metadata="${resourceMetadataUrl}", error="${error}", error_description="Sign in to bet365"${scopes.length ? `, scope="${scopes.join(' ')}"` : ''}`],
  }),
  // OpenAI publishes no tool-name-length, tool-count or tool-result-size limit as of 21 November
  // 2026 (only 64 chars for invocation status strings and plugin names); these values are this
  // server's own caps (docs/research/mcp-protocol.md, Not verified #5).
  limits: { maxToolNameLength: 64, maxResultChars: 100_000 },
  // ChatGPT uses this static callback when the authorization server supports RFC 9207 `iss`
  // (`authorization_response_iss_parameter_supported: true`); otherwise it uses a per-connector
  // `/connector/oauth/{callback_id}` URI (docs/research/mcp-protocol.md, B9, F-O3).
  oauthRedirectUris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  listing: {
    directory: 'ChatGPT Plugin Directory (replaced the App Directory 2026-07-09)',
    status: 'Prototype only. No public listing or exception has been obtained.',
    policy: 'Plugin Guidelines §5.2 list "sportsbook wagers" (beside "investment trades") among what plugins may not "sell, promote, facilitate, or meaningfully enable"; the Usage Policies list "real money gambling" and allow "case-by-case exceptions" for specific partners. Needs OpenAI approval or an exception; none obtained. Approved asset-trade plugins do not extend to a sportsbook.',
    sources: ['https://developers.openai.com/plugins/plugin-guidelines', 'https://openai.com/policies/usage-policies', 'https://help.openai.com/en/articles/11487775'],
  },
}

const CARD_CALLS = new Set(['get_event_markets', 'get_bet_status'])

/**
 * What each tool that works signed out reads once the customer is signed in, for its `oauth2`
 * scheme. From the code: quote_bet_slip shows the balance and allowance under `account:read` and
 * limits under `safer_gambling:read`, and can use one of the customer's bonus bets
 * (`src/betting/quote.ts`); list_promotions and get_promotion_terms read personal offers under
 * `promotions:read`, and get_bet_boosts asks for this account's boosts; self-exclusion and
 * gambling-harm support read where the account is registered (`account:read`). sports_lookup reads
 * the account's status, jurisdiction, verified location and odds format (`account:read`) to decide
 * whether markets go with the answer, its time zone, help line and price format
 * (`src/tools/lookup.ts`). stop_sports_cards reads nothing from the account: signed in, it keeps a
 * display choice against it, the kind of change `account:preferences` names (as set_odds_format
 * does), although it accepts any signed-in token so that saying no never needs more consent.
 * Any other optional-auth tool gets `account:read`: those are the odds tools, which read the
 * account's jurisdiction, verified location and odds format to decide whether prices may be shown
 * and how (`priceAccess` in src/prices.ts). ChatGPT sends the token "based on the security schemes
 * set on their tool metadata" (docs/research/openai.md §3.2): with `noauth` alone, a linked
 * customer's call would arrive without it and be answered as if no one were signed in.
 */
const OPTIONAL_SCOPES: Record<string, Scope[]> = {
  sports_lookup: ['account:read'],
  stop_sports_cards: ['account:preferences'],
  quote_bet_slip: ['account:read', 'promotions:read', 'safer_gambling:read'],
  get_bet_boosts: ['promotions:read'],
  list_promotions: ['promotions:read'],
  get_promotion_terms: ['promotions:read'],
  get_self_exclusion_options: ['account:read'],
  gambling_harm_support: ['account:read'],
}

const INVOKING: Record<string, string> = {
  search_events: 'Finding events…',
  get_event_markets: 'Getting odds…',
  get_player_props: 'Getting player props…',
  get_balance: 'Checking your balance…',
  list_bets: 'Getting your bets…',
}
