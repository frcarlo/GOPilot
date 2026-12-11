/** Leistungspakete: häufige Kombinationen von Ziffern, die per Klick zusammen eingefügt werden. */
import type { CatalogItem, InvoiceLine } from './types'

export interface ServicePackage {
  name: string
  codes: string[]
}

export const DEFAULT_PACKAGES: ServicePackage[] = [{ name: 'Einzeltherapie', codes: ['870', '801'] }]
export const MAX_PACKAGES = 12

/** "870, 801" oder "870 + 801" -> ["870", "801"] */
export function parseCodes(s: string): string[] {
  return s.split(/[\s,;+]+/).map((c) => c.trim()).filter(Boolean)
}

/** Bereinigt gespeicherte Pakete; kaputte Einträge fallen weg. */
export function normalizePackages(raw: unknown): ServicePackage[] {
  if (!Array.isArray(raw)) return DEFAULT_PACKAGES
  return raw
    .filter((p): p is ServicePackage => !!p && typeof p === 'object' && typeof (p as ServicePackage).name === 'string' && Array.isArray((p as ServicePackage).codes))
    .map((p) => ({ name: p.name.trim(), codes: p.codes.map(String).map((c) => c.trim()).filter(Boolean) }))
    .filter((p) => p.name && p.codes.length)
    .slice(0, MAX_PACKAGES)
}

/** Sucht eine Ziffer im Katalog, GOP zuerst. */
export function findCatalog(catalog: CatalogItem[], code: string): CatalogItem | undefined {
  const c = code.trim().toUpperCase()
  const hits = catalog.filter((i) => i.code.toUpperCase() === c)
  return hits.find((i) => i.schedule === 'GOP') ?? hits[0]
}

/** Positionen eines Pakets für ein Datum, mit Text, Punkten und Faktor aus dem Katalog. */
export function packageLines(pkg: ServicePackage, catalog: CatalogItem[], date: string): { lines: InvoiceLine[]; missing: string[] } {
  const lines: InvoiceLine[] = []
  const missing: string[] = []
  for (const code of pkg.codes) {
    const it = findCatalog(catalog, code)
    if (!it) { missing.push(code); continue }
    lines.push({ serviceDate: date, code: it.code, text: it.text, points: it.points, factor: it.defaultFactor ?? '2.3', fixedCents: it.fixedCents })
  }
  return { lines, missing }
}
