import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Repo } from './db'
import { exportPdf } from './pdf'
import { listLayouts, type LoadedLayout } from '../core/layout'
import { renderInvoiceHtml } from '../core/render'
import { parseCatalogCsv } from '../core/catalog'
import type { CatalogItem, Invoice, Issuer } from '../core/types'
import { MAX_LOGO_BYTES, type Design } from '../core/design'
import { isValidIban, isValidBic, formatIban } from '../core/iban'

let repo: Repo
let win: BrowserWindow | null = null

function layoutRoots(): string[] {
  const bundled = app.isPackaged ? join(process.resourcesPath, 'layouts') : join(app.getAppPath(), 'layouts')
  const user = join(app.getPath('userData'), 'layouts')
  mkdirSync(user, { recursive: true })
  return [bundled, user]
}

function layouts(): LoadedLayout[] {
  return listLayouts(layoutRoots())
}

function layoutFor(id: string): LoadedLayout {
  const all = layouts()
  const l = all.find((x) => x.config.id === id) ?? all[0]
  if (!l) throw new Error('Kein Layout gefunden')
  return l
}

/** Archivordner für abgeschlossene Rechnungen: Dokumente/GOPilot-Archiv/<Jahr>/ */
function archiveDir(year: string): string {
  const dir = join(app.getPath('documents'), 'GOPilot-Archiv', year)
  mkdirSync(dir, { recursive: true })
  return dir
}

const fileName = (inv: Invoice) => `${inv.kind === 'storno' ? 'Storno_' : ''}${inv.number}_${inv.customer.lastName || 'ohne-Name'}.pdf`.replace(/[^\wäöüÄÖÜß.\-]/g, '_')

/** Erzeugt das PDF einer abgeschlossenen Rechnung im Archiv und merkt sich den Pfad. */
async function archivePdf(id: number): Promise<string> {
  const inv = repo.getInvoice(id)
  const path = join(archiveDir(inv.date.slice(0, 4)), fileName(inv))
  writeFileSync(path, await exportPdf(await renderInvoiceHtml(inv, layoutFor(inv.layoutId), { accent: repo.getAccent(), design: repo.getDesign() })))
  repo.setPdfPath(id, path)
  return path
}

const today = () => new Date().toISOString().slice(0, 10)

