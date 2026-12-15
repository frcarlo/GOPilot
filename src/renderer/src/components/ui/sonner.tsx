import type React from 'react'
import { useEffect, useState } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

/** Folgt data-theme am Wurzelelement (wird von theme.ts gesetzt). */
function useDarkAttr() {
  const read = () => document.documentElement.dataset.theme === 'dark'
  const [dark, setDark] = useState(read)
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(read()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => mo.disconnect()
  }, [])
  return dark
}

/** Meldungen unten rechts; Farben kommen aus den Theme-Tokens (hell/dunkel, Farbschema). */
function Toaster(props: ToasterProps) {
  const dark = useDarkAttr()
  return (
    <Sonner
      theme={dark ? 'dark' : 'light'}
      position="bottom-right"
      offset={{ bottom: 76, right: 20 }}
      closeButton
      richColors={false}
      toastOptions={{
        classNames: {
          toast: '!rounded-lg !border !border-border !bg-background !text-foreground !shadow-panel !font-sans !text-sm',
          description: '!text-muted-foreground',
          success: '!border-l-4 !border-l-ok [&_[data-icon]]:!text-ok',
          error: '!border-l-4 !border-l-err [&_[data-icon]]:!text-err',
          closeButton: '!bg-background !border-border !text-muted-foreground hover:!text-foreground'
        }
      }}
      style={{ '--width': '420px' } as React.CSSProperties}
      {...props}
    />
  )
}

export { Toaster }
