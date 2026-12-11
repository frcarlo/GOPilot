import { useEffect, useState } from 'react'
import type { CatalogItem } from '../../core/types'
import { findCatalog, MAX_PACKAGES, packageLines, parseCodes, type ServicePackage } from '../../core/packages'
import { lineCents } from '../../core/calc'
import { formatEur } from '../../core/money'
import { IconPlus, IconTrash } from './Icons'

type Row = { name: string; codes: string }
const toRows = (l: ServicePackage[]): Row[] => l.map((p) => ({ name: p.name, codes: p.codes.join(', ') }))
const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Leistungspakete bearbeiten: Name + Ziffern, Betrag als Vorschau. */
export function Packages(props: { catalog: CatalogItem[]; packages: ServicePackage[]; onSaved: (l: ServicePackage[]) => void }) {
  const [rows, setRows] = useState<Row[]>(toRows(props.packages))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => setRows(toRows(props.packages)), [props.packages])
  const dirty = JSON.stringify(rows) !== JSON.stringify(toRows(props.packages))

  const set = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const save = async () => {
    try {
      const saved = await window.api.setPackages(rows.map((r) => ({ name: r.name, codes: parseCodes(r.codes) })))
      props.onSaved(saved)
      setMsg({ ok: true, text: 'Pakete gespeichert.' })
    } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
  }

  return (
    <section className="packages">
      <h2>Leistungspakete</h2>
      <p className="muted">Häufige Kombinationen, die du in der Rechnung mit einem Klick einfügst, z. B. Einzeltherapie = 870, 801. Text, Punkte und Faktor kommen aus dem Katalog.</p>
      <table className="grid pkg-table">
        <thead><tr><th>Name</th><th>Ziffern</th><th className="num">Betrag</th><th><span className="sr">Löschen</span></th></tr></thead>
        <tbody>
          {rows.map((r, i) => {
            const codes = parseCodes(r.codes)
            const unknown = codes.filter((c) => !findCatalog(props.catalog, c))
            let sum = ''
            try { if (!unknown.length && codes.length) sum = formatEur(packageLines({ name: r.name, codes }, props.catalog, '2000-01-01').lines.reduce((s, l) => s + lineCents(l), 0)) } catch { /* unvollständig */ }
            return (
              <tr key={i}>
                <td><input aria-label="Paketname" value={r.name} placeholder="z. B. Einzeltherapie" onChange={(e) => set(i, { name: e.target.value })} /></td>
                <td>
                  <input aria-label="Ziffern" className={unknown.length ? 'bad' : ''} value={r.codes} placeholder="870, 801" onChange={(e) => set(i, { codes: e.target.value })} />
                  {unknown.length > 0 && <small className="err-text">Nicht im Katalog: {unknown.join(', ')}</small>}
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
        <button onClick={() => setRows([...rows, { name: '', codes: '' }])} disabled={rows.length >= MAX_PACKAGES}><IconPlus />Paket</button>
        <button className="primary" onClick={save} disabled={!dirty}>Pakete speichern</button>
        {msg && <span className={msg.ok ? 'ok' : 'err-text'}>{msg.text}</span>}
      </div>
    </section>
  )
}
