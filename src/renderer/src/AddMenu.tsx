import { Fragment } from 'react'
import { ChevronUp } from 'lucide-react'
import { IconPlus } from './Icons'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export interface MenuItem {
  label: string
  hint?: string
  disabled?: boolean
  title?: string
  separatorBefore?: boolean
  onSelect: () => void
}

/** Knopf mit aufklappendem Menü (öffnet nach oben). Tastatur, Tippsuche und Fensterrand übernimmt Radix. */
export function AddMenu(props: { label: string; items: MenuItem[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="group">
          <IconPlus />{props.label}
          <ChevronUp className="-mr-1 size-3.5 opacity-60 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-[280px]">
        {props.items.map((it, i) => (
          <Fragment key={i}>
            {it.separatorBefore && <DropdownMenuSeparator />}
            <DropdownMenuItem disabled={it.disabled} title={it.title} onSelect={it.onSelect} className="flex-col items-start gap-px">
              <span className="font-semibold">{it.label}</span>
              {it.hint && <span className="text-xs text-muted-foreground">{it.hint}</span>}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
