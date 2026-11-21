// Next.js request gate: enforces `CORPORATE_DEV_HOSTS` in production, lets MCP, OAuth, discovery
// (`/.well-known/*`), confirmation, and health paths (`isOpenPath` in `src/http/invites.ts`) bypass
// the invite cookie so AI hosts can reach them, and requires an invite cookie for the reference site.
import { NextResponse, type NextRequest } from 'next/server'
import { COOKIE, inviteName, isOpenPath } from './src/http/invites'
import { allowedDeploymentHost, requestHost } from './src/http/siteAccess'

export function proxy(request: NextRequest) {
  const forwarded = process.env.TRUST_FORWARDED_HOST === '1' ? request.headers.get('x-forwarded-host') : null
  const host = requestHost(request.headers.get('host'), request.nextUrl.hostname, forwarded)
  if (!allowedDeploymentHost(host, process.env.NODE_ENV, process.env.CORPORATE_DEV_HOSTS, process.env.ALLOW_PUBLIC_HOSTS))
    return new NextResponse('Corporate dev host required.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
  if (isOpenPath(request.nextUrl.pathname)) return NextResponse.next()
  if (inviteName(request.cookies.get(COOKIE)?.value)) return NextResponse.next()
  if (process.env.NODE_ENV !== 'production' && !process.env.SITE_INVITES) return NextResponse.next() // loopback development
  return new NextResponse('This page is invite-only. Open the invite link you were sent.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
