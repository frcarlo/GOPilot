/**
 * Inhalt eines GiroCodes (EPC069-12, Version 002) für eine SEPA-Überweisung.
 */
export function epcPayload(opts: {
  bic: string
  name: string
  iban: string
  amountCents: number
  remittance: string
}): string {
  const iban = opts.iban.replace(/\s+/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new Error(`Ungültige IBAN: ${opts.iban}`)
  if (opts.name.length > 70) throw new Error('Empfängername im GiroCode max. 70 Zeichen')
  if (opts.remittance.length > 140) throw new Error('Verwendungszweck im GiroCode max. 140 Zeichen')
  if (opts.amountCents < 1 || opts.amountCents > 99999999999) throw new Error('Betrag außerhalb des GiroCode-Bereichs')
  const amount = `EUR${Math.floor(opts.amountCents / 100)}.${String(opts.amountCents % 100).padStart(2, '0')}`
  return ['BCD', '002', '1', 'SCT', opts.bic.trim(), opts.name, iban, amount, '', '', opts.remittance].join('\n')
}
