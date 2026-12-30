import { describe, expect, it } from 'vitest'
import { Repo } from './db'
import { computeTotals } from '../core/calc'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

describe('Datenbank', () => {
  it('legt Beispieldaten an und liefert die Rechnung', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const list = repo.listInvoices()
    expect(list).toHaveLength(1)
    expect(list[0].number).toBe('2-2026') // wie in der Vorlage
    const inv = repo.getInvoice(list[0].id)
    expect(inv.lines).toHaveLength(16)
    expect(computeTotals(inv).totalCents).toBe(107256)
    const codes = repo.listCatalog().map((c) => c.code)
    expect(codes).toHaveLength(57)
    expect(codes).toEqual(expect.arrayContaining(['801', '804', '806', '860', '870', '871', '95']))
    repo.close()
  })
  it('speichert Paket-Herkunft und Seitenumbruch je Position', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    inv.lines[0] = { ...inv.lines[0], pkg: 'p1', pkgName: 'Einzeltherapie' }
    inv.lines[1] = { ...inv.lines[1], pkg: 'p1', pkgName: 'Einzeltherapie', pageBreak: true }
    repo.updateDraft(inv)
    const back = repo.getInvoice(inv.id)
    expect(back.lines[0]).toMatchObject({ pkg: 'p1', pkgName: 'Einzeltherapie' })
    expect(back.lines[0].pageBreak).toBeUndefined()
    expect(back.lines[1]).toMatchObject({ pkg: 'p1', pageBreak: true })
    expect(back.lines[2].pkg).toBeUndefined()
    repo.close()
  })
  it('zählt Rechnungen pro Patient, Rechnungsnummer bleibt praxisweit', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const base = repo.getInvoice(repo.listInvoices()[0].id)
    const mk = (patientNo: string, date: string) => {
      const customerId = repo.createCustomer({ ...base.customer, patientNo })
      return repo.createInvoice({ date, issuerId: base.issuer.id, customerId, diagnosis: '', lines: base.lines })
    }
    const a1 = mk('17', '2026-12-10')
    const b1 = mk('22', '2026-12-10')
    const a2 = mk(' 17 ', '2026-12-11')
    expect(repo.getInvoice(a1).patientSeq).toBe(1)
    expect(repo.getInvoice(b1).patientSeq).toBe(1)
    expect(repo.getInvoice(a2).patientSeq).toBe(2)
    // Nummern bleiben eindeutig und fortlaufend über alle Patienten
    expect([a1, b1, a2].map((id) => repo.getInvoice(id).number)).toEqual(['3-2026', '4-2026', '5-2026'])
    // Später angelegter Entwurf zuerst abgeschlossen: bekommt die nächste feste Nummer, keine doppelte
    expect(repo.finalize(a2).patientSeq).toBe(1)
    expect(repo.finalize(a1).patientSeq).toBe(2)
    expect(repo.getInvoice(mk('17', '2026-12-12')).patientSeq).toBe(3)
    // Storno zählt nicht als eigene Patientenrechnung
    const sid = repo.cancel(a1, '2026-12-13')
    expect(repo.getInvoice(sid).patientSeq).toBeUndefined()
    expect(repo.findPatient('17', -1)).toMatchObject({ count: 3, seq: 4, customer: { lastName: base.customer.lastName, patientNo: '17' } })
    expect(repo.listInvoices().find((e) => e.id === b1)?.patientNo).toBe('22')
    repo.close()
  })
  it('Nummernkreis pro Patient: jeder Patient beginnt bei 1', () => {
    const repo = new Repo(':memory:', undefined, { demo: true })
    expect(repo.numberScope()).toBe('patient')
    const base = repo.getInvoice(repo.listInvoices()[0].id)
    const mk = (patientNo: string, date: string) => {
      const customerId = repo.createCustomer({ ...base.customer, patientNo })
      return repo.createInvoice({ date, issuerId: base.issuer.id, customerId, diagnosis: '', lines: base.lines })
    }
    const a1 = mk('17', '2026-12-10')
    const b1 = mk('22', '2026-12-10')
    const a2 = mk(' 17 ', '2026-12-11')
    expect([a1, b1, a2].map((id) => repo.getInvoice(id).number)).toEqual(['1-2026', '1-2026', '2-2026'])
    expect(repo.finalize(a1).number).toBe('1-2026')
    expect(repo.finalize(b1).number).toBe('1-2026')
    expect(repo.getInvoice(a1).patientSeq).toBeUndefined() // Nummer sagt es schon
    // Gleiche Nummer beim selben Patienten nicht erlaubt, bei anderen schon
    expect(() => repo.updateDraft({ ...repo.getInvoice(a2), number: '1-2026' })).toThrow(/bei diesem Patienten/)
    // Neues Jahr: Zähler beginnt neu
    expect(repo.getInvoice(mk('17', '2027-01-05')).number).toBe('1-2027')
    // Patienten-Nr. im Entwurf ändern: Nummer folgt dem neuen Patienten
    const draft = repo.getInvoice(a2)
    repo.updateDraft({ ...draft, customer: { ...draft.customer, patientNo: '22' } })
    expect(repo.getInvoice(a2).number).toBe('2-2026')
    expect(repo.findPatient('22', -1, '2026-12-20').number).toBe('3-2026')
    // Storno läuft im Nummernkreis des Patienten
    const sid = repo.cancel(a1, '2026-12-13')
    expect(repo.getInvoice(sid).number).toBe('2-2026')
    // Storno gelöscht: Original wieder offen, das gleichnamige Original des anderen Patienten bleibt unberührt
    repo.cancel(b1, '2026-12-13')
    expect(repo.deleteInvoice(sid, { allowFinal: true })).toMatchObject({ number: '2-2026', numberFreed: true })
    expect(repo.getInvoice(a1).status).toBe('final')
    expect(repo.getInvoice(b1).status).toBe('cancelled')
    // Ohne Patienten-Nr. kein Abschluss
    const none = repo.createInvoice({ date: '2026-12-14', issuerId: base.issuer.id, customerId: repo.createCustomer({ ...base.customer, patientNo: '' }), diagnosis: '', lines: base.lines })
    expect(() => repo.finalize(none)).toThrow(/Patienten-Nr\. fehlt/)
    repo.close()
  })
  it('alte Datenbank: Rechnungsnummer verliert UNIQUE, Daten bleiben', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'gp-')), 'old.db')
    const old = new Repo(file, undefined, { demo: true, numberScope: 'practice' })
    const n = old.listInvoices().length
    old.close()
    const raw = new DatabaseSync(file)
    const sql = (raw.prepare("SELECT sql FROM sqlite_master WHERE name='invoice'").get() as { sql: string }).sql
    raw.exec('PRAGMA foreign_keys=OFF; BEGIN;' + sql.replace('number TEXT NOT NULL,', 'number TEXT NOT NULL UNIQUE,').replace('CREATE TABLE invoice', 'CREATE TABLE inv2') + '; INSERT INTO inv2 SELECT * FROM invoice; DROP TABLE invoice; ALTER TABLE inv2 RENAME TO invoice; COMMIT;')
    expect((raw.prepare("SELECT sql FROM sqlite_master WHERE name='invoice'").get() as { sql: string }).sql).toContain('UNIQUE')
    raw.close()
    const repo = new Repo(file)
    expect(repo.listInvoices().length).toBe(n)
    expect(repo.getInvoice(repo.listInvoices()[0].id).lines.length).toBeGreaterThan(0)

    repo.close()
  })
  it('vergibt fortlaufende Nummern', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    const id = repo.createInvoice({ date: '2026-12-10', issuerId: inv.issuer.id, customerId: inv.customer.id, diagnosis: '', lines: inv.lines })
    expect(repo.getInvoice(id).number).toBe('3-2026')
    repo.close()
  })
  it('ändert die Stammdaten des Rechnungsstellers', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const i = repo.getIssuer()
    repo.updateIssuer({ ...i, name: 'Dr. Neu', iban: 'DE02 1203 0000 0000 2020 51' })
    expect(repo.getIssuer()).toMatchObject({ name: 'Dr. Neu', iban: 'DE02 1203 0000 0000 2020 51' })
    expect(repo.getInvoice(repo.listInvoices()[0].id).issuer.name).toBe('Dr. Neu')
    repo.close()
  })
  it('speichert den Empfänger mit der Rechnung', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    repo.updateDraft({ ...inv, diagnosis: '', customer: { ...inv.customer, salutation: 'Herr', lastName: 'Beispiel', street: 'Neuer Weg 1' } })
    const back = repo.getInvoice(inv.id)
    expect(back.customer).toMatchObject({ salutation: 'Herr', lastName: 'Beispiel', street: 'Neuer Weg 1' })
    expect(back.diagnosis).toBe('')
    repo.close()
  })
  it('schließt ab, sperrt, markiert bezahlt, storniert und kopiert', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    const fin = repo.finalize(id)
    expect(fin.status).toBe('final')
    expect(fin.finalizedAt).toBeTruthy()
    expect(() => repo.updateDraft({ ...fin, diagnosis: 'x' })).toThrow(/nicht mehr geändert/)
    expect(() => repo.finalize(id)).toThrow()
    // Snapshot: spätere Stammdaten-Änderung ändert die fertige Rechnung nicht
    repo.updateIssuer({ ...repo.getIssuer(), name: 'Jemand anderes' })
    expect(repo.getInvoice(id).issuer.name).toBe('Dipl.-Psych. Max Mustermann')
    expect(repo.setPaid(id, true, '2026-12-20')).toMatchObject({ status: 'paid', paidAt: '2026-12-20' })
    expect(repo.setPaid(id, false).status).toBe('final')
    const sid = repo.cancel(id, '2026-12-21')
    const storno = repo.getInvoice(sid)
    expect(storno).toMatchObject({ kind: 'storno', status: 'final', refNumber: '2-2026', number: '3-2026' })
    expect(computeTotals(storno).totalCents).toBe(-107256)
    expect(repo.getInvoice(id)).toMatchObject({ status: 'cancelled', refNumber: '3-2026' })
    expect(() => repo.cancel(sid, '2026-12-21')).toThrow()
    const cid = repo.copy(id, '2026-12-22')
    const copy = repo.getInvoice(cid)
    expect(copy).toMatchObject({ status: 'draft', number: '4-2026' })
    expect(copy.lines).toHaveLength(16)
    expect(copy.customer.id).not.toBe(storno.customer.id)
    repo.close()
  })
  it('meldet fehlende Angaben vor dem Abschließen', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    expect(repo.checkFinalizable(inv)).toEqual([])
    const bad = { ...inv, lines: [], customer: { ...inv.customer, lastName: '' } }
    expect(repo.checkFinalizable(bad).length).toBe(2)
    repo.close()
  })
})

