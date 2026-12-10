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
