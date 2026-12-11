import { IconCopy } from './Icons'
import { useEffect, useMemo, useState } from 'react'
import type { InvoiceSummary } from '../../main/db'
import { filterInvoices, paginate, type StatusFilter } from '../../core/invoice-list'
import { formatEur } from '../../core/money'
import { formatDate } from '../../core/dates'

const FILTERS: [StatusFilter, string][] = [
  ['all', 'Alle'], ['draft', 'Entwurf'], ['final', 'Offen'], ['paid', 'Bezahlt'], ['cancelled', 'Storniert'], ['storno', 'Storno'], ['archived', 'Archiviert']
]
const PAGE_SIZE = 15

/** Ganze Seite mit allen Rechnungen: Suche, Statusfilter, Seiten. */
export function InvoiceTable(props: {
  list: InvoiceSummary[]
  currentId?: number
  statusLabel: (status: string, kind?: string) => string
  onOpen: (id: number) => void
  onNew: () => void
  /** Duplizieren (Klonen) als neuer Entwurf */
  onCopy: (id: number) => void
}) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [query, status])

  const filtered = useMemo(() => filterInvoices(props.list, query, status), [props.list, query, status])
  const { rows, page: p, pages } = paginate(filtered, page, PAGE_SIZE)
  const count = (f: StatusFilter) => filterInvoices(props.list, '', f).length
  const shown = props.list.filter((e) => !e.archived).length
  const openSum = filterInvoices(props.list, '', 'final').reduce((s, e) => s + e.totalCents, 0)

  return (
    <div className="invoices-page">
      <div className="page-head">
        <div>
          <h2>Alle Rechnungen</h2>
          <p className="muted">{shown} {shown === 1 ? 'Rechnung' : 'Rechnungen'}{openSum > 0 && <> · offen: <b>{formatEur(openSum)}</b></>}</p>
        </div>
        <button className="primary" onClick={props.onNew}>Neue Rechnung</button>
      </div>
      <div className="filter-bar">
        <input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Suchen nach Nummer, Name, Datum oder Betrag" aria-label="Rechnungen durchsuchen" />
        <div className="seg" role="group" aria-label="Status">
          {FILTERS.map(([f, label]) => (
            <button key={f} className={status === f ? 'on' : ''} aria-pressed={status === f} onClick={() => setStatus(f)}>
              {label} <span className="cnt">{count(f)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="pager">
        <span className="muted">{filtered.length === 0 ? '0 Treffer' : `${(p - 1) * PAGE_SIZE + 1}–${Math.min(p * PAGE_SIZE, filtered.length)} von ${filtered.length}`}</span>
        <div>
          <button onClick={() => setPage(p - 1)} disabled={p <= 1} aria-label="Vorherige Seite">‹ Zurück</button>
          <span className="pg">Seite {p} von {pages}</span>
          <button onClick={() => setPage(p + 1)} disabled={p >= pages} aria-label="Nächste Seite">Weiter ›</button>
        </div>
      </div>
      <table className="grid inv-table">
        <thead><tr><th>Nummer</th><th>Datum</th><th>Empfänger</th><th>Status</th><th className="num">Betrag</th><th aria-label="Aktionen"></th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className={`clickable${props.currentId === s.id ? ' current' : ''}`} onClick={() => props.onOpen(s.id)}
              tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') props.onOpen(s.id) }}>
              <td><b>{s.number}</b></td>
              <td>{formatDate(s.date)}</td>
              <td>{s.customerName.trim() || <span className="muted">Ohne Empfänger</span>}</td>
              <td><span className={`pill ${s.kind === 'storno' ? 'storno' : s.status}`}>{props.statusLabel(s.status, s.kind)}</span></td>
              <td className="num">{formatEur(s.totalCents)}</td>
              <td className="row-act">
                <button className="link" title="Duplizieren: neuer Entwurf mit gleichem Empfänger und Positionen" aria-label={`${s.number} duplizieren`}
                  onClick={(e) => { e.stopPropagation(); props.onCopy(s.id) }} onKeyDown={(e) => e.stopPropagation()}><IconCopy /></button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={6} className="empty">Keine Rechnung gefunden.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
