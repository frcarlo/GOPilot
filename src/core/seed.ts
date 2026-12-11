import type { CatalogItem, Customer, Issuer, InvoiceLine } from './types'
import { standardCatalog } from './gop-catalog'

/** Leere Stammdaten für eine Neuinstallation: alles füllt die Praxis selbst aus. */
export const emptyIssuer: Omit<Issuer, 'id'> = {
  practice: '', name: '', role: '', street: '', city: '', place: '', phone: '', fax: '', email: '',
  taxNo: '', bsnr: '', lanr: '', bankName: '', accountHolder: '', iban: '', bic: ''
}

/** Beispiel-Stammdaten (nur für Tests und Demo, anonymisiert). */
export const seedIssuer: Omit<Issuer, 'id'> = {
  practice: 'Praxis für Psychotherapie',
  name: 'Dipl.-Psych. Max Mustermann',
  role: 'Psychologische Psychotherapeutin',
  street: 'Musterstraße 1',
  city: '12345 Musterstadt',
  place: 'Musterstadt',
  phone: '01234 567890',
  fax: '01234 567891',
  email: '',
  taxNo: '000/0000/0000',
  bsnr: '000000000',
  lanr: '000000000',
  bankName: 'Musterbank',
  accountHolder: 'Max Mustermann',
  iban: 'DE89 3704 0044 0532 0130 00',
  bic: 'COBADEFFXXX'
}

/** Startkatalog = Standardkatalog nach GOP (Abschnitte B und G der GOÄ). */
export const seedCatalog: Omit<CatalogItem, 'id'>[] = standardCatalog

/** Positionen der Beispielrechnung, Texte wie in der Word-Vorlage. */
const sampleServices = [
  { code: '870', text: 'Einzeltherapie 50 Min. (VT, probatorisch)', points: 750, factor: '2.3' },
  { code: '801', text: 'Erhebung eines aktuellen psychischen Befundes', points: 250, factor: '2.3' }
]

export const seedCustomer: Omit<Customer, 'id'> = {
  salutation: 'Frau',
  firstName: 'Erika',
  lastName: 'Mustermann',
  street: 'Musterweg 12',
  city: '12345 Musterstadt',
  diagnosis: 'F xy'
}

const sessionDates = ['2026-06-23', '2026-07-20', '2026-07-28', '2026-09-30', '2026-10-13', '2026-11-02', '2026-11-19', '2026-12-03']

export const seedLines: InvoiceLine[] = sessionDates.flatMap((d) =>
  sampleServices.map((c) => ({
    serviceDate: d,
    code: c.code,
    text: c.text,
    points: c.points,
    factor: c.factor,
    fixedCents: null
  }))
)
