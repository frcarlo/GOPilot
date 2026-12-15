/** Gestaltung der Rechnung: alle Einstellungen mit Standardwerten (= bisheriges Aussehen). */
export type FontChoice = 'modern' | 'classic' | 'neutral'
export type HeaderAlign = 'left' | 'center' | 'right' | 'block-left' | 'block-right'

/** Anordnung des Briefkopfs: Praxisname und Adresse nebeneinander, zentriert oder als Block links/rechts. */
export const HEADER_ALIGNS: { value: HeaderAlign; label: string }[] = [
  { value: 'left', label: 'Praxis links' },
  { value: 'right', label: 'Praxis rechts' },
  { value: 'center', label: 'Zentriert' },
  { value: 'block-left', label: 'Block links' },
  { value: 'block-right', label: 'Block rechts' }
]
const isHeaderAlign = (v: unknown): v is HeaderAlign => HEADER_ALIGNS.some((a) => a.value === v)

export interface DesignTexts {
  /** Überschrift, Standard „Rechnung {{nummer}}“ */
  title: string
  salutation: string
  intro: string
  taxNote: string
  payment: string
  qrHint: string
  closing: string
}

export interface Design {
  font: FontChoice
  fontSize: number
  logo: string
  logoHeight: number
  headerAlign: HeaderAlign
  headerLine: boolean
  columns: { code: boolean; points: boolean; factor: boolean }
  footer: { practice: boolean; contact: boolean; bank: boolean; tax: boolean; pageNumbers: boolean }
  girocode: boolean
  /** Zeile „Zeitraum“ im Infokasten */
  showPeriod: boolean
  /** Zeilen „Patienten-Nr.“ und laufende Rechnung des Patienten im Infokasten (nur wenn eine Patienten-Nr. eingetragen ist) */
  showPatient: boolean
  /** Textblock Praxisname/Name/Berufsbezeichnung im Briefkopf (aus, wenn das Logo ihn schon enthält) */
  showBrandText: boolean
  /** Schriftgröße der Überschrift „Rechnung …“ in pt */
  titleSize: number
  /** Schriftgröße des Praxisnamens im Briefkopf in pt */
  practiceSize: number
  /** Schriftstärke von Praxisname und Behandlername im Briefkopf */
  practiceWeight: FontWeight
  nameWeight: FontWeight
  roleWeight: FontWeight
  /** Schriftgröße der Absenderzeile über der Anschrift und der Fußzeile in pt */
  senderSize: number
  footerSize: number
  /** Anschrift im Fenster verschieben (mm), positiv = nach rechts bzw. unten */
  addressOffset: { x: number; y: number }
  texts: Partial<DesignTexts>
}

export const FONTS: Record<FontChoice, { label: string; family: string; hint: string }> = {
  modern: { label: 'Modern', family: 'Source Sans 3', hint: 'Source Sans 3, serifenlos' },
  classic: { label: 'Klassisch', family: 'Source Serif 4', hint: 'Source Serif 4, mit Serifen' },
  neutral: { label: 'Neutral', family: 'Inter', hint: 'Inter, sachlich' }
}

export const FONT_SIZES = [9, 9.5, 10, 10.5, 11]

/** Wählbare Größen für Überschrift und Praxisname (pt). */
export const HEADING_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24]
export const DEFAULT_HEADING_SIZE = 13

/** Wählbare Größen für Absenderzeile und Fußzeile (pt). */
export const SMALL_SIZES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]
export const smallSize = (v: unknown): number | undefined => { const n = Number(v); return Number.isFinite(n) && n >= 5 && n <= 12 ? Math.round(n * 2) / 2 : undefined }

export type FontWeight = 'normal' | 'semibold' | 'bold'
export const FONT_WEIGHTS: { value: FontWeight; label: string; css: number }[] = [
  { value: 'normal', label: 'Normal', css: 400 },
  { value: 'semibold', label: 'Halbfett', css: 600 },
  { value: 'bold', label: 'Fett', css: 700 }
]
export const isFontWeight = (v: unknown): v is FontWeight => FONT_WEIGHTS.some((w) => w.value === v)
export const weightCss = (w: FontWeight) => FONT_WEIGHTS.find((x) => x.value === w)?.css ?? 400

/** Gültige Überschriftgröße oder undefined. */
export function headingSize(v: unknown): number | undefined {
  const n = Number(v)
  return Number.isFinite(n) && n >= 8 && n <= 30 ? Math.round(n * 2) / 2 : undefined
}

