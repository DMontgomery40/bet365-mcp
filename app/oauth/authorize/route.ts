// Development OAuth authorization endpoint: GET shows the consent page, POST issues the code.
// Behaviour and references are in `src/auth/devServer.ts`.
import { authorizeDecision, authorizePage } from '@/src/auth/devServer'
export const dynamic = 'force-dynamic'
export const GET = (req: Request) => authorizePage(req)
export const POST = (req: Request) => authorizeDecision(req)
