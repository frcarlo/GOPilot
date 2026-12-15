import { useEffect, useState } from 'react'
import type { CatalogItem } from '../../core/types'
import { findPackageItem, MAX_PACKAGES, packageLines, type PackageItem, type ServicePackage } from '../../core/packages'
import { lineCents } from '../../core/calc'
import { formatEur } from '../../core/money'
import { GopInput } from './GopInput'
import { IconPlus, IconTrash } from './Icons'
import { toast } from 'sonner'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'

const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Leistungspakete bearbeiten: Name + Leistungen aus dem Katalog (eindeutig per Ziffer und Text), Betrag als Vorschau. */
export function Packages(props: { catalog: CatalogItem[]; packages: ServicePackage[]; onSaved: (l: ServicePackage[]) => void }) {
  const [rows, setRows] = useState<ServicePackage[]>(props.packages)
  const [queries, setQueries] = useState<Record<number, string>>({})
  useEffect(() => setRows(props.packages), [props.packages])
  const dirty = JSON.stringify(rows) !== JSON.stringify(props.packages)

  const set = (i: number, patch: Partial<ServicePackage>) => { setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))) }
  const addItem = (i: number, it: CatalogItem) => {
    const item: PackageItem = { code: it.code, text: it.text }
    set(i, { items: [...rows[i].items, item] })
    setQueries({ ...queries, [i]: '' })
  }
  const save = async () => {
    try {
      const saved = await window.api.setPackages(rows)
      props.onSaved(saved)
      toast.success('Pakete gespeichert.')
    } catch (e) { toast.error(cleanError(e), { duration: 9000 }) }
  }

  return (
    <section className="packages">
      <h2>Leistungspakete</h2>
      <p className="muted">Häufige Kombinationen, die du in der Rechnung mit einem Klick einfügst. Leistungen wählst du aus dem Katalog, mit Ziffer und Text, damit auch Ziffern mit mehreren Varianten (z. B. A812) eindeutig sind.</p>
      <table className="data-table pkg-table">
        <thead><tr><th>Name</th><th>Leistungen</th><th className="num">Betrag</th><th><span className="sr">Löschen</span></th></tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const resolved = r.items.map((it) => findPackageItem(props.catalog, it))
            let sum = ''
            try { if (r.items.length && resolved.every(Boolean)) sum = formatEur(packageLines(r, props.catalog, '2000-01-01').lines.reduce((s, l) => s + lineCents(l), 0)) } catch { /* unvollständig */ }
            return (
              <tr key={i}>
                <td><input aria-label="Paketname" value={r.name} placeholder="z. B. Einzeltherapie" onChange={(e) => set(i, { name: e.target.value })} /></td>
                <td>
                  <ul className="pkg-items">
                    {r.items.map((it, k) => {
                      const hit = resolved[k]
                      return (
                        <li key={k} className={hit ? '' : 'bad'} title={hit ? undefined : 'Nicht (mehr) im Katalog'}>
                          <b>{it.code}</b>
                          <span>{hit?.text ?? it.text ?? 'nicht im Katalog'}</span>
                          <button className="icon-btn del" aria-label={`${it.code} entfernen`} title="Aus dem Paket entfernen"
                            onClick={() => set(i, { items: r.items.filter((_, j) => j !== k) })}><X className="size-3.5" /></button>
                        </li>
                      )
                    })}
                  </ul>
                  <GopInput value={queries[i] ?? ''} catalog={props.catalog} label="Leistung zum Paket hinzufügen" placeholder="+ Leistung suchen (Ziffer oder Text)" limit={12}
                    onChange={(q) => setQueries({ ...queries, [i]: q })} onPick={(it) => addItem(i, it)} />
                </td>
                <td className="num">{sum}</td>
                <td><button className="icon-btn del" aria-label="Paket löschen" title="Paket löschen" onClick={() => setRows(rows.filter((_, j) => j !== i))}><IconTrash /></button></td>
              </tr>
            )
          })}
          {rows.length === 0 && <tr><td colSpan={4} className="empty">Noch keine Pakete.</td></tr>}
        </tbody>
      </table>
      <div className="row">
        <Button onClick={() => setRows([...rows, { name: '', items: [] }])} disabled={rows.length >= MAX_PACKAGES}><IconPlus />Paket</Button>
        <Button variant="default" onClick={save} disabled={!dirty}>Pakete speichern</Button>
        {dirty && <span className="unsaved">Nicht gespeichert</span>}
        {rows.length >= MAX_PACKAGES && <span className="muted">Höchstens {MAX_PACKAGES} Pakete</span>}
      </div>
    </section>
  )
}
