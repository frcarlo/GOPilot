import { app, BrowserWindow } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Seitenzahl eines von Chromium erzeugten PDFs. */
export function pdfPageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length
}

/** Dieselbe Rechnung mit engeren Abständen (Klasse compact am body). */
export const compactHtml = (html: string) => html.replace(/<body(\s[^>]*)?>/, (m) => (m.includes('class=') ? m.replace('class="', 'class="compact ') : m.replace('<body', '<body class="compact"')))

/**
 * Wie exportPdf, aber wenn die Rechnung knapp eine Seite zu lang ist (z. B. nur der Gruß auf Seite 2),
 * wird sie mit engeren Abständen gesetzt, sofern sie dadurch auf weniger Seiten passt.
 * Liefert das PDF und das dafür verwendete HTML (für den Druck).
 */
export async function fitPdf(html: string): Promise<{ pdf: Buffer; html: string; compact: boolean }> {
  const pdf = await exportPdf(html)
  const pages = pdfPageCount(pdf)
  if (pages > 1) {
    const tight = compactHtml(html)
    const pdf2 = await exportPdf(tight)
    if (pdfPageCount(pdf2) < pages) return { pdf: pdf2, html: tight, compact: true }
  }
  return { pdf, html, compact: false }
}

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
