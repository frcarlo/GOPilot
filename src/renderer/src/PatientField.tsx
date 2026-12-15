import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Customer, Invoice } from '../../core/types'
import { normalizePatientNo } from '../../core/numbering'

type Found = { customer: Omit<Customer, 'id'> | null; seq: number | undefined; count: number; number?: string }

const fullName = (c: Pick<Customer, 'title' | 'firstName' | 'lastName'>) => [c.title, c.firstName, c.lastName].filter(Boolean).join(' ')

/**
 * Patienten-Nr. des Empfängers. Zeigt, die wievielte Rechnung des Patienten das ist, und bietet an,
 * die zuletzt verwendete Anschrift zu übernehmen. Im Nummernkreis pro Patient folgt die
 * Rechnungsnummer der Patienten-Nr. (nur wenn diese geändert wird, nicht schon beim Öffnen).
 */
export function PatientField({ inv, editable, perPatient, onChange, onNumber }: {
  inv: Invoice; editable: boolean; perPatient: boolean; onChange: (patch: Partial<Customer>) => void; onNumber: (n: string) => void
}) {
  const no = inv.customer.patientNo ?? ''
  const [found, setFound] = useState<Found | null>(null)
  const seen = useRef({ id: inv.id, no: normalizePatientNo(no) })
  useEffect(() => {
    const p = normalizePatientNo(no)
    const changed = seen.current.id === inv.id && seen.current.no !== p
    seen.current = { id: inv.id, no: p }
    if (!p || !editable) { setFound(null); return }
    const t = setTimeout(() => {
      window.api.findPatient(no, inv.id, inv.date).then((f) => {
        setFound(f)
        if (changed && perPatient && f.number) onNumber(f.number)
      }).catch(() => setFound(null))
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [no, inv.id, editable])

  const c = inv.customer
  const known = found?.customer
  const emptyRecipient = !c.lastName.trim() && !c.street.trim()
  const otherName = known && c.lastName.trim() && normalizePatientNo(known.lastName) !== normalizePatientNo(c.lastName)

  let hint: ReactNode = perPatient
    ? <small className="muted">Jeder Patient hat seine eigenen Rechnungsnummern. Gleiche Nr. = gleicher Patient.</small>
    : <small className="muted">Optional. Gleiche Nr. = gleicher Patient; die Rechnungsnummer bleibt praxisweit.</small>
  if (!editable && inv.patientSeq) hint = <small className="muted">{inv.patientSeq}. Rechnung dieses Patienten</small>
  else if (found && found.count === 0) hint = <small className="muted">Neuer Patient · 1. Rechnung</small>
  else if (found) hint = (
    <small className="muted">
      {found.seq}. Rechnung dieses Patienten{known ? ` (zuletzt: ${fullName(known)})` : ''}
      {known && emptyRecipient && <> · <button type="button" className="link inline" onClick={() => onChange({ ...known, patientNo: no })}>Anschrift übernehmen</button></>}
      {otherName && <span className="warn"> · Unter dieser Nr. ist {fullName(known)} gespeichert.</span>}
    </small>
  )

  return (
    <div className="fgrid patient">
      <label>Patienten-Nr.<input value={no} disabled={!editable} placeholder="z. B. 17" maxLength={20}
        onChange={(e) => onChange({ patientNo: e.target.value })} /></label>
      <div className="patient-hint" aria-live="polite">{hint}</div>
    </div>
  )
}
