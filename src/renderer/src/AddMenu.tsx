import { useEffect, useRef, useState } from 'react'
import { IconPlus } from './Icons'

export interface MenuItem {
  label: string
  hint?: string
  disabled?: boolean
  title?: string
  separatorBefore?: boolean
  onSelect: () => void
}

/** Knopf mit aufklappendem Menü (öffnet nach oben), per Maus und Tastatur bedienbar. */
export function AddMenu(props: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const enabled = props.items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0)

  const close = (focusButton = true) => { setOpen(false); if (focusButton) btn.current?.focus() }
  const show = (which: 'first' | 'last' = 'first') => { setActive((which === 'first' ? enabled[0] : enabled.at(-1)) ?? 0); setOpen(true) }

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.focus()
  }, [open, active])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const move = (d: number) => {
    if (!enabled.length) return
    const pos = enabled.indexOf(active)
    setActive(enabled[(pos + d + enabled.length) % enabled.length])
  }
  const pick = (i: number) => { const it = props.items[i]; if (!it || it.disabled) return; close(); it.onSelect() }

  return (
    <div className="add-menu">
      <button ref={btn} aria-haspopup="menu" aria-expanded={open} className={open ? 'on' : ''}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') { e.preventDefault(); show('last') }
          if (e.key === 'ArrowDown') { e.preventDefault(); show('first') }
        }}>
        <IconPlus />{props.label}<span className="caret" aria-hidden>▾</span>
      </button>
      {open && (
        <div ref={menu} role="menu" className="menu-pop"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
            else if (e.key === 'Home') { e.preventDefault(); setActive(enabled[0]) }
            else if (e.key === 'End') { e.preventDefault(); setActive(enabled.at(-1)!) }
            else if (e.key === 'Escape') { e.preventDefault(); close() }
            else if (e.key === 'Tab') close(false)
          }}>
          {props.items.map((it, i) => (
            <div key={i}>
              {it.separatorBefore && <div className="menu-sep" role="separator" />}
              <button role="menuitem" data-i={i} tabIndex={i === active ? 0 : -1} disabled={it.disabled} aria-disabled={it.disabled}
                title={it.title} onMouseEnter={() => !it.disabled && setActive(i)} onClick={() => pick(i)}>
                <span className="lbl">{it.label}</span>
                {it.hint && <span className="hint">{it.hint}</span>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
