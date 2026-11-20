'use client'

import { useMemo, useState } from 'react'
import type { FieldTableRow } from '@/src/canonical/fields'

export function FieldTable({ rows }: { rows: FieldTableRow[] }) {
  const [q, setQ] = useState('')
  const [entity, setEntity] = useState('all')
  const entities = useMemo(() => [...new Set(rows.map((r) => r.entity))], [rows])
  const shown = rows.filter((r) => {
    if (entity !== 'all' && r.entity !== entity) return false
    if (!q) return true
    const hay = [r.path, r.description, r.bet365?.name, r.bet365?.context, ...(r.aliases ?? [])].join(' ').toLowerCase()
    return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))
  })
  return (
    <div>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. balance, withdrawable, odds" aria-label="Search fields" />
        <select value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Entity">
          <option value="all">All entities</option>
          {entities.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </select>
        <span className="small muted">{shown.length} fields</span>
      </div>
      <div className="scroll tall">
        <table>
          <thead>
            <tr>
              <th>Canonical</th>
              <th>Type</th>
              <th>bet365 source field</th>
              <th>Also called</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.path}>
                <td>
                  <code>{r.path}</code>
                  {!r.required && <span className="muted small"> optional</span>}
                </td>
                <td className="small">
                  {r.type}
                  {r.enumValues && <div className="muted">{r.enumValues.join(' | ')}</div>}
                </td>
                <td className="small">
                  {r.bet365 ? (
                    <>
                      <code>{r.bet365.name}</code> <span className={`conf conf-${r.bet365.confidence}`}>{r.bet365.confidence}</span>
                      {r.bet365.context && <div className="muted">{r.bet365.context}</div>}
                      {r.bet365.source && <div><a href={r.bet365.source} target="_blank" rel="noopener noreferrer">Source</a></div>}
                    </>
                  ) : (
                    <span className="muted">–</span>
                  )}
                </td>
                <td className="small">{r.aliases?.join(', ')}</td>
                <td className="small">
                  {r.description}
                  {r.transform && <div className="muted">Transform: {r.transform}</div>}
                  {r.note && <div className="muted">{r.note}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
