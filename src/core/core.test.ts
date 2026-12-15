import { describe, expect, it } from 'vitest'
import { gopCents, parseFactor, formatEur } from './money'
import { computeTotals, lineBlocks } from './calc'
import { formatInvoiceNumber, nextCounter } from './numbering'
import { epcPayload } from './epc'
import { searchCatalog, parseCatalogCsv } from './catalog'
import { cssString, fillText } from './render'
import { catalogToCsv } from './gop-catalog'
import { seedCatalog, seedCustomer, seedIssuer, seedLines } from './seed'
import type { Invoice } from './types'
import { isValidIban, formatIban, isValidBic } from './iban'

const sample: Invoice = {
  id: 1, number: '2-2026', date: '2026-12-09', dueDays: 14, status: 'draft', layoutId: 'modern', diagnosis: 'F xy',
  issuer: { id: 1, ...seedIssuer }, customer: { id: 1, ...seedCustomer }, lines: seedLines
}

describe('GOP-Berechnung', () => {
  it('rechnet die Beträge aus der Vorlage exakt nach', () => {
    expect(gopCents(750, '2.3')).toBe(10055) // GOP 870
    expect(gopCents(250, '2.3')).toBe(3352) // GOP 801
    expect(gopCents(750, '2,3')).toBe(10055)
  })
  it('liest Faktoren', () => {
    expect(parseFactor('1')).toBe(100)
    expect(parseFactor('3.5')).toBe(350)
    expect(parseFactor('1,15')).toBe(115)
    expect(() => parseFactor('abc')).toThrow()
  })
  it('summiert 8 Sitzungen korrekt (Vorlage hatte 869,44 €)', () => {
    const t = computeTotals(sample)
    expect(t.totalCents).toBe(107256)
    expect(formatEur(t.totalCents)).toBe('1.072,56 €')
    expect(t.sessionCount).toBe(8)
    expect(t.lineCount).toBe(16)
    expect(t.dueDate).toBe('2026-12-23')
    expect(t.periodFrom).toBe('2026-06-23')
    expect(t.periodTo).toBe('2026-12-03')
  })
  it('nimmt Festpreise unverändert', () => {
    const t = computeTotals({ ...sample, lines: [{ serviceDate: '2026-01-01', code: 'X', text: 'Bericht', points: null, factor: null, fixedCents: 5000 }] })
    expect(t.totalCents).toBe(5000)
  })
})

describe('Rechnungsnummer', () => {
  it('formatiert Muster', () => {
    expect(formatInvoiceNumber('{n}-{yyyy}', 2, '2026-12-09')).toBe('2-2026')
    expect(formatInvoiceNumber('RE-{yy}{mm}-{n:3}', 7, '2026-03-01')).toBe('RE-2603-007')
  })
  it('beginnt im neuen Jahr bei 1', () => {
    expect(nextCounter(14, 2026, '2027-01-02', '{n}-{yyyy}')).toBe(1)
    expect(nextCounter(14, 2026, '2026-12-30', '{n}-{yyyy}')).toBe(15)
    expect(nextCounter(14, 2026, '2027-01-02', 'R{n}')).toBe(15)
  })
})

describe('GiroCode', () => {
  it('erzeugt EPC-Inhalt', () => {
    const p = epcPayload({ bic: 'COBADEFFXXX', name: 'Max Mustermann', iban: 'DE89 3704 0044 0532 0130 00', amountCents: 107256, remittance: 'Rechnung 2-2026' })
    expect(p.split('\n')).toEqual(['BCD', '002', '1', 'SCT', 'COBADEFFXXX', 'Max Mustermann', 'DE89370400440532013000', 'EUR1072.56', '', '', 'Rechnung 2-2026'])
  })
  it('lehnt falsche IBAN ab', () => {
    expect(() => epcPayload({ bic: '', name: 'X', iban: 'XX', amountCents: 1, remittance: '' })).toThrow()
  })
})

