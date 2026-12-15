/**
 * Rechnungsnummer aus Muster, z. B. "{n}-{yyyy}" -> "2-2026".
 * Platzhalter: {n} fortlaufend, {n:3} mit Nullen auf 3 Stellen, {yyyy}, {yy}, {mm}.
 */
export function formatInvoiceNumber(pattern: string, counter: number, isoDate: string): string {
  return pattern
    .replace(/\{n(?::(\d+))?\}/g, (_, w?: string) => String(counter).padStart(Number(w ?? 0), '0'))
    .replace(/\{yyyy\}/g, isoDate.slice(0, 4))
    .replace(/\{yy\}/g, isoDate.slice(2, 4))
    .replace(/\{mm\}/g, isoDate.slice(5, 7))
}

/** Nächster Zähler: setzt pro Jahr neu an, wenn das Muster das Jahr enthält. */
export function nextCounter(lastCounter: number, lastYear: number, isoDate: string, pattern: string): number {
  const year = Number(isoDate.slice(0, 4))
  const yearly = /\{yy(yy)?\}/.test(pattern)
  return yearly && year !== lastYear ? 1 : lastCounter + 1
}

/** Liest den Zähler aus einer Nummer, wenn sie zum Muster passt (sonst null). */
export function parseCounter(pattern: string, number: string, isoDate: string): number | null {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let re = ''
  let rest = pattern
  while (rest) {
    const m = /\{(n(?::\d+)?|yyyy|yy|mm)\}/.exec(rest)
    if (!m) { re += esc(rest); break }
    re += esc(rest.slice(0, m.index))
    const t = m[1]
    re += t.startsWith('n') ? '(\\d+)' : t === 'yyyy' ? esc(isoDate.slice(0, 4)) : t === 'yy' ? esc(isoDate.slice(2, 4)) : esc(isoDate.slice(5, 7))
    rest = rest.slice(m.index + m[0].length)
  }
  const hit = new RegExp(`^${re}$`).exec(number.trim())
  return hit ? Number(hit[1]) : null
}

/** Prüft eine von Hand vergebene Rechnungsnummer (Format, nicht ob schon vergeben). */
export function validateInvoiceNumber(n: string): string | null {
  const v = n.trim()
  if (!v) return 'Die Rechnungsnummer darf nicht leer sein.'
  if (v.length > 40) return 'Die Rechnungsnummer ist zu lang (höchstens 40 Zeichen).'
  if (/[\\/:*?"<>|]/.test(v)) return 'Bitte keine Zeichen wie / \\ : * ? " < > | verwenden (Dateinamen im Archiv).'
  return null
}

/** Patienten-Nr. vergleichbar machen: Leerraum weg, Großbuchstaben („ mus 17 “ = „MUS 17“). */
export function normalizePatientNo(p: string | null | undefined): string {
  return (p ?? '').trim().replace(/\s+/g, ' ').toUpperCase()
}
