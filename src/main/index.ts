import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell, type MenuItemConstructorOptions } from 'electron'
import type { ServicePackage } from '../core/packages'
import appIcon from '../../resources/icon.png?asset'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Repo } from './db'
import { KeyStore, initOsProtection } from './keystore'
import { decFile, encFile, isEncFile, makeBackup, readBackup } from './crypto'
import { fitPdf, printHtml } from './pdf'
import { listLayouts, type LoadedLayout } from '../core/layout'
import { renderInvoiceHtml } from '../core/render'
import { parseCatalogCsv } from '../core/catalog'
import type { CatalogItem, Invoice, Issuer } from '../core/types'
import { MAX_LOGO_BYTES, type Design } from '../core/design'
import { isValidIban, isValidBic, formatIban } from '../core/iban'

let repo: Repo | null = null
let keys: KeyStore
let dbPath = ''

/** Datenbank, sobald entsperrt. */
function R(): Repo {
  if (!repo) throw new Error('GOPilot ist gesperrt. Bitte zuerst das App-Passwort eingeben.')
  return repo
}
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

/** Archivdatei: verschlüsselt und ohne Patientennamen im Dateinamen. */
const archiveName = (inv: Invoice) => `${inv.kind === 'storno' ? 'Storno_' : ''}${inv.number}_${inv.id}.gopilot-pdf`.replace(/[^\w.\-]/g, '_')
const fileName = (inv: Invoice) => `${inv.kind === 'storno' ? 'Storno_' : ''}${inv.number}_${inv.customer.lastName || 'ohne-Name'}.pdf`.replace(/[^\wäöüÄÖÜß.\-]/g, '_')

/** Erzeugt das PDF einer abgeschlossenen Rechnung im Archiv und merkt sich den Pfad. */
async function archivePdf(id: number): Promise<string> {
  const inv = R().getInvoice(id)
  const path = join(archiveDir(inv.date.slice(0, 4)), archiveName(inv))
  const { pdf } = await fitPdf(await renderFor(inv))
  writeFileSync(path, encFile(keys.key!, pdf))
  R().setPdfPath(id, path)
  return path
}

const today = () => new Date().toISOString().slice(0, 10)

/** Temporärer Ordner für entschlüsselte Ansichten; wird beim Beenden geleert. */
const viewDir = () => { const d = join(app.getPath('temp'), 'gopilot-ansicht'); mkdirSync(d, { recursive: true, mode: 0o700 }); return d }

/** Entschlüsselt eine Archivdatei zum Anschauen (PDF-Betrachter braucht eine normale Datei). */
function viewablePdf(stored: string, inv: Invoice): string {
  const data = readFileSync(stored)
  if (!isEncFile(data)) return stored
  const out = join(viewDir(), fileName(inv))
  writeFileSync(out, decFile(keys.key!, data), { mode: 0o600 })
  return out
}

/** Bisher unverschlüsselt archivierte PDFs einmalig verschlüsseln (Original wird danach gelöscht). */
function encryptOldArchive(): void {
  for (const s of R().listInvoices()) {
    const inv = R().getInvoice(s.id)
    if (!inv.pdfPath || !existsSync(inv.pdfPath)) continue
    const data = readFileSync(inv.pdfPath)
    if (isEncFile(data)) continue
    const target = join(dirname(inv.pdfPath), archiveName(inv))
    writeFileSync(target, encFile(keys.key!, data))
    if (!decFile(keys.key!, readFileSync(target)).equals(data)) throw new Error('Archiv-Verschlüsselung fehlgeschlagen')
    R().setPdfPath(s.id, target)
    if (target !== inv.pdfPath) unlinkSync(inv.pdfPath)
  }
}