describe('Katalog', () => {
  const items = seedCatalog.map((c, i) => ({ id: i + 1, ...c }))
  it('findet per Ziffer und per Text', () => {
    expect(searchCatalog(items, '87')[0].code).toBe('870')
    expect(searchCatalog(items, 'psychischen befund')[0].code).toBe('801')
    expect(searchCatalog(items, 'verhaltenstherapie').map((i) => i.code)).toEqual(['870', '871'])
    expect(searchCatalog(items, 'zzz')).toEqual([])
  })
  it('Standardkatalog: Beträge wie veröffentlicht (2,3- bzw. 1,8-fach)', () => {
    const euro = (code: string) => {
      const c = items.find((i) => i.code === code)!
      return c.fixedCents ?? gopCents(c.points!, c.defaultFactor!)
    }
    // Hallesche GOP-Übersicht bzw. IWW (801–849)
    expect(euro('1')).toBe(1072)
    expect(euro('801')).toBe(3352)
    expect(euro('804')).toBe(2011)
    expect(euro('806')).toBe(3352)
    expect(euro('807')).toBe(5362)
    expect(euro('A812')).toBe(6703) // analog Nr. 812: 67,03 €
    expect(euro('817')).toBe(2413)
    expect(euro('849')).toBe(3083)
    expect(euro('855')).toBe(7575) // Hallesche: 75,74 (rundet erst den 1,0-Betrag)
    expect(euro('857')).toBe(1217)
    expect(euro('860')).toBe(12334) // Hallesche: 123,33 (gleicher Rundungseffekt)
    expect(euro('861')).toBe(9250) // Hallesche: 92,51 (gleicher Rundungseffekt)
    expect(euro('870')).toBe(10055)
    expect(euro('95')).toBe(350)
    expect(new Set(items.map((i) => `${i.code}|${i.text}`)).size).toBe(items.length)
  })
  it('Standardkatalog als CSV lässt sich wieder importieren', () => {
    expect(parseCatalogCsv(catalogToCsv(seedCatalog))).toEqual(seedCatalog)
  })
  it('importiert CSV', () => {
    const rows = parseCatalogCsv('Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis\n870;GOP;Einzeltherapie;750;2,3;\nB1;FREI;Bericht;;;50,00')
    expect(rows[0]).toMatchObject({ code: '870', points: 750, defaultFactor: '2.3', fixedCents: null })
    expect(rows[1]).toMatchObject({ code: 'B1', schedule: 'FREI', fixedCents: 5000 })
  })
})

describe('Text und CSS', () => {
  it('füllt Platzhalter', () => {
    expect(fillText('Sehr geehrte {{anrede}} {{name}}', { anrede: 'Frau', name: 'Muster' })).toBe('Sehr geehrte Frau Muster')
  })
  it('quotet CSS-Strings sicher', () => {
    expect(cssString(["O'Neil", '</style>'])).toBe("'O\\'Neil' '\\A ' '\\3C /style>'")
  })
})

describe('Bankdaten', () => {
  it('prüft IBAN und BIC', () => {
    expect(isValidIban('DE89 3704 0044 0532 0130 00')).toBe(true)
    expect(isValidIban('DE02120300000000202051')).toBe(true)
    expect(isValidIban('DE89 3704 0044 0532 0130 01')).toBe(false)
    expect(isValidIban('DE71 3625')).toBe(false)
    expect(formatIban('de02120300000000202051')).toBe('DE02 1203 0000 0000 2020 51')
    expect(isValidBic('COBADEFFXXX')).toBe(true)
    expect(isValidBic('BYLADEM1001')).toBe(true)
    expect(isValidBic('XYZ')).toBe(false)
  })
})

describe('Rechnungsübersicht', () => {
  const e = (number: string, customerName: string, status: string, kind = 'invoice', date = '2026-12-01', totalCents = 10055) =>
    ({ number, customerName, status, kind, date, totalCents })
  const list = [e('1-2026', 'Erika Mustermann', 'paid'), e('2-2026', 'Max Muster', 'final'), e('3-2026', 'Max Muster', 'final', 'storno', '2026-11-05', -10055), e('4-2026', 'Anna Beispiel', 'draft')]
  it('sucht nach Name, Nummer, Datum und Betrag', async () => {
    const { filterInvoices } = await import('./invoice-list')
    expect(filterInvoices(list, 'max').map((x) => x.number)).toEqual(['2-2026', '3-2026'])
    expect(filterInvoices(list, '4-2026').map((x) => x.number)).toEqual(['4-2026'])
    expect(filterInvoices(list, '05.11.2026').map((x) => x.number)).toEqual(['3-2026'])
    expect(filterInvoices(list, 'muster 100,55').length).toBe(3)
  })
  it('filtert nach Status, Storno getrennt', async () => {
    const { filterInvoices } = await import('./invoice-list')
    expect(filterInvoices(list, '', 'final').map((x) => x.number)).toEqual(['2-2026'])
    expect(filterInvoices(list, '', 'storno').map((x) => x.number)).toEqual(['3-2026'])
  })
  it('zeigt archivierte nur unter „Archiviert“', async () => {
    const { filterInvoices } = await import('./invoice-list')
    const withArchived = [...list, { ...e('5-2026', 'Max Muster', 'paid'), archived: true }]
    expect(filterInvoices(withArchived, 'max').map((x) => x.number)).toEqual(['2-2026', '3-2026'])
    expect(filterInvoices(withArchived, '', 'paid').map((x) => x.number)).toEqual(['1-2026'])
    expect(filterInvoices(withArchived, 'max', 'archived').map((x) => x.number)).toEqual(['5-2026'])
  })
  it('teilt in Seiten', async () => {
    const { paginate } = await import('./invoice-list')
    const items = Array.from({ length: 23 }, (_, i) => i)
    expect(paginate(items, 1, 10)).toMatchObject({ rows: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], pages: 3 })
    expect(paginate(items, 3, 10).rows).toEqual([20, 21, 22])
    expect(paginate(items, 9, 10).page).toBe(3)
    expect(paginate([], 1, 10)).toMatchObject({ rows: [], page: 1, pages: 1 })
  })
})