describe('Rechnungstext', () => {
  it('Einzahl/Mehrzahl „Leistung(en)“ und Diagnose im Text', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { join } = await import('node:path')
    const layout = loadLayout(join(process.cwd(), 'layouts', 'modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    const many = await renderInvoiceHtml(inv, layout)
    expect(many).toContain('<p class="salutation">Sehr geehrte Frau Mustermann,</p>')
    expect(many).toContain('für die Leistungen nach GOP')
    expect(many).toContain('<p class="diagnosis"><span>ICD-10-Diagnosen:</span> F xy</p>')
    const one = await renderInvoiceHtml({ ...inv, diagnosis: '', lines: inv.lines.slice(0, 1) }, layout)
    expect(one).toContain('für die Leistung nach GOP')
    expect(one).not.toContain('class="diagnosis"')
    repo.close()
  })
})

describe('Gestaltung', () => {
  const setup = async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { join } = await import('node:path')
    const layout = loadLayout(join(process.cwd(), 'layouts', 'modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    return { layout, renderInvoiceHtml, repo, inv }
  }

  it('Standard sieht aus wie bisher', async () => {
    const { layout, renderInvoiceHtml, repo, inv } = await setup()
    const html = await renderInvoiceHtml(inv, layout, { design: repo.getDesign() })
    expect(html).toContain("--font:'Source Sans 3';--base-size:10pt")
    expect(html).toContain("font-family:'Source Sans 3'")
    expect(html).not.toContain("font-family:'Inter'") // nur die gewählte Schrift wird eingebettet
    expect(html).toContain('<th>GOP</th>')
    expect(html).not.toContain('>Punkte</th>')
    expect(html).toContain('<svg') // GiroCode
    expect(html).toContain("counter(page)")
    expect(html).toContain('class="align-left"')
  })

  it('schreibt im Anschriftfeld „Herrn“, in der Briefanrede „Herr“', async () => {
    const { layout, renderInvoiceHtml, inv } = await setup()
    const herr = { ...inv, customer: { ...inv.customer, salutation: 'Herr', title: '', lastName: 'Muster' } }
    const html = await renderInvoiceHtml(herr, layout)
    expect(html).toMatch(/Herrn<br>/)
    expect(html).not.toMatch(/Herr<br>/)
    expect(html).toContain('Sehr geehrter Herr Muster,')
    const frau = await renderInvoiceHtml({ ...herr, customer: { ...herr.customer, salutation: 'Frau' } }, layout)
    expect(frau).toMatch(/Frau<br>/)
    const keine = await renderInvoiceHtml({ ...herr, customer: { ...herr.customer, salutation: '' } }, layout)
    expect(keine).not.toMatch(/Herrn?<br>|Frau<br>/)
  })

  it('verträgt eine fehlende Anrede und füllt {{anrede}} / {{anrede_anschrift}}', async () => {
    const { layout, renderInvoiceHtml, inv } = await setup()
    const ohne = { ...inv, customer: { ...inv.customer, salutation: null as unknown as string, title: '', firstName: 'Max', lastName: 'Muster' } }
    await expect(renderInvoiceHtml(ohne, layout)).resolves.toContain('Guten Tag Max Muster')
    const herr = { ...inv, customer: { ...inv.customer, salutation: ' Herr ', title: '', lastName: 'Muster' } }
    const html = await renderInvoiceHtml(herr, layout, { design: { texts: { intro: 'An {{anrede_anschrift}} {{name}} / {{anrede}} {{name}}' } } as never })
    expect(html).toContain('An Herrn Muster / Herr Muster')
  })

  it('wendet Schrift, Spalten, Texte, Logo, Fußzeile und GiroCode an', async () => {
    const { layout, renderInvoiceHtml, repo, inv } = await setup()
    const d = repo.setDesign({
      ...repo.getDesign(), font: 'classic', fontSize: 11, headerAlign: 'center', headerLine: false,
      logo: 'data:image/png;base64,iVBORw0KGgo=', columns: { code: false, points: true, factor: false },
      footer: { practice: true, contact: false, bank: false, tax: false, pageNumbers: false }, girocode: false,
      texts: { closing: 'Herzliche Grüße', intro: 'anbei {{leistungen}} für {{vorname}}:' }
    })
    const html = await renderInvoiceHtml(inv, layout, { design: d })
    expect(html).toContain("--font:'Source Serif 4';--base-size:11pt")
    expect(html).toContain('class="align-center noline"')
    expect(html).toContain('<img class="logo" src="data:image/png;base64,iVBORw0KGgo')
    expect(html).not.toContain('<th>GOP</th>')
    expect(html).toContain('>Punkte</th>')
    expect(html).not.toContain('>Faktor</th>')
    expect(html).toContain('<td class="num">750</td>')
    expect(html).toContain('Herzliche Grüße')
    expect(html).toContain('anbei die Leistungen für Erika:')
    expect(html).not.toContain('<svg')
    expect(html).not.toContain('counter(page)')
    expect(html).not.toContain('Bankverbindung</b>')
    expect(html).not.toContain('@bottom-center')
  })

  it('ergänzt fehlende oder kaputte Werte mit Standard', async () => {
    const { mergeDesign, DEFAULT_DESIGN } = await import('../core/design')
    expect(mergeDesign(null)).toEqual(DEFAULT_DESIGN)
    expect(mergeDesign({ font: 'comic', fontSize: 40, logo: 'javascript:alert(1)', columns: { points: true } })).toMatchObject({
      font: 'modern', fontSize: 10, logo: '', columns: { code: true, points: true, factor: true }
    })
  })

  it('Rechnungsnummer-Format und Zahlungsziel', async () => {
    const { repo, inv } = await setup()
    expect(() => repo.setInvoiceSettings({ numberPattern: '2026', defaultDueDays: 14 })).toThrow(/\{n\}/)
    expect(() => repo.setInvoiceSettings({ numberPattern: '{n}', defaultDueDays: 999 })).toThrow()
    repo.setInvoiceSettings({ numberPattern: '{yyyy}-{n:3}', defaultDueDays: 30 })
    const id = repo.createInvoice({ date: '2026-12-11', issuerId: inv.issuer.id, customerId: inv.customer.id, diagnosis: '', lines: [] })
    const created = repo.getInvoice(id)
    expect(created.number).toBe('2026-003')
    expect(created.dueDays).toBe(30)
    expect(repo.getInvoice(inv.id).number).toBe('2-2026') // bestehende bleibt
    // Kollision nach Formatwechsel: zählt weiter statt abzubrechen
    repo.setInvoiceSettings({ numberPattern: '{n}-{yyyy}', defaultDueDays: 14 })
    repo.db.prepare("UPDATE settings SET value='1' WHERE key='number_counter'").run()
    const id2 = repo.createInvoice({ date: '2026-12-11', issuerId: inv.issuer.id, customerId: inv.customer.id, diagnosis: '', lines: [] })
    expect(repo.getInvoice(id2).number).toBe('3-2026')
  })
})

describe('Titel', () => {
  it('erscheint in Anschrift, Briefanrede und Liste; leer = unverändert', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { join } = await import('node:path')
    const layout = loadLayout(join(process.cwd(), 'layouts', 'modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    expect(inv.customer.title).toBe('')
    repo.updateDraft({ ...inv, customer: { ...inv.customer, title: 'Dr.' } })
    const withTitle = repo.getInvoice(inv.id)
    const html = await renderInvoiceHtml(withTitle, layout)
    expect(html).toContain('Frau<br>Dr. Erika Mustermann')
    expect(html).toContain('Sehr geehrte Frau Dr. Mustermann,')
    expect(repo.listInvoices()[0].customerName).toBe('Dr. Erika Mustermann')
    const noSal = await renderInvoiceHtml({ ...withTitle, customer: { ...withTitle.customer, salutation: '', title: 'Prof. Dr.' } }, layout)
    expect(noSal).toContain('Guten Tag Prof. Dr. Erika Mustermann,')
    const plain = await renderInvoiceHtml(inv, layout)
    expect(plain).toContain('Sehr geehrte Frau Mustermann,')
    repo.close()
  })
})

describe('Löschen und Archivieren', () => {
  it('löscht nur Entwürfe und gibt die letzte Nummer wieder frei', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const seed = repo.getInvoice(repo.listInvoices()[0].id)
    const mk = () => {
      const cid = repo.createCustomer({ salutation: 'Frau', firstName: '', lastName: 'X', street: '', city: '', diagnosis: '' })
      return repo.createInvoice({ date: '2026-12-10', issuerId: seed.issuer.id, customerId: cid, diagnosis: '', lines: seed.lines })
    }
    const a = mk() // 3-2026
    const b = mk() // 4-2026
    const custB = repo.getInvoice(b).customer.id
    expect(repo.deleteInvoice(b)).toEqual({ number: '4-2026', numberFreed: true })
    expect(() => repo.getInvoice(b)).toThrow()
    expect(repo.db.prepare('SELECT 1 FROM customer WHERE id = ?').get(custB)).toBeUndefined()
    expect(repo.getInvoice(mk()).number).toBe('4-2026')
    // Entwurf mitten drin: Nummer bleibt verbraucht
    expect(repo.deleteInvoice(a)).toEqual({ number: '3-2026', numberFreed: false })
    expect(repo.getInvoice(mk()).number).toBe('5-2026')
    // Abgeschlossene Rechnung nur mit ausdrücklicher Bestätigung
    repo.finalize(seed.id)
    expect(() => repo.deleteInvoice(seed.id)).toThrow(/aufbewahrungspflichtig/)
    repo.close()
  })
  it('löscht abgeschlossene Rechnungen und Stornos nach Bestätigung', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    repo.finalize(id)
    const sid = repo.cancel(id, '2026-12-12')
    expect(repo.getInvoice(id).status).toBe('cancelled')
    // Storno löschen: Original ist wieder offen
    repo.deleteInvoice(sid, { allowFinal: true })
    expect(() => repo.getInvoice(sid)).toThrow()
    expect(repo.getInvoice(id).status).toBe('final')
    expect(repo.getInvoice(id).refNumber).toBeUndefined()
    const res = repo.deleteInvoice(id, { allowFinal: true })
    expect(() => repo.getInvoice(id)).toThrow()
    repo.close()
  })
  it('archiviert abgeschlossene Rechnungen und holt sie zurück', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    expect(() => repo.setArchived(id, true)).toThrow(/Entwürfe/)
    repo.finalize(id)
    expect(repo.setArchived(id, true).archived).toBe(true)
    expect(repo.listInvoices()[0].archived).toBe(true)
    expect(repo.getInvoice(id).archived).toBe(true)
    expect(repo.setArchived(id, false).archived).toBe(false)
    repo.close()
  })
})

