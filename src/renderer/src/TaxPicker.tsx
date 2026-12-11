import { useState } from 'react'
import type { TaxSetting } from '../../core/types'
import { normalizeTax, VAT_RATES } from '../../core/tax'

/** Auswahl: steuerfrei, 19 %, 7 % oder eigener Satz. */
export function TaxPicker(props: { value: TaxSetting | undefined; disabled?: boolean; onChange: (t: TaxSetting) => void; label?: string }) {
  const t = normalizeTax(props.value)
  const preset = t.mode === 'exempt' ? 'exempt' : VAT_RATES.includes(t.rate) ? String(t.rate) : 'other'
  const [other, setOther] = useState(preset === 'other')
  const sel = other && t.mode === 'vat' ? 'other' : preset
  return (
    <label className="tax-picker">{props.label ?? 'Umsatzsteuer'}
      <span className="tax-row">
        <select value={sel} disabled={props.disabled} onChange={(e) => {
          const v = e.target.value
          setOther(v === 'other')
          if (v === 'exempt') props.onChange({ mode: 'exempt', rate: t.rate })
          else if (v === 'other') props.onChange({ mode: 'vat', rate: t.rate })
          else props.onChange({ mode: 'vat', rate: Number(v) })
        }}>
          <option value="exempt">Steuerfrei (§ 4 Nr. 14 UStG)</option>
          {VAT_RATES.map((r) => <option key={r} value={String(r)}>{r} % Umsatzsteuer</option>)}
          <option value="other">Anderer Steuersatz …</option>
        </select>
        {sel === 'other' && (
          <span className="suffix"><input aria-label="Steuersatz" inputMode="decimal" disabled={props.disabled} defaultValue={String(t.rate).replace('.', ',')}
            onChange={(e) => { const r = Number(e.target.value.replace(',', '.')); if (r > 0 && r <= 100) props.onChange({ mode: 'vat', rate: r }) }} /><span>%</span></span>
        )}
      </span>
    </label>
  )
}
