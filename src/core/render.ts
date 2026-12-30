import Handlebars from 'handlebars'
import QRCode from 'qrcode'
import type { Invoice } from './types'
import type { LoadedLayout } from './layout'
import { computeTotals } from './calc'
import { formatEur, formatFactor } from './money'
import { formatDate } from './dates'
import { epcPayload } from './epc'
import { accentPalette } from './color'
import { DEFAULT_DESIGN, FONTS, mergeDesign, weightCss, type Design } from './design'

const hb = Handlebars.create()
hb.registerHelper('eur', (c: number) => formatEur(c))
hb.registerHelper('date', (d: string) => formatDate(d))
hb.registerHelper('factor', (f: string | null) => (f ? formatFactor(f) : ''))
hb.registerHelper('eq', (a: unknown, b: unknown) => a === b)
hb.registerHelper('show', function (this: unknown, block: { visible?: boolean } | undefined, options: Handlebars.HelperOptions) {
  return block?.visible === false ? options.inverse(this) : options.fn(this)
})

/** CSS-String sicher quoten; Zeilen werden mit \A getrennt. */
export function cssString(lines: string[]): string {
  return lines.map((l) => `'${l.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]/g, ' ').replace(/</g, '\\3C ')}'`).join(" '\\A ' ")
}

/** Seitenfuß als @page-Randboxen: wiederholt sich auf jeder Seite, mit Seitenzahl. */
export function pageFooterCss(i: Invoice['issuer'], footer: Design['footer'] = DEFAULT_DESIGN.footer, family = 'Source Sans 3', size = DEFAULT_DESIGN.footerSize): string {
  const contact = [i.phone && `Tel. ${i.phone}`, i.fax && `Fax ${i.fax}`].filter(Boolean).join(' · ')
  const parts: string[][] = []
  if (footer.practice) parts.push([i.practice, i.name, `${i.street}, ${i.city}`])
  if (footer.contact || footer.bank) parts.push([...(footer.contact && contact ? [contact] : []), ...(footer.bank && i.iban.trim() ? [i.bankName, `IBAN ${i.iban}`].filter(Boolean) : [])])
  if (footer.tax) parts.push([`Steuernr. ${i.taxNo}`, `BSNR ${i.bsnr} · LANR ${i.lanr}`])
  const page = footer.pageNumbers ? " 'Seite ' counter(page) ' von ' counter(pages)" : ''
  if (!parts.length && !page) return ''
  const box = `white-space: pre; font: ${size}pt/1.45 '${family}', sans-serif; color: var(--muted); vertical-align: top; padding-top: 3mm; border-top: .5pt solid var(--line); margin-bottom: 10mm;`
  const [l, c, r] = [parts[0], parts[1], parts[2]]
  const rules: string[] = []
  if (l) rules.push(`  @bottom-left { content: ${cssString(l)}; ${box} }`)
  if (c) rules.push(`  @bottom-center { content: ${cssString(c)}; ${box} }`)
  if (r || page) rules.push(`  @bottom-right { content: ${r ? cssString([...r, '']) : "''"}${page}; text-align: right; ${box} }`)
  return `@page {\n${rules.join('\n')}\n}`
}

/** Ersetzt {{platzhalter}} in Textbausteinen (ohne HTML). */
export function fillText(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m)
}

export async function renderInvoiceHtml(invoice: Invoice, layout: LoadedLayout, opts: { accent?: string; design?: Design } = {}): Promise<string> {
  const design = mergeDesign(opts.design)
  const totals = computeTotals(invoice)
  const { issuer, customer } = invoice
  const sal = (customer.salutation ?? '').trim()
  const title = (customer.title ?? '').trim()
  const titledLast = [title, customer.lastName].filter(Boolean).join(' ')
  const briefanrede = sal === 'Herr' ? `Sehr geehrter Herr ${titledLast}`
    : sal === 'Frau' ? `Sehr geehrte Frau ${titledLast}`
    : `Guten Tag ${[title, customer.firstName, customer.lastName].filter(Boolean).join(' ')}`
  // Im Anschriftfeld steht nach DIN 5008 „Herrn“ (Akkusativ), in der Briefanrede „Herr“.
  const addressSalutation = sal === 'Herr' ? 'Herrn' : sal
  const vars: Record<string, string> = {
    briefanrede,
    anrede: sal,
    anrede_anschrift: addressSalutation,
    titel: title,
    vorname: customer.firstName,
    name: customer.lastName,
    nummer: invoice.number,
    betrag: formatEur(totals.totalCents),
    faellig: formatDate(totals.dueDate),
    zahlungsziel: String(invoice.dueDays),
    leistungen: totals.lineCount === 1 ? 'die Leistung' : 'die Leistungen'
  }
  const texts = Object.fromEntries(
    Object.entries({ ...(layout.config.texts ?? {}), ...design.texts }).map(([k, v]) => [k, fillText(v, vars)])
  )
  const remittance = `Rechnung ${invoice.number}`
  const isStorno = invoice.kind === 'storno' || totals.totalCents <= 0
  const qrSvg = isStorno || !design.girocode || !issuer.iban.trim() ? '' : await QRCode.toString(
    epcPayload({ bic: issuer.bic, name: issuer.accountHolder, iban: issuer.iban, amountCents: totals.totalCents, remittance }),
    { type: 'svg', errorCorrectionLevel: 'M', margin: 0, color: { dark: '#1d2b2c', light: '#ffffff00' } }
  )
  const template = hb.compile(layout.template, { strict: false })
  const family = FONTS[design.font].family
  const pal = opts.accent ? accentPalette(opts.accent).pdf : null
  const vars2 = `--font:'${family}';--base-size:${design.fontSize}pt;--addr-x:${design.addressOffset.x}mm;--title-size:${design.titleSize}pt;--practice-size:${design.practiceSize}pt;--practice-weight:${weightCss(design.practiceWeight)};--name-weight:${weightCss(design.nameWeight)};--role-weight:${weightCss(design.roleWeight)};--sender-size:${design.senderSize}pt;--footer-size:${design.footerSize}pt;--addr-y:${design.addressOffset.y}mm;` + (pal ? `--accent:${pal.accent};--tint:${pal.tint};` : '')
  return template({
    css: `${layout.fontFaces?.[family] ?? ''}${layout.css}\n:root{${vars2}}`,
    pageCss: pageFooterCss(issuer, design.footer, family, design.footerSize),
    blocks: layout.config.blocks,
    design,
    invoice,
    issuer,
    customer,
    addressSalutation,
    totals,
    texts,
    remittance,
    qrSvg,
    isStorno,
    countLabel: `${totals.sessionCount} ${totals.sessionCount === 1 ? 'Sitzung' : 'Sitzungen'}, ${totals.lineCount} ${totals.lineCount === 1 ? 'Position' : 'Positionen'}${totals.vatRate ? ' (netto)' : ''}`,
    vatRate: String(totals.vatRate).replace('.', ',')
  })
}
