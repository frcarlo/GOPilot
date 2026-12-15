import { useEffect, useState } from 'react'
import type { Invoice } from '../../core/types'
import { ACCENT_PRESETS } from '../../core/color'
import { FONTS, FONT_WEIGHTS, type FontWeight, HEADER_ALIGNS, TEXT_PLACEHOLDERS, type Design, type FontChoice, type HeaderAlign, type InvoiceDesign } from '../../core/design'
import { TEXT_FIELDS, sizeOptions } from './Design'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Anzahl der Abweichungen vom Standard (für Knopf und Kopfzeile). */
export function designCount(o: InvoiceDesign | undefined): number {
  if (!o) return 0
  return (o.font ? 1 : 0) + (o.accent ? 1 : 0) + (o.titleSize ? 1 : 0) + (o.practiceSize ? 1 : 0) + (o.practiceWeight ? 1 : 0) + (o.nameWeight ? 1 : 0) + (o.roleWeight ? 1 : 0) + (typeof o.girocode === 'boolean' ? 1 : 0) + (typeof o.showPeriod === 'boolean' ? 1 : 0) + (typeof o.showPatient === 'boolean' ? 1 : 0) + (typeof o.showBrandText === 'boolean' ? 1 : 0) + (o.headerAlign ? 1 : 0)
    + Object.keys(o.columns ?? {}).length + Object.keys(o.texts ?? {}).length
}

