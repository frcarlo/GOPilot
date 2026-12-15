import type { Invoice, InvoiceLine } from './types'
import { gopCents } from './money'
import { addDays } from './dates'
import { normalizeTax, vatCents } from './tax'

export function lineCents(line: InvoiceLine): number {
  if (line.fixedCents != null) return line.fixedCents
  if (line.points == null || line.factor == null) {
    throw new Error(`Position ${line.code} hat weder Festpreis noch Punkte und Faktor`)
  }
  return gopCents(line.points, line.factor)
}

export type PricedLine = InvoiceLine & { cents: number }

/** Druckeinheit: ein eingefügtes Paket oder eine einzelne Position. Wird nie über zwei Seiten verteilt. */
export interface LineBlock {
  pageBreak: boolean
  lines: PricedLine[]
}

export interface LineGroup {
  serviceDate: string
  lines: PricedLine[]
  blocks: LineBlock[]
}

/**
 * Teilt Positionen in Druckeinheiten: aufeinanderfolgende Positionen mit derselben Paket-ID bilden einen Block,
 * alle anderen stehen einzeln. Ein Seitenumbruch an irgendeiner Position gilt für ihren ganzen Block.
 */
export function lineBlocks<T extends InvoiceLine>(lines: T[]): { start: number; lines: T[]; pageBreak: boolean }[] {
  const out: { start: number; lines: T[]; pageBreak: boolean }[] = []
  lines.forEach((l, i) => {
    const last = out.at(-1)
    const prev = lines[i - 1]
    if (last && l.pkg && prev?.pkg === l.pkg && prev.serviceDate === l.serviceDate) {
      last.lines.push(l)
      last.pageBreak ||= !!l.pageBreak
    } else out.push({ start: i, lines: [l], pageBreak: !!l.pageBreak })
  })
  return out
}

export interface InvoiceTotals {
  groups: LineGroup[]
  /** Summe der Positionen (bei Steuer: netto) */
  netCents: number
  /** Umsatzsteuer, 0 wenn steuerfrei */
  vatCents: number
  /** Steuersatz in Prozent, 0 wenn steuerfrei */
  vatRate: number
  /** Rechnungsbetrag (brutto) */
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
    else groups.push({ serviceDate: line.serviceDate, lines: [{ ...line, cents }], blocks: [] })
  }
  for (const g of groups) g.blocks = lineBlocks(g.lines).map(({ lines, pageBreak }) => ({ lines, pageBreak }))
  const tax = normalizeTax(invoice.tax)
  const vat = tax.mode === 'vat' ? vatCents(total, tax.rate) : 0
  return {
    groups,
    netCents: total,
    vatCents: vat,
    vatRate: tax.mode === 'vat' ? tax.rate : 0,
    totalCents: total + vat,
    sessionCount: groups.length,
    lineCount: sorted.length,
    periodFrom: sorted[0].serviceDate,
    periodTo: sorted.at(-1)!.serviceDate,
    dueDate: addDays(invoice.date, invoice.dueDays)
  }
}
