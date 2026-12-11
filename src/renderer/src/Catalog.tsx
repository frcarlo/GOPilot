import { useState } from 'react'
import type { CatalogItem } from '../../core/types'
import type { ServicePackage } from '../../core/packages'
import { Packages } from './Packages'

const empty: Omit<CatalogItem, 'id'> = { code: '', schedule: 'GOP', text: '', points: null, defaultFactor: '2.3', fixedCents: null }

/** Katalog der Ziffern: anlegen, ändern, löschen, CSV importieren. */
export function Catalog(props: { items: CatalogItem[]; reload: () => void; packages: ServicePackage[]; onPackages: (l: ServicePackage[]) => void }) {
  const [draft, setDraft] = useState<Omit<CatalogItem, 'id'>>(empty)
  const [msg, setMsg] = useState('')

  const save = async () => {
    if (!draft.code || !draft.text) return setMsg('Ziffer und Text sind Pflicht.')
    await window.api.upsertCatalog(draft)
    setDraft(empty)
    setMsg('Gespeichert.')
    props.reload()
  }

  return (
    <div className="catalog">
      <Packages catalog={props.items} packages={props.packages} onSaved={props.onPackages} />
      <h2>Leistungskatalog</h2>
      <p className="muted">Betrag = Punkte × 5,82873 Cent × Faktor. Für Leistungen ohne Punkte einen Festpreis eintragen.</p>
      <table className="grid">
        <thead><tr><th>Ordnung</th><th>Ziffer</th><th>Text</th><th>Punkte</th><th>Faktor</th><th>Festpreis €</th><th /></tr></thead>
        <tbody>
          {props.items.map((c) => (
            <tr key={c.id} onClick={() => setDraft({ ...c })} className="clickable">
              <td>{c.schedule}</td><td>{c.code}</td><td>{c.text}</td><td>{c.points ?? ''}</td>
              <td>{c.defaultFactor?.replace('.', ',') ?? ''}</td>
              <td>{c.fixedCents != null ? (c.fixedCents / 100).toFixed(2).replace('.', ',') : ''}</td>
              <td><button className="link" onClick={async (e) => { e.stopPropagation(); await window.api.deleteCatalog(c.id); props.reload() }}>löschen</button></td>
            </tr>
          ))}
          <tr className="new">
            <td>
              <select value={draft.schedule} onChange={(e) => setDraft({ ...draft, schedule: e.target.value as CatalogItem['schedule'] })}>
                <option>GOP</option><option>GOÄ</option><option>FREI</option>
              </select>
            </td>
            <td><input value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} placeholder="870" /></td>
            <td><input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Leistungstext" /></td>
            <td><input value={draft.points ?? ''} onChange={(e) => setDraft({ ...draft, points: e.target.value ? Number(e.target.value) : null })} /></td>
            <td><input value={draft.defaultFactor?.replace('.', ',') ?? ''} onChange={(e) => setDraft({ ...draft, defaultFactor: e.target.value ? e.target.value.replace(',', '.') : null })} /></td>
            <td><input value={draft.fixedCents != null ? String(draft.fixedCents / 100).replace('.', ',') : ''} onChange={(e) => setDraft({ ...draft, fixedCents: e.target.value ? Math.round(Number(e.target.value.replace(',', '.')) * 100) : null })} /></td>
            <td><button onClick={save}>Speichern</button></td>
          </tr>
        </tbody>
      </table>
      <div className="row">
        <button onClick={async () => { const n = await window.api.importCatalog(); setMsg(`${n} Einträge importiert.`); props.reload() }}>CSV importieren</button>
        <span className="muted">Format: Ziffer;Ordnung;Text;Punkte;Faktor;Festpreis</span>
        {msg && <span className="ok">{msg}</span>}
      </div>
    </div>
  )
}
