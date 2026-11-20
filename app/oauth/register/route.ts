import { register } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const POST = (req: Request) => register(req)
export const OPTIONS = () => new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' } })
