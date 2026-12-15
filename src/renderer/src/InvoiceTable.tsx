import { IconCopy, IconPlus } from './Icons'
import { ChevronLeft, ChevronRight, SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatusBadge } from '@/components/ui/badge'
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
        <Button variant="default" onClick={props.onNew}><IconPlus />Neue Rechnung</Button>
      </div>
      <div className="filter-bar">
        <input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Suchen nach Nummer, Name, Datum, Betrag oder #Patienten-Nr." aria-label="Rechnungen durchsuchen" />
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
          <Button size="sm" onClick={() => setPage(p - 1)} disabled={p <= 1} aria-label="Vorherige Seite"><ChevronLeft />Zurück</Button>
          <span className="pg" aria-live="polite">Seite {p} von {pages}</span>
          <Button size="sm" onClick={() => setPage(p + 1)} disabled={p >= pages} aria-label="Nächste Seite">Weiter<ChevronRight /></Button>
        </div>
      </div>
      <table className="data-table inv-table">
        <thead><tr><th>Nummer</th><th>Datum</th><th>Empfänger</th><th>Patient</th><th>Status</th><th className="num">Betrag</th><th aria-label="Aktionen"></th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className={`clickable${props.currentId === s.id ? ' current' : ''}`} onClick={() => props.onOpen(s.id)}
              tabIndex={0} aria-label={`Rechnung ${s.number} öffnen, ${props.statusLabel(s.status, s.kind)}`}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onOpen(s.id) } }}>
              <td><b>{s.number}</b></td>
              <td>{formatDate(s.date)}</td>
              <td>{s.customerName.trim() || <span className="muted">Ohne Empfänger</span>}</td>
              <td>{s.patientNo ? <button className="link inline" title={`Alle Rechnungen von Patient ${s.patientNo}`}
                onClick={(e) => { e.stopPropagation(); setQuery(`#${s.patientNo.replace(/\s+/g, '')}`) }}>{s.patientNo}</button> : <span className="muted">–</span>}</td>
              <td><StatusBadge status={s.status} kind={s.kind} /></td>
              <td className="num">{formatEur(s.totalCents)}</td>
              <td className="row-act">
                <button className="link" title="Duplizieren: neuer Entwurf mit gleichem Empfänger und Positionen" aria-label={`${s.number} duplizieren`}
                  onClick={(e) => { e.stopPropagation(); props.onCopy(s.id) }} onKeyDown={(e) => e.stopPropagation()}><IconCopy /></button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={7} className="empty">
              <SearchX className="mx-auto mb-2 size-7 text-faint" strokeWidth={1.5} aria-hidden />
              <p>Keine Rechnung gefunden.</p>
              {(query || status !== 'all') && <Button size="sm" onClick={() => { setQuery(''); setStatus('all') }}>Filter zurücksetzen</Button>}
            </td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
