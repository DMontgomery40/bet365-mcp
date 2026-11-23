'use client'

import { useState } from 'react'
import type { OddsFormat } from '@/src/canonical/schemas'
import type { SiriResponse } from '@/src/siri/resolve'

const PRESETS = [
  'Hey Siri, show me the odds on Brentford vs Everton',
  'What does $25 on Brentford to win pay?',
  'Show me live scores',
  'NBA odds tonight',
  'Premier League odds',
  'Show me bet boosts',
]

export function SiriHubClient() {
  const [query, setQuery] = useState(PRESETS[0])
  const [format, setFormat] = useState<OddsFormat>('american')
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<SiriResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function testQuery(q = query, fmt = format) {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/siri/odds', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ query: q, format: fmt }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as SiriResponse
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  const cardPng = result ? `${result.cardImageUrl}&theme=${theme}` : null

  return (
    <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', padding: 20 }}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void testQuery()
        }}
        className="filters"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='Try: "Hey Siri, show me the odds on Brentford vs Everton"'
          aria-label="Siri spoken query"
        />
        <select value={format} onChange={(e) => setFormat(e.target.value as OddsFormat)} aria-label="Odds format">
          <option value="american">American (+150)</option>
          <option value="fractional">Fractional (6/4)</option>
          <option value="decimal">Decimal (2.50)</option>
        </select>
        <select value={theme} onChange={(e) => setTheme(e.target.value as 'dark' | 'light')} aria-label="Card theme">
          <option value="dark">Dark PNG</option>
          <option value="light">Light PNG</option>
        </select>
        <button
          type="submit"
          disabled={loading}
          style={{
            background: 'var(--green)',
            color: '#fff',
            border: 0,
            borderRadius: 4,
            padding: '10px 18px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {loading ? 'Querying...' : 'Run Siri query'}
        </button>
      </form>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setQuery(p)
              void testQuery(p, format)
            }}
            style={{
              background: 'var(--code)',
              border: '1px solid var(--line)',
              borderRadius: 999,
              padding: '5px 11px',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            {p}
          </button>
        ))}
      </div>

      {error ? <p style={{ color: 'var(--no)', marginTop: 14 }}>{error}</p> : null}

      {result ? (
        <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: 20 }}>
          <div>
            <h3>Spoken Siri readback</h3>
            <p className="notice" style={{ marginTop: 6, fontWeight: 500 }}>
              “{result.spoken}”
            </p>
            <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <a
                href={result.cardWebUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  background: 'var(--green)',
                  color: '#fff',
                  textDecoration: 'none',
                  padding: '8px 14px',
                  borderRadius: 6,
                  fontWeight: 700,
                  fontSize: 13.5,
                }}
              >
                Open interactive sheet (/siri/card)
              </a>
              <a
                href={cardPng ?? result.cardImageUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  border: '1px solid var(--green)',
                  color: 'var(--green)',
                  textDecoration: 'none',
                  padding: '8px 14px',
                  borderRadius: 6,
                  fontWeight: 700,
                  fontSize: 13.5,
                }}
              >
                Open raw PNG
              </a>
            </div>
            <details className="reference-details" style={{ marginTop: 14 }}>
              <summary>Raw JSON response (POST /api/siri/odds)</summary>
              <pre style={{ overflow: 'auto', maxHeight: 280, fontSize: 12, marginTop: 10 }}>
                {JSON.stringify(result, null, 2)}
              </pre>
            </details>
          </div>
          <div>
            <h3>Quick Look retina card (GET /api/siri/card.png)</h3>
            {cardPng ? (
              <img
                src={cardPng}
                alt={result.title}
                style={{ width: '100%', height: 'auto', borderRadius: 12, border: '1px solid var(--line)', marginTop: 6 }}
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
