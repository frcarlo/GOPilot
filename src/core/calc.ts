import type { Invoice, InvoiceLine } from './types'
import { gopCents } from './money'
import { addDays } from './dates'

export function lineCents(line: InvoiceLine): number {
  if (line.fixedCents != null) return line.fixedCents
  if (line.points == null || line.factor == null) {
    throw new Error(`Position ${line.code} hat weder Festpreis noch Punkte und Faktor`)
  }
  return gopCents(line.points, line.factor)
}

export interface LineGroup {
  serviceDate: string
  lines: (InvoiceLine & { cents: number })[]
}

export interface InvoiceTotals {
  groups: LineGroup[]
  totalCents: number
  sessionCount: number
  lineCount: number
  periodFrom: string
  periodTo: string
  dueDate: string
}

/** Rundet pro Position und summiert dann, damit Positionen und Summe immer übereinstimmen. */
export function computeTotals(invoice: Invoice): InvoiceTotals {
  if (invoice.lines.length === 0) throw new Error('Rechnung ohne Positionen')
  const sorted = [...invoice.lines].sort((a, b) => a.serviceDate.localeCompare(b.serviceDate))
  const groups: LineGroup[] = []
  let total = 0
  for (const line of sorted) {
    const cents = lineCents(line)
    total += cents
    const last = groups.at(-1)
    if (last && last.serviceDate === line.serviceDate) last.lines.push({ ...line, cents })
    else groups.push({ serviceDate: line.serviceDate, lines: [{ ...line, cents }] })
  }
  return {
    groups,
    totalCents: total,
    sessionCount: groups.length,
    lineCount: sorted.length,
    periodFrom: sorted[0].serviceDate,
    periodTo: sorted.at(-1)!.serviceDate,
    dueDate: addDays(invoice.date, invoice.dueDays)
  }
}
