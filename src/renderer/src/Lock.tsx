import { useState } from 'react'

const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Sperrbildschirm beim Start, wenn ein App-Passwort eingerichtet ist. */
export function LockScreen(props: { onUnlocked: () => void }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await window.api.unlock(pw); props.onUnlocked() } catch (x) { setErr(cleanError(x)); setPw('') } finally { setBusy(false) }
  }
  return (
    <div className="lock">
      <form className="lock-card" onSubmit={submit}>
        <div className="brand">GOP<span>ilot</span></div>
        <p className="muted">Die Daten sind verschlüsselt. Bitte das App-Passwort eingeben.</p>
        <label>App-Passwort
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} className={err ? 'bad' : ''} />
        </label>
        {err && <small className="warn">{err}</small>}
        <button className="primary" disabled={!pw || busy}>{busy ? 'Prüfe …' : 'Entsperren'}</button>
        <small className="muted">Passwort vergessen? Dann lassen sich die Daten nur aus einer Sicherung mit Wiederherstellungs-Passwort zurückholen.</small>
      </form>
    </div>
  )
}
