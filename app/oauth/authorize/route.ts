import { authorizeDecision, authorizePage } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => authorizePage(req)
export const POST = (req: Request) => authorizeDecision(req)
