// Development OAuth token endpoint: codes and refresh tokens for access tokens.
// Behaviour and references are in `src/auth/devServer.ts`.
import { token } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => token(req)
export const OPTIONS = () => new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization' } })
