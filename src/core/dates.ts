/** ISO "2026-12-09" -> "09.12.2026" (ohne Zeitzonenfehler). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}.${m}.${y}`
}

export function addDays(iso: string, days: number): string {
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
  return new Date(t + days * 864e5).toISOString().slice(0, 10)
}
