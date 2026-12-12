import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import type { CatalogItem } from '../../core/types'
import { searchCatalog } from '../../core/catalog'

/** Eingabefeld für die Ziffer mit Vorschlagsliste (Ziffer oder Text tippen, Pfeiltasten, Enter). */
export function GopInput(props: { value: string; catalog: CatalogItem[]; disabled?: boolean; onPick: (item: CatalogItem) => void; onChange: (code: string) => void; placeholder?: string; label?: string; title?: string; className?: string; limit?: number }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<CSSProperties>({})
  // Die Liste liegt per Portal über allem (position: fixed), damit kein Kasten mit
  // overflow sie abschneidet. Nach oben öffnen, wenn unten kein Platz ist.
  const place = () => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const width = Math.min(440, window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    const below = window.innerHeight - r.bottom
    const up = below < 240 && r.top > below
    const maxHeight = Math.max(120, Math.min(320, (up ? r.top : below) - 12))
    setPos(up ? { left, width, maxHeight, bottom: window.innerHeight - r.top + 4 } : { left, width, maxHeight, top: r.bottom + 4 })
  }
  const openList = () => { place(); setOpen(true) }
  useEffect(() => {
    if (!open) return
    const onMove = () => place()
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => { window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove) }
  }, [open])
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
      {open && !props.disabled && hits.length > 0 && createPortal(
        <ul className="ac-list" style={pos}>
          {hits.map((h, i) => (
            <li key={h.id} className={i === active ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(h) }}>
              <b>{h.code}</b>
              <span>{h.text}</span>
              <small>{h.points != null ? `${h.points} Pkt.` : h.fixedCents != null ? `${(h.fixedCents / 100).toFixed(2).replace('.', ',')} €` : ''}</small>
            </li>
          ))}
        </ul>,
        document.body
      )}
    </div>
  )
}
