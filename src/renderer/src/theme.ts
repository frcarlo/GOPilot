import { useEffect, useState } from 'react'
import { accentCss } from '../../core/color'

export type ThemeMode = 'system' | 'light' | 'dark'
const KEY = 'gopilot.theme'

/**
 * Hell/Dunkel für die Oberfläche. "system" folgt dem Betriebssystem.
 * Der Hauptprozess setzt nativeTheme, damit auch Datumsauswahl und Scrollbalken passen.
 * Rechnungsvorschau und PDF bleiben immer hell.
 */
export function useTheme(): [ThemeMode, (m: ThemeMode) => void] {
  const [mode, setMode] = useState<ThemeMode>(() => (localStorage.getItem(KEY) as ThemeMode) || 'system')

  useEffect(() => {
    localStorage.setItem(KEY, mode)
    void window.api.setTheme(mode)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = mode === 'dark' || (mode === 'system' && mq.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [mode])

  return [mode, setMode]
}

export type Palette = 'standard' | 'graphit' | 'nord' | 'sand' | 'pflaume' | 'wald'
const PKEY = 'gopilot.palette'

/** Farbschemata der Oberfläche (Hintergründe, Flächen, Linien); die Primärfarbe bleibt eigene Wahl. */
/** Hintergrund, Seitenleiste, Linie, Schrift */
type Swatch = [string, string, string, string]

export const PALETTES: { id: Palette; name: string; hint: string; light: Swatch; dark: Swatch }[] = [
  { id: 'standard', name: 'Standard', hint: 'Grau mit Petrol-Hauch', light: ['#ffffff', '#f5f7f7', '#dde3e3', '#1b2627'], dark: ['#121a1b', '#172122', '#2a3738', '#e6eeee'] },
  { id: 'graphit', name: 'Graphit', hint: 'Neutrales Grau, sehr dunkel', light: ['#ffffff', '#f4f4f5', '#e0e0e3', '#18181b'], dark: ['#0f0f10', '#161618', '#2a2a2e', '#ececee'] },
  { id: 'nord', name: 'Nord', hint: 'Kühles Blaugrau', light: ['#fbfcfe', '#eef2f8', '#d8dfeb', '#1d2533'], dark: ['#1b2230', '#222b3b', '#344156', '#e5e9f0'] },
  { id: 'sand', name: 'Sand', hint: 'Warm und papierartig', light: ['#fffdf8', '#f6f0e6', '#e6dccb', '#2a241c'], dark: ['#1b1814', '#231f1a', '#3a3329', '#eee6da'] },
  { id: 'pflaume', name: 'Pflaume', hint: 'Dezent violett', light: ['#fefcfe', '#f6f1f6', '#e6dbe6', '#261d2b'], dark: ['#1a1520', '#211b28', '#372d41', '#ece4ef'] },
  { id: 'wald', name: 'Wald', hint: 'Ruhiges Grün', light: ['#fcfdfb', '#f1f5ef', '#dbe4d6', '#1c261e'], dark: ['#131a15', '#19221b', '#2c3a2f', '#e4ece4'] }
]

/** Gespeichertes Farbschema; unbekannte oder fehlende Werte ergeben "standard". */
export function storedPalette(): Palette {
  const v = localStorage.getItem(PKEY) as Palette | null
  return v && PALETTES.some((x) => x.id === v) ? v : 'standard'
}

/** Setzt data-palette am Wurzelelement ("standard" braucht keins). */
export function applyPalette(p: Palette) {
  if (p === 'standard') delete document.documentElement.dataset.palette
  else document.documentElement.dataset.palette = p
}

/** Farbschema der Oberfläche, in localStorage gespeichert und als data-palette gesetzt. */
export function usePalette(): [Palette, (p: Palette) => void] {
  const [p, setP] = useState<Palette>(storedPalette)
  useEffect(() => {
    localStorage.setItem(PKEY, p)
    applyPalette(p)
  }, [p])
  return [p, setP]
}

/** Primärfarbe aus der Datenbank laden und als CSS-Variablen anwenden (hell und dunkel). */
export function useAccent(): [string | null, (hex: string) => Promise<void>] {
  const [accent, setAccentState] = useState<string | null>(null)
  useEffect(() => { void window.api.getAccent().then(setAccentState) }, [])
  useEffect(() => {
    if (!accent) return
    let el = document.getElementById('accent-css') as HTMLStyleElement | null
    if (!el) { el = document.createElement('style'); el.id = 'accent-css'; document.head.appendChild(el) }
    el.textContent = accentCss(accent)
  }, [accent])
  const set = async (hex: string) => setAccentState(await window.api.setAccent(hex))
  return [accent, set]
}
