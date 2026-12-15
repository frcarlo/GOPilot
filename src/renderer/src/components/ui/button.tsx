import * as React from 'react'
import { Slot } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/** Knopf im Stil der App: 34 px hoch, 7 px Radius, Akzentfarbe über die Theme-Tokens. */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors select-none disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'border border-primary bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover',
        outline: 'border border-input bg-field text-foreground hover:bg-hover',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-accent',
        ghost: 'text-muted-foreground hover:bg-hover hover:text-foreground',
        destructive: 'border border-err bg-err text-white hover:opacity-90 dark:text-background',
        'destructive-outline': 'border border-input bg-field text-err hover:border-err hover:bg-err-soft',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline'
      },
      size: {
        default: 'h-[34px] px-3.5',
        sm: 'h-7 rounded-sm px-2.5 text-[12.5px]',
        lg: 'h-[38px] px-4 font-semibold',
        icon: 'size-7 rounded-sm',
        'icon-sm': 'size-6 rounded-sm'
      }
    },
    defaultVariants: { variant: 'outline', size: 'default' }
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
