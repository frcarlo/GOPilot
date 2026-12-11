/** Primärfarbe: Hex prüfen, Varianten für Hell/Dunkel und PDF ableiten, Kontrast nach WCAG sichern. */
export const DEFAULT_ACCENT = '#2f6f73'

/** Vorschläge im Farbwähler (alle mit ausreichendem Kontrast zu Weiß). */
export const ACCENT_PRESETS: { name: string; hex: string }[] = [
  { name: 'Petrol', hex: '#2f6f73' },
  { name: 'Blau', hex: '#2b5c9e' },
  { name: 'Indigo', hex: '#4b4fa8' },
  { name: 'Violett', hex: '#6e4a9e' },
  { name: 'Bordeaux', hex: '#8c2f4a' },
  { name: 'Terrakotta', hex: '#a24b2a' },
  { name: 'Waldgrün', hex: '#2f6b45' },
  { name: 'Graphit', hex: '#3d4a52' }
]

type RGB = [number, number, number]

export function normalizeHex(input: string): string | null {
  const m = input.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]
  return `#${h.toLowerCase()}`
}

const toRgb = (hex: string): RGB => {
  const h = normalizeHex(hex) ?? DEFAULT_ACCENT
  return [0, 2, 4].map((i) => parseInt(h.slice(1 + i, 3 + i), 16)) as RGB
}
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
/** Mischt a mit b; t = Anteil von b (0..1). */
export const mix = (a: string, b: string, t: number) => {
  const x = toRgb(a), y = toRgb(b)
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB)
}

const lum = (hex: string) => {
  const [r, g, b] = toRgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: string, b: string) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (l1 + 0.05) / (l2 + 0.05)
}

/** Schiebt die Farbe Richtung `toward`, bis sie gegen `bg` den Mindestkontrast erreicht. */
export function ensureContrast(color: string, bg: string, min: number, toward: string): string {
  let c = color
  for (let t = 0; t <= 1 && contrast(c, bg) < min; t += 0.04) c = mix(color, toward, t)
  return c
}

export interface AccentPalette {
  light: { accent: string; hover: string; soft: string; onAccent: string }
  dark: { accent: string; hover: string; soft: string; onAccent: string }
  pdf: { accent: string; tint: string }
}

const WHITE = '#ffffff'
const INK = '#1b2627'
const DARK_BG = '#121a1b'

export function accentPalette(input: string): AccentPalette {
  const base = normalizeHex(input) ?? DEFAULT_ACCENT
  const light = ensureContrast(base, WHITE, 4.5, '#000000')
  let dark = ensureContrast(mix(base, WHITE, 0.3), DARK_BG, 5, WHITE)
  if (contrast(dark, DARK_BG) < 5) dark = ensureContrast(base, DARK_BG, 5, WHITE)
  return {
    light: { accent: light, hover: mix(light, '#000000', 0.12), soft: mix(light, WHITE, 0.87), onAccent: WHITE },
    dark: {
      accent: dark, hover: mix(dark, WHITE, 0.15), soft: mix(dark, DARK_BG, 0.78),
      onAccent: contrast(dark, '#0c1718') >= contrast(dark, WHITE) ? '#0c1718' : WHITE
    },
    pdf: { accent: light, tint: mix(light, WHITE, 0.92) }
  }
}

/** CSS für die App-Oberfläche (überschreibt die Standardwerte in styles.css). */
export function accentCss(input: string): string {
  const p = accentPalette(input)
  const v = (x: AccentPalette['light']) => `--accent:${x.accent};--accent-hover:${x.hover};--accent-soft:${x.soft};--on-accent:${x.onAccent};--focus:${x.accent};`
  return `:root{${v(p.light)}}:root[data-theme='dark']{${v(p.dark)}}`
}
