import { useEffect, useRef, useState } from 'react'
import type { Invoice } from '../../core/types'
import type { InvoiceSettings } from '../../main/db'
import { formatInvoiceNumber, nextCounter } from '../../core/numbering'
import { ACCENT_PRESETS, DEFAULT_ACCENT, accentPalette, normalizeHex } from '../../core/color'
import { PALETTES, type Palette, type ThemeMode } from './theme'
import { DEFAULT_DESIGN, SMALL_SIZES, FONT_WEIGHTS, type FontWeight, DEFAULT_HEADING_SIZE, FONTS, FONT_SIZES, HEADING_SIZES, TEXT_PLACEHOLDERS, HEADER_ALIGNS, validateNumberPattern, type Design as DesignT, type DesignTexts, type FontChoice } from '../../core/design'

export const TEXT_FIELDS: { key: keyof DesignTexts; label: string; rows?: number }[] = [
  { key: 'title', label: 'Überschrift mit Rechnungsnummer' },
  { key: 'salutation', label: 'Anrede' },
  { key: 'intro', label: 'Einleitungssatz', rows: 2 },
  { key: 'taxNote', label: 'Hinweis unter der Summe' },
  { key: 'payment', label: 'Zahlungsaufforderung', rows: 2 },
  { key: 'qrHint', label: 'Hinweis zum GiroCode' },
  { key: 'closing', label: 'Grußformel' }
]
const NUMBER_EXAMPLES = ['{n}-{yyyy}', '{yyyy}-{n:3}', 'RE-{yy}{mm}-{n:2}', '{n}']
const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Auswahl der Überschriftgrößen; ein gespeicherter Zwischenwert bleibt wählbar. */
export function sizeOptions(current?: number) {
  const list = current && !HEADING_SIZES.includes(current) ? [...HEADING_SIZES, current].sort((a, b) => a - b) : HEADING_SIZES
  return list.map((s) => <option key={s} value={s}>{String(s).replace('.', ',')} pt{s === DEFAULT_HEADING_SIZE ? ' (Standard)' : ''}</option>)
}

/** Eigene Rubrik „Gestaltung“: Farbe, Schrift, Briefkopf, Tabelle, Fußzeile, Texte, Nummern. Änderungen gelten sofort. */
import { TaxPicker } from './TaxPicker'
import { confirmDialog } from '@/components/confirm'
import { GuidesToggle, useGuides } from '@/components/guides-toggle'
import { withGuides } from '../../core/guides'

