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
