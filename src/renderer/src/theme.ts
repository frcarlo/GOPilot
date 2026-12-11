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
