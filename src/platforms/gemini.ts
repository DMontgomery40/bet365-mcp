// `/mcp/gemini` profile for Google's MCP surfaces: Google Connected Apps Platform (consumer Gemini
// app, Gemini Apps Developer Mode at `gemini.google.com/devmode`, and Search), Google Antigravity
// (Desktop App v2.34+, IDE, IDE extensions, and `agy` CLI), and Gemini CLI (`gemini`).
// Checked 23 November 2026 against Google's official Connected Apps Platform, Antigravity, and
// Gemini CLI documentation (sources: docs/research/google.md; row-by-row comparison: docs/per-lab.md).
//
// Key platform rules from Google's primary docs:
// - Protocol & transport: Connected Apps Platform supports MCP up to `2025-11-25` ("Newer
//   specification releases are not yet supported"), Streamable HTTP only (stateless HTTP 405 on GET
//   supported), `User-Agent: Google`, and does not yet consume `structuredContent` for the model
//   (tools must serialize key facts in `TextContent`, which every tool here does). Antigravity also
//   requires Streamable HTTP (`url` or `serverUrl`; legacy SSE and `httpUrl` unsupported). Gemini
//   CLI supports Streamable HTTP (`httpUrl`), SSE (`url`), and stdio.
// - Auth: Connected Apps Platform requires OAuth 2.1 + PKCE (`S256`), RFC 8414 metadata, a dedicated
//   DCR `registration_endpoint` (required by the Gemini app even when CIMD is supported), and six
//   official redirect patterns under `https://oauth-redirect{,-sandbox,-test}.googleusercontent.com/{r,a}/*`.
//   For Google Connected Apps clients (`GOOGLE_CONNECTED_APPS_REDIRECT`), `src/auth/devServer.ts`
//   returns the same refresh token without rotating it to match Google's Persistent Linking spec,
//   and accepts `client_id` from either the form body or `Authorization: Basic`.
//   Antigravity supports CIMD (`https://antigravity.google/oauth/client-metadata.json`), DCR, and
//   manual credentials with callback `https://antigravity.google/oauth-callback`. Gemini CLI 0.67.0
//   runs automatic 401 OAuth discovery only on connect-time 401s (not per-tool 401s), so the
//   extension sets `oauth: { enabled: true }` (listing `bet365` under `/mcp auth` while keeping
//   anonymous sports/odds lookups working).
// - MCP Apps (`ui://`): Supported in Google Connected Apps (Gemini/Search, `text/html;profile=mcp-app`,
//   15 MB per resource / 100 MB cumulative, requires explicit `data:` in CSP `resourceDomains` when
//   using `data:` URIs — handled in `src/server.ts`) and Antigravity App v2.34+ (inline up to 800 px).
// - Connected Apps Platform: https://developers.google.com/connected-apps/mcp
// - Connected Apps OAuth 2.1: https://developers.google.com/connected-apps/mcp/oauth
// - Connected Apps server optimization & MCP Apps CSP: https://developers.google.com/connected-apps/mcp/server-optimization
// - Connected Apps Developer Mode: https://developers.google.com/connected-apps/mcp/dev-mode
// - Connected Apps Policy: https://developers.google.com/connected-apps/connected-apps-policy
// - Antigravity MCP, MCP Apps & plugins: https://antigravity.google/docs/mcp, /docs/mcp-apps, /docs/build-plugins
// - Gemini CLI MCP: https://geminicli.com/docs/tools/mcp-server/
// - Generative AI Prohibited Use Policy: https://policies.google.com/terms/generative-ai/use-policy
import type { PlatformProfile } from './types'
// All sets are imported so any commented-out choice works when uncommented.
import { ALL_TOOLS, NO_BETTING_TOOLS, ODDS_TOOLS } from './tools'
import { INSTRUCTIONS } from './text'