describe('Leistungspakete', () => {
  it('Standard, Speichern, Prüfung und Positionen aus dem Katalog', async () => {
    const { packageLines, parseCodes, normalizePackages } = await import('../core/packages')
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    expect(repo.getPackages()).toEqual([{ name: 'Einzeltherapie', items: [{ code: '870' }, { code: '801' }] }])
    const { lines, missing } = packageLines(repo.getPackages()[0], repo.listCatalog(), '2026-12-11')
    expect(missing).toEqual([])
    expect(lines.map((l) => [l.code, l.serviceDate, l.factor])).toEqual([['870', '2026-12-11', '2.3'], ['801', '2026-12-11', '2.3']])
    expect(computeTotals({ ...repo.getInvoice(repo.listInvoices()[0].id), lines }).totalCents).toBe(10055 + 3352)
    expect(parseCodes('870 + 801; 4')).toEqual(['870', '801', '4'])
    // alte Pakete mit „codes“ werden übernommen
    expect(normalizePackages([{ name: 'Alt', codes: ['870', 'A801'] }])).toEqual([{ name: 'Alt', items: [{ code: '870' }, { code: 'A801' }] }])
    repo.setPackages([{ name: 'Probatorik', items: [{ code: '870' }] }, { name: 'Gruppe', items: [{ code: '871' }, { code: 'xyz' }] }])
    expect(repo.getPackages().map((p) => p.name)).toEqual(['Probatorik', 'Gruppe'])
    expect(packageLines(repo.getPackages()[1], repo.listCatalog(), '2026-12-11').missing).toEqual(['xyz'])
    expect(() => repo.setPackages([{ name: '', items: [{ code: '870' }] }])).toThrow(/Namen/)
    expect(() => repo.setPackages([{ name: 'A', items: [] }])).toThrow(/Leistung/)
    expect(() => repo.setPackages([{ name: 'A', items: [{ code: '1' }] }, { name: 'a', items: [{ code: '2' }] }])).toThrow(/denselben/)
    repo.setPackages([])
    expect(repo.getPackages()).toEqual([])
    repo.close()
  })

  it('wählt bei doppelten Ziffern genau die gespeicherte Variante (A812)', async () => {
    const { packageLines } = await import('../core/packages')
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const a812 = repo.listCatalog().filter((c) => c.code === 'A812')
    expect(a812.length).toBe(4)
    const pick = a812[2]
    repo.setPackages([{ name: 'KZT', items: [{ code: 'A812', text: pick.text }] }])
    const { lines, missing } = packageLines(repo.getPackages()[0], repo.listCatalog(), '2026-12-12')
    expect(missing).toEqual([])
    expect(lines[0].text).toBe(pick.text)
    expect(packageLines({ name: 'x', items: [{ code: 'A812', text: 'gibt es nicht' }] }, repo.listCatalog(), '2026-12-12').missing).toHaveLength(1)
    repo.close()
  })
})

