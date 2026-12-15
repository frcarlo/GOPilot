import { useState } from 'react'
import { Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { LogoMark } from './Icons'
import { Button } from '@/components/ui/button'

const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** Sperrbildschirm beim Start, wenn ein App-Passwort eingerichtet ist. */
export function LockScreen(props: { onUnlocked: () => void }) {
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await window.api.unlock(pw); props.onUnlocked() } catch (x) { setErr(cleanError(x)); setPw('') } finally { setBusy(false) }
  }
  return (
    <div className="flex h-screen items-center justify-center bg-panel p-4">
      <form onSubmit={submit} aria-labelledby="lock-title"
        className="flex w-[min(380px,100%)] flex-col gap-4 rounded-xl border border-border bg-background p-7 shadow-panel animate-in fade-in-0 zoom-in-[.98] duration-200">
        <div className="flex items-center gap-2.5">
          <LogoMark size={34} />
          <span className="text-[22px] font-bold tracking-[-.02em]">GOP<span className="text-primary">ilot</span></span>
        </div>
        <div>
          <h1 id="lock-title" className="mb-1 flex items-center gap-2 text-base"><LockKeyhole className="size-4 text-muted-foreground" aria-hidden />Gesperrt</h1>
          <p className="m-0 text-muted-foreground">Die Daten sind verschlüsselt. Bitte das App-Passwort eingeben.</p>
        </div>
        <label htmlFor="lock-pw">App-Passwort
          <span className="relative block">
            <input id="lock-pw" type={show ? 'text' : 'password'} autoFocus autoComplete="current-password" value={pw}
              onChange={(e) => { setPw(e.target.value); if (err) setErr('') }} className={err ? 'bad pr-10' : 'pr-10'}
              aria-invalid={!!err} aria-describedby={err ? 'lock-err' : undefined} />
            <Button type="button" variant="ghost" size="icon" className="absolute top-1/2 right-1 -translate-y-1/2"
              onClick={() => setShow(!show)} aria-label={show ? 'Passwort verbergen' : 'Passwort anzeigen'} aria-pressed={show}>
              {show ? <EyeOff /> : <Eye />}
            </Button>
          </span>
        </label>
        {err && <p id="lock-err" role="alert" className="-mt-2 mb-0 text-[13px] text-err">{err}</p>}
        <Button type="submit" variant="default" size="lg" disabled={!pw || busy}>{busy ? 'Prüfe …' : 'Entsperren'}</Button>
        <p className="m-0 text-xs leading-normal text-muted-foreground">Passwort vergessen? Dann lassen sich die Daten nur aus einer Sicherung mit Wiederherstellungs-Passwort zurückholen.</p>
      </form>
    </div>
  )
}
