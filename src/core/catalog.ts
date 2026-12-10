import type { CatalogItem } from './types'

/** Sucht im Katalog nach Ziffer (Präfix) oder Text (alle Wörter enthalten). Ziffern-Treffer zuerst. */
export function searchCatalog(items: CatalogItem[], query: string, limit = 10): CatalogItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items.slice(0, limit)
  const words = q.split(/\s+/)
  const scored = items
    .map((it) => {
      const code = it.code.toLowerCase()
      const text = it.text.toLowerCase()
      let score = -1
      if (code === q) score = 3
      else if (code.startsWith(q)) score = 2
      else if (words.every((w) => text.includes(w) || code.includes(w))) score = 1
      return { it, score }
    })
    .filter((x) => x.score >= 0)
  scored.sort((a, b) => b.score - a.score || a.it.code.localeCompare(b.it.code, 'de', { numeric: true }))
  return scored.slice(0, limit).map((x) => x.it)
}

/**
 * CSV-Import für den Katalog: Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis
 * (Semikolon, erste Zeile = Kopf). Festpreis in Euro mit Komma, sonst leer.
 */
export function parseCatalogCsv(csv: string): Omit<CatalogItem, 'id'>[] {
  const rows = csv.split(/\r?\n/).filter((r) => r.trim())
  return rows.slice(1).map((row, i) => {
    const [code, schedule, text, points, factor, fixed] = row.split(';').map((s) => s.trim())
    if (!code || !text) throw new Error(`CSV-Zeile ${i + 2}: Ziffer und Text sind Pflicht`)
    if (!['GOP', 'GOÄ', 'FREI'].includes(schedule)) throw new Error(`CSV-Zeile ${i + 2}: Ordnung muss GOP, GOÄ oder FREI sein`)
    return {
      code,
      schedule: schedule as CatalogItem['schedule'],
      text,
      points: points ? Number(points) : null,
      defaultFactor: factor ? factor.replace(',', '.') : null,
      fixedCents: fixed ? Math.round(Number(fixed.replace('.', '').replace(',', '.')) * 100) : null
    }
  })
}