describe('Umsatzsteuer', () => {
  it('steuerfrei als Standard, Steuersatz pro Rechnung, Brutto im GiroCode und in der Liste', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { join } = await import('node:path')
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    const inv = repo.getInvoice(id)
    expect(inv.tax).toEqual({ mode: 'exempt', rate: 19 })
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const free = await renderInvoiceHtml(inv, layout)
    expect(free).toContain('Umsatzsteuerfrei gemäß § 4 Nr. 14 UStG.')
    expect(free).toContain('8 Sitzungen, 16 Positionen')
    repo.updateDraft({ ...inv, tax: { mode: 'vat', rate: 19 } })
    const vat = repo.getInvoice(id)
    const t = computeTotals(vat)
    expect([t.netCents, t.vatCents, t.totalCents]).toEqual([107256, 20379, 127635])
    expect(repo.listInvoices()[0].totalCents).toBe(127635)
    const html = await renderInvoiceHtml(vat, layout)
    expect(html).toContain('zzgl. 19 % Umsatzsteuer')
    expect(html).toContain('1.276,35')
    expect(html).not.toContain('§ 4 Nr. 14')
    // Standard für neue Rechnungen
    repo.setInvoiceSettings({ numberPattern: '{n}-{yyyy}', defaultDueDays: 14, defaultTax: { mode: 'vat', rate: 7 } })
    const n = repo.createInvoice({ date: '2026-12-11', issuerId: vat.issuer.id, customerId: vat.customer.id, diagnosis: '', lines: vat.lines })
    expect(repo.getInvoice(n).tax).toEqual({ mode: 'vat', rate: 7 })
    // Storno hebt auch die Steuer auf
    repo.finalize(id)
    const sid = repo.cancel(id, '2026-12-11')
    expect(computeTotals(repo.getInvoice(sid)).totalCents).toBe(-127635)
    repo.close()
  })
})

