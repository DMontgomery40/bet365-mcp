// Bearer token checking for the MCP endpoints. A request with no token is allowed through as
// anonymous (odds and public promotions work logged out); a request with a bad token is refused.
// Tools that need an account check the caller's scopes themselves (requireCaller in src/tools/define.ts).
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
 * Development tokens are HS256 JWTs from the built-in sign-in. With AUTH_ISSUER set, replace this
 * with bet365's verification: check the signature against the issuer's JWKS (or introspect),
 * then map `sub` to the customer and `scope` to scopes exactly as below.
 */
async function verifyAccessToken(token: string): Promise<AuthInfo> {
  if (!config.usingDevAuth) {
    // bet365: verify with your authorization server here (JWKS signature or introspection), then
    // return the same AuthInfo shape below. Until then, every token is refused.
    throw new OAuthError('invalid_token', 'Token verification for AUTH_ISSUER is not wired yet')
  }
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
 * A 401 that starts the host's OAuth flow, for a request that carried no token. `scopes` names what
 * to ask the customer for; without it a host asks for everything the resource metadata lists.
 * No `error` attribute: nothing was wrong with a token, none was sent.
 */
export function signInChallenge(resourceUrl: string, scopes?: string[]): Response {
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resourceUrl))
  const challenge = `Bearer resource_metadata="${resourceMetadataUrl}"${scopes?.length ? `, scope="${scopes.join(' ')}"` : ''}`
  return new Response(JSON.stringify({ error: 'invalid_token', error_description: 'Sign in to bet365' }), { status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': challenge } })
}

/** A 403 that sends a signed-in customer back to agree to more: `scopes` is what the new token should carry. */
export function scopeChallenge(resourceUrl: string, scopes: string[]): Response {
  const resourceMetadataUrl = getOAuthProtectedResourceMetadataUrl(new URL(resourceUrl))
  return bearerAuthChallengeResponse(new OAuthError('insufficient_scope', 'The bet365 connection needs your permission for this'), { resourceMetadataUrl, requiredScopes: scopes })
}
