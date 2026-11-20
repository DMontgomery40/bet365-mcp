import { NextResponse, type NextRequest } from 'next/server'
import { COOKIE, inviteName, isOpenPath } from './src/http/invites'

export function proxy(request: NextRequest) {
  if (isOpenPath(request.nextUrl.pathname)) return NextResponse.next()
  if (inviteName(request.cookies.get(COOKIE)?.value)) return NextResponse.next()
  if (!process.env.SITE_INVITES && !process.env.ROOM_INVITES) return NextResponse.next() // local development
  return new NextResponse('This page is invite-only. Open the invite link you were sent.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] }
