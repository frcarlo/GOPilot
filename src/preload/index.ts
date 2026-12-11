import { contextBridge, ipcRenderer } from 'electron'
import type { CatalogItem, Invoice, Issuer } from '../core/types'
import type { InvoiceSummary } from '../main/db'

const api = {
  listInvoices: (): Promise<InvoiceSummary[]> => ipcRenderer.invoke('invoices:list'),
  getInvoice: (id: number): Promise<Invoice> => ipcRenderer.invoke('invoice:get', id),
  saveInvoice: (inv: Invoice): Promise<Invoice> => ipcRenderer.invoke('invoice:save', inv),
  checkInvoice: (inv: Invoice): Promise<string[]> => ipcRenderer.invoke('invoice:check', inv),
  finalizeInvoice: (id: number): Promise<Invoice> => ipcRenderer.invoke('invoice:finalize', id),
  setPaid: (id: number, paid: boolean): Promise<Invoice> => ipcRenderer.invoke('invoice:paid', id, paid),
  cancelInvoice: (id: number): Promise<number> => ipcRenderer.invoke('invoice:cancel', id),
  copyInvoice: (id: number): Promise<number> => ipcRenderer.invoke('invoice:copy', id),
  openPdf: (id: number): Promise<string> => ipcRenderer.invoke('pdf:open', id),
  newInvoice: (fromId: number): Promise<number> => ipcRenderer.invoke('invoice:new', fromId),
  getIssuer: (): Promise<Issuer> => ipcRenderer.invoke('issuer:get'),
  getAccent: (): Promise<string> => ipcRenderer.invoke('accent:get'),
  setAccent: (hex: string): Promise<string> => ipcRenderer.invoke('accent:set', hex),
  saveIssuer: (i: Issuer): Promise<Issuer> => ipcRenderer.invoke('issuer:save', i),
  listCatalog: (): Promise<CatalogItem[]> => ipcRenderer.invoke('catalog:list'),
  upsertCatalog: (item: Omit<CatalogItem, 'id'>): Promise<void> => ipcRenderer.invoke('catalog:upsert', item),
  deleteCatalog: (id: number): Promise<void> => ipcRenderer.invoke('catalog:delete', id),
  importCatalog: (): Promise<number> => ipcRenderer.invoke('catalog:import'),
  listLayouts: (): Promise<{ id: string; name: string }[]> => ipcRenderer.invoke('layouts:list'),
  renderHtml: (inv: Invoice): Promise<string> => ipcRenderer.invoke('render:html', inv),
  savePdf: (inv: Invoice): Promise<string | null> => ipcRenderer.invoke('pdf:save', inv),
  openPath: (p: string): Promise<string> => ipcRenderer.invoke('shell:open', p),
  setTheme: (mode: 'system' | 'light' | 'dark'): Promise<void> => ipcRenderer.invoke('theme:set', mode)
}

export type Api = typeof api
contextBridge.exposeInMainWorld('api', api)
