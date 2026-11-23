// Retina bet365 visual odds card PNG for Siri Shortcuts Quick Look / Show Result / Spotlight.
// Uses Next.js 16 built-in `ImageResponse` (`next/og`, Satori + Resvg) with the embedded
// `public/bet365-logo.png` and flexbox layout matching our MCP Apps dark/light card styling.
import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { showPrice } from '@/src/canonical/price'
import type { Market, OddsFormat } from '@/src/canonical/schemas'
import { resolveSiriQuery, type SiriIntent } from '@/src/siri/resolve'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

let logoDataPromise: Promise<string> | null = null
function getLogoData(): Promise<string> {
  if (!logoDataPromise) {
    logoDataPromise = readFile(path.join(process.cwd(), 'public/bet365-logo.png')).then((buf) => `data:image/png;base64,${buf.toString('base64')}`)
  }
  return logoDataPromise
}

function colorsFor(theme: string) {
  if (theme === 'light') {
    return {
      bg: '#f4f7f5',
      card: '#ffffff',
      border: '#d6e2db',
      ink: '#17211c',
      muted: '#506459',
      pill: '#f7faf8',
      pillBorder: '#cfdcd4',
      odds: '#0d6d4d',
      accentBg: '#e8f5ef',
      liveBg: '#dc2626',
    }
  }
  return {
    bg: '#0c120f',
    card: '#121a16',
    border: '#25332b',
    ink: '#eef3f0',
    muted: '#9ab0a3',
    pill: '#18231d',
    pillBorder: '#2a3a31',
    odds: '#48dbac',
    accentBg: '#142921',
    liveBg: '#dc2626',
  }
}