describe('Analogziffern', () => {
  it('Standardkatalog hat A812 viermal, keine 812 mehr; Bearbeiten per id', () => {
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const cat = repo.listCatalog()
    expect(cat.filter((c) => c.code === 'A812').map((c) => c.text.split(',')[0])).toEqual(expect.arrayContaining(['Psychotherapeutische Sprechstunde', 'Psychotherapeutische Akutbehandlung', 'Psychotherapeutische Kurzzeittherapie', 'Gruppenpsychotherapeutische Kurzzeittherapie (2–9 Teilnehmer)']))
    expect(cat.some((c) => c.code === '812')).toBe(false)
    const kzt = cat.find((c) => c.code === 'A812' && c.text.includes('Kurzzeittherapie, Einzel'))!
    repo.upsertCatalogItem({ ...kzt, text: 'KZT einzeln (analog Nr. 812 GOÄ)' })
    expect(repo.listCatalog().filter((c) => c.code === 'A812')).toHaveLength(4)
    repo.close()
  })
  it('alte Datenbank: Katalog wird umgebaut, unveränderte 812 ersetzt, eigene Einträge bleiben', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { DatabaseSync } = await import('node:sqlite')
    const file = join(mkdtempSync(join(tmpdir(), 'gop-')), 'alt.sqlite')
    const old = new DatabaseSync(file)
    old.exec(`CREATE TABLE catalog_item (id INTEGER PRIMARY KEY, code TEXT NOT NULL, schedule TEXT NOT NULL DEFAULT 'GOP', text TEXT NOT NULL,
      points INTEGER, default_factor TEXT, fixed_cents INTEGER, UNIQUE(schedule, code));
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO settings VALUES('catalog_version','1');
      INSERT INTO catalog_item(code,schedule,text,points,default_factor) VALUES('812','GOP','Notfallbehandlung bei akuter Dekompensation oder Suizidversuch',500,'2.3');
      INSERT INTO catalog_item(code,schedule,text,points,default_factor) VALUES('999','FREI','Eigene Leistung',100,'1.0');`)
    old.close()
    const repo = new Repo(file, undefined, { demo: true, numberScope: 'practice' })
    const cat = repo.listCatalog()
    expect(cat.some((c) => c.code === '812')).toBe(false)
    expect(cat.some((c) => c.code === '999')).toBe(true)
    expect(cat.filter((c) => c.code === 'A812')).toHaveLength(4)
    repo.close()
  })
})

