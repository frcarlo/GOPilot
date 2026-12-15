import { useEffect, useMemo, useRef, useState } from 'react'
import type { CatalogItem } from '../../core/types'
import type { ServicePackage } from '../../core/packages'
import { Packages } from './Packages'
import { IconPlus, IconTrash } from './Icons'
import { toast } from 'sonner'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { confirmDialog } from '@/components/confirm'

type Draft = Omit<CatalogItem, 'id'> & { id?: number }
const empty: Draft = { code: '', schedule: 'GOP', text: '', points: null, defaultFactor: '2.3', fixedCents: null }
const euro = (c: number | null | undefined) => (c != null ? (c / 100).toFixed(2).replace('.', ',') : '')

/** Katalog der Ziffern: Klick auf einen Eintrag öffnet den Bearbeiten-Dialog. */
export function Catalog(props: { items: CatalogItem[]; reload: () => void; packages: ServicePackage[]; onPackages: (l: ServicePackage[]) => void }) {
  const [edit, setEdit] = useState<Draft | null>(null)
  const [filter, setFilter] = useState('')
  const [flash, setFlash] = useState<string | null>(null)
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    return q ? props.items.filter((c) => `${c.code} ${c.text}`.toLowerCase().includes(q)) : props.items
  }, [props.items, filter])

  // Nach dem Speichern den Eintrag kurz hervorheben und in den sichtbaren Bereich holen.
  useEffect(() => {
    if (!flash) return
    const row = document.querySelector(`tr[data-key="${CSS.escape(flash)}"]`)
    row?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const t = setTimeout(() => setFlash(null), 2200)
    return () => clearTimeout(t)
  }, [flash, props.items])

  const remove = async (c: { id?: number; code: string; text: string }) => {
    if (c.id == null) return
    if (!(await confirmDialog({ title: `Ziffer ${c.code} löschen?`, description: [`„${c.text}“ wird aus dem Katalog entfernt.`, 'Bestehende Rechnungen bleiben unverändert.'], confirmLabel: 'Löschen', destructive: true }))) return
    await window.api.deleteCatalog(c.id)
    setEdit(null)
    toast.success(`Ziffer ${c.code} gelöscht.`)
    props.reload()
  }

  return (
    <div className="catalog">
      <Packages catalog={props.items} packages={props.packages} onSaved={props.onPackages} />
      <h2>Leistungskatalog</h2>
      <p className="muted">Betrag = Punkte × 5,82873 Cent × Faktor. Für Leistungen ohne Punkte einen Festpreis eintragen. Zum Bearbeiten auf einen Eintrag klicken.</p>
      <div className="row cat-tools">
        <input className="cat-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Ziffer oder Text suchen" aria-label="Katalog durchsuchen" />
        <Button variant="default" onClick={() => setEdit({ ...empty })}><IconPlus />Neue Leistung</Button>
      </div>
      <table className="data-table">
        <thead><tr><th>Ordnung</th><th>Ziffer</th><th>Text</th><th>Punkte</th><th>Faktor</th><th>Festpreis €</th><th /></tr></thead>
        <tbody>
          {shown.map((c) => {
            const key = `${c.code}|${c.text}`
            return (
              <tr key={c.id} data-key={key} onClick={() => setEdit({ ...c })} className={`clickable${edit?.id === c.id ? ' editing' : ''}${flash === key ? ' flash' : ''}`} title="Klicken zum Bearbeiten">
                <td>{c.schedule}</td>
                <td><button data-slot="button" className="cursor-pointer font-semibold text-foreground underline-offset-4 hover:underline" aria-label={`Ziffer ${c.code} bearbeiten`}
                  onClick={(e) => { e.stopPropagation(); setEdit({ ...c }) }}>{c.code}</button></td>
                <td>{c.text}</td><td>{c.points ?? ''}</td>
                <td>{c.defaultFactor?.replace('.', ',') ?? ''}</td>
                <td>{euro(c.fixedCents)}</td>
                <td><button className="icon-btn del" aria-label={`Ziffer ${c.code} löschen`} title="Löschen" onClick={(e) => { e.stopPropagation(); void remove(c) }}><IconTrash /></button></td>
              </tr>
            )
          })}
          {shown.length === 0 && <tr><td colSpan={7} className="muted">Keine Einträge gefunden.</td></tr>}
        </tbody>
      </table>
      <div className="row">
        <Button onClick={async () => {
          try { const n = await window.api.importCatalog(); if (n) toast.success(`${n} Einträge importiert.`); props.reload() } catch (e) { toast.error((e as Error).message) }
        }}><Upload />CSV importieren</Button>
        <span className="muted">Format: Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis</span>
      </div>
      {edit && (
        <CatalogDialog item={edit} onClose={() => setEdit(null)} onDelete={() => remove(edit)}
          onSave={async (d) => {
            await window.api.upsertCatalog(d)
            setEdit(null)
            toast.success(`Ziffer ${d.code} gespeichert.`)
            setFlash(`${d.code}|${d.text}`)
            props.reload()
          }} />
      )}
    </div>
  )
}

