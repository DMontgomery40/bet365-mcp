import { config, configProblems, configWarnings } from '@/src/config'
import { storeKind } from '@/src/store'
export const dynamic = 'force-dynamic'
export const GET = () => {
  const problems = configProblems()
  // Warnings leave the status alone: the server works, but something is lost (see `configWarnings`).
  const warnings = configWarnings()
  return Response.json(
    { ok: problems.length === 0, odds: config.oddsProvider, account: config.accountProvider, auth: config.usingDevAuth ? 'development' : 'bet365', store: storeKind(), ...(problems.length ? { problems } : {}), ...(warnings.length ? { warnings } : {}) },
    { status: problems.length ? 503 : 200 },
  )
}