function createWindow(): void {
  win = new BrowserWindow({
    width: 1400,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141c1d' : '#ffffff',
    height: 900,
    title: 'GOPilot',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

function registerIpc(): void {
  ipcMain.handle('invoices:list', () => repo.listInvoices())
  ipcMain.handle('invoice:get', (_e, id: number) => repo.getInvoice(id))
  ipcMain.handle('invoice:save', (_e, inv: Invoice) => {
    repo.updateDraft(inv)
    return repo.getInvoice(inv.id)
  })
  ipcMain.handle('invoice:check', (_e, inv: Invoice) => repo.checkFinalizable(inv))
  ipcMain.handle('invoice:finalize', async (_e, id: number) => {
    repo.finalize(id)
    await archivePdf(id)
    return repo.getInvoice(id)
  })
  ipcMain.handle('invoice:paid', (_e, id: number, paid: boolean) => repo.setPaid(id, paid, today()))
  ipcMain.handle('invoice:cancel', async (_e, id: number) => {
    const sid = repo.cancel(id, today())
    await archivePdf(sid)
    return sid
  })
  ipcMain.handle('invoice:copy', (_e, id: number) => repo.copy(id, today()))
  ipcMain.handle('pdf:open', async (_e, id: number) => {
    const inv = repo.getInvoice(id)
    const path = inv.pdfPath && existsSync(inv.pdfPath) ? inv.pdfPath : await archivePdf(id)
    const err = await shell.openPath(path)
    if (err) throw new Error(err)
    return path
  })
  ipcMain.handle('invoice:new', (_e, fromId: number) => {
    const src = repo.getInvoice(fromId)
    const today = new Date().toISOString().slice(0, 10)
    // Neue Rechnung bekommt einen eigenen, leeren Empfänger, damit Änderungen keine andere Rechnung betreffen.
    const customerId = repo.createCustomer({ salutation: 'Frau', firstName: '', lastName: '', street: '', city: '', diagnosis: '' })
    return repo.createInvoice({ date: today, issuerId: src.issuer.id, customerId, diagnosis: '', lines: [], layoutId: src.layoutId })
  })
  ipcMain.handle('issuer:get', () => repo.getIssuer())
  ipcMain.handle('issuer:save', (_e, i: Issuer) => {
    if (!i.name.trim()) throw new Error('Name ist Pflicht')
    if (!isValidIban(i.iban)) throw new Error('Die IBAN ist ungültig (Prüfziffer stimmt nicht)')
    if (!isValidBic(i.bic)) throw new Error('Der BIC ist ungültig (8 oder 11 Zeichen)')
    repo.updateIssuer({ ...i, iban: formatIban(i.iban), bic: i.bic.trim().toUpperCase() })
    return repo.getIssuer()
  })
  ipcMain.handle('design:get', () => repo.getDesign())
  ipcMain.handle('design:set', (_e, d: Design) => repo.setDesign(d))
  ipcMain.handle('invoiceSettings:get', () => repo.getInvoiceSettings())
  ipcMain.handle('invoiceSettings:set', (_e, v: { numberPattern: string; defaultDueDays: number }) => { repo.setInvoiceSettings(v); return repo.getInvoiceSettings() })
  ipcMain.handle('logo:pick', async () => {
    const r = await dialog.showOpenDialog({ title: 'Logo auswählen', properties: ['openFile'], filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp'] }] })
    if (r.canceled || !r.filePaths[0]) return null
    const file = r.filePaths[0]
    const buf = readFileSync(file)
    if (buf.length > MAX_LOGO_BYTES) throw new Error('Das Logo ist zu groß (höchstens 600 KB).')
    const ext = file.toLowerCase().split('.').pop()
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
    return `data:${mime};base64,${buf.toString('base64')}`
  })
  ipcMain.handle('accent:get', () => repo.getAccent())
  ipcMain.handle('accent:set', (_e, hex: string) => repo.setAccent(hex))
  ipcMain.handle('catalog:list', () => repo.listCatalog())
  ipcMain.handle('catalog:upsert', (_e, item: Omit<CatalogItem, 'id'>) => repo.upsertCatalogItem(item))
  ipcMain.handle('catalog:delete', (_e, id: number) => repo.deleteCatalogItem(id))
  ipcMain.handle('catalog:import', async () => {
    const res = await dialog.showOpenDialog(win!, { filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return 0
    const items = parseCatalogCsv(readFileSync(res.filePaths[0], 'utf8'))
    items.forEach((i) => repo.upsertCatalogItem(i))
    return items.length
  })
  ipcMain.handle('layout:texts', () => layoutFor('modern').config.texts ?? {})
  ipcMain.handle('layouts:list', () => layouts().map((l) => ({ id: l.config.id, name: l.config.name })))
  ipcMain.handle('render:html', (_e, inv: Invoice) => renderInvoiceHtml(inv, layoutFor(inv.layoutId), { accent: repo.getAccent(), design: repo.getDesign() }))
  ipcMain.handle('pdf:save', async (_e, inv: Invoice) => {
    const res = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), fileName(inv)), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (res.canceled || !res.filePath) return null
    const html = await renderInvoiceHtml(inv, layoutFor(inv.layoutId), { accent: repo.getAccent(), design: repo.getDesign() })
    writeFileSync(res.filePath, await exportPdf(html))
    return res.filePath
  })
  ipcMain.handle('shell:open', (_e, path: string) => shell.openPath(path))
  ipcMain.handle('theme:set', (_e, mode: 'system' | 'light' | 'dark') => {
    if (process.env.GOPILOT_THEME) return // Smoke-Test erzwingt das Theme
    nativeTheme.themeSource = mode
  })
}

/** Für CI: Screenshot des Fensters und PDF der ersten Rechnung schreiben, dann beenden. */
async function smokeTest(outDir: string): Promise<void> {
  mkdirSync(outDir, { recursive: true })
  await new Promise<void>((r) => win!.webContents.once('did-finish-load', () => r()))
  await new Promise((r) => setTimeout(r, 2500))
  writeFileSync(join(outDir, 'fenster.png'), (await win!.webContents.capturePage()).toPNG())
  const inv = repo.getInvoice(repo.listInvoices()[0].id)
  writeFileSync(join(outDir, 'rechnung.pdf'), await exportPdf(await renderInvoiceHtml(inv, layoutFor(inv.layoutId), { accent: repo.getAccent(), design: repo.getDesign() })))
  app.quit()
}

/** Übernimmt die Datenbank aus der Zeit, als die App noch „BillUI“ hieß (einmalig, Original bleibt liegen). */
function migrateFromBillUI(dbPath: string): void {
  if (existsSync(dbPath)) return
  const old = join(dirname(app.getPath('userData')), 'BillUI', 'billui.sqlite')
  if (!existsSync(old)) return
  copyFileSync(old, dbPath)
  for (const ext of ['-wal', '-shm']) if (existsSync(old + ext)) copyFileSync(old + ext, dbPath + ext)
}

void app.whenReady().then(() => {
  const dataDir = app.getPath('userData')
  mkdirSync(dataDir, { recursive: true })
  const dbPath = join(dataDir, 'gopilot.sqlite')
  migrateFromBillUI(dbPath)
  repo = new Repo(dbPath)
  registerIpc()
  createWindow()
  if (process.env.GOPILOT_THEME === 'dark') nativeTheme.themeSource = 'dark'
  if (process.env.GOPILOT_SMOKE) void smokeTest(process.env.GOPILOT_SMOKE)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  repo?.close()
  if (process.platform !== 'darwin') app.quit()
})