/** Gestaltung nur für diese Rechnung, als Seitenleiste rechts. Leere Felder = Standard aus der Rubrik Gestaltung. */
export function InvoiceDesignPanel(props: { invoice: Invoice; editable: boolean; accent: string | null; onChange: (d: InvoiceDesign) => void; onClose: () => void }) {
  const [base, setBase] = useState<Design | null>(null)
  const [defaults, setDefaults] = useState<Record<string, string>>({})
  useEffect(() => {
    void window.api.getDesign().then(setBase)
    void window.api.layoutTexts().then(setDefaults)
  }, [props.invoice.id])
  if (!base) return null

  const o: InvoiceDesign = props.invoice.design ?? {}
  const frozen = o.frozen
  const eff = frozen ?? base
  const set = (p: Partial<InvoiceDesign>) => props.onChange({ ...o, ...p })
  const count = designCount(o)
  const dis = !props.editable
  const col = (k: keyof Design['columns']) => o.columns?.[k] ?? eff.columns[k]
  const setCol = (k: keyof Design['columns'], v: boolean) => {
    const c = { ...(o.columns ?? {}) }
    if (v === base.columns[k]) delete c[k]; else c[k] = v
    set({ columns: c })
  }

  return (
    <div className="inv-design">
      <header className="inv-design-head">
        <div>
          <h2>Gestaltung dieser Rechnung</h2>
          <span className="muted">{frozen ? 'Beim Abschließen eingefroren' : count ? `${count} ${count === 1 ? 'Abweichung' : 'Abweichungen'} vom Standard` : 'Wie Standard'}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={props.onClose} title="Schließen" aria-label="Gestaltung schließen"><X /></Button>
      </header>
      <div className="inv-design-body">
        <div className="fgrid two">
          <label>Farbe
            <select value={o.accent ?? ''} disabled={dis} onChange={(e) => set({ accent: e.target.value || undefined })}>
              <option value="">Standard{props.accent ? ` (${ACCENT_PRESETS.find((p) => p.hex === props.accent)?.name ?? props.accent})` : ''}</option>
              {ACCENT_PRESETS.map((p) => <option key={p.hex} value={p.hex}>{p.name}</option>)}
            </select>
          </label>
          <label>Schrift
            <select value={o.font ?? ''} disabled={dis} onChange={(e) => set({ font: (e.target.value || undefined) as FontChoice | undefined })}>
              <option value="">Standard ({FONTS[base.font].label})</option>
              {(Object.keys(FONTS) as FontChoice[]).map((f) => <option key={f} value={f}>{FONTS[f].label}</option>)}
            </select>
          </label>
          <label>Briefkopf
            <select value={o.headerAlign ?? ''} disabled={dis} onChange={(e) => set({ headerAlign: (e.target.value || undefined) as HeaderAlign | undefined })}>
              <option value="">Standard ({HEADER_ALIGNS.find((a) => a.value === base.headerAlign)?.label})</option>
              {HEADER_ALIGNS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          <label>Überschrift „Rechnung“
            <select value={o.titleSize ?? ''} disabled={dis} onChange={(e) => set({ titleSize: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">Standard ({String(eff.titleSize).replace('.', ',')} pt)</option>
              {sizeOptions(o.titleSize)}
            </select>
          </label>
          <label>Praxisname
            <select value={o.practiceSize ?? ''} disabled={dis} onChange={(e) => set({ practiceSize: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">Standard ({String(eff.practiceSize).replace('.', ',')} pt)</option>
              {sizeOptions(o.practiceSize)}
            </select>
          </label>
          <label>Praxisname Stärke
            <select value={o.practiceWeight ?? ''} disabled={dis} onChange={(e) => set({ practiceWeight: (e.target.value || undefined) as FontWeight | undefined })}>
              <option value="">Standard ({FONT_WEIGHTS.find((w) => w.value === base.practiceWeight)?.label})</option>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
          <label>Name Stärke
            <select value={o.nameWeight ?? ''} disabled={dis} onChange={(e) => set({ nameWeight: (e.target.value || undefined) as FontWeight | undefined })}>
              <option value="">Standard ({FONT_WEIGHTS.find((w) => w.value === base.nameWeight)?.label})</option>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
          <label>Berufsbezeichnung Stärke
            <select value={o.roleWeight ?? ''} disabled={dis} onChange={(e) => set({ roleWeight: (e.target.value || undefined) as FontWeight | undefined })}>
              <option value="">Standard ({FONT_WEIGHTS.find((w) => w.value === base.roleWeight)?.label})</option>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
        </div>
        <div className="checks">
          <label className="check"><input type="checkbox" disabled={dis} checked={col('code')} onChange={(e) => setCol('code', e.target.checked)} />Spalte Ziffer</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={col('points')} onChange={(e) => setCol('points', e.target.checked)} />Spalte Punkte</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={col('factor')} onChange={(e) => setCol('factor', e.target.checked)} />Spalte Faktor</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={o.girocode ?? eff.girocode}
            onChange={(e) => set({ girocode: e.target.checked === base.girocode ? undefined : e.target.checked })} />GiroCode</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={o.showPeriod ?? eff.showPeriod}
            onChange={(e) => set({ showPeriod: e.target.checked === base.showPeriod ? undefined : e.target.checked })} />Zeitraum</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={o.showPatient ?? eff.showPatient}
            onChange={(e) => set({ showPatient: e.target.checked === base.showPatient ? undefined : e.target.checked })} />Patienten-Nr.</label>
          <label className="check"><input type="checkbox" disabled={dis} checked={o.showBrandText ?? eff.showBrandText}
            onChange={(e) => set({ showBrandText: e.target.checked === base.showBrandText ? undefined : e.target.checked })} />Praxistext im Briefkopf</label>
        </div>
        {TEXT_FIELDS.map((f) => {
          const std = base.texts[f.key] ?? defaults[f.key] ?? ''
          return (
            <label key={f.key}>{f.label}
              <textarea rows={f.rows ?? 1} disabled={dis} value={o.texts?.[f.key] ?? ''} placeholder={std}
                onChange={(e) => {
                  const t = { ...(o.texts ?? {}) }
                  if (e.target.value.trim() === '' || e.target.value === std) delete t[f.key]; else t[f.key] = e.target.value
                  set({ texts: t })
                }} />
            </label>
          )
        })}
        <small className="muted">Leer = Text aus der Rubrik Gestaltung (grau angezeigt). Platzhalter: {TEXT_PLACEHOLDERS.map((p) => `{{${p.key}}}`).join(' ')}</small>
        {props.editable && count > 0 && <div><button className="link" onClick={() => props.onChange({})}>Alles auf Standard zurücksetzen</button></div>}
      </div>
    </div>
  )
}
