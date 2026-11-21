import { NextResponse } from 'next/server'
import { COOKIE, inviteName } from '@/src/http/invites'

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  if (!inviteName(key)) return new NextResponse('This invite link is not valid.', { status: 403 })
  // A relative redirect: behind a proxy, request.url is the address the server is bound to.
  const res = new NextResponse(null, { status: 307, headers: { location: '/' } })
  res.cookies.set(COOKIE, key, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 180 })
  return res
}