export const gemini: PlatformProfile = {
  id: 'gemini',
  name: 'Gemini',

  // Connected Apps Platform is "optimized to ingest server instructions ... Assume this text will
  // be added directly to the model's system prompt"
  // (https://developers.google.com/connected-apps/mcp/server-optimization). Antigravity caches
  // `instructions` to `<app-data-dir>/mcp/<serverName>/instructions.md` on connect
  // (https://antigravity.google/docs/mcp). Gemini CLI injection of server `instructions` is not
  // documented. Shared one-line text, as every endpoint.
  instructions: INSTRUCTIONS,

  // Google's Connected Apps Policy explicitly covers real-money gambling under "Age restricted
  // goods & services": "Connected Apps selling age restricted goods (e.g., alcohol, tobacco) or
  // that allow age-restricted activities (i.e. real-money gaming and gambling) must maintain
  // age-gating and verification procedures" and comply with applicable surface policies such as
  // Play Restricted Content and Search Content Policies
  // (https://developers.google.com/connected-apps/connected-apps-policy). Financial transactions and
  // sensitive irreversible actions must also set `destructiveHint: true` (set on all betting tools
  // here) or be marked HITL in Google Connected Console. Google's Generative AI Prohibited Use
  // Policy names no gambling term; it bars illegal activities and unsupervised automated decisions
  // in high-risk domains including finance (https://policies.google.com/terms/generative-ai/use-policy).
  // This prototype uses synthetic accounts and development approval only.
  tools: ALL_TOOLS,
  // tools: NO_BETTING_TOOLS,      // if review excludes real-money betting actions
  // tools: ODDS_TOOLS,            // odds only

  // Standard pre-SDK HTTP 401 with `WWW-Authenticate` on protected tools: Connected Apps Platform
  // discovers OAuth via RFC 9728 protected-resource metadata / RFC 8414 metadata + DCR + PKCE
  // (https://developers.google.com/connected-apps/mcp/oauth); Antigravity documents OAuth 2.1
  // CIMD/DCR + PKCE (https://antigravity.google/docs/mcp); Gemini CLI 0.67.0 triggers automatic
  // 401 discovery only at connect time, so `platform-packages/mcp-gemini/extension/gemini-extension.json`
  // sets `oauth: { enabled: true }` so `/mcp auth bet365` signs in while anonymous lookups work.
  // Switch to `'required'` if a surface requires authentication on `tools/list` or before any tool.
  auth: 'http-401-per-tool',
  // auth: 'required',             // sign-in before any tool, if per-tool 401s misbehave on a surface

  // Neither Connected Apps Platform, Antigravity nor Gemini CLI documents runtime HTTP 403
  // `insufficient_scope` step-up consent as of 23 November 2026, so all scopes are requested once
  // at first sign-in.
  consent: 'all-at-sign-in',
  // consent: 'step-up',

  // Both Google Connected Apps Platform (Gemini and Search, `ui://` with `text/html;profile=mcp-app`,
  // https://developers.google.com/connected-apps/mcp/server-optimization) and Antigravity App
  // v2.34+ (`io.modelcontextprotocol/ui`, inline up to 800 px, https://antigravity.google/docs/mcp-apps)
  // render standard MCP Apps cards. Under `cardMode: 'negotiate'`, a 2026-07-28 client that sends
  // per-request capabilities without `io.modelcontextprotocol/ui` gets plain-text mode (`stop_suggestions`,
  // text offers, no `_meta.ui`). A 2025-era client that sends no per-request capabilities — which
  // includes both Connected Apps Platform (max `2025-11-25`) and Gemini CLI 0.67.0 (bundled SDK
  // `2025-06-18`) — gets this profile's cards default (`cardsByDefault: true`, so `sports_lookup`
  // attaches `_meta.ui` AND still includes main lines in `TextContent` for clients that do not
  // mount cards or do not read `structuredContent`). Antigravity's `com.google.antigravity/ui`
  // panel entrypoints are not needed for inline cards. `src/server.ts` adds `'data:'` to Gemini's
  // `_meta.ui.csp.resourceDomains` because Connected Apps requires `data:` explicitly for our
  // embedded bet365 PNG logo.
  widgets: 'mcp-apps',
  // widgets: 'none',
  cardMode: 'negotiate',
  // cardMode: 'always',           // cards whatever the client declares

  // Google Connected Apps documents MCP Apps UI resource caps (15 MB per resource, 100 MB
  // cumulative) and Antigravity documents timeouts (5 min connect/list, 3 min per tool call), but
  // neither publishes a tool-result text character cap as of 23 November 2026. This value is this
  // server's own cap, matching ChatGPT and Grok.
  limits: { maxResultChars: 100_000 },

  // Static HTTPS OAuth callback documented for Google Antigravity (`https://antigravity.google/docs/mcp`).
  // Google Connected Apps Platform's six wildcard redirect patterns
  // (`https://oauth-redirect{,-sandbox,-test}.googleusercontent.com/{r,a}/*`,
  // https://developers.google.com/connected-apps/mcp/oauth) are matched by `defaultResourceFor` in
  // `src/auth/devServer.ts`. Gemini CLI uses loopback (`http://localhost:7777/oauth/callback` or
  // ephemeral localhost port), accepted dynamically by `okRedirect` in `src/auth/devServer.ts`.
  // Note: manual confidential OAuth clients (Client ID + Client Secret, as used in Developer Mode
  // Manual Client Registration or enterprise Cloud Console setups) are not supported by this
  // public-only dev auth server (`token_endpoint_auth_methods_supported: ['none']`); use Dynamic
  // Client Registration or CIMD with the dev server.
  oauthRedirectUris: [
    'https://antigravity.google/oauth-callback',
  ],
  listing: {
    directory: 'Google Connected Apps Platform (Google Connected Console for Gemini & Search), Antigravity Plugin Marketplace, and Gemini CLI Extensions',
    status: 'Prototype only. No Connected Console registration or marketplace listing has been obtained.',
    policy: 'Google Connected Apps Policy explicitly allows age-restricted services including real-money gaming and gambling only with age-gating, verification procedures, compliance with applicable surface policies (Play Restricted Content, Search Content Policies), and `destructiveHint: true` / HITL for financial transactions. Google Generative AI Prohibited Use Policy bars illegal activities and unsupervised automated decisions in high-risk domains including finance.',
    sources: [
      'https://developers.google.com/connected-apps/connected-apps-policy',
      'https://developers.google.com/connected-apps/mcp',
      'https://developers.google.com/connected-apps/mcp/oauth',
      'https://developers.google.com/connected-apps/mcp/server-optimization',
      'https://policies.google.com/terms/generative-ai/use-policy',
      'https://antigravity.google/docs/build-plugins',
      'https://antigravity.google/docs/mcp',
      'https://antigravity.google/docs/mcp-apps',
      'https://geminicli.com/docs/tools/mcp-server/',
    ],
  },
}
