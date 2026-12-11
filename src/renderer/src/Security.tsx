import { useEffect, useState } from 'react'
import type { KeyStatus } from '../../main/keystore'

const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const MODE_TEXT: Record<KeyStatus['mode'], string> = {
  os: 'Der Schlüssel ist mit deiner Anmeldung am Betriebssystem geschützt (Windows-Anmeldung, macOS-Schlüsselbund bzw. Linux-Schlüsselbund).',
  password: 'Der Schlüssel ist mit deinem App-Passwort geschützt. Ohne Passwort kommt niemand an die Daten, auch nicht mit Zugriff auf die Festplatte.',
  plain: 'Achtung: Auf diesem Linux-System ist kein Schlüsselbund verfügbar. Der Schlüssel liegt ungeschützt neben der Datenbank. Bitte ein App-Passwort einrichten.'
}

/** Rubrik „Sicherheit“: Verschlüsselungsstatus, App-Passwort, Sicherung und Wiederherstellung. */
export function Security() {
  const [st, setSt] = useState<KeyStatus | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [pw1, setPw1] = useState(''); const [pw2, setPw2] = useState(''); const [ack, setAck] = useState(false)
  const [oldPw, setOldPw] = useState('')
  const [bPw1, setBPw1] = useState(''); const [bPw2, setBPw2] = useState('')
  const [rPw, setRPw] = useState(''); const [rApp, setRApp] = useState('')
  useEffect(() => { void window.api.securityStatus().then(setSt) }, [])
  if (!st) return <p>Lade …</p>

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null)
    try { await fn(); setMsg({ ok: true, text: ok }); setSt(await window.api.securityStatus()) } catch (e) { setMsg({ ok: false, text: cleanError(e) }) }
  }
  const reset = () => { setPw1(''); setPw2(''); setOldPw(''); setAck(false) }
  const pwOk = pw1.length >= 8 && pw1 === pw2
  const hasPw = st.mode === 'password'

  return (
    <div className="security">
      <h2>Sicherheit</h2>
      {msg && <p className={msg.ok ? 'ok' : 'warn'} role="status">{msg.text}</p>}

      <fieldset>
        <legend>Verschlüsselung</legend>
        <p><span className="pill final">aktiv</span> Namen, Anschriften, Titel und Diagnosen werden mit AES-256 verschlüsselt gespeichert, ebenso abgeschlossene Rechnungen und die PDFs im Archiv. Beträge, Daten, Ziffern und Rechnungsnummern bleiben lesbar, damit Listen und Summen schnell sind.</p>
        <p className={st.mode === 'plain' ? 'warn' : 'muted'}>{MODE_TEXT[st.mode]}</p>
        <p className="muted">Zusätzlich empfohlen: Festplattenverschlüsselung (BitLocker, FileVault oder LUKS).</p>
      </fieldset>

      <fieldset>
        <legend>App-Passwort</legend>
        {!hasPw ? (
          <>
            <p className="muted">Mit App-Passwort fragt GOPilot bei jedem Start danach. Der Schlüssel wird dann nur noch mit dem Passwort geschützt.</p>
            <div className="pw-row">
              <label>Neues Passwort (mind. 8 Zeichen)<input type="password" value={pw1} onChange={(e) => setPw1(e.target.value)} autoComplete="new-password" /></label>
              <label>Wiederholen<input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={pw2 && pw1 !== pw2 ? 'bad' : ''} autoComplete="new-password" /></label>
            </div>
            <label className="check warnbox"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              Ich habe verstanden: Wenn ich das Passwort vergesse, sind die Daten verloren, außer ich habe eine Sicherung mit Wiederherstellungs-Passwort.</label>
            <div><button className="primary" disabled={!pwOk || !ack} onClick={() => void run(async () => { await window.api.enablePassword(pw1); reset() }, 'App-Passwort eingerichtet. Ab dem nächsten Start wird danach gefragt.')}>App-Passwort einrichten</button></div>
          </>
        ) : (
          <>
            <p className="muted">Das App-Passwort ist eingerichtet.</p>
            <div className="pw-row">
              <label>Aktuelles Passwort<input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></label>
              <label>Neues Passwort<input type="password" value={pw1} onChange={(e) => setPw1(e.target.value)} autoComplete="new-password" /></label>
              <label>Wiederholen<input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={pw2 && pw1 !== pw2 ? 'bad' : ''} autoComplete="new-password" /></label>
            </div>
            <div className="row">
              <button disabled={!oldPw || !pwOk} onClick={() => void run(async () => { await window.api.changePassword(oldPw, pw1); reset() }, 'Passwort geändert.')}>Passwort ändern</button>
              <button disabled={!oldPw} onClick={() => void run(async () => { await window.api.disablePassword(oldPw); reset() }, 'App-Passwort entfernt.')}>App-Passwort entfernen</button>
              <button onClick={() => void window.api.lock()}>Jetzt sperren</button>
            </div>
          </>
        )}
      </fieldset>

      <fieldset>
        <legend>Sicherung</legend>
        <p className="muted">Speichert alle Rechnungen, Stammdaten, Katalog und Gestaltung in einer verschlüsselten Datei. Das Wiederherstellungs-Passwort ist unabhängig vom App-Passwort. Gut aufbewahren, z. B. auf Papier im Tresor. Archiv-PDFs sind nicht enthalten, sie lassen sich aus den Rechnungen neu erzeugen.</p>
        <div className="pw-row">
          <label>Wiederherstellungs-Passwort<input type="password" value={bPw1} onChange={(e) => setBPw1(e.target.value)} autoComplete="new-password" /></label>
          <label>Wiederholen<input type="password" value={bPw2} onChange={(e) => setBPw2(e.target.value)} className={bPw2 && bPw1 !== bPw2 ? 'bad' : ''} autoComplete="new-password" /></label>
        </div>
        <div><button className="primary" disabled={bPw1.length < 8 || bPw1 !== bPw2} onClick={() => void run(async () => {
          const p = await window.api.exportBackup(bPw1); if (!p) throw new Error('Abgebrochen.'); setBPw1(''); setBPw2('')
        }, 'Sicherung gespeichert.')}>Sicherung speichern …</button></div>
      </fieldset>

      <fieldset>
        <legend>Wiederherstellen</legend>
        <p className="muted">Ersetzt die Daten auf diesem Rechner durch die Sicherung (z. B. beim Umzug auf einen neuen Rechner). Der bisherige Stand bleibt als Kopie im Datenordner. GOPilot startet danach neu.</p>
        <div className="pw-row">
          <label>Wiederherstellungs-Passwort der Sicherung<input type="password" value={rPw} onChange={(e) => setRPw(e.target.value)} /></label>
          {hasPw && <label>Aktuelles App-Passwort<input type="password" value={rApp} onChange={(e) => setRApp(e.target.value)} /></label>}
        </div>
        <div><button disabled={!rPw || (hasPw && !rApp)} onClick={() => {
          if (!window.confirm('Alle Daten auf diesem Rechner durch die Sicherung ersetzen?')) return
          void run(async () => { const ok = await window.api.importBackup(rPw, hasPw ? rApp : undefined); if (!ok) throw new Error('Abgebrochen.') }, 'Sicherung wird geladen …')
        }}>Sicherung laden …</button></div>
      </fieldset>
    </div>
  )
}
