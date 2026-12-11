import Handlebars from 'handlebars'
import QRCode from 'qrcode'
import type { Invoice } from './types'
import type { LoadedLayout } from './layout'
import { computeTotals } from './calc'
import { formatEur, formatFactor } from './money'
import { formatDate } from './dates'
import { epcPayload } from './epc'
import { accentPalette } from './color'

const hb = Handlebars.create()
hb.registerHelper('eur', (c: number) => formatEur(c))
hb.registerHelper('date', (d: string) => formatDate(d))
hb.registerHelper('factor', (f: string | null) => (f ? formatFactor(f) : ''))
hb.registerHelper('show', function (this: unknown, block: { visible?: boolean } | undefined, options: Handlebars.HelperOptions) {
  return block?.visible === false ? options.inverse(this) : options.fn(this)
})

/** CSS-String sicher quoten; Zeilen werden mit \A getrennt. */
export function cssString(lines: string[]): string {
  return lines.map((l) => `'${l.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]/g, ' ').replace(/</g, '\\3C ')}'`).join(" '\\A ' ")
}

/** Seitenfuß als @page-Randboxen: wiederholt sich auf jeder Seite, mit Seitenzahl. */
export function pageFooterCss(i: Invoice['issuer']): string {
  const left = cssString([i.practice, i.name, `${i.street}, ${i.city}`])
  const contact = [i.phone && `Tel. ${i.phone}`, i.fax && `Fax ${i.fax}`].filter(Boolean).join(' · ')
  const center = cssString([contact, i.bankName, `IBAN ${i.iban}`])
  const right = cssString([`Steuernr. ${i.taxNo}`, `BSNR ${i.bsnr} · LANR ${i.lanr}`, 'Seite '])
  const box = "white-space: pre; font: 7.5pt/1.45 'Source Sans 3', sans-serif; color: var(--muted); vertical-align: top; padding-top: 3mm; border-top: .5pt solid var(--line); margin-bottom: 10mm;"
  return `@page {\n  @bottom-left { content: ${left}; ${box} }\n  @bottom-center { content: ${center}; ${box} }\n  @bottom-right { content: ${right} counter(page) ' von ' counter(pages); text-align: right; ${box} }\n}`
}

/** Ersetzt {{platzhalter}} in Textbausteinen (ohne HTML). */
export function fillText(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m)
}

export async function renderInvoiceHtml(invoice: Invoice, layout: LoadedLayout, opts: { accent?: string } = {}): Promise<string> {
  const totals = computeTotals(invoice)
  const { issuer, customer } = invoice
  const sal = customer.salutation.trim()
  const briefanrede = sal === 'Herr' ? `Sehr geehrter Herr ${customer.lastName}`
    : sal === 'Frau' ? `Sehr geehrte Frau ${customer.lastName}`
    : `Guten Tag ${[customer.firstName, customer.lastName].filter(Boolean).join(' ')}`
  const vars: Record<string, string> = {
    briefanrede,
    anrede: customer.salutation,
    vorname: customer.firstName,
    name: customer.lastName,
    nummer: invoice.number,
    betrag: formatEur(totals.totalCents),
    faellig: formatDate(totals.dueDate),
    zahlungsziel: String(invoice.dueDays),
    leistungen: totals.lineCount === 1 ? 'die folgende Leistung' : 'die folgenden Leistungen'
  }
  const texts = Object.fromEntries(
    Object.entries(layout.config.texts ?? {}).map(([k, v]) => [k, fillText(v, vars)])
  )
  const remittance = `Rechnung ${invoice.number}`
  const isStorno = invoice.kind === 'storno' || totals.totalCents <= 0
  const qrSvg = isStorno ? '' : await QRCode.toString(
    epcPayload({ bic: issuer.bic, name: issuer.accountHolder, iban: issuer.iban, amountCents: totals.totalCents, remittance }),
    { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#1d2b2c', light: '#ffffff00' } }
  )
  const template = hb.compile(layout.template, { strict: false })
  return template({
    css: opts.accent ? `${layout.css}\n:root{--accent:${accentPalette(opts.accent).pdf.accent};--tint:${accentPalette(opts.accent).pdf.tint};}` : layout.css,
    pageCss: pageFooterCss(issuer),
    blocks: layout.config.blocks,
    invoice,
    issuer,
    customer,
    totals,
    texts,
    remittance,
    qrSvg,
    isStorno
  })
}
