import type { Metadata } from 'next'
import { headers } from 'next/headers'
import type { OddsFormat } from '@/src/canonical/schemas'
import { resolveSiriQuery, type SiriIntent } from '@/src/siri/resolve'
import { CardClient } from './CardClient'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'bet365 Live Odds · Siri Card',
  description: 'Interactive bet365 odds sheet for Apple Siri Shortcuts.',
}

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

export default async function SiriCardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const h = await headers()
  const host = h.get('x-forwarded-host') || h.get('host')
  const proto = h.get('x-forwarded-proto') || (host?.startsWith('localhost') ? 'http' : 'https')
  const origin = host ? `${proto}://${host}` : undefined

  const initial = await resolveSiriQuery({
    query: one(sp.q) ?? one(sp.query),
    intent: one(sp.intent) as SiriIntent | undefined,
    eventId: one(sp.eventId),
    market: one(sp.market),
    format: one(sp.format) as OddsFormat | undefined,
    tz: one(sp.tz),
    locale: one(sp.locale),
    stake: one(sp.stake) ? Number(one(sp.stake)) : undefined,
    currency: one(sp.currency),
    origin,
  })

  return <CardClient initial={initial} />
}
