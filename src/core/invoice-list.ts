/** Filter und Seitenaufteilung für die Rechnungsübersicht (ohne Electron, testbar). */
export interface ListEntry {
  number: string
  date: string
  status: string
  kind: string
  archived?: boolean
  customerName: string
  patientNo?: string
  totalCents: number
}

export type StatusFilter = 'all' | 'draft' | 'final' | 'paid' | 'cancelled' | 'storno' | 'archived'

/** Archivierte Rechnungen erscheinen nur unter dem Filter „Archiviert“. */
export function matchesStatus(e: ListEntry, f: StatusFilter): boolean {
  if (f === 'archived') return Boolean(e.archived)
  if (e.archived) return false
  if (f === 'all') return true
  if (f === 'storno') return e.kind === 'storno'
  return e.kind !== 'storno' && e.status === f
}

/**
 * Sucht in Nummer, Name, Patienten-Nr., Datum (TT.MM.JJJJ oder JJJJ-MM-TT) und Betrag; alle Wörter müssen passen.
 * „#17“ findet genau Patient 17 (nicht 117 oder 170).
 */
export function filterInvoices<T extends ListEntry>(list: T[], query: string, status: StatusFilter = 'all'): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter((e) => {
    if (!matchesStatus(e, status)) return false
    if (!words.length) return true
    const [y, m, d] = e.date.split('-')
    const hay = [e.number, e.customerName, e.patientNo ?? '', e.date, `${d}.${m}.${y}`, (e.totalCents / 100).toFixed(2).replace('.', ',')].join(' ').toLowerCase()
    const pat = (e.patientNo ?? '').replace(/\s+/g, '').toLowerCase()
    return words.every((w) => (w.startsWith('#') && w.length > 1 ? pat === w.slice(1) : hay.includes(w)))
  })
}

export function paginate<T>(list: T[], page: number, size: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / size))
  const p = Math.min(Math.max(1, page), pages)
  return { rows: list.slice((p - 1) * size, p * size), page: p, pages }
}
