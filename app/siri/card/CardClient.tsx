'use client'

import { useState, useMemo } from 'react'
import type { OddsFormat, Price, Selection } from '@/src/canonical/schemas'
import type { SiriResponse } from '@/src/siri/resolve'

function formatPrice(p: Price, fmt: OddsFormat): string {
  if (fmt === 'american') return p.american
  if (fmt === 'fractional') return p.fractional ?? p.decimal.toFixed(2)
  const s = String(p.decimal)
  return /\.\d{2,}$/.test(s) ? s : p.decimal.toFixed(2)
}

function calcReturn(stake: number, p: Price): { ret: number; profit: number } {
  const stakeMinor = BigInt(Math.round(stake * 100))
  let n = BigInt(Math.round(p.decimal * 1e8))
  let d = 100_000_000n
  if (p.exact === 'american') {
    const a = Number(p.american)
    if (Number.isInteger(a) && Math.abs(a) >= 100) {
      n = a > 0 ? BigInt(a + 100) : BigInt(100 - a)
      d = a > 0 ? 100n : BigInt(-a)
    }
  } else if (p.exact === 'fractional' && p.fractional) {
    const m = /^(\d+)\/(\d+)$/.exec(p.fractional)
    if (m && BigInt(m[1]) > 0n && BigInt(m[2]) > 0n) {
      n = BigInt(m[1]) + BigInt(m[2])
      d = BigInt(m[2])
    }
  }
  const retMinor = (stakeMinor * n) / d
  const profitMinor = retMinor > stakeMinor ? retMinor - stakeMinor : 0n
  return { ret: Number(retMinor) / 100, profit: Number(profitMinor) / 100 }
}

function currencySymbol(code: string): string {
  if (code === 'GBP') return '£'
  if (code === 'EUR') return '€'
  if (code === 'CAD') return 'CA$'
  if (code === 'AUD') return 'A$'
  return '$'
}

