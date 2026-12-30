import { DatabaseSync } from 'node:sqlite'
import type { CatalogItem, Customer, Invoice, InvoiceLine, Issuer, TaxSetting } from '../core/types'
import { DEFAULT_TAX, normalizeTax, vatCents } from '../core/tax'
import { emptyIssuer, seedCatalog, seedCustomer, seedIssuer, seedLines } from '../core/seed'
import { REMOVED_STANDARD, standardCatalog, STANDARD_CATALOG_VERSION } from '../core/gop-catalog'
import { formatInvoiceNumber, nextCounter, normalizePatientNo, parseCounter, validateInvoiceNumber } from '../core/numbering'
import { lineCents } from '../core/calc'
import { DEFAULT_PACKAGES, normalizePackages, type ServicePackage } from '../core/packages'
import { decField, encField, isEncrypted } from './crypto'
import { DEFAULT_ACCENT, normalizeHex } from '../core/color'
import { applyInvoiceDesign, cleanInvoiceDesign, MAX_LOGO_BYTES, mergeDesign, validateNumberPattern, type Design, type InvoiceDesign } from '../core/design'

const lineCentsSafe = (l: InvoiceLine): number => lineCents(l)

const SCHEMA = `
CREATE TABLE IF NOT EXISTS issuer (
  id INTEGER PRIMARY KEY, practice TEXT NOT NULL, name TEXT NOT NULL, role TEXT, street TEXT, city TEXT, place TEXT,
  phone TEXT, fax TEXT, email TEXT, tax_no TEXT, bsnr TEXT, lanr TEXT,
  bank_name TEXT, account_holder TEXT, iban TEXT, bic TEXT
);
CREATE TABLE IF NOT EXISTS customer (
  id INTEGER PRIMARY KEY, salutation TEXT, first_name TEXT, last_name TEXT NOT NULL,
  street TEXT, city TEXT, diagnosis TEXT, patient_no TEXT
);
CREATE TABLE IF NOT EXISTS catalog_item (
  id INTEGER PRIMARY KEY, code TEXT NOT NULL, schedule TEXT NOT NULL DEFAULT 'GOP', text TEXT NOT NULL,
  points INTEGER, default_factor TEXT, fixed_cents INTEGER, UNIQUE(schedule, code, text)
);
CREATE TABLE IF NOT EXISTS invoice (
  id INTEGER PRIMARY KEY, number TEXT NOT NULL, date TEXT NOT NULL, due_days INTEGER NOT NULL DEFAULT 14,
  status TEXT NOT NULL DEFAULT 'draft', layout_id TEXT NOT NULL DEFAULT 'modern', diagnosis TEXT,
  issuer_id INTEGER NOT NULL REFERENCES issuer(id), customer_id INTEGER NOT NULL REFERENCES customer(id),
  snapshot TEXT -- eingefrorene Rechnung (JSON), sobald final
);
CREATE TABLE IF NOT EXISTS invoice_line (
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoice(id) ON DELETE CASCADE, pos INTEGER NOT NULL,
  service_date TEXT NOT NULL, code TEXT NOT NULL, text TEXT NOT NULL, points INTEGER, factor TEXT, fixed_cents INTEGER,
  justification TEXT, page_break INTEGER NOT NULL DEFAULT 0, pkg_id TEXT, pkg_name TEXT
);
CREATE TABLE IF NOT EXISTS text_block (key TEXT PRIMARY KEY, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

type Row = Record<string, unknown>

const toIssuer = (r: Row): Issuer => ({
  id: r.id as number, practice: r.practice as string, name: r.name as string, role: r.role as string,
  street: r.street as string, city: r.city as string, place: r.place as string, phone: r.phone as string,
  fax: r.fax as string, email: (r.email as string) ?? '', taxNo: r.tax_no as string, bsnr: r.bsnr as string,
  lanr: r.lanr as string, bankName: r.bank_name as string, accountHolder: r.account_holder as string,
  iban: r.iban as string, bic: r.bic as string
})
/** Felder mit Gesundheits- bzw. Personendaten, die verschlüsselt gespeichert werden. */
const CUSTOMER_SECRET = ['title', 'first_name', 'last_name', 'street', 'city', 'diagnosis', 'patient_no'] as const
const toCatalog = (r: Row): CatalogItem => ({
  id: r.id as number, code: r.code as string, schedule: r.schedule as CatalogItem['schedule'], text: r.text as string,
  points: r.points as number | null, defaultFactor: r.default_factor as string | null, fixedCents: r.fixed_cents as number | null
})

export interface InvoiceSettings {
  numberPattern: string
  numberScope: 'patient' | 'practice'
  defaultDueDays: number
  defaultTax: TaxSetting
  nextNumber: string
  lastCounter: number
  lastYear: number
}

export interface InvoiceSummary {
  id: number
  number: string
  date: string
  status: string
  kind: string
  archived: boolean
  customerName: string
  patientNo: string
  totalCents: number
}

export class Repo {
  readonly db: DatabaseSync

  private readonly key: Buffer | null

  /**
   * @param key Datenschlüssel (32 Byte). Ohne Schlüssel bleibt alles Klartext (Tests, alte Versionen).
   * @param opts.demo Neue Datenbank mit Beispiel-Praxis, -Empfänger und -Rechnung füllen (Tests, Demo).
   * @param opts.numberScope Nummernkreis festlegen (Tests).
   *   Ohne demo startet eine neue Datenbank mit leeren Stammdaten. Bestehende Datenbanken bleiben unverändert.
   */
  constructor(file: string, key?: Buffer, opts: { demo?: boolean; numberScope?: 'patient' | 'practice' } = {}) {
    this.key = key ?? null
    this.db = new DatabaseSync(file)
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')
    this.db.exec(SCHEMA)
    this.migrate()
    if (opts.numberScope) this.setSetting('number_scope', opts.numberScope)
    this.seedIfEmpty(opts.demo === true)
    this.ensureStandardCatalog()
    this.encryptExisting()
  }

  /** true, wenn noch nicht verschlüsselte Personendaten in der Datenbank liegen. */
  isPlaintext(): boolean {
    if (this.setting('encryption', '') === 'v1') return false
    return (this.db.prepare("SELECT COUNT(*) AS n FROM customer").get() as Row).n as number > 0
  }

  /** Konsistente Kopie der Datenbank (auch bei WAL). */
  backupTo(path: string): void {
    this.db.prepare('VACUUM INTO ?').run(path)
  }

  get encrypted(): boolean {
    return this.key != null
  }

  private e(v: string | null | undefined): string {
    return this.key ? encField(this.key, v) : v ?? ''
  }

  private d(v: unknown): string {
    if (!isEncrypted(v)) return (v as string) ?? ''
    if (!this.key) throw new Error('Die Daten sind verschlüsselt, der Schlüssel fehlt.')
    return decField(this.key, v)
  }

  private toCustomer(r: Row): Customer {
    return {
      id: r.id as number, salutation: (r.salutation as string | null) ?? '', title: this.d(r.title), firstName: this.d(r.first_name),
      lastName: this.d(r.last_name), street: this.d(r.street), city: this.d(r.city), diagnosis: this.d(r.diagnosis),
      ...(r.patient_no ? { patientNo: this.d(r.patient_no) } : {})
    }
  }

  /** Stellt Klartext-Bestandsdaten einmalig auf Verschlüsselung um und prüft danach jeden Wert. */
  private encryptExisting(): void {
    if (!this.key || this.setting('encryption', '') === 'v1') return
    this.tx(() => {
      for (const r of this.db.prepare('SELECT * FROM customer').all() as Row[]) {
        const vals = CUSTOMER_SECRET.map((c) => this.e(r[c] as string))
        this.db.prepare(`UPDATE customer SET ${CUSTOMER_SECRET.map((c) => `${c}=?`).join(', ')} WHERE id=?`).run(...vals, r.id as number)
      }
      for (const r of this.db.prepare('SELECT id, diagnosis, snapshot FROM invoice').all() as Row[]) {
        this.db.prepare('UPDATE invoice SET diagnosis=?, snapshot=? WHERE id=?')
          .run(this.e(r.diagnosis as string), r.snapshot ? this.e(r.snapshot as string) : null, r.id as number)
      }
      // Gegenprobe: alles muss sich wieder entschlüsseln lassen, sonst Rollback.
      for (const r of this.db.prepare('SELECT * FROM customer').all() as Row[]) this.toCustomer(r)
      for (const r of this.db.prepare('SELECT diagnosis, snapshot FROM invoice').all() as Row[]) { this.d(r.diagnosis); if (r.snapshot) JSON.parse(this.d(r.snapshot)) }
      this.setSetting('encryption', 'v1')
    })
  }

  /** Ergänzt fehlende Ziffern des Standardkatalogs, ohne eigene Einträge zu überschreiben. */
  private ensureStandardCatalog(): void {
    if (Number(this.setting('catalog_version', '0')) >= STANDARD_CATALOG_VERSION) return
    this.tx(() => {
      // Ersetzte Standardeinträge entfernen, aber nur wenn unverändert (eigene Texte bleiben).
      const del = this.db.prepare("DELETE FROM catalog_item WHERE schedule = 'GOP' AND code = ? AND text = ?")
      for (const r of REMOVED_STANDARD) del.run(r.code, r.text)
      this.insertCatalogIfMissing(standardCatalog)
      this.setSetting('catalog_version', String(STANDARD_CATALOG_VERSION))
    })
  }

  private insertCatalogIfMissing(items: Omit<CatalogItem, 'id'>[]): void {
    const ins = this.db.prepare(
      `INSERT INTO catalog_item(code,schedule,text,points,default_factor,fixed_cents) VALUES(?,?,?,?,?,?)
       ON CONFLICT(schedule, code, text) DO NOTHING`
    )
    for (const c of items) ins.run(c.code, c.schedule, c.text, c.points, c.defaultFactor, c.fixedCents)
  }

  /** Ergänzt Spalten in bestehenden Datenbanken. */
  private migrate(): void {
    // Katalog: dieselbe Ziffer darf mit verschiedenen Texten vorkommen (z. B. A812 Sprechstunde/Akut/KZT).
    const cat = this.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='catalog_item'").get() as Row | undefined
    if (cat && /UNIQUE\(schedule, code\)/.test(cat.sql as string)) {
      this.db.exec(`BEGIN;
        CREATE TABLE catalog_item_new (
          id INTEGER PRIMARY KEY, code TEXT NOT NULL, schedule TEXT NOT NULL DEFAULT 'GOP', text TEXT NOT NULL,
          points INTEGER, default_factor TEXT, fixed_cents INTEGER, UNIQUE(schedule, code, text));
        INSERT INTO catalog_item_new SELECT id, code, schedule, text, points, default_factor, fixed_cents FROM catalog_item;
        DROP TABLE catalog_item;
        ALTER TABLE catalog_item_new RENAME TO catalog_item;
        COMMIT;`)
    }
    const cols = new Set((this.db.prepare('PRAGMA table_info(invoice)').all() as Row[]).map((r) => r.name as string))
    const add = (name: string, type: string) => { if (!cols.has(name)) this.db.exec(`ALTER TABLE invoice ADD COLUMN ${name} ${type}`) }
    add('kind', "TEXT NOT NULL DEFAULT 'invoice'")
    add('ref_number', 'TEXT')
    add('finalized_at', 'TEXT')
    add('paid_at', 'TEXT')
    add('pdf_path', 'TEXT')
    add('archived', 'INTEGER NOT NULL DEFAULT 0')
    add('tax', 'TEXT')
    add('design', 'TEXT')
    add('patient_seq', 'INTEGER')
    const ccols = new Set((this.db.prepare('PRAGMA table_info(customer)').all() as Row[]).map((r) => r.name as string))
    if (!ccols.has('title')) this.db.exec("ALTER TABLE customer ADD COLUMN title TEXT NOT NULL DEFAULT ''")
    if (!ccols.has('patient_no')) this.db.exec('ALTER TABLE customer ADD COLUMN patient_no TEXT')
    const lcols = new Set((this.db.prepare('PRAGMA table_info(invoice_line)').all() as Row[]).map((r) => r.name as string))
    if (!lcols.has('page_break')) this.db.exec('ALTER TABLE invoice_line ADD COLUMN page_break INTEGER NOT NULL DEFAULT 0')
    if (!lcols.has('pkg_id')) this.db.exec('ALTER TABLE invoice_line ADD COLUMN pkg_id TEXT; ALTER TABLE invoice_line ADD COLUMN pkg_name TEXT')
    // Nummernkreis pro Patient: dieselbe Nummer darf bei verschiedenen Patienten vorkommen.
    const isql = (this.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='invoice'").get() as Row).sql as string
    if (/number TEXT NOT NULL UNIQUE/.test(isql)) {
      this.db.exec('PRAGMA foreign_keys = OFF')
      try {
        this.db.exec(`BEGIN;
          ${isql.replace('number TEXT NOT NULL UNIQUE', 'number TEXT NOT NULL').replace(/^CREATE TABLE\s+"?invoice"?/, 'CREATE TABLE invoice_new')};
          INSERT INTO invoice_new SELECT * FROM invoice;
          DROP TABLE invoice;
          ALTER TABLE invoice_new RENAME TO invoice;
          COMMIT;`)
      } catch (e) { this.db.exec('ROLLBACK'); throw e } finally { this.db.exec('PRAGMA foreign_keys = ON') }
    }
  }

  /** Transaktion über SAVEPOINT, daher auch verschachtelt nutzbar. */
  private tx<T>(fn: () => T): T {
    const name = `sp${++this.txDepth}`
    this.db.exec(`SAVEPOINT ${name}`)
    try {
      const out = fn()
      this.db.exec(`RELEASE ${name}`)
      return out
    } catch (e) {
      this.db.exec(`ROLLBACK TO ${name}`)
      this.db.exec(`RELEASE ${name}`)
      throw e
    } finally {
      this.txDepth--
    }
  }
  private txDepth = 0

  close(): void {
    this.db.close()
  }

  private setting(key: string, fallback: string): string {
    const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined
    return (r?.value as string) ?? fallback
  }

  private setSetting(key: string, value: string): void {
    this.db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
  }

  private seedIfEmpty(demo: boolean): void {
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM issuer').get() as Row).n as number
    if (n > 0) return
    const i = demo ? seedIssuer : emptyIssuer
    const issuerId = Number(this.db.prepare(
      `INSERT INTO issuer(practice,name,role,street,city,place,phone,fax,email,tax_no,bsnr,lanr,bank_name,account_holder,iban,bic)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(i.practice, i.name, i.role, i.street, i.city, i.place, i.phone, i.fax, i.email, i.taxNo, i.bsnr, i.lanr,
      i.bankName, i.accountHolder, i.iban, i.bic).lastInsertRowid)
    this.insertCatalogIfMissing(seedCatalog)
    this.setSetting('number_pattern', '{n}-{yyyy}')
    if (!demo) return
    const c = seedCustomer
    const customerId = this.createCustomer(c)
    this.setSetting('number_counter', '1')
    this.setSetting('number_year', '2026')
    this.createInvoice({ date: '2026-12-09', issuerId, customerId, diagnosis: c.diagnosis, lines: seedLines })
  }

  /** Vergibt die nächste Nummer und legt einen Entwurf an. */
  createInvoice(input: { date: string; issuerId: number; customerId: number; diagnosis: string; lines: InvoiceLine[]; layoutId?: string; dueDays?: number; tax?: TaxSetting; design?: InvoiceDesign; practiceNumber?: boolean }): number {
    const c = this.db.prepare('SELECT patient_no FROM customer WHERE id = ?').get(input.customerId) as Row | undefined
    const patientNo = c?.patient_no ? this.d(c.patient_no) : ''
    // Pro Patient; Ausnahme: Storno einer Rechnung ohne Patienten-Nr. läuft im Praxis-Nummernkreis.
    if (this.numberScope() === 'patient' && !(input.practiceNumber && !normalizePatientNo(patientNo))) {
      const number = this.patientNumber(-1, patientNo, input.date)
      return this.tx(() => this.insertInvoice(number, input))
    }
    const pattern = this.setting('number_pattern', '{n}-{yyyy}')
    let counter = nextCounter(Number(this.setting('number_counter', '0')), Number(this.setting('number_year', '0')), input.date, pattern)
    let number = formatInvoiceNumber(pattern, counter, input.date)
    // Nach einem Formatwechsel könnte eine Nummer schon vergeben sein: dann weiterzählen.
    const taken = this.db.prepare('SELECT 1 FROM invoice WHERE number = ?')
    while (taken.get(number)) number = formatInvoiceNumber(pattern, ++counter, input.date)
    return this.tx(() => {
      const id = this.insertInvoice(number, input)
      this.setSetting('number_counter', String(counter))
      this.setSetting('number_year', input.date.slice(0, 4))
      return id
    })
  }

  private insertInvoice(number: string, input: Parameters<Repo['createInvoice']>[0]): number {
    const id = Number(this.db.prepare(
      'INSERT INTO invoice(number,date,due_days,layout_id,diagnosis,issuer_id,customer_id,tax,design) VALUES(?,?,?,?,?,?,?,?,?)'
    ).run(number, input.date, input.dueDays ?? this.getDefaultDueDays(), input.layoutId ?? 'modern', this.e(input.diagnosis), input.issuerId, input.customerId,
      JSON.stringify(normalizeTax(input.tax ?? this.getDefaultTax())), this.designJson(input.design)).lastInsertRowid)
    this.replaceLines(id, input.lines)
    return id
  }

  /** 'patient': jeder Patient hat seinen eigenen Nummernkreis (1-2026, 2-2026 …); 'practice': einer für die ganze Praxis. */
  numberScope(): 'patient' | 'practice' {
    return this.setting('number_scope', 'patient') === 'practice' ? 'practice' : 'patient'
  }

  /** Alle Belege (auch Storno) mit Patienten-Nr. Verschlüsselt, daher Abgleich hier statt in SQL. */
  private patientDocs(p: string, exceptId: number): { id: number; number: string; date: string }[] {
    if (!p) return []
    return (this.db.prepare('SELECT i.id, i.number, i.date, c.patient_no FROM invoice i JOIN customer c ON c.id = i.customer_id WHERE c.patient_no IS NOT NULL').all() as Row[])
      .filter((r) => r.id !== exceptId && normalizePatientNo(this.d(r.patient_no)) === p)
      .map((r) => ({ id: r.id as number, number: r.number as string, date: r.date as string }))
  }

  /**
   * Nächste Nummer im Nummernkreis des Patienten: höchster Zähler seiner Belege + 1
   * (bei Format mit Jahr nur Belege desselben Jahres). Ohne Patienten-Nr.: erste Nummer, vorläufig.
   */
  patientNumber(invoiceId: number, patientNo: string | undefined, date: string): string {
    const pattern = this.setting('number_pattern', '{n}-{yyyy}')
    const yearly = /\{yy(yy)?\}/.test(pattern)
    const docs = this.patientDocs(normalizePatientNo(patientNo), invoiceId)
    const counters = docs.filter((r) => !yearly || r.date.slice(0, 4) === date.slice(0, 4)).map((r) => parseCounter(pattern, r.number, r.date) ?? 0)
    let n = Math.max(0, ...counters) + 1
    const taken = new Set(docs.map((r) => r.number))
    while (taken.has(formatInvoiceNumber(pattern, n, date))) n++
    return formatInvoiceNumber(pattern, n, date)
  }

  /** Ist die Nummer schon vergeben? Pro Patient nur bei diesem Patienten, sonst praxisweit. */
  private numberTaken(number: string, invoiceId: number, patientNo: string | undefined): boolean {
    const p = normalizePatientNo(patientNo)
    if (this.numberScope() === 'patient') return this.patientDocs(p, invoiceId).some((r) => r.number === number)
    return !!this.db.prepare('SELECT 1 FROM invoice WHERE number = ? AND id <> ?').get(number, invoiceId)
  }

  replaceLines(invoiceId: number, lines: InvoiceLine[]): void {
    this.db.prepare('DELETE FROM invoice_line WHERE invoice_id = ?').run(invoiceId)
    const ins = this.db.prepare(
      'INSERT INTO invoice_line(invoice_id,pos,service_date,code,text,points,factor,fixed_cents,justification,page_break,pkg_id,pkg_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)'
    )
    lines.forEach((l, pos) => ins.run(invoiceId, pos, l.serviceDate, l.code, l.text, l.points, l.factor, l.fixedCents, l.justification ?? null, l.pageBreak ? 1 : 0, l.pkg ?? null, l.pkg ? l.pkgName ?? null : null))
  }

  /** Speichert Kopf und Positionen eines Entwurfs. Fertige Rechnungen sind gesperrt. */
  updateDraft(inv: Pick<Invoice, 'id' | 'date' | 'dueDays' | 'diagnosis' | 'layoutId' | 'lines' | 'tax' | 'design'> & { customer?: Customer; number?: string }): void {
    const cur = this.db.prepare('SELECT status, number FROM invoice WHERE id = ?').get(inv.id) as Row | undefined
    if (!cur) throw new Error(`Rechnung ${inv.id} nicht gefunden`)
    if (cur.status !== 'draft') throw new Error('Fertige Rechnungen können nicht mehr geändert werden')
    const perPatient = this.numberScope() === 'patient'
    const patientNo = inv.customer ? inv.customer.patientNo : this.getInvoice(inv.id).customer.patientNo
    let number = inv.number?.trim()
    // Pro Patient: Wechselt die Patienten-Nr. und wurde die Nummer nicht von Hand geändert, folgt sie dem neuen Patienten.
    if (perPatient && inv.customer && (number === undefined || number === cur.number)) {
      const before = this.db.prepare('SELECT c.patient_no FROM invoice i JOIN customer c ON c.id = i.customer_id WHERE i.id = ?').get(inv.id) as Row
      if (normalizePatientNo(before.patient_no ? this.d(before.patient_no) : '') !== normalizePatientNo(patientNo)) number = this.patientNumber(inv.id, patientNo, inv.date)
    }
    if (number !== undefined && number !== cur.number) {
      const err = validateInvoiceNumber(number)
      if (err) throw new Error(err)
      if (this.numberTaken(number, inv.id, patientNo)) throw new Error(perPatient && normalizePatientNo(patientNo) ? `Die Rechnungsnummer ${number} ist bei diesem Patienten schon vergeben.` : `Die Rechnungsnummer ${number} ist schon vergeben.`)
    }
    this.tx(() => {
      if (number !== undefined && number !== cur.number) {
        this.db.prepare('UPDATE invoice SET number=? WHERE id=?').run(number, inv.id)
      }
      if (!perPatient && number !== undefined && number !== cur.number) {
        // Passt die Nummer zum Format und liegt sie über dem Zähler, zählt die automatische Vergabe ab dort weiter.
        const pattern = this.setting('number_pattern', '{n}-{yyyy}')
        const n = parseCounter(pattern, number, inv.date)
        const year = Number(inv.date.slice(0, 4))
        const lastYear = Number(this.setting('number_year', '0'))
        const counter = Number(this.setting('number_counter', '0'))
        const yearly = /\{yy(yy)?\}/.test(pattern)
        if (n != null && (yearly ? year > lastYear || (year === lastYear && n > counter) : n > counter)) {
          this.setSetting('number_counter', String(n))
          this.setSetting('number_year', String(year))
        }
      }
      this.db.prepare('UPDATE invoice SET date=?, due_days=?, diagnosis=?, layout_id=? WHERE id=?')
        .run(inv.date, inv.dueDays, this.e(inv.diagnosis), inv.layoutId, inv.id)
      this.replaceLines(inv.id, inv.lines)
      if ('design' in inv) this.db.prepare('UPDATE invoice SET design=? WHERE id=?').run(this.designJson(inv.design), inv.id)
      if (inv.tax) this.db.prepare('UPDATE invoice SET tax=? WHERE id=?').run(JSON.stringify(normalizeTax(inv.tax)), inv.id)
      if (inv.customer) this.updateCustomer({ ...inv.customer, diagnosis: inv.diagnosis })
    })
  }

  /** Erster (Standard-)Rechnungssteller. */
  getIssuer(): Issuer {
    return toIssuer(this.db.prepare('SELECT * FROM issuer ORDER BY id LIMIT 1').get() as Row)
  }

  updateIssuer(i: Issuer): void {
    this.db.prepare(
      `UPDATE issuer SET practice=?, name=?, role=?, street=?, city=?, place=?, phone=?, fax=?, email=?, tax_no=?, bsnr=?, lanr=?,
         bank_name=?, account_holder=?, iban=?, bic=? WHERE id=?`
    ).run(i.practice, i.name, i.role, i.street, i.city, i.place, i.phone, i.fax, i.email, i.taxNo, i.bsnr, i.lanr,
      i.bankName, i.accountHolder, i.iban, i.bic, i.id)
  }

  createCustomer(c: Omit<Customer, 'id'>): number {
    return Number(this.db.prepare(
      'INSERT INTO customer(salutation,title,first_name,last_name,street,city,diagnosis,patient_no) VALUES(?,?,?,?,?,?,?,?)'
    ).run(c.salutation, this.e(c.title), this.e(c.firstName), this.e(c.lastName), this.e(c.street), this.e(c.city), this.e(c.diagnosis), this.patientNoValue(c.patientNo)).lastInsertRowid)
  }

  updateCustomer(c: Customer): void {
    this.db.prepare('UPDATE customer SET salutation=?, title=?, first_name=?, last_name=?, street=?, city=?, diagnosis=?, patient_no=? WHERE id=?')
      .run(c.salutation, this.e(c.title), this.e(c.firstName), this.e(c.lastName), this.e(c.street), this.e(c.city), this.e(c.diagnosis), this.patientNoValue(c.patientNo), c.id)
  }

  private patientNoValue(p: string | undefined): string | null {
    const v = normalizePatientNo(p)
    return v ? this.e(v) : null
  }

  /** Alle Rechnungen (ohne Stornorechnungen) mit ihrer Patienten-Nr. Verschlüsselt, daher Abgleich hier statt in SQL. */
  private patientInvoices(): { id: number; date: string; status: string; seq: number | null; patientNo: string; customer: Row }[] {
    return (this.db.prepare(
      `SELECT i.id, i.date, i.status, i.patient_seq, c.* , i.id AS inv_id FROM invoice i JOIN customer c ON c.id = i.customer_id
       WHERE i.kind <> 'storno' AND c.patient_no IS NOT NULL`
    ).all() as Row[]).map((r) => ({ id: r.inv_id as number, date: r.date as string, status: r.status as string, seq: (r.patient_seq as number | null) ?? null, patientNo: normalizePatientNo(this.d(r.patient_no)), customer: r }))
      .filter((r) => r.patientNo)
  }

  /**
   * Laufende Nummer einer Rechnung beim Patienten. Abgeschlossene behalten ihre feste Nummer.
   * Ein Entwurf bekommt vorläufig: höchste feste Nummer + 1 + Anzahl älterer Entwürfe desselben Patienten
   * (invoiceId ≤ 0: noch nicht angelegte Rechnung, zählt nach allen Entwürfen).
   * Beim Abschließen zählt nur der Bestand an festen Nummern, so entstehen keine doppelten.
   */
  patientSeq(invoiceId: number, patientNo: string | undefined, final = false): number | undefined {
    const p = normalizePatientNo(patientNo)
    if (!p) return undefined
    const same = this.patientInvoices().filter((r) => r.patientNo === p && r.id !== invoiceId)
    const done = same.filter((r) => r.status !== 'draft')
    const base = Math.max(0, done.length, ...done.map((r) => r.seq ?? 0))
    if (final) return base + 1
    return base + 1 + same.filter((r) => r.status === 'draft' && (invoiceId <= 0 || r.id < invoiceId)).length
  }

  /** Letzte Anschrift eines Patienten (für „Daten übernehmen“) und die nächste laufende Nummer. */
  findPatient(patientNo: string, invoiceId: number, date?: string): { customer: Omit<Customer, 'id'> | null; seq: number | undefined; count: number; number?: string } {
    const p = normalizePatientNo(patientNo)
    const same = p ? this.patientInvoices().filter((r) => r.patientNo === p && r.id !== invoiceId).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id) : []
    const last = same.at(-1)
    let customer: Omit<Customer, 'id'> | null = null
    if (last) { const { id: _id, ...c } = this.toCustomer(last.customer); customer = c }
    const number = this.numberScope() === 'patient' && p ? this.patientNumber(invoiceId, p, date ?? this.now().slice(0, 10)) : undefined
    return { customer, seq: this.patientSeq(invoiceId, p), count: same.length, number }
  }

  private now(): string {
    return new Date().toISOString()
  }

  /** Prüft, ob ein Entwurf abgeschlossen werden kann. Liefert eine Liste von Problemen (leer = ok). */
  checkFinalizable(inv: Invoice): string[] {
    const problems: string[] = []
    if (!inv.issuer.name.trim()) problems.push('Die Stammdaten der Praxis fehlen (Rubrik Stammdaten).')
    if (inv.lines.length === 0) problems.push('Die Rechnung hat keine Positionen.')
    if (!inv.customer.lastName.trim()) problems.push('Der Name des Empfängers fehlt.')
    if (!inv.customer.street.trim() || !inv.customer.city.trim()) problems.push('Die Anschrift des Empfängers ist unvollständig.')
    if (this.numberScope() === 'patient' && inv.kind !== 'storno') {
      if (!normalizePatientNo(inv.customer.patientNo)) problems.push('Die Patienten-Nr. fehlt. Rechnungsnummern werden pro Patient vergeben.')
      else if (this.numberTaken(inv.number, inv.id, inv.customer.patientNo)) problems.push(`Die Rechnungsnummer ${inv.number} ist bei diesem Patienten schon vergeben.`)
    }
    inv.lines.forEach((l, i) => {
      if (!l.text.trim()) problems.push(`Position ${i + 1}: Leistungstext fehlt.`)
      if (l.fixedCents == null && (l.points == null || !l.factor)) problems.push(`Position ${i + 1}: Punkte und Faktor oder Festpreis fehlen.`)
    })
    return problems
  }

  /** Schließt einen Entwurf ab: Inhalt wird als Snapshot eingefroren und ist danach nicht mehr änderbar. */
  finalize(id: number): Invoice {
    const inv = this.getInvoice(id)
    if (inv.status !== 'draft') throw new Error('Nur Entwürfe können abgeschlossen werden')
    const problems = this.checkFinalizable(inv)
    if (problems.length) throw new Error(problems.join(' '))
    const at = this.now()
    // Gestaltung einfrieren, damit spätere Änderungen in der Rubrik Gestaltung die Rechnung nicht verändern.
    const eff = this.renderOptions(inv)
    const patientSeq = inv.kind === 'storno' || this.numberScope() === 'patient' ? undefined : this.patientSeq(id, inv.customer.patientNo, true)
    const snap: Invoice = { ...inv, patientSeq, status: 'final', finalizedAt: at, design: { ...(inv.design ?? {}), frozen: eff.design, accent: eff.accent } }
    this.db.prepare("UPDATE invoice SET status='final', finalized_at=?, snapshot=?, patient_seq=? WHERE id=? AND status='draft'").run(at, this.e(JSON.stringify(snap)), patientSeq ?? null, id)
    return this.getInvoice(id)
  }

  setPdfPath(id: number, path: string): void {
    this.db.prepare('UPDATE invoice SET pdf_path=? WHERE id=?').run(path, id)
  }

  /** Markiert eine abgeschlossene Rechnung als bezahlt (oder nimmt das zurück). */
  setPaid(id: number, paid: boolean, date?: string): Invoice {
    const inv = this.getInvoice(id)
    if (paid && inv.status !== 'final') throw new Error('Nur abgeschlossene, offene Rechnungen können als bezahlt markiert werden')
    if (!paid && inv.status !== 'paid') throw new Error('Die Rechnung ist nicht als bezahlt markiert')
    this.db.prepare('UPDATE invoice SET status=?, paid_at=? WHERE id=?').run(paid ? 'paid' : 'final', paid ? (date ?? this.now().slice(0, 10)) : null, id)
    return this.getInvoice(id)
  }

  /**
   * Storniert eine abgeschlossene Rechnung: legt eine abgeschlossene Stornorechnung mit negativen Beträgen an
   * und markiert das Original als storniert. Liefert die ID der Stornorechnung.
   */
  cancel(id: number, today: string): number {
    const orig = this.getInvoice(id)
    if (orig.status !== 'final' && orig.status !== 'paid') throw new Error('Nur abgeschlossene Rechnungen können storniert werden')
    if (orig.kind === 'storno') throw new Error('Eine Stornorechnung kann nicht storniert werden')
    const lines: InvoiceLine[] = orig.lines.map((l) => ({
      ...l, points: null, factor: l.factor, fixedCents: -lineCentsSafe(l)
    }))
    return this.tx(() => {
      const sid = this.createInvoice({ date: today, issuerId: orig.issuer.id, customerId: orig.customer.id, diagnosis: orig.diagnosis, lines, layoutId: orig.layoutId, dueDays: 0, tax: orig.tax ?? { ...DEFAULT_TAX }, design: orig.design, practiceNumber: true })
      this.db.prepare("UPDATE invoice SET kind='storno', ref_number=? WHERE id=?").run(orig.number, sid)
      this.finalize(sid)
      const storno = this.getInvoice(sid)
      this.db.prepare("UPDATE invoice SET status='cancelled', ref_number=? WHERE id=?").run(storno.number, id)
      return sid
    })
  }

  /**
   * Löscht eine Rechnung endgültig, auch abgeschlossene (dann nur mit allowFinal, weil
   * dafür die gesetzliche Aufbewahrungspflicht gilt; die App fragt vorher deutlich nach).
   * War es die zuletzt vergebene Nummer, wird sie wieder frei, damit keine Lücke entsteht.
   * Wird eine Stornorechnung gelöscht, gilt die ursprüngliche Rechnung wieder als offen.
   * Liefert die Nummer, ob sie wieder frei ist, und den Pfad des archivierten PDFs.
   */
  deleteInvoice(id: number, opts: { allowFinal?: boolean } = {}): { number: string; numberFreed: boolean; pdfPath?: string } {
    const r = this.db.prepare('SELECT number, date, status, kind, ref_number, pdf_path, customer_id FROM invoice WHERE id = ?').get(id) as Row | undefined
    if (!r) throw new Error(`Rechnung ${id} nicht gefunden`)
    if (r.status !== 'draft' && !opts.allowFinal) throw new Error('Abgeschlossene Rechnungen sind aufbewahrungspflichtig. Löschen bitte ausdrücklich bestätigen.')
    return this.tx(() => {
      this.db.prepare('DELETE FROM invoice_line WHERE invoice_id = ?').run(id)
      this.db.prepare('DELETE FROM invoice WHERE id = ?').run(id)
      if (r.kind === 'storno' && r.ref_number) {
        this.db.prepare("UPDATE invoice SET status='final', ref_number=NULL WHERE number=? AND status='cancelled' AND ref_number=? AND customer_id=?").run(r.ref_number as string, r.number as string, r.customer_id as number)
      }
      const cust = this.db.prepare('SELECT patient_no FROM customer WHERE id = ?').get(r.customer_id as number) as Row | undefined
      const patientNo = normalizePatientNo(cust?.patient_no ? this.d(cust.patient_no) : '')
      const used = this.db.prepare('SELECT 1 FROM invoice WHERE customer_id = ?').get(r.customer_id as number)
      if (!used) this.db.prepare('DELETE FROM customer WHERE id = ?').run(r.customer_id as number)
      if (this.numberScope() === 'patient' && patientNo) {
        return { number: r.number as string, numberFreed: this.patientNumber(-1, patientNo, r.date as string) === r.number, pdfPath: (r.pdf_path as string) ?? undefined }
      }
      const pattern = this.setting('number_pattern', '{n}-{yyyy}')
      const counter = Number(this.setting('number_counter', '0'))
      const year = this.setting('number_year', '0')
      const date = r.date as string
      const last = counter > 0 && date.slice(0, 4) === year && formatInvoiceNumber(pattern, counter, date) === r.number
      if (last) this.setSetting('number_counter', String(counter - 1))
      return { number: r.number as string, numberFreed: last, pdfPath: (r.pdf_path as string) ?? undefined }
    })
  }

  /** Blendet eine abgeschlossene Rechnung aus der Übersicht aus (oder holt sie zurück). Gelöscht wird nichts. */
  setArchived(id: number, archived: boolean): Invoice {
    const inv = this.getInvoice(id)
    if (inv.status === 'draft') throw new Error('Entwürfe können nicht archiviert werden, nur gelöscht.')
    this.db.prepare('UPDATE invoice SET archived=? WHERE id=?').run(archived ? 1 : 0, id)
    return this.getInvoice(id)
  }

  /** Neue Entwurfsrechnung mit Empfänger und Positionen einer bestehenden Rechnung. */
  copy(id: number, today: string): number {
    const src = this.getInvoice(id)
    const { id: _ignored, ...cust } = src.customer
    const customerId = this.createCustomer(cust)
    const lines = src.kind === 'storno' ? [] : src.lines
    return this.createInvoice({ date: today, issuerId: this.getIssuer().id, customerId, diagnosis: src.diagnosis, lines, layoutId: src.layoutId, dueDays: src.dueDays, tax: src.tax, design: src.design?.frozen ? { ...src.design, frozen: undefined } : src.design })
  }

  listInvoices(): InvoiceSummary[] {
    const taxes = new Map<number, TaxSetting>()
    for (const r of this.db.prepare('SELECT id, tax FROM invoice').all() as Row[]) { const t = this.parseTax(r.tax); if (t) taxes.set(r.id as number, t) }
    const totals = new Map<number, number>()
    for (const l of this.db.prepare('SELECT invoice_id, points, factor, fixed_cents FROM invoice_line').all() as Row[]) {
      let cents = 0
      try {
        cents = lineCents({ serviceDate: '', code: '', text: '', points: l.points as number | null, factor: l.factor as string | null, fixedCents: l.fixed_cents as number | null })
      } catch { /* unvollständige Position im Entwurf */ }
      totals.set(l.invoice_id as number, (totals.get(l.invoice_id as number) ?? 0) + cents)
    }
    return (this.db.prepare(
      `SELECT i.id, i.number, i.date, i.status, i.kind, i.archived, c.title, c.first_name, c.last_name, c.patient_no
       FROM invoice i JOIN customer c ON c.id = i.customer_id ORDER BY i.date DESC, i.id DESC`
    ).all() as Row[]).map((r) => ({
      id: r.id as number, number: r.number as string, date: r.date as string, status: r.status as string,
      kind: r.kind as string, archived: Boolean(r.archived), customerName: [this.d(r.title), this.d(r.first_name), this.d(r.last_name)].filter(Boolean).join(' '), patientNo: r.patient_no ? this.d(r.patient_no) : '', totalCents: this.gross(totals.get(r.id as number) ?? 0, taxes.get(r.id as number))
    }))
  }

  getInvoice(id: number): Invoice {
    const r = this.db.prepare('SELECT * FROM invoice WHERE id = ?').get(id) as Row | undefined
    if (!r) throw new Error(`Rechnung ${id} nicht gefunden`)
    const live = {
      status: r.status as Invoice['status'], kind: (r.kind as Invoice['kind']) ?? 'invoice',
      refNumber: (r.ref_number as string) ?? undefined, finalizedAt: (r.finalized_at as string) ?? undefined,
      paidAt: (r.paid_at as string) ?? undefined, pdfPath: (r.pdf_path as string) ?? undefined,
      archived: Boolean(r.archived)
    }
    if (r.snapshot) return { ...(JSON.parse(this.d(r.snapshot)) as Invoice), ...live }
    const issuer = toIssuer(this.db.prepare('SELECT * FROM issuer WHERE id = ?').get(r.issuer_id as number) as Row)
    const customer = this.toCustomer(this.db.prepare('SELECT * FROM customer WHERE id = ?').get(r.customer_id as number) as Row)
    const lines = (this.db.prepare('SELECT * FROM invoice_line WHERE invoice_id = ? ORDER BY pos').all(id) as Row[]).map((l) => ({
      serviceDate: l.service_date as string, code: l.code as string, text: l.text as string,
      points: l.points as number | null, factor: l.factor as string | null, fixedCents: l.fixed_cents as number | null,
      justification: (l.justification as string) ?? undefined,
      ...(l.page_break ? { pageBreak: true } : {}),
      ...(l.pkg_id ? { pkg: l.pkg_id as string, pkgName: (l.pkg_name as string) ?? undefined } : {})
    }))
    return {
      id, number: r.number as string, date: r.date as string, dueDays: r.due_days as number,
      layoutId: r.layout_id as string, diagnosis: this.d(r.diagnosis), tax: this.parseTax(r.tax), design: this.parseDesign(r.design),
      issuer, customer, lines, ...live,
      ...(r.kind !== 'storno' && customer.patientNo && this.numberScope() === 'practice' ? { patientSeq: this.patientSeq(id, customer.patientNo) } : {})
    }
  }

  listCatalog(): CatalogItem[] {
    return (this.db.prepare('SELECT * FROM catalog_item ORDER BY schedule, CAST(code AS INTEGER), code').all() as Row[]).map(toCatalog)
  }

  /** Gestaltung der Rechnung (Schrift, Logo, Spalten, Texte …), fehlende Werte = Standard. */
  getDesign(): Design {
    try { return mergeDesign(JSON.parse(this.setting('design', '{}'))) } catch { return mergeDesign({}) }
  }

  setDesign(d: Design): Design {
    if (d.logo && d.logo.length > MAX_LOGO_BYTES * 1.37) throw new Error('Das Logo ist zu groß (höchstens 600 KB).')
    const merged = mergeDesign(d)
    this.setSetting('design', JSON.stringify(merged))
    return merged
  }

  getDefaultDueDays(): number {
    return Number(this.setting('default_due_days', '14'))
  }

  getInvoiceSettings(): InvoiceSettings {
    const numberPattern = this.setting('number_pattern', '{n}-{yyyy}')
    const lastCounter = Number(this.setting('number_counter', '0'))
    const lastYear = Number(this.setting('number_year', '0'))
    const today = new Date().toISOString().slice(0, 10)
    const counter = nextCounter(lastCounter, lastYear, today, numberPattern)
    if (this.numberScope() === 'patient') return { numberPattern, numberScope: 'patient', defaultDueDays: this.getDefaultDueDays(), defaultTax: this.getDefaultTax(), nextNumber: formatInvoiceNumber(numberPattern, 1, today), lastCounter: 0, lastYear: 0 }
    return { numberPattern, numberScope: 'practice', defaultDueDays: this.getDefaultDueDays(), defaultTax: this.getDefaultTax(), nextNumber: formatInvoiceNumber(numberPattern, counter, today), lastCounter, lastYear }
  }

  setInvoiceSettings(s: { numberPattern: string; defaultDueDays: number; defaultTax?: TaxSetting; numberScope?: 'patient' | 'practice' }): void {
    const err = validateNumberPattern(s.numberPattern)
    if (err) throw new Error(err)
    const days = Math.round(Number(s.defaultDueDays))
    if (!Number.isFinite(days) || days < 0 || days > 365) throw new Error('Das Zahlungsziel muss zwischen 0 und 365 Tagen liegen.')
    this.setSetting('number_pattern', s.numberPattern.trim())
    if (s.numberScope) this.setSetting('number_scope', s.numberScope)
    this.setSetting('default_due_days', String(days))
    if (s.defaultTax) this.setSetting('default_tax', JSON.stringify(normalizeTax(s.defaultTax)))
  }

  /** Umsatzsteuer für neue Rechnungen (Standard: steuerfrei nach § 4 Nr. 14 UStG). */
  getDefaultTax(): TaxSetting {
    try { return normalizeTax(JSON.parse(this.setting('default_tax', JSON.stringify(DEFAULT_TAX)))) } catch { return { ...DEFAULT_TAX } }
  }

  private designJson(o: InvoiceDesign | undefined): string | null {
    const c = cleanInvoiceDesign(o)
    return c ? JSON.stringify(c) : null
  }

  private parseDesign(v: unknown): InvoiceDesign | undefined {
    if (!v) return undefined
    try { return cleanInvoiceDesign(JSON.parse(v as string)) } catch { return undefined }
  }

  /** Gestaltung und Farbe, mit der diese Rechnung gedruckt wird. */
  renderOptions(inv: Pick<Invoice, 'design'>): { design: Design; accent: string } {
    return applyInvoiceDesign(this.getDesign(), this.getAccent(), inv.design)
  }

  private parseTax(v: unknown): TaxSetting | undefined {
    if (!v) return undefined
    try { return normalizeTax(JSON.parse(v as string)) } catch { return undefined }
  }

  private gross(net: number, tax?: TaxSetting): number {
    return tax?.mode === 'vat' ? net + vatCents(net, tax.rate) : net
  }

  /** Leistungspakete (Standard: Einzeltherapie = 870 + 801). */
  getPackages(): ServicePackage[] {
    try { return normalizePackages(JSON.parse(this.setting('packages', JSON.stringify(DEFAULT_PACKAGES)))) } catch { return DEFAULT_PACKAGES }
  }

  setPackages(list: ServicePackage[]): ServicePackage[] {
    if (list.some((p) => !p.name?.trim())) throw new Error('Jedes Paket braucht einen Namen.')
    if (list.some((p) => !p.items?.length)) throw new Error('Jedes Paket braucht mindestens eine Leistung.')
    const names = list.map((p) => p.name.trim().toLowerCase())
    if (new Set(names).size !== names.length) throw new Error('Zwei Pakete haben denselben Namen.')
    const clean = normalizePackages(list)
    this.setSetting('packages', JSON.stringify(clean))
    return clean
  }

  /** Primärfarbe für Oberfläche und Rechnung (Hex), Standard Petrol. */
  getAccent(): string {
    return this.setting('accent_color', DEFAULT_ACCENT)
  }

  setAccent(hex: string): string {
    const h = normalizeHex(hex)
    if (!h) throw new Error('Ungültige Farbe, bitte als Hex angeben, z. B. #2f6f73')
    this.setSetting('accent_color', h)
    return h
  }

  /**
   * Speichert einen Katalogeintrag. Mit id: genau diesen Eintrag ändern. Ohne id (neu, CSV-Import):
   * gleicher Text oder einziger Eintrag mit dieser Ziffer wird aktualisiert, sonst neu angelegt.
   */
  upsertCatalogItem(c: Omit<CatalogItem, 'id'> & { id?: number }): void {
    const set = (id: number) => this.db.prepare('UPDATE catalog_item SET code=?, schedule=?, text=?, points=?, default_factor=?, fixed_cents=? WHERE id=?')
      .run(c.code, c.schedule, c.text, c.points, c.defaultFactor, c.fixedCents, id)
    if (c.id) { set(c.id); return }
    const same = this.db.prepare('SELECT id, text FROM catalog_item WHERE schedule=? AND code=?').all(c.schedule, c.code) as Row[]
    const hit = same.find((r) => r.text === c.text) ?? (same.length === 1 ? same[0] : undefined)
    if (hit) { set(hit.id as number); return }
    this.db.prepare('INSERT INTO catalog_item(code,schedule,text,points,default_factor,fixed_cents) VALUES(?,?,?,?,?,?)')
      .run(c.code, c.schedule, c.text, c.points, c.defaultFactor, c.fixedCents)
  }

  deleteCatalogItem(id: number): void {
    this.db.prepare('DELETE FROM catalog_item WHERE id = ?').run(id)
  }
}