/** Öffnet die Datenbank mit dem Schlüssel. Beim ersten verschlüsselten Start wird vorher gesichert. */
function openRepo(key: Buffer): void {
  const backup = join(dirname(dbPath), 'gopilot-vor-verschluesselung.sqlite')
  let madeBackup = false
  if (existsSync(dbPath)) {
    const probe = new Repo(dbPath)
    const plain = probe.isPlaintext()
    if (plain && !existsSync(backup)) { probe.backupTo(backup); madeBackup = true }
    probe.close()
  }
  // GOPILOT_DEMO/GOPILOT_SMOKE: neue Datenbank mit Beispieldaten (nur Entwicklung/Tests).
  repo = new Repo(dbPath, key, { demo: !!(process.env.GOPILOT_DEMO || process.env.GOPILOT_SMOKE) })
  try { encryptOldArchive() } catch (e) { console.error('Archiv:', e) }
  // Umstellung geprüft (siehe Repo.encryptExisting): Klartext-Sicherung wieder entfernen.
  if (madeBackup && existsSync(backup)) unlinkSync(backup)
}

const REPO_URL = 'https://github.com/frcarlo/GOPilot'

/** Menü mit Standardrollen und eigenem „Hilfe“-Menü (Über GOPilot, Releases). */
function buildMenu(): void {
  const about = () => win?.webContents.send('app:about')
  const mac = process.platform === 'darwin'
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ label: 'GOPilot', submenu: [{ label: 'Über GOPilot', click: about }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] } as MenuItemConstructorOptions] : []),
    { role: 'fileMenu', label: 'Datei' },
    { role: 'editMenu', label: 'Bearbeiten' },
    { role: 'viewMenu', label: 'Ansicht' },
    { role: 'windowMenu', label: 'Fenster' },
    { label: 'Hilfe', role: 'help', submenu: [
      { label: 'Über GOPilot', click: about },
      { label: 'Neue Versionen auf GitHub', click: () => void shell.openExternal(`${REPO_URL}/releases`) }
    ] }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1400,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141c1d' : '#ffffff',
    height: 900,
    title: 'GOPilot',
    icon: appIcon,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Rendert eine Rechnung. Bei Entwürfen wird die laufende Nummer beim Patienten frisch bestimmt (Patienten-Nr. evtl. ungespeichert). */
function renderFor(inv: Invoice): Promise<string> {
  const live = inv.status === 'draft' && inv.kind !== 'storno' && R().numberScope() === 'practice' ? { ...inv, patientSeq: R().patientSeq(inv.id, inv.customer.patientNo) } : inv
  return renderInvoiceHtml(live, layoutFor(inv.layoutId), R().renderOptions(inv))
}

