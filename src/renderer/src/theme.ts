import { useEffect, useState } from 'react'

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
