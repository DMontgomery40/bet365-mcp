// OAuth 2.1 resource-server verification for MCP endpoints. Under MCP authorization, the MCP
// server never issues tokens -- it only verifies access tokens issued by an authorization server
// (`./devServer.ts` in development; bet365's issuer via `AUTH_ISSUER` in production), checks RFC
// 8707 audience binding against this endpoint's exact URL, and emits RFC 9728 / RFC 6750
// `WWW-Authenticate` challenges on HTTP 401 and 403. Requests with no `Authorization` header pass
// through as anonymous so public tools work logged out; bad tokens are refused immediately.
// - Resource server vs authorization server: https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#roles
// - Protected Resource Metadata discovery:
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery#protected-resource-metadata-discovery-requirements
// - Token audience binding (RFC 8707): https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#token-handling
// - SDK bearer auth helpers: https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization#require-a-bearer-token
import { OAuthError, bearerAuthChallengeResponse, getOAuthProtectedResourceMetadataUrl, verifyBearerToken, type AuthInfo } from '@modelcontextprotocol/server'
import { config } from '../config'
import { verify } from './tokens'

export interface AccessTokenClaims extends Record<string, unknown> {
  sub: string
  scope: string
  aud: string
  iss: string
  client_id: string
}

/**
 * Development tokens are HS256 JWTs from the built-in sign-in. With `AUTH_ISSUER` set, replace this
 * with bet365's verification: check the signature against the issuer's JWKS (or introspect), map
 * `sub` to the customer and `scope` to scopes, and populate `resource` from `aud` so
 * `verifyBearerToken` enforces RFC 8707 audience binding (a token for `/mcp/claude` MUST be
 * rejected at `/mcp/chatgpt`: https://www.rfc-editor.org/rfc/rfc8707.html#section-2).
 */
async function verifyAccessToken(token: string): Promise<AuthInfo> {
  if (!config.usingDevAuth) {
    // bet365: verify with your authorization server here (JWKS signature or introspection), then
    // return the same AuthInfo shape below (including `resource` from `aud`). Until then, every
    // token is refused.
    throw new OAuthError('invalid_token', 'Token verification for AUTH_ISSUER is not wired yet')
  }
  // Development tokens never act on real accounts: with BET365_ACCOUNT_PROVIDER=internal and no
  // AUTH_ISSUER the development sign-in is off, and a token it issued before is refused too.
  if (!config.devSignIn) throw new OAuthError('invalid_token', 'Development sign-in is not accepted with real accounts')
  const claims = verify<AccessTokenClaims>(token)
  if (!claims || claims.typ !== 'access' || claims.iss !== config.issuer || typeof claims.sub !== 'string' || !claims.sub) throw new OAuthError('invalid_token', 'Invalid or expired token')
  return {
    token,
    clientId: claims.client_id,
    scopes: claims.scope.split(' ').filter(Boolean),
    expiresAt: claims.exp,
    resource: new URL(claims.aud),
    extra: { sub: claims.sub },
  }
}

export type AuthResult = { ok: true; auth: AuthInfo | undefined } | { ok: false; response: Response }

/**
 * Checks any `Authorization: Bearer` header against `resourceUrl` using `@modelcontextprotocol/server`
 * helpers (`verifyBearerToken` and `bearerAuthChallengeResponse`; SDK API reference:
 * https://ts.sdk.modelcontextprotocol.io/v2/api/). Invalid, expired, or wrong-audience tokens get
 * HTTP 401 with `WWW-Authenticate: Bearer ... resource_metadata="..."` per RFC 9728 Section 5.1
 * (https://www.rfc-editor.org/rfc/rfc9728.html#section-5.1).
 */
export async function authenticate(request: Request, resourceUrl: string): Promise<AuthResult> {
  const header = request.headers.get('authorization')
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resourceUrl))
  if (!header) return { ok: true, auth: undefined }
  try {
    const auth = await verifyBearerToken(header, { verifier: { verifyAccessToken }, resourceMetadataUrl, expectedResource: new URL(resourceUrl) })
    return { ok: true, auth }
  } catch (e) {
    return { ok: false, response: bearerAuthChallengeResponse(e, { resourceMetadataUrl }) }
  }
}

/**
 * HTTP 401 with `WWW-Authenticate: Bearer resource_metadata="..."`, for a request that carried no
 * token: it starts a host's OAuth discovery and sign-in. Passing `scopes` adds a `scope` parameter
 * (RFC 6750); omitting it causes hosts such as Claude to request every scope in Protected Resource
 * Metadata `scopes_supported` (docs/research/mcp-protocol.md, B3, B8, F-A3). There is no `error`
 * attribute in the header: nothing was wrong with a token, none was sent. The JSON body still says
 * `invalid_token`, as it did before; only the header carries no `error`.
 */
export function signInChallenge(resourceUrl: string, scopes?: string[]): Response {
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resourceUrl))
  const challenge = `Bearer resource_metadata="${resourceMetadataUrl}"${scopes?.length ? `, scope="${scopes.join(' ')}"` : ''}`
  return new Response(JSON.stringify({ error: 'invalid_token', error_description: 'Sign in to bet365' }), { status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': challenge } })
}

/**
 * HTTP 403 `error="insufficient_scope"` challenge for incremental step-up consent
 * (`PlatformProfile.consent === 'step-up'`; RFC 6750 Section 3.1:
 * https://www.rfc-editor.org/rfc/rfc6750.html#section-3.1, MCP spec:
 * https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization#runtime-insufficient-scope-errors).
 * `scopes` must include every scope the new token should hold, not only the newly requested one.
 */
export function scopeChallenge(resourceUrl: string, scopes: string[]): Response {
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resourceUrl))
  return bearerAuthChallengeResponse(new OAuthError('insufficient_scope', 'The bet365 connection needs your permission for this'), { resourceMetadataUrl, requiredScopes: scopes })
}
