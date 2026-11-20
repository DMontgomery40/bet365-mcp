import { config } from '@/src/config'
import { storeKind } from '@/src/store'
export const dynamic = 'force-dynamic'
export const GET = () => Response.json({ ok: true, odds: config.oddsProvider, account: config.accountProvider, auth: config.usingDevAuth ? 'development' : 'bet365', store: storeKind() })
