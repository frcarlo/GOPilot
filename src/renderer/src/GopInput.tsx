import { useMemo, useRef, useState } from 'react'
import type { CatalogItem } from '../../core/types'
import { searchCatalog } from '../../core/catalog'

/** Eingabefeld für die Ziffer mit Vorschlagsliste (Ziffer oder Text tippen, Pfeiltasten, Enter). */
export function GopInput(props: { value: string; catalog: CatalogItem[]; disabled?: boolean; onPick: (item: CatalogItem) => void; onChange: (code: string) => void; placeholder?: string; label?: string; title?: string; className?: string; limit?: number }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [up, setUp] = useState(false)
  // Liste nach oben öffnen, wenn unten (z. B. über der Summenleiste) kein Platz ist.
  const openList = () => {
    const el = ref.current
    if (el) {
      const r = el.getBoundingClientRect()
      const scroller = el.closest('.scroll') ?? document.documentElement
      const bottom = scroller === document.documentElement ? window.innerHeight : scroller.getBoundingClientRect().bottom
      setUp(bottom - r.bottom < 280 && r.top > 300)
    }
    setOpen(true)
  }
  const ref = useRef<HTMLInputElement>(null)
  const hits = useMemo(() => searchCatalog(props.catalog, props.value, props.limit ?? 8), [props.catalog, props.value, props.limit])

  const pick = (item: CatalogItem) => {
    props.onPick(item)
    setOpen(false)
  }

  return (
    <div className="ac">
      <input
        ref={ref}
        value={props.value}
        disabled={props.disabled}
        aria-label={props.label ?? 'Ziffer'}
        title={props.title}
        className={props.className}
        placeholder={props.placeholder ?? 'Ziffer oder Text'}
        onChange={(e) => { props.onChange(e.target.value); openList(); setActive(0) }}
        onFocus={openList}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!open || hits.length === 0) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          else if (e.key === 'Enter') { e.preventDefault(); pick(hits[active]) }
          else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && !props.disabled && hits.length > 0 && (
        <ul className={`ac-list${up ? ' up' : ''}`}>
          {hits.map((h, i) => (
            <li key={h.id} className={i === active ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(h) }}>
              <b>{h.code}</b>
              <span>{h.text}</span>
              <small>{h.points != null ? `${h.points} Pkt.` : h.fixedCents != null ? `${(h.fixedCents / 100).toFixed(2).replace('.', ',')} €` : ''}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
