import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/** Statusmarke für Rechnungen und kurze Kennzeichnungen. */
const badgeVariants = cva(
  'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-[7px] py-px text-[11px] leading-4 font-semibold',
  {
    variants: {
      variant: {
        neutral: 'bg-hover text-muted-foreground',
        draft: 'bg-warn-soft text-warn',
        final: 'bg-accent text-primary',
        paid: 'bg-ok-soft text-ok',
        cancelled: 'bg-err-soft text-err',
        storno: 'bg-err-soft text-err',
        archived: 'border border-dashed border-line-strong text-muted-foreground'
      }
    },
    defaultVariants: { variant: 'neutral' }
  }
)

type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>

function Badge({ className, variant, ...props }: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
}

const STATUS_LABEL: Record<string, string> = { draft: 'Entwurf', final: 'Offen', paid: 'Bezahlt', cancelled: 'Storniert' }

/** Marke für den Rechnungsstatus; Stornorechnungen heißen immer „Storno“. */
function StatusBadge({ status, kind, className }: { status: string; kind?: string; className?: string }) {
  const variant: BadgeVariant = kind === 'storno' ? 'storno' : (status in STATUS_LABEL ? (status as BadgeVariant) : 'neutral')
  return <Badge variant={variant} className={className}>{kind === 'storno' ? 'Storno' : STATUS_LABEL[status] ?? status}</Badge>
}

const statusLabel = (status: string, kind?: string) => (kind === 'storno' ? 'Storno' : STATUS_LABEL[status] ?? status)

export { Badge, StatusBadge, badgeVariants, statusLabel }