function registerIpc(): void {
  ipcMain.handle('invoices:list', () => R().listInvoices())
  ipcMain.handle('invoice:get', (_e, id: number) => R().getInvoice(id))
  ipcMain.handle('invoice:save', (_e, inv: Invoice) => {
    R().updateDraft(inv)
    return R().getInvoice(inv.id)
  })
  ipcMain.handle('patient:find', (_e, patientNo: string, invoiceId: number, date?: string) => R().findPatient(patientNo, invoiceId, date))
  ipcMain.handle('invoice:check', (_e, inv: Invoice) => R().checkFinalizable(inv))
  ipcMain.handle('invoice:finalize', async (_e, id: number) => {
    R().finalize(id)
    await archivePdf(id)
    return R().getInvoice(id)
  })
  ipcMain.handle('invoice:paid', (_e, id: number, paid: boolean) => R().setPaid(id, paid, today()))
  ipcMain.handle('invoice:cancel', async (_e, id: number) => {
    const sid = R().cancel(id, today())
    await archivePdf(sid)
    return sid
  })
  ipcMain.handle('invoice:delete', (_e, id: number, allowFinal = false) => {
    const { pdfPath, ...res } = R().deleteInvoice(id, { allowFinal })
    // Das archivierte PDF gehört zur Rechnung und wird mit gelöscht.
    if (pdfPath && existsSync(pdfPath)) { try { unlinkSync(pdfPath) } catch { /* Datei bleibt liegen */ } }
    return res
  })
  ipcMain.handle('invoice:archive', (_e, id: number, archived: boolean) => R().setArchived(id, archived))
  ipcMain.handle('invoice:copy', (_e, id: number) => R().copy(id, today()))
  ipcMain.handle('pdf:open', async (_e, id: number) => {
    const inv = R().getInvoice(id)
    const stored = inv.pdfPath && existsSync(inv.pdfPath) ? inv.pdfPath : await archivePdf(id)
    const path = viewablePdf(stored, inv)
    const err = await shell.openPath(path)
    if (err) throw new Error(err)
    return path
  })
  ipcMain.handle('invoice:new', (_e, fromId?: number) => {
    const src = fromId ? R().getInvoice(fromId) : { issuer: R().getIssuer(), layoutId: 'modern' }
    const today = new Date().toISOString().slice(0, 10)
    // Neue Rechnung bekommt einen eigenen, leeren Empfänger, damit Änderungen keine andere Rechnung betreffen.
    const customerId = R().createCustomer({ salutation: 'Frau', firstName: '', lastName: '', street: '', city: '', diagnosis: '' })
    return R().createInvoice({ date: today, issuerId: src.issuer.id, customerId, diagnosis: '', lines: [], layoutId: src.layoutId })
  })
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome,
    node: process.versions.node, platform: `${process.platform} ${process.arch}`, repo: REPO_URL, dataDir: app.getPath('userData')
  }))
  ipcMain.handle('issuer:get', () => R().getIssuer())
  ipcMain.handle('issuer:save', (_e, i: Issuer) => {
    if (!i.name.trim()) throw new Error('Name ist Pflicht')
    if (i.iban.trim() && !isValidIban(i.iban)) throw new Error('Die IBAN ist ungültig (Prüfziffer stimmt nicht)')
    if (i.bic.trim() && !isValidBic(i.bic)) throw new Error('Der BIC ist ungültig (8 oder 11 Zeichen)')
    R().updateIssuer({ ...i, iban: formatIban(i.iban), bic: i.bic.trim().toUpperCase() })
    return R().getIssuer()
  })
  ipcMain.handle('design:get', () => R().getDesign())
  ipcMain.handle('design:set', (_e, d: Design) => R().setDesign(d))
  ipcMain.handle('invoiceSettings:get', () => R().getInvoiceSettings())
  ipcMain.handle('invoiceSettings:set', (_e, v: Parameters<Repo['setInvoiceSettings']>[0]) => { R().setInvoiceSettings(v); return R().getInvoiceSettings() })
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
  ipcMain.handle('accent:get', () => R().getAccent())
  ipcMain.handle('accent:set', (_e, hex: string) => R().setAccent(hex))
  ipcMain.handle('packages:get', () => R().getPackages())
  ipcMain.handle('packages:set', (_e, list: ServicePackage[]) => R().setPackages(list))
  ipcMain.handle('catalog:list', () => R().listCatalog())
  ipcMain.handle('catalog:upsert', (_e, item: Omit<CatalogItem, 'id'> & { id?: number }) => R().upsertCatalogItem(item))
  ipcMain.handle('catalog:delete', (_e, id: number) => R().deleteCatalogItem(id))
  ipcMain.handle('catalog:import', async () => {
    const res = await dialog.showOpenDialog(win!, { filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['openFile'] })
    if (res.canceled || !res.filePaths[0]) return 0
    const items = parseCatalogCsv(readFileSync(res.filePaths[0], 'utf8'))
    items.forEach((i) => R().upsertCatalogItem(i))
    return items.length
  })
  ipcMain.handle('layout:texts', () => layoutFor('modern').config.texts ?? {})
  ipcMain.handle('layouts:list', () => layouts().map((l) => ({ id: l.config.id, name: l.config.name })))
  ipcMain.handle('render:html', (_e, inv: Invoice) => renderFor(inv))
  ipcMain.handle('invoice:print', async (_e, inv: Invoice) =>
    printHtml((await fitPdf(await renderFor(inv))).html))
  ipcMain.handle('pdf:save', async (_e, inv: Invoice) => {
    const res = await dialog.showSaveDialog(win!, { defaultPath: join(app.getPath('documents'), fileName(inv)), filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (res.canceled || !res.filePath) return null
    const html = await renderFor(inv)
    writeFileSync(res.filePath, (await fitPdf(html)).pdf)
    return res.filePath
  })
  ipcMain.handle('security:status', () => ({ ...keys.status(), locked: !repo }))
  ipcMain.handle('security:unlock', (_e, pw: string) => {
    const key = keys.unlock(pw)
    if (!repo) openRepo(key)
    return true
  })
  ipcMain.handle('security:lock', () => {
    if (keys.status().mode !== 'password') throw new Error('Sperren geht nur mit eingerichtetem App-Passwort.')
    repo?.close(); repo = null; keys.forget()
    win?.reload()
  })
  ipcMain.handle('security:enablePassword', (_e, pw: string) => { R(); keys.enablePassword(pw); return keys.status() })
  ipcMain.handle('security:changePassword', (_e, oldPw: string, newPw: string) => { keys.changePassword(oldPw, newPw); return keys.status() })
  ipcMain.handle('security:disablePassword', (_e, pw: string) => { keys.disablePassword(pw); return keys.status() })
  ipcMain.handle('backup:export', async (_e, pw: string) => {
    if (pw.length < 8) throw new Error('Das Sicherungs-Passwort muss mindestens 8 Zeichen haben.')
    const res = await dialog.showSaveDialog(win!, {
      title: 'Sicherung speichern', defaultPath: join(app.getPath('documents'), `GOPilot-Sicherung-${today()}.gopilot-backup`),
      filters: [{ name: 'GOPilot-Sicherung', extensions: ['gopilot-backup'] }]
    })
    if (res.canceled || !res.filePath) return null
    const tmp = join(viewDir(), `export-${Date.now()}.sqlite`)
    R().backupTo(tmp)
    try {
      writeFileSync(res.filePath, makeBackup(keys.key!, readFileSync(tmp), pw, { app: 'GOPilot', version: app.getVersion() }))
    } finally { unlinkSync(tmp) }
    return res.filePath
  })
  ipcMain.handle('backup:import', async (_e, backupPw: string, appPw?: string) => {
    const res = await dialog.showOpenDialog(win!, { title: 'Sicherung öffnen', properties: ['openFile'], filters: [{ name: 'GOPilot-Sicherung', extensions: ['gopilot-backup'] }] })
    if (res.canceled || !res.filePaths[0]) return false
    const { dek, db } = readBackup(readFileSync(res.filePaths[0]), backupPw)
    // Prüfen, ob die Sicherung lesbar ist, bevor irgendetwas ersetzt wird.
    const check = join(viewDir(), `import-${Date.now()}.sqlite`)
    writeFileSync(check, db)
    try { const probe = new Repo(check, dek); probe.listInvoices().forEach((s) => probe.getInvoice(s.id)); probe.close() } catch (e) {
      unlinkSync(check); throw new Error(`Die Sicherung ist beschädigt: ${(e as Error).message}`)
    }
    const before = join(dirname(dbPath), `gopilot-vor-import-${Date.now()}.sqlite`)
    R().backupTo(before) // aktueller Stand bleibt als (verschlüsselte) Kopie erhalten
    repo?.close(); repo = null
    for (const ext of ['-wal', '-shm']) if (existsSync(dbPath + ext)) unlinkSync(dbPath + ext)
    copyFileSync(check, dbPath); unlinkSync(check)
    keys.adopt(dek, appPw)
    app.relaunch(); app.exit(0)
    return true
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
  const inv = R().getInvoice(R().listInvoices()[0].id)
  writeFileSync(join(outDir, 'rechnung.pdf'), (await fitPdf(await renderFor(inv))).pdf)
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

void app.whenReady().then(async () => {
  await initOsProtection()
  const dataDir = app.getPath('userData')
  mkdirSync(dataDir, { recursive: true })
  dbPath = join(dataDir, 'gopilot.sqlite')
  migrateFromBillUI(dbPath)
  keys = new KeyStore(join(dataDir, 'gopilot.key'))
  const key = keys.open()
  if (key) openRepo(key) // sonst: Sperrbildschirm, Entsperren über security:unlock
  registerIpc()
  buildMenu()
  createWindow()
  if (process.env.GOPILOT_THEME === 'dark') nativeTheme.themeSource = 'dark'
  if (process.env.GOPILOT_SMOKE) void smokeTest(process.env.GOPILOT_SMOKE)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  try { rmSync(join(app.getPath('temp'), 'gopilot-ansicht'), { recursive: true, force: true }) } catch { /* egal */ }
})

app.on('window-all-closed', () => {
  repo?.close()
  if (process.platform !== 'darwin') app.quit()
})
