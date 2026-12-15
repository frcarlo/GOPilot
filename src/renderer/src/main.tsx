import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { LockScreen } from './Lock'
import { applyPalette, storedPalette } from './theme'
import { Toaster } from '@/components/ui/sonner'
import { ConfirmHost } from '@/components/confirm'
import './index.css'

/** Zeigt den Sperrbildschirm, solange die Datenbank gesperrt ist. */
function Root() {
  const [locked, setLocked] = useState<boolean | null>(null)
  useEffect(() => {
    // Hell/Dunkel und Farbschema schon auf dem Sperrbildschirm wie zuletzt gewählt.
    applyPalette(storedPalette())
    const mode = localStorage.getItem('gopilot.theme') ?? 'system'
    const dark = mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    void window.api.securityStatus().then((s) => setLocked(s.locked))
  }, [])
  if (locked === null) return null
  return (
    <>
      {locked ? <LockScreen onUnlocked={() => setLocked(false)} /> : <App />}
      <Toaster />
      <ConfirmHost />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