export const DEFAULT_DESIGN: Design = {
  font: 'modern',
  fontSize: 10,
  logo: '',
  logoHeight: 14,
  headerAlign: 'left',
  headerLine: true,
  columns: { code: true, points: false, factor: true },
  footer: { practice: true, contact: true, bank: true, tax: true, pageNumbers: true },
  girocode: true,
  showPeriod: true,
  showPatient: true,
  showBrandText: true,
  titleSize: DEFAULT_HEADING_SIZE,
  practiceSize: DEFAULT_HEADING_SIZE,
  practiceWeight: 'bold',
  nameWeight: 'normal',
  roleWeight: 'normal',
  senderSize: 8,
  footerSize: 7.5,
  addressOffset: { x: 0, y: 0 },
  texts: {}
}

/** Platzhalter, die in Textbausteinen erlaubt sind. */
export const TEXT_PLACEHOLDERS: { key: string; hint: string }[] = [
  { key: 'briefanrede', hint: 'Sehr geehrte Frau Mustermann' },
  { key: 'leistungen', hint: 'die Leistung / die Leistungen' },
  { key: 'anrede', hint: 'Frau / Herr' },
  { key: 'titel', hint: 'Dr., Prof. Dr. …' },
  { key: 'vorname', hint: 'Vorname' },
  { key: 'name', hint: 'Nachname' },
  { key: 'nummer', hint: 'Rechnungsnummer' },
  { key: 'betrag', hint: 'Rechnungsbetrag' },
  { key: 'faellig', hint: 'Fälligkeitsdatum' },
  { key: 'zahlungsziel', hint: 'Zahlungsziel in Tagen' }
]

export const MAX_LOGO_BYTES = 600_000

const clampMm = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(15, Math.max(-15, n)) : 0 }

/** Liest gespeicherte Werte und ergänzt fehlende mit Standardwerten (auch nach Updates). */
export function mergeDesign(raw: unknown): Design {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Partial<Design>
  const font = d.font && d.font in FONTS ? d.font : DEFAULT_DESIGN.font
  const fontSize = FONT_SIZES.includes(Number(d.fontSize)) ? Number(d.fontSize) : DEFAULT_DESIGN.fontSize
  const headerAlign = isHeaderAlign(d.headerAlign) ? d.headerAlign : 'left'
  const logo = typeof d.logo === 'string' && /^data:image\/(png|jpeg|svg\+xml|webp);base64,/.test(d.logo) ? d.logo : ''
  const logoHeight = Math.min(30, Math.max(8, Number(d.logoHeight) || DEFAULT_DESIGN.logoHeight))
  const texts: Partial<DesignTexts> = {}
  for (const [k, v] of Object.entries(d.texts ?? {})) if (typeof v === 'string' && v.trim()) texts[k as keyof DesignTexts] = v
  return {
    font, fontSize, logo, logoHeight, headerAlign,
    headerLine: d.headerLine ?? DEFAULT_DESIGN.headerLine,
    columns: { ...DEFAULT_DESIGN.columns, ...(d.columns ?? {}) },
    footer: { ...DEFAULT_DESIGN.footer, ...(d.footer ?? {}) },
    girocode: d.girocode ?? DEFAULT_DESIGN.girocode,
    showPeriod: d.showPeriod ?? DEFAULT_DESIGN.showPeriod,
    showPatient: d.showPatient ?? DEFAULT_DESIGN.showPatient,
    showBrandText: d.showBrandText ?? DEFAULT_DESIGN.showBrandText,
    // Bisher 1,3 × Grundschrift: ältere Einstellungen behalten so ihr Aussehen.
    titleSize: headingSize(d.titleSize) ?? Math.round(fontSize * 1.3 * 2) / 2,
    practiceSize: headingSize(d.practiceSize) ?? Math.round(fontSize * 1.3 * 2) / 2,
    practiceWeight: isFontWeight(d.practiceWeight) ? d.practiceWeight : DEFAULT_DESIGN.practiceWeight,
    nameWeight: isFontWeight(d.nameWeight) ? d.nameWeight : DEFAULT_DESIGN.nameWeight,
    roleWeight: isFontWeight(d.roleWeight) ? d.roleWeight : DEFAULT_DESIGN.roleWeight,
    senderSize: smallSize(d.senderSize) ?? DEFAULT_DESIGN.senderSize,
    footerSize: smallSize(d.footerSize) ?? DEFAULT_DESIGN.footerSize,
    addressOffset: { x: clampMm(d.addressOffset?.x), y: clampMm(d.addressOffset?.y) },
    texts
  }
}

