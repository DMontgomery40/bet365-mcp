// HS256 JWT signing/verification and PKCE `S256` verification (`node:crypto`). Used for three
// artifacts: (1) development OAuth codes and tokens (`./devServer.ts`; replaced by bet365's issuer
// in production, verified in `./verify.ts`), (2) development confirmation page links
// (`src/betting/confirm.ts`), and (3) signed MCP `requestState` payloads that round-trip through
// untrusted clients during `input_required` elicitation (`src/tools/betting.ts`, `src/tools/account.ts`).
// - MRTR `requestState` (treat as untrusted):
//   https://modelcontextprotocol.io/specification/2026-07-28/basic/patterns/mrtr#server-requirements-basic-workflow
// - PKCE `S256` (RFC 7636): https://www.rfc-editor.org/rfc/rfc7636.html#section-4.2
import { createHmac, timingSafeEqual, createHash, randomBytes } from 'node:crypto'
import { config } from '../config'

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const unb64url = (s: string) => Buffer.from(s, 'base64url')

export function sign(payload: Record<string, unknown>, ttlSeconds: number, secret = config.signingSecret): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const now = Math.floor(Date.now() / 1000)
  const body = b64url(JSON.stringify({ iat: now, exp: now + ttlSeconds, ...payload }))
  const sig = b64url(createHmac('sha256', secret).update(`${header}.${body}`).digest())
  return `${header}.${body}.${sig}`
}

export function verify<T extends Record<string, unknown>>(token: string, secret = config.signingSecret): (T & { iat: number; exp: number }) | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest()
  const given = unb64url(parts[2])
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const payload = JSON.parse(unb64url(parts[1]).toString('utf8'))
    if (typeof payload.exp !== 'number' || payload.exp < Date.now() / 1000) return null
    return payload
  } catch {
    return null
  }
}

/** PKCE S256 check: base64url(sha256(verifier)) === challenge. */
export const pkceMatches = (verifier: string, challenge: string) =>
  createHash('sha256').update(verifier).digest('base64url') === challenge

export const randomId = (bytes = 16) => randomBytes(bytes).toString('base64url')
