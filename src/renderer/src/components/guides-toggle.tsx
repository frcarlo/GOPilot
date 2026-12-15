import { useState } from 'react'
import { Frame } from 'lucide-react'
import { cn } from '@/lib/utils'

const KEY = 'gopilot.guides'

/** Hilfslinien (Anschriftfeld, Falzmarken) in der Vorschau an/aus; gilt für alle Vorschauen. */
export function useGuides(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) === 'on')
  return [on, (v) => { setOn(v); localStorage.setItem(KEY, v ? 'on' : 'off') }]
}

export function GuidesToggle({ on, onChange, className }: { on: boolean; onChange: (v: boolean) => void; className?: string }) {
  return (
    <button type="button" data-slot="guides-toggle" aria-pressed={on} onClick={() => onChange(!on)}
      title="Zeigt das Anschriftfeld nach DIN 5008 (Fensterbereich des Umschlags) sowie Falz- und Lochmarken. Erscheint nicht im Druck."
      className={cn('absolute top-2 right-3 z-10 inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card/90 px-2.5 text-xs text-muted-foreground shadow-panel backdrop-blur-sm hover:text-foreground',
        on && 'border-primary text-primary hover:text-primary', className)}>
      <Frame className="size-3.5" />Hilfslinien
    </button>
  )
}