export function CardClient({ initial, logoDataUri }: { initial: SiriResponse; logoDataUri: string }) {
  const [data, setData] = useState<SiriResponse>(initial)
  const [format, setFormat] = useState<OddsFormat>(initial.format)
  const [queryText, setQueryText] = useState(initial.query || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<{ marketName: string; selection: Selection } | null>(null)
  const [stakeStr, setStakeStr] = useState(initial.stakePreview ? initial.stakePreview.stakeDisplay.replace(/[^0-9.]/g, '') || '25' : '25')
  const [showAllMarkets, setShowAllMarkets] = useState(false)

  const currency = format === 'fractional' ? 'GBP' : (data.stakePreview?.currency ?? 'USD')
  const sym = currencySymbol(currency)

  const stakeNum = useMemo(() => {
    const n = Number(stakeStr)
    return Number.isFinite(n) && n > 0 && n <= 100000 ? n : 0
  }, [stakeStr])

  const liveCalc = useMemo(() => {
    if (!selected || !stakeNum) return null
    return calcReturn(stakeNum, selected.selection.price)
  }, [selected, stakeNum])

  async function runQuery(payload: Record<string, unknown>) {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/siri/odds', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ format, tz: data.timeZone, ...payload }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const next = (await res.json()) as SiriResponse
      setData(next)
      setSelected(null)
      setShowAllMarkets(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load odds')
    } finally {
      setLoading(false)
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!queryText.trim()) return
    void runQuery({ query: queryText.trim() })
  }

  const visibleMarkets = showAllMarkets ? data.markets : data.markets.slice(0, 4)
  const isLive = data.event?.status === 'in_play'

  return (
    <div className="siri-shell">
      <style>{`
        html, body {
          background: #0b110e !important;
          color: #eef3f0;
        }
        .siri-shell {
          min-height: 100dvh;
          background: #0b110e;
          color: #eef3f0;
          font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', system-ui, sans-serif;
          padding: max(12px, env(safe-area-inset-top)) 14px max(26px, env(safe-area-inset-bottom));
        }
        .siri-card {
          max-width: 520px;
          margin: 0 auto;
          background: #121a16;
          border: 1px solid #24332b;
          border-radius: 20px;
          overflow: hidden;
          box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
        }
        .siri-head {
          background: linear-gradient(180deg, #126e51 0%, #0d563f 100%);
          padding: 16px 18px 15px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .siri-logo-wrap {
          background: #fff;
          border-radius: 8px;
          padding: 6px 10px;
          display: inline-flex;
          align-items: center;
        }
        .siri-logo-wrap img {
          height: 20px;
          width: auto;
          display: block;
        }
        .siri-fmt {
          display: inline-flex;
          background: rgba(0, 0, 0, 0.28);
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-radius: 999px;
          padding: 2px;
          gap: 2px;
        }
        .siri-fmt button {
          border: 0;
          background: transparent;
          color: rgba(255, 255, 255, 0.82);
          font: 700 11px/1 -apple-system, BlinkMacSystemFont, sans-serif;
          padding: 6px 10px;
          border-radius: 999px;
          cursor: pointer;
          letter-spacing: 0.03em;
        }
        .siri-fmt button.active {
          background: #48dbac;
          color: #082018;
        }
        .siri-body {
          padding: 16px 18px 18px;
        }
        .siri-search {
          display: flex;
          gap: 8px;
          margin-bottom: 16px;
        }
        .siri-search input {
          flex: 1;
          min-width: 0;
          background: #0d1410;
          border: 1px solid #2a3b32;
          border-radius: 12px;
          color: #eef3f0;
          padding: 10px 13px;
          font-size: 15px;
        }
        .siri-search input::placeholder {
          color: #778e81;
        }
        .siri-search button {
          background: #147a5a;
          color: #fff;
          border: 0;
          border-radius: 12px;
          padding: 0 15px;
          font-weight: 700;
          font-size: 14px;
          cursor: pointer;
          white-space: nowrap;
        }
        .siri-search button:disabled {
          opacity: 0.6;
        }
        .siri-title-row {
          margin-bottom: 14px;
        }
        .siri-title-row h1 {
          margin: 0;
          font-size: 22px;
          line-height: 1.2;
          letter-spacing: -0.02em;
          color: #fff;
        }
        .siri-sub {
          margin-top: 6px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px;
          font-size: 13.5px;
          color: #9ab0a3;
        }
        .siri-live-pill {
          background: #dc2626;
          color: #fff;
          font-size: 11px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 999px;
          letter-spacing: 0.05em;
        }
        .siri-wx-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 2px 8px;
          border-radius: 999px;
          background: #18231d;
          border: 1px solid #2a3c32;
          color: #e6f0ea;
          font-size: 11.5px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .siri-wx-pill.indoor {
          color: #9ab0a3;
        }
        .siri-wx-pill .wet {
          color: #60a5fa;
        }
        .siri-market {
          margin-top: 15px;
        }
        .siri-market-name {
          font-size: 11.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #8fa699;
          margin-bottom: 8px;
        }
        .siri-pills {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }
        .siri-pills-3 {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        .siri-pills-3 .siri-pill {
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          gap: 4px;
          padding: 11px 8px;
        }
        .siri-pills-3 .siri-pill-name {
          font-size: 13px;
          max-width: 100%;
          white-space: nowrap;
        }
        .siri-pill {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          background: #18231d;
          border: 1.5px solid #293a31;
          border-radius: 12px;
          padding: 12px 13px;
          color: #eef3f0;
          cursor: pointer;
          text-align: left;
          transition: border-color 0.14s, background 0.14s, transform 0.08s;
        }
        .siri-pill:active {
          transform: scale(0.985);
        }
        .siri-pill.selected {
          border-color: #48dbac;
          background: #153126;
        }
        .siri-pill:disabled {
          opacity: 0.5;
          cursor: default;
        }
        .siri-pill-name {
          font-size: 14px;
          font-weight: 600;
          color: #eef3f0;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .siri-pill-odds {
          font-size: 15.5px;
          font-weight: 800;
          color: #48dbac;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .siri-slate {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .siri-game-btn {
          width: 100%;
          text-align: left;
          background: #18231d;
          border: 1px solid #293a31;
          border-radius: 14px;
          padding: 12px 14px;
          color: #eef3f0;
          cursor: pointer;
        }
        .siri-game-btn:hover {
          border-color: #48dbac;
        }
        .siri-game-top {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 10px;
        }
        .siri-game-name {
          font-size: 15.5px;
          font-weight: 700;
          color: #fff;
        }
        .siri-game-meta {
          font-size: 12px;
          color: #9ab0a3;
          white-space: nowrap;
        }
        .siri-game-lines {
          display: flex;
          gap: 6px;
          margin-top: 9px;
          flex-wrap: wrap;
        }
        .siri-mini-pill {
          flex: 1;
          min-width: 82px;
          display: flex;
          justify-content: space-between;
          gap: 6px;
          background: #111915;
          border: 1px solid #24332b;
          border-radius: 8px;
          padding: 6px 9px;
          font-size: 12.5px;
        }
        .siri-mini-pill strong {
          color: #48dbac;
          font-variant-numeric: tabular-nums;
        }
        .siri-calc {
          margin-top: 16px;
          background: #132820;
          border: 1.5px solid #48dbac;
          border-radius: 14px;
          padding: 14px;
        }
        .siri-calc-tag {
          font-size: 11px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.08em;
          color: #48dbac;
        }
        .siri-calc-pick {
          margin-top: 4px;
          font-size: 15px;
          font-weight: 700;
          color: #fff;
        }
        .siri-calc-row {
          margin-top: 10px;
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .siri-stake-input {
          width: 74px;
          background: #0b1410;
          border: 1px solid #305546;
          border-radius: 9px;
          color: #fff;
          padding: 7px 9px;
          font-size: 15px;
          font-weight: 700;
        }
        .siri-chip {
          background: #1a372c;
          border: 1px solid #2d5948;
          border-radius: 999px;
          color: #d9f5ea;
          padding: 6px 8px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .siri-return-bar {
          margin-top: 12px;
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          padding-top: 10px;
          border-top: 1px solid rgba(72, 219, 172, 0.25);
        }
        .siri-return-bar strong {
          font-size: 22px;
          color: #48dbac;
          font-variant-numeric: tabular-nums;
        }
        .siri-cta {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          margin-top: 14px;
          background: #48dbac;
          color: #072017;
          font-weight: 800;
          font-size: 14.5px;
          text-decoration: none;
          border-radius: 12px;
          padding: 12px 16px;
        }
        .siri-muted-box {
          background: #18231d;
          border: 1px solid #293a31;
          border-radius: 12px;
          padding: 14px;
          font-size: 14.5px;
          color: #cfe0d6;
          line-height: 1.45;
        }
        .siri-other {
          margin-top: 14px;
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .siri-other button {
          background: #17221c;
          border: 1px solid #283930;
          color: #c2d6cb;
          border-radius: 999px;
          padding: 6px 11px;
          font-size: 12.5px;
          cursor: pointer;
        }
        .siri-foot {
          margin-top: 16px;
          padding-top: 12px;
          border-top: 1px solid #223029;
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 12px;
          color: #82988c;
        }
        .siri-foot a {
          color: #48dbac;
          text-decoration: none;
          font-weight: 600;
        }
        .siri-more-btn {
          margin-top: 12px;
          width: 100%;
          background: transparent;
          border: 1px solid #2c3e34;
          color: #a9c2b5;
          border-radius: 10px;
          padding: 9px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
      `}</style>

      <div className="siri-card">
        <div className="siri-head">
          <span className="siri-logo-wrap">
            <img src={logoDataUri} alt="bet365" />
          </span>
          <div className="siri-fmt" role="group" aria-label="Odds format">
            {([
              ['american', 'US'],
              ['fractional', 'UK'],
              ['decimal', 'DEC'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={format === key ? 'active' : ''}
                onClick={() => setFormat(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="siri-body">
          <form className="siri-search" onSubmit={handleSearch}>
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Ask match, team, player, or 'live'..."
              aria-label="Search bet365 odds"
            />
            <button type="submit" disabled={loading}>
              {loading ? '...' : 'Odds'}
            </button>
          </form>

          {error ? <div className="siri-muted-box" style={{ marginBottom: 12 }}>{error}</div> : null}

          <div className="siri-title-row">
            <h1>{data.title}</h1>
            <div className="siri-sub">
              {isLive ? <span className="siri-live-pill">LIVE</span> : null}
              <span>{data.subtitle}</span>
              {data.event?.weather ? (
                data.event.weather.indoor ? (
                  <span
                    className="siri-wx-pill indoor"
                    title={`${data.event.weather.venue}${data.event.weather.city ? `, ${data.event.weather.city}` : ''} · ${data.event.weather.summary}`}
                  >
                    Dome
                  </span>
                ) : (
                  <span
                    className="siri-wx-pill"
                    title={[
                      [data.event.weather.venue, data.event.weather.city].filter(Boolean).join(', '),
                      data.event.weather.summary,
                      data.event.weather.windMph != null ? `Wind ${data.event.weather.windMph} mph` : '',
                    ].filter(Boolean).join(' · ')}
                  >
                    <span>
                      {data.event.weather.country === 'INTL'
                        ? `${data.event.weather.tempC ?? 0}°C`
                        : `${data.event.weather.tempF ?? 0}°F`}
                    </span>
                    {data.event.weather.precipChance != null ? (
                      <span className={data.event.weather.precipChance >= 40 ? 'wet' : undefined}>
                        · {data.event.weather.precipChance}% precip
                      </span>
                    ) : null}
                  </span>
                )
              ) : null}
            </div>
          </div>

          {data.kind !== 'events' && visibleMarkets.length > 0 ? (
            <>
              {visibleMarkets.map((m) => (
                <div key={m.id} className="siri-market">
                  <div className="siri-market-name">
                    {m.name}
                    {m.status !== 'open' ? ' · Suspended' : ''}
                  </div>
                  <div className={`siri-pills${m.selections.length === 3 ? ' siri-pills-3' : ''}`}>
                    {m.selections.slice(0, 6).map((s) => {
                      const isSel = selected?.selection.id === s.id
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`siri-pill${isSel ? ' selected' : ''}`}
                          disabled={s.status !== 'open'}
                          onClick={() => setSelected(isSel ? null : { marketName: m.name, selection: s })}
                        >
                          <span className="siri-pill-name">{s.name}</span>
                          <span className="siri-pill-odds">{formatPrice(s.price, format)}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
              {data.markets.length > 4 ? (
                <button type="button" className="siri-more-btn" onClick={() => setShowAllMarkets((v) => !v)}>
                  {showAllMarkets ? 'Show fewer markets' : `Show all ${data.markets.length} markets`}
                </button>
              ) : null}
            </>
          ) : null}

          {data.kind === 'events' && data.events.length > 0 ? (
            <div className="siri-slate">
              {data.events.map((ev) => {
                const ml = ev.headlineMarkets?.[0]
                return (
                  <button
                    key={ev.eventId}
                    type="button"
                    className="siri-game-btn"
                    onClick={() => {
                      setQueryText(ev.name)
                      void runQuery({ eventId: ev.eventId })
                    }}
                  >
                    <div className="siri-game-top">
                      <span className="siri-game-name">{ev.name}</span>
                      <span className="siri-game-meta">
                        {ev.status === 'in_play'
                          ? `LIVE${ev.score ? ` ${ev.score.away}-${ev.score.home}` : ''}`
                          : ev.localStartTime}
                      </span>
                    </div>
                    {ml ? (
                      <div className="siri-game-lines">
                        {ml.selections.slice(0, 3).map((s) => (
                          <span key={s.id} className="siri-mini-pill">
                            <span>{s.name}</span>
                            <strong>{formatPrice(s.price, format)}</strong>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null}

          {data.kind === 'empty' || (data.kind !== 'events' && data.markets.length === 0) ? (
            <div className="siri-muted-box">{data.spoken}</div>
          ) : null}

          {/* Interactive Tap-to-Price Return Preview (client-side calculator) */}
          {selected ? (
            <div className="siri-calc">
              <div className="siri-calc-tag">Quote Preview · Nothing Placed</div>
              <div className="siri-calc-pick">
                {selected.selection.name} ({formatPrice(selected.selection.price, format)}) · {selected.marketName}
              </div>
              <div className="siri-calc-row">
                <span style={{ color: '#9ab0a3', fontWeight: 700 }}>{sym}</span>
                <input
                  className="siri-stake-input"
                  type="number"
                  min="1"
                  step="any"
                  value={stakeStr}
                  onChange={(e) => setStakeStr(e.target.value)}
                  aria-label="Stake amount"
                />
                {['10', '25', '50', '100'].map((amt) => (
                  <button key={amt} type="button" className="siri-chip" onClick={() => setStakeStr(amt)}>
                    {sym}
                    {amt}
                  </button>
                ))}
              </div>
              {liveCalc ? (
                <div className="siri-return-bar">
                  <span style={{ fontSize: 13.5, color: '#a8c2b4' }}>
                    Potential return (+{sym}
                    {liveCalc.profit.toFixed(2)} profit)
                  </span>
                  <strong>
                    {sym}
                    {liveCalc.ret.toFixed(2)}
                  </strong>
                </div>
              ) : null}
            </div>
          ) : data.stakePreview ? (
            <div className="siri-calc">
              <div className="siri-calc-tag">Quote Preview · Nothing Placed</div>
              <div className="siri-calc-pick">
                {data.stakePreview.stakeDisplay} on {data.stakePreview.selectionName} ({data.stakePreview.priceDisplay})
              </div>
              <div className="siri-return-bar">
                <span style={{ fontSize: 13.5, color: '#a8c2b4' }}>Potential return (+{data.stakePreview.profitDisplay} profit)</span>
                <strong>{data.stakePreview.returnDisplay}</strong>
              </div>
            </div>
          ) : null}

          {data.pricesWithheld ? (
            <div className="siri-muted-box" style={{ marginTop: 12 }}>
              {data.pricesWithheld.message}
            </div>
          ) : null}

          {data.otherMatches.length > 0 ? (
            <div className="siri-other" aria-label="Other matching games">
              {data.otherMatches.map((m) => (
                <button
                  key={m.eventId}
                  type="button"
                  onClick={() => {
                    setQueryText(m.name)
                    void runQuery({ eventId: m.eventId })
                  }}
                >
                  {m.name}
                </button>
              ))}
            </div>
          ) : null}

          {data.didYouMean.length > 0 ? (
            <div className="siri-other" aria-label="Suggestions">
              {data.didYouMean.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setQueryText(name)
                    void runQuery({ query: name })
                  }}
                >
                  Try: {name}
                </button>
              ))}
            </div>
          ) : null}

          <a className="siri-cta" href={data.bet365Url} target="_blank" rel="noreferrer">
            Open bet365 · Read-only preview
          </a>

          <div className="siri-foot">
            <span>
              Prices: {data.priceRegion} · Tap any odds pill to preview return
            </span>
            <a href={data.cardImageUrl} target="_blank" rel="noreferrer">
              PNG Card
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
