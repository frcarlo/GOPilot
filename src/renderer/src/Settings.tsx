import { useEffect, useState } from 'react'
import type { Issuer } from '../../core/types'
import { isValidIban, isValidBic } from '../../core/iban'

type Field = { key: keyof Issuer; label: string; wide?: boolean; placeholder?: string }

const groups: { title: string; fields: Field[] }[] = [
  { title: 'Praxis', fields: [
    { key: 'practice', label: 'Praxisname', wide: true, placeholder: 'z. B. Praxis für Psychotherapie' },
    { key: 'name', label: 'Name mit Titel', placeholder: 'Dipl.-Psych. Vorname Nachname' },
    { key: 'role', label: 'Berufsbezeichnung', placeholder: 'z. B. Psychologische Psychotherapeutin' }
  ] },
  { title: 'Adresse', fields: [
    { key: 'street', label: 'Straße und Hausnummer', placeholder: 'Straße Hausnummer' },
    { key: 'city', label: 'PLZ und Ort', placeholder: 'PLZ Ort' }
  ] },
  { title: 'Kontakt', fields: [
    { key: 'phone', label: 'Telefon', placeholder: 'Vorwahl Nummer' },
    { key: 'fax', label: 'Fax (optional)', placeholder: 'leer lassen, wenn kein Fax' },
    { key: 'email', label: 'E-Mail (optional)', placeholder: 'name@praxis.de' }
  ] },
  { title: 'Steuer und Abrechnung', fields: [
    { key: 'taxNo', label: 'Steuernummer', placeholder: 'vom Finanzamt, z. B. 123/456/78901' },
    { key: 'bsnr', label: 'BSNR', placeholder: 'Betriebsstättennummer (9 Ziffern)' },
    { key: 'lanr', label: 'LANR', placeholder: 'Arztnummer (9 Ziffern)' }
  ] },
  { title: 'Bankverbindung', fields: [
    { key: 'accountHolder', label: 'Kontoinhaber (für GiroCode)', placeholder: 'Name wie bei der Bank' },
    { key: 'bankName', label: 'Bank', placeholder: 'Name der Bank' },
    { key: 'iban', label: 'IBAN', placeholder: 'DE.. .... .... .... .... ..' },
    { key: 'bic', label: 'BIC', placeholder: '8 oder 11 Zeichen' }
  ] }
]

/** Stammdaten des Rechnungsstellers: erscheinen in Kopf, Fußzeile und Zahlungsblock jeder Rechnung. */
export function Settings(props: { onSaved: () => void }) {
  const [issuer, setIssuer] = useState<Issuer | null>(null)
  const [dirty, setDirty] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => { void window.api.getIssuer().then(setIssuer) }, [])
  if (!issuer) return <p>Lade …</p>

  const set = (k: keyof Issuer, v: string) => { setIssuer({ ...issuer, [k]: v }); setDirty(true); setMsg(null) }
  const ibanBad = issuer.iban.trim() !== '' && !isValidIban(issuer.iban)
  const bicBad = issuer.bic.trim() !== '' && !isValidBic(issuer.bic)

  const save = async () => {
    try {
      setIssuer(await window.api.saveIssuer(issuer))
      setDirty(false)
      setMsg({ ok: true, text: 'Gespeichert. Gilt für alle Entwürfe und neuen Rechnungen.' })
      props.onSaved()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    }
  }

  return (
    <div className="settings">
      <div className="head">
        <h2>Stammdaten{dirty && <span className="dot" title="Ungespeichert"> ●</span>}</h2>
        <div className="actions">
          {msg && <span className={msg.ok ? 'ok' : 'warn'}>{msg.text}</span>}
          <button className="primary" onClick={save} disabled={!dirty || ibanBad || bicBad}>Speichern</button>
        </div>
      </div>
      {!issuer.name.trim() && (
        <div className="setup-hint" role="note">
          <b>Willkommen bei GOPilot.</b> Bitte zuerst die Stammdaten Ihrer Praxis ausfüllen. Pflicht ist mindestens der Name.
          Ohne IBAN erscheint kein GiroCode auf der Rechnung.
        </div>
      )}
      <p className="muted">Diese Angaben stehen im Briefkopf, in der Fußzeile und im Zahlungsblock mit GiroCode.</p>
      <div className="settings-grid">
        {groups.map((g) => (
          <fieldset key={g.title}>
            <legend>{g.title}</legend>
            {g.fields.map((f) => (
              <label key={f.key} className={f.wide ? 'wide' : ''}>
                {f.label}
                <input
                  value={String(issuer[f.key] ?? '')}
                  placeholder={f.placeholder}
                  className={(f.key === 'iban' && ibanBad) || (f.key === 'bic' && bicBad) ? 'bad' : ''}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                {f.key === 'iban' && ibanBad && <small className="warn">IBAN ungültig</small>}
                {f.key === 'bic' && bicBad && <small className="warn">BIC ungültig</small>}
              </label>
            ))}
          </fieldset>
        ))}
      </div>

    </div>
  )
}
