import { useEffect, useState } from 'react'
import { LogoMark } from './Icons'

type Info = Awaited<ReturnType<typeof window.api.appInfo>>

/** „Über GOPilot“: Version, Hinweise zu Daten und Lizenzen. Öffnet über Menü Hilfe oder die Versionsangabe in der Seitenleiste. */
export function About(props: { onClose: () => void }) {
  const [info, setInfo] = useState<Info | null>(null)
  useEffect(() => { void window.api.appInfo().then(setInfo) }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [props.onClose])

  return (
    <div className="modal-backdrop" onClick={props.onClose}>
      <div className="modal about" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={(e) => e.stopPropagation()}>
        <div className="about-head">
          <span className="about-logo"><LogoMark /></span>
          <div>
            <h2 id="about-title">GOP<span>ilot</span></h2>
            <div className="about-ver">Version {info?.version ?? '…'}</div>
          </div>
        </div>
        <p>Privatrechnungen für Psychotherapie nach GOP/GOÄ. Alle Daten bleiben verschlüsselt auf diesem Rechner.</p>
        <p>
          <a href={info ? `${info.repo}/releases` : undefined} target="_blank" rel="noreferrer">Neue Versionen auf GitHub</a>
        </p>
        {info && (
          <dl className="about-tech">
            <dt>System</dt><dd>{info.platform}</dd>
            <dt>Electron</dt><dd>{info.electron} (Chromium {info.chrome}, Node {info.node})</dd>
            <dt>Datenordner</dt><dd className="path">{info.dataDir}</dd>
          </dl>
        )}
        <p className="muted small">Schriften Source Sans 3, Source Serif 4 und Inter unter der SIL Open Font License 1.1.</p>
        <div className="about-actions"><button className="primary" onClick={props.onClose} autoFocus>Schließen</button></div>
      </div>
    </div>
  )
}