describe('Primärfarbe', () => {
  it('prüft Hex und sichert Kontrast', async () => {
    const { normalizeHex, accentPalette, contrast, ACCENT_PRESETS, DEFAULT_ACCENT } = await import('./color')
    expect(normalizeHex('2F6F73')).toBe('#2f6f73')
    expect(normalizeHex('#abc')).toBe('#aabbcc')
    expect(normalizeHex('grün')).toBeNull()
    expect(accentPalette(DEFAULT_ACCENT).light.accent).toBe('#2f6f73') // Standard bleibt unverändert
    for (const hex of [...ACCENT_PRESETS.map((p) => p.hex), '#ffff00', '#000000', '#7fd3ff']) {
      const p = accentPalette(hex)
      expect(contrast(p.light.accent, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.pdf.accent, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.dark.accent, '#121a1b')).toBeGreaterThanOrEqual(4.5)
      expect(contrast(p.dark.onAccent, p.dark.accent)).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('Druckeinheiten (Pakete, Seitenumbruch)', () => {
  const l = (d: string, code: string, extra: Partial<Invoice['lines'][number]> = {}) => ({ serviceDate: d, code, text: code, points: 100, factor: '2.3', fixedCents: null, ...extra })
  it('fasst Positionen eines eingefügten Pakets zusammen', () => {
    const lines = [l('2026-01-01', '870', { pkg: 'a' }), l('2026-01-01', '801', { pkg: 'a' }), l('2026-01-01', '95'), l('2026-01-02', '870', { pkg: 'b', pageBreak: true }), l('2026-01-02', '801', { pkg: 'b' })]
    const b = lineBlocks(lines)
    expect(b.map((x) => [x.start, x.lines.length, x.pageBreak])).toEqual([[0, 2, false], [2, 1, false], [3, 2, true]])
  })
  it('trennt gleiche Paket-ID an verschiedenen Tagen', () => {
    expect(lineBlocks([l('2026-01-01', '870', { pkg: 'a' }), l('2026-01-02', '801', { pkg: 'a' })])).toHaveLength(2)
  })
  it('liefert Blöcke je Sitzung in computeTotals', () => {
    const t = computeTotals({ ...sample, lines: [l('2026-01-01', '870', { pkg: 'a' }), l('2026-01-01', '801', { pkg: 'a', pageBreak: true })] })
    expect(t.groups[0].blocks).toHaveLength(1)
    expect(t.groups[0].blocks[0].pageBreak).toBe(true)
    expect(t.lineCount).toBe(2)
  })
})

describe('Suche nach Patienten-Nr.', () => {
  it('findet mit #17 genau diesen Patienten', async () => {
    const { filterInvoices } = await import('./invoice-list')
    const e = (patientNo: string) => ({ number: 'x', date: '2026-01-01', status: 'final', kind: 'invoice', customerName: 'A', patientNo, totalCents: 100 })
    const list = [e('17'), e('117'), e('MUS 17')]
    expect(filterInvoices(list, '#17').map((x) => x.patientNo)).toEqual(['17'])
    expect(filterInvoices(list, '#mus17').map((x) => x.patientNo)).toEqual(['MUS 17'])
    expect(filterInvoices(list, '17')).toHaveLength(3)
  })
})