describe('Gestaltung pro Rechnung', () => {
  it('überschreibt Texte, Spalten und Farbe nur für diese Rechnung und friert beim Abschließen ein', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { join } = await import('node:path')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    const inv = repo.getInvoice(id)
    repo.updateDraft({ ...inv, design: { texts: { intro: 'Für die Begutachtung berechne ich:' }, columns: { points: true }, accent: '#8c2f4a' } })
    const d = repo.getInvoice(id)
    expect(d.design).toEqual({ texts: { intro: 'Für die Begutachtung berechne ich:' }, columns: { points: true }, accent: '#8c2f4a' })
    const opts = repo.renderOptions(d)
    expect(opts.accent).toBe('#8c2f4a')
    expect(opts.design.columns.points).toBe(true)
    const html = await renderInvoiceHtml(d, layout, opts)
    expect(html).toContain('Für die Begutachtung berechne ich:')
    // andere Rechnungen bleiben beim Standard
    const other = repo.copy(id, '2026-12-11')
    expect(repo.renderOptions(repo.getInvoice(other)).design.texts.intro).toBe('Für die Begutachtung berechne ich:') // Kopie übernimmt die Abweichung
    const fresh = repo.createInvoice({ date: '2026-12-11', issuerId: d.issuer.id, customerId: d.customer.id, diagnosis: '', lines: d.lines })
    expect(repo.renderOptions(repo.getInvoice(fresh)).design.texts.intro).toBeUndefined()
    // Zurücksetzen
    repo.updateDraft({ ...repo.getInvoice(other), design: {} })
    expect(repo.getInvoice(other).design).toBeUndefined()
    // Abschließen friert ein: spätere Änderung des Standards ändert die Rechnung nicht
    repo.finalize(id)
    repo.setDesign({ ...repo.getDesign(), font: 'classic', columns: { code: false, points: false, factor: false } })
    const fin = repo.renderOptions(repo.getInvoice(id))
    expect(fin.design.font).toBe('modern')
    expect(fin.design.columns).toEqual({ code: true, points: true, factor: true })
    expect(fin.accent).toBe('#8c2f4a')
    repo.close()
  })
})

