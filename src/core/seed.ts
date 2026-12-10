import type { CatalogItem, Customer, Issuer, InvoiceLine } from './types'

/** Stammdaten aus der Word-Vorlage. */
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

/**
 * GOP-Katalog. Nur Ziffern, deren Punktzahl aus der Vorlage nachgerechnet ist.
 * Weitere Ziffern über die Katalogverwaltung oder CSV-Import ergänzen.
 */
export const seedCatalog: Omit<CatalogItem, 'id'>[] = [
  { code: '870', schedule: 'GOP', text: 'Einzeltherapie 50 Min. (VT, probatorisch)', points: 750, defaultFactor: '2.3', fixedCents: null },
  { code: '801', schedule: 'GOP', text: 'Erhebung eines aktuellen psychischen Befundes', points: 250, defaultFactor: '2.3', fixedCents: null }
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
  seedCatalog.map((c) => ({
    serviceDate: d,
    code: c.code,
    text: c.text,
    points: c.points,
    factor: c.defaultFactor,
    fixedCents: null
  }))
)
