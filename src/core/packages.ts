/** Leistungspakete: häufige Kombinationen von Katalogeinträgen, die per Klick zusammen eingefügt werden. */
import type { CatalogItem, InvoiceLine } from './types'

/**
 * Ein Eintrag im Paket. Ziffer + Leistungstext machen ihn eindeutig, denn dieselbe Ziffer
 * kann im Katalog mehrfach vorkommen (z. B. A812 in vier Varianten).
 * Ohne Text (ältere Pakete) gilt der erste passende Katalogeintrag, GOP zuerst.
 */
export interface PackageItem {
  code: string
  text?: string
}

export interface ServicePackage {
  name: string
  items: PackageItem[]
}

export const DEFAULT_PACKAGES: ServicePackage[] = [{ name: 'Einzeltherapie', items: [{ code: '870' }, { code: '801' }] }]
export const MAX_PACKAGES = 12

/** "870, 801" oder "870 + 801" -> ["870", "801"] */
export function parseCodes(s: string): string[] {
  return s.split(/[\s,;+]+/).map((c) => c.trim()).filter(Boolean)
}

function cleanItem(raw: unknown): PackageItem | null {
  if (typeof raw === 'string') return raw.trim() ? { code: raw.trim() } : null
  if (!raw || typeof raw !== 'object') return null
  const r = raw as PackageItem
  const code = String(r.code ?? '').trim()
  if (!code) return null
  const text = typeof r.text === 'string' && r.text.trim() ? r.text.trim() : undefined
  return text ? { code, text } : { code }
}

/** Bereinigt gespeicherte Pakete; kaputte Einträge fallen weg. Alte Pakete mit `codes` werden übernommen. */
export function normalizePackages(raw: unknown): ServicePackage[] {
  if (!Array.isArray(raw)) return DEFAULT_PACKAGES
  return raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && typeof (p as { name?: unknown }).name === 'string')
    .map((p) => {
      const src = Array.isArray(p.items) ? p.items : Array.isArray(p.codes) ? p.codes : []
      return { name: String(p.name).trim(), items: src.map(cleanItem).filter((i): i is PackageItem => i != null) }
    })
    .filter((p) => p.name && p.items.length)
    .slice(0, MAX_PACKAGES)
}

/** Sucht eine Ziffer im Katalog, GOP zuerst. */
export function findCatalog(catalog: CatalogItem[], code: string): CatalogItem | undefined {
  const c = code.trim().toUpperCase()
  const hits = catalog.filter((i) => i.code.toUpperCase() === c)
  return hits.find((i) => i.schedule === 'GOP') ?? hits[0]
}

/** Katalogeintrag zu einem Paketeintrag: Ziffer und Text genau, sonst nur Ziffer (ältere Pakete). */
export function findPackageItem(catalog: CatalogItem[], item: PackageItem): CatalogItem | undefined {
  if (item.text) {
    const c = item.code.trim().toUpperCase()
    return catalog.find((i) => i.code.toUpperCase() === c && i.text === item.text)
  }
  return findCatalog(catalog, item.code)
}

/** Kurzer Hinweis für Menüs: „870 + A801“. */
export function packageHint(p: ServicePackage): string {
  return p.items.map((i) => i.code).join(' + ')
}

/** Positionen eines Pakets für ein Datum, mit Text, Punkten und Faktor aus dem Katalog. */
/** Kurze, zufällige ID für ein eingefügtes Paket (nur innerhalb einer Rechnung eindeutig nötig). */
export function newPackageId(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function packageLines(pkg: ServicePackage, catalog: CatalogItem[], date: string): { lines: InvoiceLine[]; missing: string[] } {
  const lines: InvoiceLine[] = []
  const missing: string[] = []
  const id = newPackageId()
  for (const item of pkg.items) {
    const it = findPackageItem(catalog, item)
    if (!it) { missing.push(item.text ? `${item.code} (${item.text})` : item.code); continue }
    lines.push({ serviceDate: date, code: it.code, text: it.text, points: it.points, factor: it.defaultFactor ?? '2.3', fixedCents: it.fixedCents, pkg: id, pkgName: pkg.name })
  }
  return { lines, missing }
}
