import { contextBridge, ipcRenderer } from 'electron'
import type { ServicePackage } from '../core/packages'
import type { CatalogItem, Customer, Invoice, Issuer, TaxSetting } from '../core/types'
import type { InvoiceSettings, InvoiceSummary } from '../main/db'
import type { Design } from '../core/design'
import type { KeyStatus } from '../main/keystore'

const api = {
  listInvoices: (): Promise<InvoiceSummary[]> => ipcRenderer.invoke('invoices:list'),
  getInvoice: (id: number): Promise<Invoice> => ipcRenderer.invoke('invoice:get', id),
  saveInvoice: (inv: Invoice): Promise<Invoice> => ipcRenderer.invoke('invoice:save', inv),
  findPatient: (patientNo: string, invoiceId: number, date?: string): Promise<{ customer: Omit<Customer, 'id'> | null; seq: number | undefined; count: number; number?: string }> => ipcRenderer.invoke('patient:find', patientNo, invoiceId, date),
  checkInvoice: (inv: Invoice): Promise<string[]> => ipcRenderer.invoke('invoice:check', inv),
  finalizeInvoice: (id: number): Promise<Invoice> => ipcRenderer.invoke('invoice:finalize', id),
  setPaid: (id: number, paid: boolean): Promise<Invoice> => ipcRenderer.invoke('invoice:paid', id, paid),
  cancelInvoice: (id: number): Promise<number> => ipcRenderer.invoke('invoice:cancel', id),
  deleteInvoice: (id: number, allowFinal = false): Promise<{ number: string; numberFreed: boolean }> => ipcRenderer.invoke('invoice:delete', id, allowFinal),
  archiveInvoice: (id: number, archived: boolean): Promise<Invoice> => ipcRenderer.invoke('invoice:archive', id, archived),
  copyInvoice: (id: number): Promise<number> => ipcRenderer.invoke('invoice:copy', id),
  openPdf: (id: number): Promise<string> => ipcRenderer.invoke('pdf:open', id),
  newInvoice: (fromId?: number): Promise<number> => ipcRenderer.invoke('invoice:new', fromId),
  getIssuer: (): Promise<Issuer> => ipcRenderer.invoke('issuer:get'),
  getAccent: (): Promise<string> => ipcRenderer.invoke('accent:get'),
  getDesign: (): Promise<Design> => ipcRenderer.invoke('design:get'),
  setDesign: (d: Design): Promise<Design> => ipcRenderer.invoke('design:set', d),
  getInvoiceSettings: (): Promise<InvoiceSettings> => ipcRenderer.invoke('invoiceSettings:get'),
  setInvoiceSettings: (v: { numberPattern: string; defaultDueDays: number; defaultTax?: TaxSetting; numberScope?: 'patient' | 'practice' }): Promise<InvoiceSettings> => ipcRenderer.invoke('invoiceSettings:set', v),
  layoutTexts: (): Promise<Record<string, string>> => ipcRenderer.invoke('layout:texts'),
  securityStatus: (): Promise<KeyStatus> => ipcRenderer.invoke('security:status'),
  unlock: (pw: string): Promise<boolean> => ipcRenderer.invoke('security:unlock', pw),
  lock: (): Promise<void> => ipcRenderer.invoke('security:lock'),
  enablePassword: (pw: string): Promise<KeyStatus> => ipcRenderer.invoke('security:enablePassword', pw),
  changePassword: (oldPw: string, newPw: string): Promise<KeyStatus> => ipcRenderer.invoke('security:changePassword', oldPw, newPw),
  disablePassword: (pw: string): Promise<KeyStatus> => ipcRenderer.invoke('security:disablePassword', pw),
  exportBackup: (pw: string): Promise<string | null> => ipcRenderer.invoke('backup:export', pw),
  importBackup: (backupPw: string, appPw?: string): Promise<boolean> => ipcRenderer.invoke('backup:import', backupPw, appPw),
  pickLogo: (): Promise<string | null> => ipcRenderer.invoke('logo:pick'),
  setAccent: (hex: string): Promise<string> => ipcRenderer.invoke('accent:set', hex),
  saveIssuer: (i: Issuer): Promise<Issuer> => ipcRenderer.invoke('issuer:save', i),
  getPackages: (): Promise<ServicePackage[]> => ipcRenderer.invoke('packages:get'),
  setPackages: (list: ServicePackage[]): Promise<ServicePackage[]> => ipcRenderer.invoke('packages:set', list),
  listCatalog: (): Promise<CatalogItem[]> => ipcRenderer.invoke('catalog:list'),
  upsertCatalog: (item: Omit<CatalogItem, 'id'> & { id?: number }): Promise<void> => ipcRenderer.invoke('catalog:upsert', item),
  deleteCatalog: (id: number): Promise<void> => ipcRenderer.invoke('catalog:delete', id),
  importCatalog: (): Promise<number> => ipcRenderer.invoke('catalog:import'),
  listLayouts: (): Promise<{ id: string; name: string }[]> => ipcRenderer.invoke('layouts:list'),
  renderHtml: (inv: Invoice): Promise<string> => ipcRenderer.invoke('render:html', inv),
  printInvoice: (inv: Invoice): Promise<boolean> => ipcRenderer.invoke('invoice:print', inv),
  savePdf: (inv: Invoice): Promise<string | null> => ipcRenderer.invoke('pdf:save', inv),
  openPath: (p: string): Promise<string> => ipcRenderer.invoke('shell:open', p),
  appInfo: (): Promise<{ version: string; electron: string; chrome: string; node: string; platform: string; repo: string; dataDir: string }> => ipcRenderer.invoke('app:info'),
  /** Menü Hilfe › Über GOPilot */
  onAbout: (cb: () => void): (() => void) => { const h = () => cb(); ipcRenderer.on('app:about', h); return () => { ipcRenderer.removeListener('app:about', h) } },
  setTheme: (mode: 'system' | 'light' | 'dark'): Promise<void> => ipcRenderer.invoke('theme:set', mode)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
