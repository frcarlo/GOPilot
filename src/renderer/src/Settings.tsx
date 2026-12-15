import { useEffect, useState } from 'react'
import type { Issuer } from '../../core/types'
import { isValidIban, isValidBic } from '../../core/iban'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'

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

  useEffect(() => { void window.api.getIssuer().then(setIssuer) }, [])
  if (!issuer) return <p className="muted" role="status">Lade …</p>

  const set = (k: keyof Issuer, v: string) => { setIssuer({ ...issuer, [k]: v }); setDirty(true) }
  const ibanBad = issuer.iban.trim() !== '' && !isValidIban(issuer.iban)
  const bicBad = issuer.bic.trim() !== '' && !isValidBic(issuer.bic)

  const save = async () => {
    try {
      setIssuer(await window.api.saveIssuer(issuer))
      setDirty(false)
      toast.success('Stammdaten gespeichert. Gilt für alle Entwürfe und neuen Rechnungen.')
      props.onSaved()
    } catch (e) {
      toast.error((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), { duration: 9000 })
    }
  }

  return (
    <div className="settings">
      {/* Kopf bleibt beim Scrollen stehen, damit „Speichern“ immer erreichbar ist */}
      <div className="head sticky -top-6 z-10 -mx-7 mb-0 border-b border-border bg-background/95 px-7 py-3 backdrop-blur-sm">
        <h2 className="flex items-center gap-2.5">Stammdaten{dirty && <span className="unsaved">Nicht gespeichert</span>}</h2>
        <div className="actions">
          {(ibanBad || bicBad) && <span className="text-[13px] text-err">Bitte {ibanBad ? 'IBAN' : 'BIC'} prüfen</span>}
          <Button variant="default" onClick={save} disabled={!dirty || ibanBad || bicBad} title="Speichern">Speichern</Button>
        </div>
      </div>
      {!issuer.name.trim() && (
        <div className="setup-hint" role="note">
          <b>Willkommen bei GOPilot.</b> Bitte zuerst die Stammdaten deiner Praxis ausfüllen. Pflicht ist mindestens der Name.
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
                  aria-invalid={(f.key === 'iban' && ibanBad) || (f.key === 'bic' && bicBad) || undefined}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                {f.key === 'iban' && ibanBad && <small className="text-err">IBAN ungültig (Prüfziffer oder Länge stimmt nicht)</small>}
                {f.key === 'bic' && bicBad && <small className="text-err">BIC ungültig (8 oder 11 Zeichen)</small>}
              </label>
            ))}
          </fieldset>
        ))}
      </div>

    </div>
  )
}