function CatalogDialog(props: { item: Draft; onClose: () => void; onSave: (d: Draft) => Promise<void>; onDelete: () => void }) {
  const [d, setD] = useState<Draft>(props.item)
  const [err, setErr] = useState('')
  const first = useRef<HTMLInputElement>(null)
  const isNew = props.item.id == null
  const submit = async () => {
    if (!d.code.trim() || !d.text.trim()) return setErr('Ziffer und Text sind Pflicht.')
    if (d.points == null && d.fixedCents == null) return setErr('Bitte Punkte oder einen Festpreis angeben.')
    try { await props.onSave({ ...d, code: d.code.trim(), text: d.text.trim() }) } catch (e) { setErr((e as Error).message) }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) props.onClose() }}>
      <DialogContent className="w-[min(620px,94vw)]" onOpenAutoFocus={(e) => { e.preventDefault(); first.current?.focus() }}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit() }}>
          <DialogHeader>
            <DialogTitle>{isNew ? 'Neue Leistung' : `Ziffer ${props.item.code} bearbeiten`}</DialogTitle>
            <DialogDescription>Betrag = Punkte × 5,82873 Cent × Faktor, oder ein fester Preis.</DialogDescription>
          </DialogHeader>
          <div className="cat-form">
            <label>Ordnung
              <select value={d.schedule} onChange={(e) => setD({ ...d, schedule: e.target.value as CatalogItem['schedule'] })}>
                <option>GOP</option><option>GOÄ</option><option>FREI</option>
              </select>
            </label>
            <label>Ziffer<input ref={first} value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} placeholder="z. B. A812" aria-invalid={!!err && !d.code.trim()} /></label>
            <label className="wide">Leistungstext<textarea rows={3} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} placeholder="Text auf der Rechnung" aria-invalid={!!err && !d.text.trim()} /></label>
            <label>Punkte<input inputMode="numeric" value={d.points ?? ''} onChange={(e) => setD({ ...d, points: e.target.value ? Number(e.target.value) : null })} /></label>
            <label>Faktor<input inputMode="decimal" value={d.defaultFactor?.replace('.', ',') ?? ''} onChange={(e) => setD({ ...d, defaultFactor: e.target.value ? e.target.value.replace(',', '.') : null })} placeholder="2,3" /></label>
            <label>Festpreis €<input inputMode="decimal" value={d.fixedCents != null ? String(d.fixedCents / 100).replace('.', ',') : ''} onChange={(e) => setD({ ...d, fixedCents: e.target.value ? Math.round(Number(e.target.value.replace(',', '.')) * 100) : null })} placeholder="leer = nach Punkten" /></label>
          </div>
          {err && <p className="m-0 text-[13px] text-err" role="alert">{err}</p>}
          <DialogFooter className="mt-1">
            {!isNew && <Button type="button" variant="destructive-outline" className="mr-auto" onClick={props.onDelete}><IconTrash />Löschen</Button>}
            <Button type="button" onClick={props.onClose}>Abbrechen</Button>
            <Button type="submit" variant="default">Speichern</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