describe('Schriftgröße Überschrift und Praxisname', () => {
  it('Standard 13 pt, einstellbar in Gestaltung und pro Rechnung', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const { mergeDesign } = await import('../core/design')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    expect(repo.getDesign()).toMatchObject({ titleSize: 13, practiceSize: 13 })
    // alte Einstellung ohne Werte: 1,3 × Grundschrift wie bisher
    expect(mergeDesign({ fontSize: 11 })).toMatchObject({ titleSize: 14.5, practiceSize: 14.5 })
    repo.setDesign({ ...repo.getDesign(), titleSize: 16, practiceSize: 18 })
    const id = repo.listInvoices()[0].id
    let html = await renderInvoiceHtml(repo.getInvoice(id), layout, repo.renderOptions(repo.getInvoice(id)))
    expect(html).toContain('--title-size:16pt;--practice-size:18pt;')
    repo.updateDraft({ ...repo.getInvoice(id), design: { titleSize: 20 } })
    const inv = repo.getInvoice(id)
    expect(inv.design).toEqual({ titleSize: 20 })
    html = await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))
    expect(html).toContain('--title-size:20pt;--practice-size:18pt;')
    repo.close()
  })
})

describe('Überschrift mit Rechnungsnummer', () => {
  it('Standard „Rechnung {{nummer}}“, pro Rechnung als Text änderbar', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    let inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<h1>Rechnung 2-2026</h1>')
    repo.updateDraft({ ...inv, design: { texts: { title: 'Honorarrechnung Nr. {{nummer}}' } } })
    inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<h1>Honorarrechnung Nr. 2-2026</h1>')
    repo.close()
  })
})

describe('Zeitraum ausblenden', () => {
  it('Standard sichtbar, pro Rechnung ausblendbar', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    let inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<span>Zeitraum</span>')
    repo.updateDraft({ ...inv, design: { showPeriod: false } })
    inv = repo.getInvoice(id)
    expect(inv.design).toEqual({ showPeriod: false })
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).not.toContain('<span>Zeitraum</span>')
    repo.close()
  })
})

describe('Briefkopf als Block', () => {
  it('Block links/rechts als Standard und pro Rechnung', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    repo.setDesign({ ...repo.getDesign(), headerAlign: 'block-right' })
    expect(repo.getDesign().headerAlign).toBe('block-right')
    const id = repo.listInvoices()[0].id
    let inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<header class="align-block-right')
    repo.updateDraft({ ...inv, design: { headerAlign: 'block-left' } })
    inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<header class="align-block-left')
    repo.close()
  })
})

describe('Schriftstärke im Briefkopf', () => {
  it('Praxisname fett, Name normal als Standard; einstellbar und pro Rechnung', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    expect(repo.getDesign()).toMatchObject({ practiceWeight: 'bold', nameWeight: 'normal' })
    const id = repo.listInvoices()[0].id
    let inv = repo.getInvoice(id)
    let html = await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))
    expect(html).toContain('--practice-weight:700;--name-weight:400;')
    expect(html).toContain('<span class="who">')
    repo.setDesign({ ...repo.getDesign(), practiceWeight: 'semibold', nameWeight: 'semibold' })
    repo.updateDraft({ ...inv, design: { nameWeight: 'bold' } })
    inv = repo.getInvoice(id)
    html = await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))
    expect(html).toContain('--practice-weight:600;--name-weight:700;')
    expect(html).toContain('<span class="who strong">')
    expect(html).toContain('<span class="role">')
    repo.setDesign({ ...repo.getDesign(), roleWeight: 'bold', senderSize: 9, footerSize: 8 })
    html = await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))
    expect(html).toContain('<span class="role strong">')
    expect(html).toContain('--role-weight:700;--sender-size:9pt;--footer-size:8pt;')
    expect(html).toContain('font: 8pt/1.45')
    repo.close()
  })
})

