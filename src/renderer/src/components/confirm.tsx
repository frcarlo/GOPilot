import { useEffect, useState, type ReactNode } from 'react'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface ConfirmOptions {
  title: string
  /** Fließtext; Absätze als Array */
  description?: ReactNode | ReactNode[]
  confirmLabel?: string
  cancelLabel?: string
  /** Rote Bestätigung für Löschen, Stornieren, Überschreiben */
  destructive?: boolean
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void }
let push: ((p: Pending) => void) | null = null

/**
 * Ersatz für window.confirm: gleicher Ablauf (await → true/false), aber im Stil der App,
 * mit Fokusfalle und sprechenden Knöpfen statt „OK“. <ConfirmHost /> muss einmal gerendert sein.
 */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  if (!push) return Promise.resolve(window.confirm([opts.title, ...[opts.description].flat().filter((d) => typeof d === 'string')].join('\n\n')))
  return new Promise((resolve) => push!({ ...opts, resolve }))
}

export function ConfirmHost() {
  const [cur, setCur] = useState<Pending | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    push = (p) => { setCur(p); setOpen(true) }
    return () => { push = null }
  }, [])
  const close = (ok: boolean) => { cur?.resolve(ok); setOpen(false) }
  const paras = cur ? [cur.description].flat().filter(Boolean) : []
  return (
    <AlertDialog open={open} onOpenChange={(o) => { if (!o) close(false) }}>
      {cur && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{cur.title}</AlertDialogTitle>
            {paras.length > 0 && (
              <AlertDialogDescription asChild>
                <div className="flex flex-col gap-2 leading-normal">{paras.map((p, i) => <p key={i} className="m-0">{p}</p>)}</div>
              </AlertDialogDescription>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => close(false)}>{cur.cancelLabel ?? 'Abbrechen'}</AlertDialogCancel>
            <AlertDialogAction className={cn(cur.destructive && buttonVariants({ variant: 'destructive' }))} onClick={() => close(true)}>
              {cur.confirmLabel ?? 'OK'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  )
}
