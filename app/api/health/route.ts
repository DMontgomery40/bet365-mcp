import { config, configProblems } from '@/src/config'
import { storeKind } from '@/src/store'
export const dynamic = 'force-dynamic'
export const GET = () => {
  const problems = configProblems()
  return Response.json(
    { ok: problems.length === 0, odds: config.oddsProvider, account: config.accountProvider, auth: config.usingDevAuth ? 'development' : 'bet365', store: storeKind(), ...(problems.length ? { problems } : {}) },
    { status: problems.length ? 503 : 200 },
  )
}
