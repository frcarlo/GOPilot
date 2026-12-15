export interface Issuer {
  id: number
  practice: string
  name: string
  role: string
  street: string
  city: string
  place: string
  phone: string
  fax: string
  email: string
  taxNo: string
  bsnr: string
  lanr: string
  bankName: string
  accountHolder: string
  iban: string
  bic: string
}

export interface Customer {
  id: number
  salutation: string
  /** Akademischer Titel, z. B. „Dr.“ oder „Prof. Dr.“ (optional). */
  title?: string
  firstName: string
  lastName: string
  street: string
  city: string
  diagnosis: string
  /** Patienten-Nr. der Praxis (frei wählbar). Gleiche Nummer = gleicher Patient. */
  patientNo?: string
}

/** Eintrag im Leistungskatalog (GOP/GOÄ-Ziffer oder Festpreis). */
export interface CatalogItem {
  id: number
  code: string
  schedule: 'GOP' | 'GOÄ' | 'FREI'
  text: string
  points: number | null
  defaultFactor: string | null
  fixedCents: number | null
}

export interface InvoiceLine {
  serviceDate: string // ISO yyyy-mm-dd
  code: string
  text: string
  points: number | null
  factor: string | null // Dezimalstring, z. B. "2.3"
  fixedCents: number | null
  justification?: string // Begründung bei Faktor > 2,3
  /** Manueller Seitenumbruch: diese Position beginnt auf einer neuen Seite. */
  pageBreak?: boolean
  /** Herkunft aus einem Paket: gleiche ID = gleiches eingefügtes Paket. Diese Positionen bleiben im Druck zusammen. */
  pkg?: string
  pkgName?: string
}

export interface TaxSetting {
  /** exempt = steuerfrei (Hinweistext), vat = Steuer auf den Nettobetrag */
  mode: 'exempt' | 'vat'
  /** Steuersatz in Prozent, z. B. 19 */
  rate: number
}

export type InvoiceStatus = 'draft' | 'final' | 'paid' | 'cancelled'

export interface Invoice {
  id: number
  number: string
  date: string // ISO
  dueDays: number
  status: InvoiceStatus
  /** 'storno' = Stornorechnung, die eine andere Rechnung aufhebt */
  kind?: 'invoice' | 'storno'
  /** Bei Storno: Nummer der aufgehobenen Rechnung. Bei storniertem Original: Nummer der Stornorechnung. */
  refNumber?: string
  /** Laufende Nummer der Rechnung für diesen Patienten (1, 2, 3 …). Im Entwurf vorläufig, beim Abschließen fest. */
  patientSeq?: number
  finalizedAt?: string
  paidAt?: string
  pdfPath?: string
  /** Aus der Übersicht ausgeblendet (nur abgeschlossene Rechnungen) */
  archived?: boolean
  /** Umsatzsteuer dieser Rechnung; fehlt = steuerfrei */
  tax?: TaxSetting
  /** abweichende Gestaltung dieser Rechnung */
  design?: import('./design').InvoiceDesign
  layoutId: string
  diagnosis: string
  issuer: Issuer
  customer: Customer
  lines: InvoiceLine[]
}