describe('Praxistext im Briefkopf ausblenden', () => {
  it('Standard sichtbar, in Gestaltung und pro Rechnung ausblendbar; Adresse bleibt', async () => {
    const { loadLayout } = await import('../core/layout')
    const { renderInvoiceHtml } = await import('../core/render')
    const layout = loadLayout(join(__dirname, '../../layouts/modern'))
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const id = repo.listInvoices()[0].id
    let inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<span class="who')
    repo.setDesign({ ...repo.getDesign(), showBrandText: false })
    let html = await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))
    expect(html).not.toContain('<span class="who')
    expect(html).toContain('<div class="hdr-r">')
    repo.updateDraft({ ...inv, design: { showBrandText: true } })
    inv = repo.getInvoice(id)
    expect(await renderInvoiceHtml(inv, layout, repo.renderOptions(inv))).toContain('<span class="who')
    repo.close()
  })
})

describe('Rechnungsnummer von Hand', () => {
  it('ändert die Nummer im Entwurf, prüft Duplikate und zählt sinnvoll weiter', async () => {
    const { parseCounter } = await import('../core/numbering')
    expect(parseCounter('{n}-{yyyy}', '7-2026', '2026-12-11')).toBe(7)
    expect(parseCounter('RE-{yy}{mm}-{n:2}', 'RE-2612-05', '2026-12-11')).toBe(5)
    expect(parseCounter('{n}-{yyyy}', 'Sonder-1', '2026-12-11')).toBeNull()
    const repo = new Repo(':memory:', undefined, { demo: true, numberScope: 'practice' })
    const a = repo.getInvoice(repo.listInvoices()[0].id) // 2-2026
    const b = repo.createInvoice({ date: '2026-12-10', issuerId: a.issuer.id, customerId: a.customer.id, diagnosis: '', lines: a.lines }) // 3-2026
    expect(() => repo.updateDraft({ ...repo.getInvoice(b), number: '2-2026' })).toThrow(/schon vergeben/)
    expect(() => repo.updateDraft({ ...repo.getInvoice(b), number: 'a/b' })).toThrow(/Zeichen/)
    repo.updateDraft({ ...repo.getInvoice(b), number: '10-2026' })
    expect(repo.getInvoice(b).number).toBe('10-2026')
    const c = repo.createInvoice({ date: '2026-12-11', issuerId: a.issuer.id, customerId: a.customer.id, diagnosis: '', lines: a.lines })
    expect(repo.getInvoice(c).number).toBe('11-2026')
    repo.updateDraft({ ...repo.getInvoice(c), number: 'Gutachten-A' }) // passt nicht zum Format: Zähler bleibt
    const d = repo.createInvoice({ date: '2026-12-11', issuerId: a.issuer.id, customerId: a.customer.id, diagnosis: '', lines: a.lines })
    expect(repo.getInvoice(d).number).toBe('12-2026')
    repo.finalize(d)
    expect(() => repo.updateDraft({ ...repo.getInvoice(d), number: '99-2026' })).toThrow(/Fertige/)
    repo.close()
  })
})

describe('Neuinstallation', () => {
  it('startet mit leeren Stammdaten, ohne Empfänger und ohne Rechnung', () => {
    const repo = new Repo(':memory:', undefined, { numberScope: 'practice' })
    const i = repo.getIssuer()
    expect([i.practice, i.name, i.role, i.street, i.city, i.iban, i.taxNo]).toEqual(['', '', '', '', '', '', ''])
    expect(repo.listInvoices()).toEqual([])
    expect(repo.listCatalog().length).toBeGreaterThan(0)
    repo.close()
  })

  it('lässt eine bestehende Datenbank unverändert', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'gopilot-')), 'alt.sqlite')
    const demo = new Repo(file, undefined, { demo: true, numberScope: 'practice' })
    const name = demo.getIssuer().name
    demo.close()
    const again = new Repo(file)
    expect(again.getIssuer().name).toBe(name)
    expect(again.listInvoices().length).toBe(1)
    again.close()
  })

  it('verlangt Stammdaten vor dem Abschließen', () => {
    const repo = new Repo(':memory:', undefined, { numberScope: 'practice' })
    expect(repo.checkFinalizable({ issuer: repo.getIssuer(), lines: [], customer: { lastName: 'X', street: 'a', city: 'b' } } as never)).toContain('Die Stammdaten der Praxis fehlen (Rubrik Stammdaten).')
    repo.close()
  })
})
