/**
 * GOÄ-Punktwert in 1/100.000 Cent: 5,82873 Cent = 582873.
 * Ganzzahlig gerechnet, damit keine Gleitkommafehler entstehen.
 */
export const GOAE_POINT_VALUE_E5 = 582873

/** "2,3" oder "2.3" -> 230 (Hundertstel). */
export function parseFactor(factor: string): number {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(factor.trim())
  if (!m) throw new Error(`Ungültiger Faktor: ${factor}`)
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
}

/** Kaufmännisch gerundete Division für nicht-negative Ganzzahlen. */
function divRoundHalfUp(n: number, d: number): number {
  return Math.floor((2 * n + d) / (2 * d))
}

/** Betrag einer GOP/GOÄ-Position in Cent: Punkte × Punktwert × Faktor. */
export function gopCents(points: number, factor: string, pointValueE5 = GOAE_POINT_VALUE_E5): number {
  if (!Number.isInteger(points) || points < 0) throw new Error(`Ungültige Punktzahl: ${points}`)
  // points * e5 * f100 / (1e5 * 100) = Cent
  return divRoundHalfUp(points * pointValueE5 * parseFactor(factor), 1e7)
}

const eurFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 107256 -> "1.072,56 €" */
export function formatEur(cents: number): string {
  return `${eurFmt.format(cents / 100)} €`
}

/** "2.3" -> "2,3" */
export function formatFactor(factor: string): string {
  return factor.replace('.', ',')
}
