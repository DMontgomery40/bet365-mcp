import { createHmac, timingSafeEqual } from 'node:crypto'

const LIFETIME_MS = 365 * 24 * 60 * 60 * 1000

const mac = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest()

/** Development-only browser proof. The account id alone is not authentication. */
export function signDevBrowserId(userId: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: userId, exp: now + LIFETIME_MS })).toString('base64url')
  return `${body}.${mac(body, secret).toString('base64url')}`
}

export function readDevBrowserId(cookieHeader: string | null, secret: string, now = Date.now()): string | null {
  const value = /(?:^|;\s*)dev_sub=([A-Za-z0-9_.-]+)/.exec(cookieHeader ?? '')?.[1]
  if (!value) return null
  const [body, signature, extra] = value.split('.')
  if (!body || !signature || extra) return null
  const given = Buffer.from(signature, 'base64url')
  const expected = mac(body, secret)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const payload: unknown = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (!payload || typeof payload !== 'object') return null
    const claims = payload as { u?: unknown; exp?: unknown }
    return typeof claims.u === 'string' && claims.u.length > 0 && typeof claims.exp === 'number' && claims.exp > now ? claims.u : null
  } catch {
    return null
  }
}
