import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { LogoMark } from './Icons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'

type Info = Awaited<ReturnType<typeof window.api.appInfo>>

/** „Über GOPilot“: Version, Hinweise zu Daten und Lizenzen. Öffnet über Menü Hilfe oder die Versionsangabe in der Seitenleiste. */
export function About(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [info, setInfo] = useState<Info | null>(null)
  useEffect(() => { if (props.open && !info) void window.api.appInfo().then(setInfo) }, [props.open, info])

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="w-[min(460px,92vw)]">
        <div className="flex items-center gap-3.5">
          <LogoMark size={44} />
          <div>
            <DialogTitle className="text-2xl tracking-[-.02em]">GOP<span className="text-primary">ilot</span></DialogTitle>
            <div className="text-muted-foreground tabular-nums">Version {info?.version ?? '…'}</div>
          </div>
        </div>
        <DialogDescription className="text-foreground">
          Privatrechnungen für Psychotherapie nach GOP/GOÄ. Alle Daten bleiben verschlüsselt auf diesem Rechner.
        </DialogDescription>
        {info && (
          <a href={`${info.repo}/releases`} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1.5 text-primary underline-offset-4 hover:underline">
            Neue Versionen auf GitHub<ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
        {info && (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-panel px-3 py-2.5 text-xs text-muted-foreground">
            <dt className="font-semibold">System</dt><dd className="m-0">{info.platform}</dd>
            <dt className="font-semibold">Electron</dt><dd className="m-0">{info.electron} (Chromium {info.chrome}, Node {info.node})</dd>
            <dt className="font-semibold">Datenordner</dt><dd className="m-0 break-all select-text">{info.dataDir}</dd>
          </dl>
        )}
        <p className="m-0 text-xs text-muted-foreground">Schriften Source Sans 3, Source Serif 4 und Inter unter der SIL Open Font License 1.1.</p>
        <DialogFooter>
          <DialogClose asChild><Button variant="default">Schließen</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