function marketHeight(m: Market): number {
  const count = Math.min(m.selections.length, 6)
  const rows = count > 3 ? 2 : 1
  return 38 + rows * 68
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const p = url.searchParams
  const theme = p.get('theme') === 'light' ? 'light' : 'dark'
  const c = colorsFor(theme)
  const logo = await getLogoData()

  const data = await resolveSiriQuery({
    query: p.get('q') ?? p.get('query') ?? undefined,
    intent: (p.get('intent') as SiriIntent | null) ?? undefined,
    eventId: p.get('eventId') ?? undefined,
    market: p.get('market') ?? undefined,
    format: (p.get('format') as OddsFormat | null) ?? undefined,
    tz: p.get('tz') ?? undefined,
    locale: p.get('locale') ?? undefined,
    stake: p.get('stake') ? Number(p.get('stake')) : undefined,
    currency: p.get('currency') ?? undefined,
  })

  const shownMarkets = data.markets.slice(0, 4)
  const shownEvents = data.events.slice(0, 5)
  const width = 860

  let contentHeight = 268
  if (data.kind === 'events') {
    contentHeight += shownEvents.length * 144
  } else if (shownMarkets.length) {
    contentHeight += shownMarkets.reduce((acc, m) => acc + marketHeight(m) + 20, 0)
  } else {
    contentHeight += 132
  }
  if (data.stakePreview) contentHeight += 126
  if (data.pricesWithheld) contentHeight += 86
  const height = Math.max(410, Math.min(1440, contentHeight))

  const isLive = data.event?.status === 'in_play'
  const titleSize = data.title.length > 28 ? 23 : data.title.length > 21 ? 26 : 30

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: c.bg,
          color: c.ink,
          padding: 28,
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            backgroundColor: c.card,
            borderRadius: 24,
            border: `2px solid ${c.border}`,
            padding: 28,
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {/* Header */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 20,
                borderBottom: `1px solid ${c.border}`,
                marginBottom: 22,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 16, flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#ffffff',
                    borderRadius: 10,
                    padding: '10px 14px',
                    flexShrink: 0,
                  }}
                >
                  <img src={logo} width={118} height={26} alt="bet365" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: titleSize, fontWeight: 700, color: c.ink, display: 'flex' }}>{data.title}</div>
                  <div style={{ fontSize: 17, color: c.muted, marginTop: 4, display: 'flex', alignItems: 'center', gap: 10 }}>
                    {isLive ? (
                      <span
                        style={{
                          backgroundColor: c.liveBg,
                          color: '#ffffff',
                          fontSize: 14,
                          fontWeight: 700,
                          padding: '3px 10px',
                          borderRadius: 999,
                        }}
                      >
                        LIVE
                      </span>
                    ) : null}
                    <span>{data.subtitle}</span>
                  </div>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexShrink: 0,
                  marginLeft: 14,
                  fontSize: 13,
                  fontWeight: 700,
                  color: c.odds,
                  backgroundColor: c.accentBg,
                  border: `1px solid ${c.pillBorder}`,
                  borderRadius: 999,
                  padding: '6px 14px',
                  textTransform: 'uppercase',
                }}
              >
                {data.format}
              </div>
            </div>

            {/* Single-event / Props / Futures / Boosts Markets */}
            {data.kind !== 'events' && shownMarkets.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {shownMarkets.map((m) => (
                  <div key={m.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        letterSpacing: 1.2,
                        textTransform: 'uppercase',
                        color: c.muted,
                        display: 'flex',
                      }}
                    >
                      {`${m.name}${m.status !== 'open' ? ' · SUSPENDED' : ''}`}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                      {m.selections.slice(0, 6).map((s) => (
                        <div
                          key={s.id}
                          style={{
                            display: 'flex',
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            backgroundColor: c.pill,
                            border: `1.5px solid ${c.pillBorder}`,
                            borderRadius: 12,
                            padding: '14px 18px',
                            minWidth: m.selections.length <= 2 ? 360 : 236,
                            flexGrow: 1,
                          }}
                        >
                          <span style={{ fontSize: 19, fontWeight: 600, color: c.ink }}>{s.name}</span>
                          <span style={{ fontSize: 21, fontWeight: 700, color: c.odds, marginLeft: 12 }}>{showPrice(s.price, data.format)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Multi-game Slate */}
            {data.kind === 'events' && shownEvents.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {shownEvents.map((ev) => {
                  const ml = ev.headlineMarkets?.[0]
                  return (
                    <div
                      key={ev.eventId}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        backgroundColor: c.pill,
                        border: `1.5px solid ${c.pillBorder}`,
                        borderRadius: 14,
                        padding: '14px 18px',
                        gap: 10,
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ fontSize: 21, fontWeight: 700, color: c.ink, display: 'flex' }}>{ev.name}</div>
                        <div style={{ fontSize: 15, color: ev.status === 'in_play' ? '#f87171' : c.muted, fontWeight: 600, display: 'flex' }}>
                          {ev.status === 'in_play'
                            ? `LIVE${ev.score ? ` ${ev.score.away}-${ev.score.home}` : ''}${ev.clock ? ` · ${ev.clock}` : ''}`
                            : `${ev.league} · ${ev.localStartTime}`}
                        </div>
                      </div>
                      {ml ? (
                        <div style={{ display: 'flex', flexDirection: 'row', gap: 10 }}>
                          {ml.selections.slice(0, 3).map((s) => (
                            <div
                              key={s.id}
                              style={{
                                display: 'flex',
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                backgroundColor: c.card,
                                border: `1px solid ${c.border}`,
                                borderRadius: 10,
                                padding: '8px 14px',
                                flex: 1,
                              }}
                            >
                              <span style={{ fontSize: 16, color: c.ink }}>{s.name}</span>
                              <span style={{ fontSize: 18, fontWeight: 700, color: c.odds }}>{showPrice(s.price, data.format)}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ) : null}

            {/* Empty / Notice */}
            {data.kind === 'empty' || (data.kind !== 'events' && shownMarkets.length === 0) ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: c.pill,
                  border: `1.5px solid ${c.pillBorder}`,
                  borderRadius: 14,
                  padding: 20,
                  fontSize: 20,
                  color: c.ink,
                }}
              >
                {data.spoken}
              </div>
            ) : null}

            {/* Optional Read-only Stake Return Preview */}
            {data.stakePreview ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 20,
                  backgroundColor: c.accentBg,
                  border: `1.5px solid ${c.odds}`,
                  borderRadius: 14,
                  padding: '16px 20px',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: c.odds, textTransform: 'uppercase', display: 'flex' }}>
                    Quote Preview · Nothing Placed
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: c.ink, marginTop: 4, display: 'flex' }}>
                    {data.stakePreview.stakeDisplay} on {data.stakePreview.selectionName} ({data.stakePreview.priceDisplay})
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                  <div style={{ fontSize: 14, color: c.muted, display: 'flex' }}>Potential Return</div>
                  <div style={{ fontSize: 26, fontWeight: 700, color: c.odds, display: 'flex' }}>{data.stakePreview.returnDisplay}</div>
                </div>
              </div>
            ) : null}

            {data.pricesWithheld ? (
              <div
                style={{
                  display: 'flex',
                  marginTop: 18,
                  backgroundColor: c.pill,
                  border: `1px solid ${c.pillBorder}`,
                  borderRadius: 12,
                  padding: '12px 16px',
                  fontSize: 16,
                  color: c.muted,
                }}
              >
                {data.pricesWithheld.message}
              </div>
            ) : null}
          </div>

          {/* Footer */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 22,
              paddingTop: 16,
              borderTop: `1px solid ${c.border}`,
              fontSize: 15,
              color: c.muted,
            }}
          >
            <span>Prices: {data.priceRegion} · Odds can change · Preview only</span>
            <span>Siri Shortcuts · iOS 27</span>
          </div>
        </div>
      </div>
    ),
    {
      width,
      height,
      headers: {
        'cache-control': 'no-store',
      },
    },
  )
}
