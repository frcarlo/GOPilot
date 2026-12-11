/** Umsatzsteuer: Heilbehandlungen sind meist steuerfrei (§ 4 Nr. 14 UStG), z. B. Gutachten nicht. */
import type { TaxSetting } from './types'

export const DEFAULT_TAX: TaxSetting = { mode: 'exempt', rate: 19 }
export const VAT_RATES = [19, 7]

export function normalizeTax(t: unknown): TaxSetting {
  const x = (t ?? {}) as Partial<TaxSetting>
  const rate = Number(x.rate)
  return {
    mode: x.mode === 'vat' ? 'vat' : 'exempt',
    rate: Number.isFinite(rate) && rate > 0 && rate <= 100 ? Math.round(rate * 100) / 100 : DEFAULT_TAX.rate
  }
}

/** Steuerbetrag aus Netto, kaufmännisch gerundet (auch bei negativen Beträgen im Storno symmetrisch). */
export function vatCents(netCents: number, ratePercent: number): number {
  const v = Math.round(Math.abs(netCents) * ratePercent / 100)
  return netCents < 0 ? -v : v
}

export function taxLabel(t: TaxSetting): string {
  return t.mode === 'vat' ? `${String(t.rate).replace('.', ',')} % USt` : 'umsatzsteuerfrei'
}