/**
 * Abweichende Gestaltung einer einzelnen Rechnung. Fehlende Werte = Standard aus der Rubrik Gestaltung.
 * Beim Abschließen wird die vollständige, wirksame Gestaltung eingefroren (frozen = true).
 */
export interface InvoiceDesign {
  font?: FontChoice
  columns?: Partial<Design['columns']>
  girocode?: boolean
  headerAlign?: HeaderAlign
  showPeriod?: boolean
  showPatient?: boolean
  showBrandText?: boolean
  titleSize?: number
  practiceSize?: number
  practiceWeight?: FontWeight
  nameWeight?: FontWeight
  roleWeight?: FontWeight
  texts?: Partial<DesignTexts>
  accent?: string
  /** vollständige Gestaltung zum Zeitpunkt des Abschließens */
  frozen?: Design
}

/** Bereinigt eine Abweichung; leere Werte fallen weg. Liefert undefined, wenn nichts abweicht. */
export function cleanInvoiceDesign(o: InvoiceDesign | undefined): InvoiceDesign | undefined {
  if (!o) return undefined
  const out: InvoiceDesign = {}
  if (o.font && o.font in FONTS) out.font = o.font
  if (o.columns && Object.keys(o.columns).length) out.columns = { ...o.columns }
  if (typeof o.girocode === 'boolean') out.girocode = o.girocode
  if (typeof o.showPeriod === 'boolean') out.showPeriod = o.showPeriod
  if (typeof o.showPatient === 'boolean') out.showPatient = o.showPatient
  if (typeof o.showBrandText === 'boolean') out.showBrandText = o.showBrandText
  if (isHeaderAlign(o.headerAlign)) out.headerAlign = o.headerAlign
  const ts = headingSize(o.titleSize); if (ts) out.titleSize = ts
  const ps = headingSize(o.practiceSize); if (ps) out.practiceSize = ps
  if (isFontWeight(o.practiceWeight)) out.practiceWeight = o.practiceWeight
  if (isFontWeight(o.nameWeight)) out.nameWeight = o.nameWeight
  if (isFontWeight(o.roleWeight)) out.roleWeight = o.roleWeight
  const texts: Partial<DesignTexts> = {}
  for (const [k, v] of Object.entries(o.texts ?? {})) if (typeof v === 'string' && v.trim()) texts[k as keyof DesignTexts] = v
  if (Object.keys(texts).length) out.texts = texts
  if (o.accent && /^#[0-9a-f]{6}$/i.test(o.accent)) out.accent = o.accent.toLowerCase()
  if (o.frozen) out.frozen = mergeDesign(o.frozen)
  return Object.keys(out).length ? out : undefined
}

/** Wirksame Gestaltung einer Rechnung: Standard + Abweichung (oder eingefrorener Stand). */
export function applyInvoiceDesign(base: Design, baseAccent: string, o?: InvoiceDesign): { design: Design; accent: string } {
  if (o?.frozen) return { design: mergeDesign(o.frozen), accent: o.accent ?? baseAccent }
  if (!o) return { design: base, accent: baseAccent }
  return {
    design: mergeDesign({
      ...base,
      font: o.font ?? base.font,
      girocode: o.girocode ?? base.girocode,
      showPeriod: o.showPeriod ?? base.showPeriod,
      showPatient: o.showPatient ?? base.showPatient,
      showBrandText: o.showBrandText ?? base.showBrandText,
      headerAlign: o.headerAlign ?? base.headerAlign,
      titleSize: o.titleSize ?? base.titleSize,
      practiceSize: o.practiceSize ?? base.practiceSize,
      practiceWeight: o.practiceWeight ?? base.practiceWeight,
      nameWeight: o.nameWeight ?? base.nameWeight,
      roleWeight: o.roleWeight ?? base.roleWeight,
      columns: { ...base.columns, ...(o.columns ?? {}) },
      texts: { ...base.texts, ...(o.texts ?? {}) }
    }),
    accent: o.accent ?? baseAccent
  }
}

/** Prüft ein Nummernmuster: es braucht {n}, sonst wären Nummern nicht eindeutig. */
export function validateNumberPattern(p: string): string | null {
  if (!p.trim()) return 'Das Format darf nicht leer sein.'
  if (!/\{n(?::\d+)?\}/.test(p)) return 'Das Format braucht {n} (fortlaufende Nummer), z. B. {n}-{yyyy} oder {yyyy}-{n:3}.'
  if (/[\\/:*?"<>|]/.test(p.replace(/\{[^}]*\}/g, ''))) return 'Bitte keine Zeichen wie / \\ : * ? " < > | verwenden (Dateinamen im Archiv).'
  return null
}
