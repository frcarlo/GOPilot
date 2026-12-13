import { app, BrowserWindow } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Rendert HTML in einem unsichtbaren Fenster und druckt es als PDF (A4, Ränder aus @page). */
export async function exportPdf(html: string): Promise<Buffer> {
  const dir = mkdtempSync(join(app.getPath('temp'), 'gopilot-'))
  const file = join(dir, 'rechnung.html')
  writeFileSync(file, html)
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await w.loadFile(file)
    return await w.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })
  } finally {
    w.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Druckt HTML über den Druckdialog des Systems. Das Fenster bleibt unsichtbar,
 * der Dialog gehört zum Hauptfenster. Liefert false, wenn abgebrochen wurde.
 */
export async function printHtml(html: string): Promise<boolean> {
  const dir = mkdtempSync(join(app.getPath('temp'), 'gopilot-'))
  const file = join(dir, 'rechnung.html')
  writeFileSync(file, html)
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await w.loadFile(file)
    return await new Promise<boolean>((resolve, reject) => {
      w.webContents.print({ silent: false, printBackground: true, pageSize: 'A4' }, (ok, reason) => {
        if (ok || /cancel/i.test(reason)) resolve(ok)
        else reject(new Error(`Drucken fehlgeschlagen: ${reason}`))
      })
    })
  } finally {
    w.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}