export function Design(props: { accent: string | null; onAccent: (hex: string) => Promise<void>; invoice: Invoice | null; theme: ThemeMode; onTheme: (m: ThemeMode) => void; palette: Palette; onPalette: (p: Palette) => void }) {
  const [design, setDesign] = useState<DesignT | null>(null)
  const [defaults, setDefaults] = useState<Record<string, string>>({})
  const [inv, setInv] = useState<InvoiceSettings | null>(null)
  const [patternDraft, setPatternDraft] = useState('')
  const [daysDraft, setDaysDraft] = useState('')
  const [hexDraft, setHexDraft] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [html, setHtml] = useState('')
  const [guides, setGuides] = useGuides()
  const saveTimer = useRef<number | undefined>(undefined)
  // Miniaturen zeigen die Primärfarbe so, wie die App sie hell bzw. dunkel tatsächlich rendert.
  const { light: { accent: miniLight }, dark: { accent: miniDark } } = accentPalette(props.accent ?? DEFAULT_ACCENT)
  const miniAccent = { light: miniLight, dark: miniDark }

  useEffect(() => {
    void window.api.getDesign().then(setDesign)
    void window.api.layoutTexts().then(setDefaults)
    void window.api.getInvoiceSettings().then((v) => { setInv(v); setPatternDraft(v.numberPattern); setDaysDraft(String(v.defaultDueDays)) })
  }, [])
  useEffect(() => { if (props.accent) setHexDraft(props.accent) }, [props.accent])

  // Vorschau der aktuellen Rechnung mit dem Standard: eigene Gestaltung der Rechnung (oder eingefrorene)
  // wird dafür weggelassen, sonst wären Änderungen hier in der Vorschau nicht zu sehen.
  // Nur die neueste Antwort zählt, damit eine langsamere ältere Vorschau keine neuere überschreibt.
  const previewSeq = useRef(0)
  const refreshPreview = () => {
    if (!props.invoice) return
    const seq = ++previewSeq.current
    void window.api.renderHtml({ ...props.invoice, design: undefined })
      .then((h) => { if (seq === previewSeq.current) setHtml(h) })
      .catch(() => { if (seq === previewSeq.current) setHtml('') })
  }
  useEffect(refreshPreview, [props.invoice, props.accent])

  if (!design) return <p>Lade …</p>

  const save = (next: DesignT, delay = 0) => {
    setDesign(next)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(async () => {
      try { await window.api.setDesign(next); setMsg(null); refreshPreview() } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
    }, delay)
  }
  const patch = (p: Partial<DesignT>, delay = 0) => save({ ...design, ...p }, delay)

  const pickLogo = async () => {
    try { const logo = await window.api.pickLogo(); if (logo) patch({ logo }) } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
  }
  const patternErr = validateNumberPattern(patternDraft)
  const daysNum = Number(daysDraft)
  const daysErr = daysDraft.trim() === '' || !Number.isInteger(daysNum) || daysNum < 0 || daysNum > 365
  const saveInvoiceSettings = async () => {
    try {
      const v = await window.api.setInvoiceSettings({ numberPattern: patternDraft, defaultDueDays: daysNum })
      setInv(v); setMsg({ ok: true, text: 'Gespeichert. Gilt für neue Rechnungen, bestehende Nummern bleiben.' })
    } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
  }
  const invDirty = inv && (patternDraft !== inv.numberPattern || daysDraft !== String(inv.defaultDueDays))

  const Check = (p: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
    <label className="check"><input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />{p.label}</label>
  )

  return (
    <div className="design-page">
      <div className="design-form">
        <div className="head">
          <h2>Gestaltung</h2>
          <div className="actions">
            {msg && <span className={msg.ok ? 'ok' : 'warn'}>{msg.text}</span>}
            <button onClick={async () => {
              if (!(await confirmDialog({
                title: 'Gestaltung auf Standard zurücksetzen?',
                description: ['Farbe, Schrift, Briefkopf, Spalten, Fußzeile und alle eigenen Textbausteine werden zurückgesetzt. Auch das Logo wird entfernt.', 'Abgeschlossene Rechnungen und archivierte PDFs ändern sich nicht.'],
                confirmLabel: 'Zurücksetzen', destructive: true
              }))) return
              save({ ...DEFAULT_DESIGN, texts: {} }); void props.onAccent(DEFAULT_ACCENT)
            }} title="Farbe, Schrift, Briefkopf, Spalten, Fußzeile und Texte zurücksetzen">Alles auf Standard</button>
          </div>
        </div>
        <p className="muted">Änderungen gelten sofort für die Vorschau, Entwürfe und neue PDFs. Bereits archivierte PDFs bleiben unverändert.</p>

        <fieldset>
          <legend>Oberfläche der App</legend>
          <p className="muted">Gilt nur für die App, nicht für Rechnungen und PDFs. Die Akzentfarbe stellst du darunter bei „Farbe“ ein, sie gilt für App und Rechnung.</p>
          <div className="mode-seg" role="radiogroup" aria-label="Hell oder dunkel">
            {([['system', 'Wie System'], ['light', 'Hell'], ['dark', 'Dunkel']] as [ThemeMode, string][]).map(([m, label]) => (
              <label key={m} className={props.theme === m ? 'on' : ''}>
                <input type="radio" className="radio-sr" name="ui-mode" value={m} checked={props.theme === m} onChange={() => props.onTheme(m)} />{label}
              </label>
            ))}
          </div>
          <div className="palettes" role="radiogroup" aria-label="Farbschema">
            {PALETTES.map((p) => (
              <label key={p.id} className={`palette-card${props.palette === p.id ? ' on' : ''}`}>
                <input type="radio" className="radio-sr" name="ui-palette" value={p.id} checked={props.palette === p.id} onChange={() => props.onPalette(p.id)} />
                <span className="pv" aria-hidden="true">
                  {[p.light, p.dark].map(([bg, side, line, ink], k) => (
                    <span key={k} className="mini" style={{ background: bg, borderColor: line, color: ink }}>
                      <span className="mini-side" style={{ background: side, borderColor: line }}>
                        <i className="mini-btn" style={{ background: k ? miniAccent.dark : miniAccent.light }} />
                        <i className="mini-nav" style={{ background: ink }} /><i className="mini-nav" style={{ background: ink }} /><i className="mini-nav" style={{ background: ink }} />
                      </span>
                      <span className="mini-main">
                        <i className="mini-title" style={{ background: ink }} />
                        <span className="mini-card" style={{ borderColor: line, background: k ? side : bg }}>
                          <i className="mini-line" style={{ background: ink }} /><i className="mini-line short" style={{ background: ink }} />
                        </span>
                        <i className="mini-acc" style={{ background: k ? miniAccent.dark : miniAccent.light }} />
                      </span>
                    </span>
                  ))}
                </span>
                <b>{p.name}</b><small>{p.hint}</small>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>Farbe</legend>
          <div className="swatches" role="radiogroup" aria-label="Farbvorschläge">
            {ACCENT_PRESETS.map((p) => (
              <label key={p.hex} title={p.name} className={`swatch${props.accent === p.hex ? ' on' : ''}`} style={{ background: p.hex }}>
                <input type="radio" className="radio-sr" name="accent-preset" value={p.hex} checked={props.accent === p.hex} onChange={() => void props.onAccent(p.hex)} /><span>{p.name}</span>
              </label>
            ))}
          </div>
          <div className="color-row">
            <label className="color-pick">Eigene Farbe
              <input type="color" value={props.accent ?? DEFAULT_ACCENT} onChange={(e) => void props.onAccent(e.target.value)} />
            </label>
            <label>Hex
              <input value={hexDraft} className={normalizeHex(hexDraft) ? '' : 'bad'} onChange={(e) => {
                setHexDraft(e.target.value)
                const h = normalizeHex(e.target.value)
                if (h) void props.onAccent(h)
              }} />
            </label>
          </div>
          <small className="muted">Zu helle Farben werden für gute Lesbarkeit automatisch abgedunkelt, im Dunkelmodus aufgehellt.</small>
        </fieldset>

        <fieldset>
          <legend>Schrift</legend>
          <div className="choice-row" role="radiogroup" aria-label="Schrift">
            {(Object.keys(FONTS) as FontChoice[]).map((f) => (
              <label key={f} className={`choice${design.font === f ? ' on' : ''}`}>
                <input type="radio" className="radio-sr" name="design-font" value={f} checked={design.font === f} onChange={() => patch({ font: f })} />
                <b>{FONTS[f].label}</b><small>{FONTS[f].hint}</small>
              </label>
            ))}
          </div>
          <label className="short">Schriftgröße
            <select value={design.fontSize} onChange={(e) => patch({ fontSize: Number(e.target.value) })}>
              {FONT_SIZES.map((s) => <option key={s} value={s}>{String(s).replace('.', ',')} pt{s === 10 ? ' (Standard)' : ''}</option>)}
            </select>
          </label>
          <label className="short">Überschrift „Rechnung“
            <select value={design.titleSize} onChange={(e) => patch({ titleSize: Number(e.target.value) })}>
              {sizeOptions(design.titleSize)}
            </select>
          </label>
          <label className="short">Praxisname im Briefkopf
            <select value={design.practiceSize} onChange={(e) => patch({ practiceSize: Number(e.target.value) })}>
              {sizeOptions(design.practiceSize)}
            </select>
          </label>
          <label className="short">Praxisname Schriftstärke
            <select value={design.practiceWeight} onChange={(e) => patch({ practiceWeight: e.target.value as FontWeight })}>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
          <label className="short">Name Schriftstärke
            <select value={design.nameWeight} onChange={(e) => patch({ nameWeight: e.target.value as FontWeight })}>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
          <label className="short">Berufsbezeichnung Schriftstärke
            <select value={design.roleWeight} onChange={(e) => patch({ roleWeight: e.target.value as FontWeight })}>
              {FONT_WEIGHTS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
            </select>
          </label>
          <label className="short">Absenderzeile über der Anschrift
            <select value={design.senderSize} onChange={(e) => patch({ senderSize: Number(e.target.value) })}>
              {SMALL_SIZES.map((s) => <option key={s} value={s}>{String(s).replace('.', ',')} pt{s === DEFAULT_DESIGN.senderSize ? ' (Standard)' : ''}</option>)}
            </select>
          </label>
          <label className="short">Fußzeile
            <select value={design.footerSize} onChange={(e) => patch({ footerSize: Number(e.target.value) })}>
              {SMALL_SIZES.map((s) => <option key={s} value={s}>{String(s).replace('.', ',')} pt{s === DEFAULT_DESIGN.footerSize ? ' (Standard)' : ''}</option>)}
            </select>
          </label>
        </fieldset>

        <fieldset>
          <legend>Briefkopf</legend>
          <div className="logo-row">
            {design.logo ? <img src={design.logo} alt="Logo" className="logo-prev" /> : <div className="logo-prev empty">Kein Logo</div>}
            <div className="logo-actions">
              <button onClick={pickLogo}>{design.logo ? 'Anderes Logo …' : 'Logo hochladen …'}</button>
              {design.logo && <button className="link" onClick={() => patch({ logo: '' })}>Logo entfernen</button>}
              <small className="muted">PNG, JPG, SVG oder WebP, höchstens 600 KB. Das Bild bleibt nur auf diesem Rechner.</small>
            </div>
          </div>
          {design.logo && (
            <label>Logohöhe: {design.logoHeight} mm
              <input type="range" min={8} max={30} value={design.logoHeight} onChange={(e) => patch({ logoHeight: Number(e.target.value) }, 200)} />
            </label>
          )}
          <div className="seg" role="radiogroup" aria-label="Ausrichtung">
            {HEADER_ALIGNS.map(({ value: a, label }) => (
              <label key={a} className={design.headerAlign === a ? 'on' : ''}>
                <input type="radio" className="radio-sr" name="header-align" value={a} checked={design.headerAlign === a} onChange={() => patch({ headerAlign: a })} />{label}
              </label>
            ))}
          </div>
          <Check label="Praxisname, Name und Berufsbezeichnung anzeigen (aus, wenn das Logo sie schon enthält)" checked={design.showBrandText} onChange={(v) => patch({ showBrandText: v })} />
          <Check label="Farbige Linie unter dem Briefkopf" checked={design.headerLine} onChange={(v) => patch({ headerLine: v })} />
        </fieldset>

        <fieldset>
          <legend>Anschrift im Fensterumschlag</legend>
          <small className="muted">Für DIN-lang-Umschläge mit Fenster links. Sitzt die Anschrift nicht mittig im Fenster, hier in Millimetern verschieben.</small>
          <label>Nach rechts / links: {design.addressOffset.x > 0 ? '+' : ''}{design.addressOffset.x} mm
            <input type="range" min={-15} max={15} value={design.addressOffset.x} onChange={(e) => patch({ addressOffset: { ...design.addressOffset, x: Number(e.target.value) } }, 200)} />
          </label>
          <label>Nach unten / oben: {design.addressOffset.y > 0 ? '+' : ''}{design.addressOffset.y} mm
            <input type="range" min={-15} max={15} value={design.addressOffset.y} onChange={(e) => patch({ addressOffset: { ...design.addressOffset, y: Number(e.target.value) } }, 200)} />
          </label>
          {(design.addressOffset.x !== 0 || design.addressOffset.y !== 0) && <div><button className="link" onClick={() => patch({ addressOffset: { x: 0, y: 0 } })}>Auf Standard (DIN 5008) zurücksetzen</button></div>}
        </fieldset>

        <fieldset>
          <legend>Tabelle</legend>
          <p className="muted">Datum, Leistung und Betrag stehen immer auf der Rechnung.</p>
          <div className="checks">
            <Check label="GOP-Ziffer" checked={design.columns.code} onChange={(v) => patch({ columns: { ...design.columns, code: v } })} />
            <Check label="Punkte" checked={design.columns.points} onChange={(v) => patch({ columns: { ...design.columns, points: v } })} />
            <Check label="Faktor" checked={design.columns.factor} onChange={(v) => patch({ columns: { ...design.columns, factor: v } })} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Fußzeile und Zahlung</legend>
          <div className="checks">
            <Check label="Praxis und Adresse" checked={design.footer.practice} onChange={(v) => patch({ footer: { ...design.footer, practice: v } })} />
            <Check label="Kontakt" checked={design.footer.contact} onChange={(v) => patch({ footer: { ...design.footer, contact: v } })} />
            <Check label="Bankverbindung" checked={design.footer.bank} onChange={(v) => patch({ footer: { ...design.footer, bank: v } })} />
            <Check label="Steuernummer, BSNR, LANR" checked={design.footer.tax} onChange={(v) => patch({ footer: { ...design.footer, tax: v } })} />
            <Check label="Seitenzahlen" checked={design.footer.pageNumbers} onChange={(v) => patch({ footer: { ...design.footer, pageNumbers: v } })} />
          </div>
          <Check label="GiroCode (QR-Code zum Bezahlen)" checked={design.girocode} onChange={(v) => patch({ girocode: v })} />
          <Check label="Zeitraum im Infokasten" checked={design.showPeriod} onChange={(v) => patch({ showPeriod: v })} />
          <Check label="Patienten-Nr. und laufende Rechnung des Patienten im Infokasten" checked={design.showPatient} onChange={(v) => patch({ showPatient: v })} />
        </fieldset>

        <fieldset>
          <legend>Textbausteine</legend>
          <p className="muted">Platzhalter in doppelten geschweiften Klammern werden beim Drucken ersetzt:</p>
          <div className="chips">
            {TEXT_PLACEHOLDERS.map((p) => <code key={p.key} title={p.hint}>{`{{${p.key}}}`}</code>)}
          </div>
          {TEXT_FIELDS.map((f) => {
            const custom = design.texts[f.key]
            return (
              <label key={f.key} className="text-block">
                <span className="lbl">{f.label}{custom != null && <button className="link" onClick={(e) => { e.preventDefault(); const t = { ...design.texts }; delete t[f.key]; patch({ texts: t }) }}>Standard</button>}</span>
                <textarea rows={f.rows ?? 1} value={custom ?? defaults[f.key] ?? ''} onChange={(e) => {
                  const v = e.target.value
                  const t = { ...design.texts }
                  if (v === (defaults[f.key] ?? '') || v.trim() === '') delete t[f.key]; else t[f.key] = v
                  patch({ texts: t }, 400)
                }} />
              </label>
            )
          })}
        </fieldset>

        <fieldset>
          <legend>Rechnungsnummer, Zahlungsziel und Steuer</legend>
          {inv && (
            <div className="tax-default">
              <TaxPicker label="Umsatzsteuer für neue Rechnungen" value={inv.defaultTax} onChange={async (defaultTax) => {
                try {
                  await window.api.setInvoiceSettings({ numberPattern: inv.numberPattern, defaultDueDays: inv.defaultDueDays, defaultTax })
                  setInv({ ...inv, defaultTax }); setMsg({ ok: true, text: 'Gespeichert. Gilt für neue Rechnungen, in jeder Rechnung änderbar.' })
                } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
              }} />
              <small className="muted">Steuerfrei druckt den Hinweis unter der Summe (Text unter „Texte“ änderbar). Mit Steuersatz zeigt die Rechnung Netto, Umsatzsteuer und Gesamtbetrag.</small>
            </div>
          )}
          {inv && (
            <label className="scope">Nummernkreis
              <select value={inv.numberScope} onChange={async (e) => {
                const numberScope = e.target.value as 'patient' | 'practice'
                try {
                  setInv(await window.api.setInvoiceSettings({ numberPattern: inv.numberPattern, defaultDueDays: inv.defaultDueDays, numberScope }))
                  setMsg({ ok: true, text: 'Gespeichert. Gilt für neue Rechnungen und Entwürfe, abgeschlossene behalten ihre Nummer.' })
                } catch (err) { setMsg({ ok: false, text: cleanError(err) }) }
              }}>
                <option value="patient">Pro Patient: jeder Patient beginnt bei 1 (braucht Patienten-Nr.)</option>
                <option value="practice">Praxisweit: eine fortlaufende Nummer für alle</option>
              </select>
            </label>
          )}
          <div className="num-row">
            <label>Format der Rechnungsnummer
              <input value={patternDraft} className={patternErr ? 'bad' : ''} onChange={(e) => setPatternDraft(e.target.value)} />
            </label>
            <label className="short">Zahlungsziel (Tage)
              <input value={daysDraft} inputMode="numeric" className={daysErr ? 'bad' : ''} onChange={(e) => setDaysDraft(e.target.value)} />
            </label>
            <button className="primary" disabled={!invDirty || !!patternErr || daysErr} onClick={saveInvoiceSettings}>Speichern</button>
          </div>
          {patternErr ? <small className="warn">{patternErr}</small> : <small className="muted">{inv?.numberScope === 'patient' ? 'Erste Nummer eines Patienten' : 'Nächste Nummer'}: <b>{inv && patternDraft === inv.numberPattern ? inv.nextNumber : inv && previewNumber(patternDraft, inv)}</b></small>}
          <div className="chips">
            {NUMBER_EXAMPLES.map((p) => <button key={p} className="chip" onClick={() => setPatternDraft(p)}>{p}</button>)}
          </div>
          <small className="muted">{'{n}'} fortlaufend, {'{n:3}'} mit Nullen auf 3 Stellen, {'{yyyy}'} Jahr, {'{yy}'} Jahr zweistellig, {'{mm}'} Monat. Enthält das Format das Jahr, beginnt die Zählung jedes Jahr bei 1. Bestehende Rechnungen behalten ihre Nummer.</small>
        </fieldset>
      </div>

      <div className="design-preview" role="region" aria-label="Vorschau">
        {props.invoice?.design && Object.keys(props.invoice.design).length > 0 && (
          <p className="muted small preview-note">Die Vorschau zeigt den Standard. Rechnung {props.invoice.number} hat eine eigene Gestaltung, die dort weiter gilt.</p>
        )}
        {html ? <>
          <iframe title="Vorschau" srcDoc={(guides ? withGuides(html) : html).replace('</head>', '<style>@media screen{html{zoom:.55}}</style></head>')} sandbox="" />
          <GuidesToggle on={guides} onChange={setGuides} className="top-auto bottom-3" />
        </> : <p className="muted">Öffne eine Rechnung, um hier die Vorschau zu sehen.</p>}
      </div>
    </div>
  )
}

/** Nächste Nummer, wenn das neue Format gespeichert würde (gleicher Zähler wie beim Anlegen). */
function previewNumber(pattern: string, s: InvoiceSettings): string {
  const today = new Date().toISOString().slice(0, 10)
  return formatInvoiceNumber(pattern, s.numberScope === 'patient' ? 1 : nextCounter(s.lastCounter, s.lastYear, today, pattern), today)
}
