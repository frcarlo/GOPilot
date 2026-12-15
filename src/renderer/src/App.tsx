import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CatalogItem, Invoice, InvoiceLine } from '../../core/types'
import type { InvoiceSummary } from '../../main/db'
import { lineCents, computeTotals, lineBlocks } from '../../core/calc'
import { formatEur } from '../../core/money'
import { formatDate } from '../../core/dates'
import { GopInput } from './GopInput'
import { PatientField } from './PatientField'
import { AddMenu } from './AddMenu'
import { normalizePatientNo, validateInvoiceNumber } from '../../core/numbering'
import { TaxPicker } from './TaxPicker'
import { InvoiceDesignPanel, designCount } from './InvoiceDesignPanel'
import { newPackageId, packageHint, packageLines, type ServicePackage } from '../../core/packages'
import { Catalog } from './Catalog'
import { Settings } from './Settings'
import { InvoiceTable } from './InvoiceTable'
import { Design } from './Design'
import { Security } from './Security'
import { useAccent, usePalette, useTheme, type ThemeMode } from './theme'
import { About } from './About'
import { IconCatalog, IconCheck, IconInvoice, IconPdf, IconDesign, IconLock, IconPlus, IconSettings, IconTrash, IconArchive, IconCopy, IconPrint, LogoMark } from './Icons'
import { toast } from 'sonner'
import { BetweenHorizontalStart, Ellipsis, FileText } from 'lucide-react'
import { GuidesToggle, useGuides } from '@/components/guides-toggle'
import { withGuides } from '../../core/guides'
import { Button } from '@/components/ui/button'
import { Badge, StatusBadge, statusLabel } from '@/components/ui/badge'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { confirmDialog } from '@/components/confirm'

type Tab = 'invoice' | 'catalog' | 'settings' | 'design' | 'security'

const safeCents = (l: InvoiceLine): number | null => {
  try { return lineCents(l) } catch { return null }
}
/** Heutiges Datum in lokaler Zeit (nicht UTC), JJJJ-MM-TT. */
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const cleanError = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const EMPTY_PREVIEW = `<!DOCTYPE html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font:15px system-ui,sans-serif;color:#5d6b6c;background:#e9eded"><div style="text-align:center;max-width:280px"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#8a9798" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom:10px"><path d="M6 3h9l3 3v15H6z"/><path d="M9 9h6M9 13h6M9 17h4"/></svg>Noch keine Positionen.<br>Füge links eine Position oder Sitzung hinzu, dann erscheint hier die Rechnung.</div></body></html>`

/** Breite der Gestaltungs-Seitenleiste: mindestens 300 px, höchstens so viel, dass die Vorschau (mind. 480 px) neben der Navigation (232) lesbar bleibt. Das Formular ist im Gestaltungsmodus ausgeblendet. */
const clampPanel = (w: number) => Math.round(Math.min(Math.max(300, w), Math.max(300, window.innerWidth - 232 - 480)))

export function App() {
  const [tab, setTab] = useState<Tab>('invoice')
  const [theme, setTheme] = useTheme()
  const [palette, setPalette] = usePalette()
  const [accent, setAccent] = useAccent()
  const [needsSetup, setNeedsSetup] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  // Seitenleiste „Gestaltung dieser Rechnung“: offen/zu und Breite bleiben gespeichert.
  const [designOpen, setDesignOpenRaw] = useState(() => localStorage.getItem('gopilot.designPanel') === 'open')
  const setDesignOpen = (v: boolean) => { setDesignOpenRaw(v); localStorage.setItem('gopilot.designPanel', v ? 'open' : 'closed') }
  const [panelWidth, setPanelWidth] = useState(() => Math.max(300, Number(localStorage.getItem('gopilot.designWidth')) || 380))
  useEffect(() => { localStorage.setItem('gopilot.designWidth', String(panelWidth)) }, [panelWidth])
  const [resizing, setResizing] = useState(false)
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = panelWidth
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    setResizing(true)
    const move = (ev: PointerEvent) => setPanelWidth(clampPanel(startW + startX - ev.clientX))
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); setResizing(false) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.api.appInfo().then((i) => setVersion(i.version))
    return window.api.onAbout(() => setAboutOpen(true))
  }, [])
  const [loaded, setLoaded] = useState(false)
  const checkSetup = useCallback(async () => {
    const i = await window.api.getIssuer()
    setNeedsSetup(!i.name.trim())
    return !i.name.trim()
  }, [])
  const [list, setList] = useState<InvoiceSummary[]>([])
  const [inv, setInv] = useState<Invoice | null>(null)
  const [dirty, setDirty] = useState(false)
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [packages, setPackages] = useState<ServicePackage[]>([])
  const [layouts, setLayouts] = useState<{ id: string; name: string }[]>([])
  const [html, setHtml] = useState('')
  const [zoom, setZoom] = useState(0.6)
  const [guides, setGuides] = useGuides()
  const [showAll, setShowAll] = useState(false)
  const [numberScope, setNumberScope] = useState<'patient' | 'practice'>('patient')
  useEffect(() => { void window.api.getInvoiceSettings().then((s) => setNumberScope(s.numberScope)) }, [tab])
  const previewRef = useRef<HTMLElement>(null)

  // Fehler bleiben länger stehen als Erfolgsmeldungen und lassen sich wegklicken.
  const notify = (ok: boolean, text: string) => (ok ? toast.success(text) : toast.error(text, { duration: 9000 }))

  // Vorschau auf die Breite des Bereichs skalieren (A4 = 794 px + Rand).
  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setZoom(Math.min(1.4, e.contentRect.width / 850)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [inv?.id, tab, showAll])

  const reloadCatalog = useCallback(() => { void window.api.listCatalog().then(setCatalog) }, [])
  const reloadList = useCallback(async () => {
    const l = await window.api.listInvoices()
    setList(l)
    return l
  }, [])

  /** Fragt nach, bevor ungespeicherte Änderungen verworfen werden. */
  const confirmDiscard = async () => !dirty || confirmDialog({
    title: 'Ungespeicherte Änderungen verwerfen?',
    description: `Rechnung ${inv?.number ?? ''} wurde geändert, aber noch nicht gespeichert.`,
    confirmLabel: 'Verwerfen', cancelLabel: 'Weiter bearbeiten', destructive: true
  })

  const open = async (id: number, force = false) => {
    if (!force && inv?.id !== id && !(await confirmDiscard())) return
    setInv(await window.api.getInvoice(id))
    setDirty(false)
    setShowAll(false)
  }

  useEffect(() => {
    reloadCatalog()
    void window.api.getPackages().then(setPackages)
    void window.api.listLayouts().then(setLayouts)
    void Promise.all([reloadList(), checkSetup()]).then(([l, setup]) => {
      const first = l.find((r) => !r.archived) ?? l[0]
      if (first) void open(first.id, true)
      else if (setup) setTab('settings') // Erster Start: direkt zu den Stammdaten
      setLoaded(true)
    })
  }, [])

  // Vorschau neu rendern, kurz nachdem sich etwas geändert hat.
  // Jede Anfrage bekommt eine Nummer: kommt eine ältere Antwort später an, wird sie verworfen
  // (sonst konnte eine langsame Vorschau eine neuere Änderung überschreiben).
  const renderSeq = useRef(0)
  useEffect(() => {
    if (!inv || tab !== 'invoice') return
    const seq = ++renderSeq.current
    // Unvollständige Positionen (gerade in Bearbeitung) für die Vorschau weglassen, statt sie ganz abzubrechen.
    const lines = inv.lines.filter((l) => l.fixedCents != null || (l.points != null && !!l.factor))
    if (lines.length === 0) { setHtml(EMPTY_PREVIEW); return }
    const t = setTimeout(() => {
      window.api.renderHtml({ ...inv, lines })
        .then((h) => { if (seq === renderSeq.current) setHtml(h) })
        .catch((e) => { if (seq === renderSeq.current) setHtml(`<p style="font:14px system-ui,sans-serif;padding:2em;color:#b45309">Vorschau nicht möglich: ${cleanError(e)}</p>`) })
    }, 250)
    return () => clearTimeout(t)
  }, [inv, accent, tab])

  const editable = inv?.status === 'draft'
  const update = (patch: Partial<Invoice>) => { if (inv) { setInv({ ...inv, ...patch }); setDirty(true) } }
  const updateCustomer = (patch: Partial<Invoice['customer']>) => { if (inv) update({ customer: { ...inv.customer, ...patch } }) }
  const setNumber = (number: string) => { setInv((p) => (p && p.number !== number ? { ...p, number } : p)); setDirty(true) }
  const updateLine = (i: number, patch: Partial<InvoiceLine>) => {
    if (!inv) return
    update({ lines: inv.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  }
  const blankLine = (date: string): InvoiceLine => ({ serviceDate: date, code: '', text: '', points: null, factor: '2.3', fixedCents: null })
  const addLine = () => {
    if (!inv) return
    update({ lines: [...inv.lines, blankLine(inv.lines.at(-1)?.serviceDate ?? inv.date)] })
  }
  /** Übernimmt alle Positionen des letzten Tages mit heutigem Datum (typisch: 870 + 801 pro Sitzung). */
  const addSession = () => {
    if (!inv) return
    const lastDate = inv.lines.at(-1)?.serviceDate
    const template = inv.lines.filter((l) => l.serviceDate === lastDate)
    const date = localToday()
    if (inv.lines.some((l) => l.serviceDate === date)) return
    const ids = new Map<string, string>()
    const pkg = (id?: string) => id && (ids.get(id) ?? ids.set(id, newPackageId()).get(id))
    update({ lines: [...inv.lines, ...(template.length ? template : [blankLine(date)]).map((l) => ({ ...l, serviceDate: date, pageBreak: undefined, pkg: pkg(l.pkg) || undefined }))] })
  }

  /** Fügt alle Positionen eines Pakets mit heutigem Datum an. */
  const addPackage = (p: ServicePackage) => {
    if (!inv) return
    const { lines, missing } = packageLines(p, catalog, localToday())
    if (missing.length) { notify(false, `Paket „${p.name}“: nicht im Katalog: ${missing.join(', ')}`); return }
    update({ lines: [...inv.lines, ...lines] })
  }

  const save = async () => {
    if (!inv || !dirty || !editable) return
    try {
      setInv(await window.api.saveInvoice(inv))
      setDirty(false)
      await reloadList()
      notify(true, 'Gespeichert')
    } catch (e) { notify(false, cleanError(e)) }
  }
  const pdf = async () => {
    if (!inv) return
    try {
      const path = await window.api.savePdf(inv)
      if (path) notify(true, `PDF gespeichert: ${path}`)
    } catch (e) { notify(false, cleanError(e)) }
  }
  const print = async () => {
    if (!inv) return
    const lines = inv.lines.filter((l) => l.fixedCents != null || (l.points != null && !!l.factor))
    if (lines.length === 0) return notify(false, 'Keine vollständigen Positionen zum Drucken.')
    try {
      if (await window.api.printInvoice({ ...inv, lines })) notify(true, `Rechnung ${inv.number} an den Drucker gesendet`)
    } catch (e) { notify(false, cleanError(e)) }
  }
  const run = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { notify(false, cleanError(e)) } }
  const finalize = () => run(async () => {
    if (!inv) return
    const problems = await window.api.checkInvoice(inv)
    if (problems.length) { notify(false, `Noch nicht abschließbar: ${problems.join(' ')}`); return }
    if (!(await confirmDialog({
      title: `Rechnung ${inv.number} abschließen?`,
      description: ['Danach ist sie schreibgeschützt. Änderungen sind nur noch per Storno möglich.', 'Das PDF wird im Archiv gespeichert.'],
      confirmLabel: 'Abschließen'
    }))) return
    if (dirty) { await window.api.saveInvoice(inv); setDirty(false) }
    const done = await window.api.finalizeInvoice(inv.id)
    setInv(done)
    await reloadList()
    notify(true, `Abgeschlossen. PDF archiviert: ${done.pdfPath ?? ''}`)
  })
  const togglePaid = () => run(async () => {
    if (!inv) return
    setInv(await window.api.setPaid(inv.id, inv.status !== 'paid'))
    await reloadList()
  })
  const cancelInvoice = () => run(async () => {
    if (!inv || !(await confirmDialog({
      title: `Rechnung ${inv.number} stornieren?`,
      description: ['Es wird eine Stornorechnung mit neuer Nummer erstellt, die den Betrag aufhebt.', 'Das lässt sich nicht rückgängig machen.'],
      confirmLabel: 'Stornieren', destructive: true
    }))) return
    const sid = await window.api.cancelInvoice(inv.id)
    await reloadList()
    await open(sid, true)
    notify(true, 'Stornorechnung erstellt und archiviert')
  })
  /** Duplizieren (Klonen): neuer Entwurf mit neuer Nummer, heutigem Datum, gleichem Empfänger und Positionen. */
  const copyInvoice = (fromId?: number) => run(async () => {
    const srcId = fromId ?? inv?.id
    if (!srcId) return
    // Ungespeicherte Änderungen am offenen Entwurf erst sichern, damit die Kopie sie enthält.
    if (inv && dirty) {
      if (inv.status === 'draft' && srcId === inv.id && !numberErr) { await window.api.saveInvoice(inv); setDirty(false) }
      else if (!(await confirmDiscard())) return
    }
    const id = await window.api.copyInvoice(srcId)
    const l = await reloadList()
    await open(id, true)
    notify(true, `Dupliziert als neuer Entwurf ${l.find((r) => r.id === id)?.number ?? ''}`.trim())
  })
  const deleteInvoice = () => run(async () => {
    if (!inv) return
    const draft = inv.status === 'draft'
    const what = draft ? `Entwurf ${inv.number}` : inv.kind === 'storno' ? `Stornorechnung ${inv.number}` : `Rechnung ${inv.number}`
    const description = draft
      ? ['Der Entwurf wird endgültig entfernt. Das lässt sich nicht rückgängig machen.']
      : [
          <><b className="text-err">Achtung:</b> Abgeschlossene Rechnungen unterliegen der gesetzlichen Aufbewahrungspflicht (in der Regel 10 Jahre nach § 147 AO). Lösche sie nur, wenn sie versehentlich erstellt wurde oder du sie anderweitig aufbewahrst.</>,
          'Die Rechnung und ihr archiviertes PDF werden entfernt.' + (inv.kind === 'storno' ? ` Die stornierte Rechnung ${inv.refNumber ?? ''} gilt danach wieder als offen.` : '') + ' Das lässt sich nicht rückgängig machen.'
        ]
    if (!(await confirmDialog({ title: draft ? `${what} löschen?` : `${what} endgültig löschen?`, description, confirmLabel: 'Endgültig löschen', destructive: true }))) return
    const res = await window.api.deleteInvoice(inv.id, !draft)
    setDirty(false)
    setInv(null)
    const l = await reloadList()
    const next = l.find((r) => !r.archived)
    if (next) await open(next.id, true)
    else { const id = await window.api.newInvoice(); await reloadList(); await open(id, true) }
    const name = draft ? 'Entwurf' : 'Rechnung'
    notify(true, res.numberFreed ? `${name} ${res.number} gelöscht. Die Nummer wird wieder vergeben.` : `${name} ${res.number} gelöscht.`)
  })
  const toggleArchived = () => run(async () => {
    if (!inv || inv.status === 'draft') return
    if (!inv.archived && inv.status === 'final' && inv.kind !== 'storno'
      && !(await confirmDialog({
        title: `Rechnung ${inv.number} ist noch nicht bezahlt. Trotzdem archivieren?`,
        description: 'Sie verschwindet aus der Übersicht und zählt nicht mehr zu den offenen Beträgen.',
        confirmLabel: 'Archivieren'
      }))) return
    const done = await window.api.archiveInvoice(inv.id, !inv.archived)
    setInv(done)
    await reloadList()
    notify(true, done.archived ? 'Archiviert. Zu finden unter Alle Rechnungen › Archiviert.' : 'Wieder in der Übersicht')
  })
  const openPdf = () => run(async () => { if (inv) await window.api.openPdf(inv.id) })

  const newInvoice = async () => {
    if (!(await confirmDiscard())) return
    const id = await window.api.newInvoice(inv?.id)
    await reloadList()
    await open(id, true)
    notify(true, 'Neue Rechnung angelegt')
  }
  const createNew = async () => { setTab('invoice'); await newInvoice() }
  const newRef = useRef(createNew)
  newRef.current = createNew
  // Der Entwurf bleibt beim Tabwechsel erhalten, daher keine Rückfrage nötig.
  const switchTab = (t: Tab) => { setTab(t); setShowAll(false); if (needsSetup) void checkSetup() }

  // Strg+S / Cmd+S speichert, Strg+P / Cmd+P druckt.
  const saveRef = useRef(save)
  saveRef.current = save
  const printRef = useRef(print)
  printRef.current = print
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void saveRef.current() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') { e.preventDefault(); void newRef.current() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); void printRef.current() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  let total = '–'
  try { if (inv && inv.lines.length) total = formatEur(computeTotals(inv).totalCents) } catch { /* unvollständige Position */ }
  const lastSessionDate = inv?.lines.at(-1)?.serviceDate
  // Pro Patient: Konflikt nur mit Rechnungen desselben Patienten (ohne Patienten-Nr. wird erst beim Abschließen geprüft).
  const samePatient = (r: InvoiceSummary) => !inv || numberScope === 'practice' || (!!normalizePatientNo(inv.customer.patientNo) && normalizePatientNo(r.patientNo) === normalizePatientNo(inv.customer.patientNo))
  const numberErr = inv && editable ? (validateInvoiceNumber(inv.number) ?? (list.some((r) => r.id !== inv.id && r.number === inv.number.trim() && samePatient(r)) ? `Die Nummer ${inv.number.trim()} ist ${numberScope === 'patient' && normalizePatientNo(inv.customer.patientNo) ? 'bei diesem Patienten ' : ''}schon vergeben.` : null)) : null
  const sessionToday = Boolean(inv?.lines.some((l) => l.serviceDate === localToday()))
  const sessions = inv ? new Set(inv.lines.map((l) => l.serviceDate)).size : 0
  const blocks = inv ? lineBlocks(inv.lines) : []

  const nav: [Tab, string, () => React.JSX.Element][] = [
    ['invoice', 'Rechnungen', IconInvoice],
    ['catalog', 'Leistungskatalog', IconCatalog],
    ['settings', 'Stammdaten', IconSettings],
    ['design', 'Gestaltung', IconDesign],
    ['security', 'Sicherheit', IconLock]
  ]

  // Seitenleiste: die letzten 5, die geöffnete Rechnung bleibt immer sichtbar.
  const RECENT = 5
  const active = list.filter((r) => !r.archived)
  const recent = active.slice(0, RECENT)
  if (inv && !recent.some((r) => r.id === inv.id)) {
    const cur = list.find((r) => r.id === inv.id)
    if (cur) recent.push(cur)
  }

  return (
    <div className="app">
      <aside>
        <div className="brand"><LogoMark />GOP<span>ilot</span></div>
        <Button variant="default" size="lg" className="mt-1.5 mb-2.5 w-full" onClick={() => void createNew()} title="Neue Rechnung (Strg+N)"><IconPlus />Neue Rechnung</Button>
        <nav aria-label="Bereiche">
          {nav.map(([t, label, Icon]) => (
            <button key={t} className={`nav-item${tab === t ? ' on' : ''}`} aria-current={tab === t ? 'page' : undefined} onClick={() => switchTab(t)}>
              <Icon /><span>{label}</span>
            </button>
          ))}
        </nav>
        {tab === 'invoice' && (
          <>
            <div className="side-head">
              <span>Zuletzt</span>
            </div>
            <ul className="list">
              {recent.map((s) => (
                <li key={s.id}>
                  <button className={inv?.id === s.id ? 'on' : ''} onClick={() => void open(s.id)}>
                    <span className="row1"><b>{s.number}</b><StatusBadge status={s.status} kind={s.kind} /></span>
                    <span className="who">{s.customerName.trim() || 'Ohne Empfänger'}</span>
                    <small>{formatDate(s.date)}</small>
                  </button>
                </li>
              ))}
            </ul>
            <button className={`all-btn${showAll ? ' on' : ''}`} onClick={() => setShowAll(true)} aria-pressed={showAll}>
              Alle Rechnungen <span className="cnt">{active.length}</span>
            </button>
          </>
        )}
        <div className="theme" role="group" aria-label="Darstellung">
          {([['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']] as [ThemeMode, string][]).map(([m, label]) => (
            <button key={m} className={theme === m ? 'on' : ''} aria-pressed={theme === m} onClick={() => setTheme(m)}>{label}</button>
          ))}
        </div>
        <button className="link version-link" onClick={() => setAboutOpen(true)} title="Über GOPilot">GOPilot {version && `v${version}`}</button>
      </aside>

      {tab === 'security' ? (
        <main key="security" className="single"><Security /></main>
      ) : tab === 'design' ? (
        <main key="design" className="single design-main"><Design accent={accent} onAccent={setAccent} invoice={inv} theme={theme} onTheme={setTheme} palette={palette} onPalette={setPalette} /></main>
      ) : tab === 'settings' ? (
        <main key="settings" className="single"><Settings onSaved={() => { void checkSetup(); if (inv && !dirty) void open(inv.id, true) }} /></main>
      ) : tab === 'catalog' ? (
        <main key="catalog" className="single"><Catalog items={catalog} reload={reloadCatalog} packages={packages} onPackages={setPackages} /></main>
      ) : showAll ? (
        <main key="all" className="single">
          <InvoiceTable list={list} currentId={inv?.id} statusLabel={statusLabel} onOpen={(id) => void open(id, inv?.id === id)} onNew={newInvoice} onCopy={(id) => void copyInvoice(id)} />
        </main>
      ) : inv ? (
        <main key={`inv-${inv.id}`} className={designOpen ? 'design-mode' : undefined}>
          <section className="editor">
            <header className="toolbar">
              <div className="title">
                <h1>{inv.kind === 'storno' ? 'Stornorechnung' : 'Rechnung'} {inv.number}</h1>
                <StatusBadge status={inv.status} kind={inv.kind} />
                {inv.archived && <Badge variant="archived">Archiviert</Badge>}
                {dirty && <span className="unsaved">Nicht gespeichert</span>}
              </div>
              <div className="actions">
                <Button variant="outline" className={designOpen ? 'border-primary bg-accent text-primary hover:bg-accent' : undefined} aria-pressed={designOpen} onClick={() => setDesignOpen(!designOpen)}
                  title="Gestaltung nur für diese Rechnung (Seitenleiste rechts)">
                  <IconDesign />Gestaltung{designCount(inv.design) > 0 && <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[11px] leading-4 font-semibold text-primary-foreground">{designCount(inv.design)}</span>}
                </Button>
                {editable ? (
                  <>
                    <Button onClick={save} disabled={!dirty || !!numberErr} title="Speichern (Strg+S)">Speichern</Button>
                    <Button onClick={print} disabled={inv.lines.length === 0} title="Drucken (Strg+P)"><IconPrint />Drucken</Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" className="size-[34px]" aria-label="Weitere Aktionen" title="Weitere Aktionen"><Ellipsis /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[230px]">
                        <DropdownMenuItem disabled={inv.lines.length === 0} onSelect={() => void pdf()}><IconPdf />Als PDF speichern</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void copyInvoice()}><IconCopy />Duplizieren</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void deleteInvoice()}><IconTrash />Entwurf löschen …</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button variant="default" onClick={finalize} disabled={inv.lines.length === 0 || (dirty && !!numberErr)}><IconCheck />Abschließen</Button>
                  </>
                ) : (
                  <>
                    {inv.kind !== 'storno' && inv.status === 'final' && (
                      <Button onClick={togglePaid} title="Zahlungseingang vermerken"><IconCheck />Bezahlt</Button>
                    )}
                    <Button onClick={print} title="Drucken (Strg+P)"><IconPrint />Drucken</Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" className="size-[34px]" aria-label="Weitere Aktionen" title="Weitere Aktionen"><Ellipsis /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-[240px]">
                        <DropdownMenuItem onSelect={() => void copyInvoice()}><IconCopy />Duplizieren</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void toggleArchived()}><IconArchive />{inv.archived ? 'Zurück in die Übersicht' : 'Archivieren'}</DropdownMenuItem>
                        {inv.kind !== 'storno' && inv.status !== 'cancelled' && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => void cancelInvoice()}>Stornieren …</DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => void deleteInvoice()}><IconTrash />Endgültig löschen …<DropdownMenuShortcut>§ 147 AO</DropdownMenuShortcut></DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button variant="default" onClick={openPdf}><IconPdf />PDF öffnen</Button>
                  </>
                )}
              </div>
            </header>
            {needsSetup && (
              <div className="setup-hint" role="note">
                Bitte die <button className="link inline" onClick={() => switchTab('settings')}>Stammdaten der Praxis</button> ausfüllen. Ohne sie fehlt der Briefkopf und die Rechnung lässt sich nicht abschließen.
              </div>
            )}

            <div className="scroll">
              {!editable && (
                <div className={`banner ${inv.status}`}>
                  {inv.kind === 'storno' ? <>Stornorechnung zu Rechnung <b>{inv.refNumber}</b>. </>
                    : inv.status === 'cancelled' ? <>Storniert durch Stornorechnung <b>{inv.refNumber}</b>. </>
                    : inv.status === 'paid' ? <>Bezahlt am <b>{inv.paidAt ? formatDate(inv.paidAt) : '–'}</b> <button className="link inline" onClick={togglePaid}>zurücknehmen</button>. </>
                    : <>Abgeschlossen, Zahlung offen. </>}
                  {inv.finalizedAt && <>Abgeschlossen am {formatDate(inv.finalizedAt.slice(0, 10))}, nicht mehr änderbar.</>}
                  {inv.archived && <> Archiviert, nicht in der Übersicht. <button className="link inline" onClick={toggleArchived}>zurückholen</button></>}
                </div>
              )}
              <div className="form">
                <fieldset>
                  <legend>Empfänger</legend>
                  <PatientField inv={inv} editable={editable} perPatient={numberScope === 'patient'} onChange={updateCustomer} onNumber={setNumber} />
                  <div className="fgrid name">
                    <label>Anrede
                      <select value={inv.customer.salutation} disabled={!editable} onChange={(e) => updateCustomer({ salutation: e.target.value })}>
                        <option>Frau</option><option>Herr</option><option value="">(keine)</option>
                      </select>
                    </label>
                    <label>Titel<input value={inv.customer.title ?? ''} list="titles" placeholder="optional" disabled={!editable} onChange={(e) => updateCustomer({ title: e.target.value })} />
                      <datalist id="titles"><option value="Dr." /><option value="Dr. med." /><option value="Prof." /><option value="Prof. Dr." /><option value="Dipl.-Ing." /></datalist>
                    </label>
                    <label>Vorname<input value={inv.customer.firstName} disabled={!editable} onChange={(e) => updateCustomer({ firstName: e.target.value })} /></label>
                    <label>Name<input value={inv.customer.lastName} disabled={!editable} onChange={(e) => updateCustomer({ lastName: e.target.value })} /></label>
                  </div>
                  <div className="fgrid addr">
                    <label>Straße und Hausnummer<input value={inv.customer.street} disabled={!editable} onChange={(e) => updateCustomer({ street: e.target.value })} /></label>
                    <label>PLZ und Ort<input value={inv.customer.city} disabled={!editable} onChange={(e) => updateCustomer({ city: e.target.value })} /></label>
                  </div>
                </fieldset>
                <fieldset>
                  <legend>Rechnung</legend>
                  <div className="fgrid inv">
                    <label>Rechnungsnummer<input value={inv.number} disabled={!editable} className={numberErr ? 'bad' : ''} title={numberErr ?? 'Frei änderbar, solange die Rechnung ein Entwurf ist'}
                      onChange={(e) => update({ number: e.target.value })} />{numberErr && <small className="warn">{numberErr}</small>}</label>
                    <label>Rechnungsdatum<input type="date" value={inv.date} disabled={!editable} onChange={(e) => update({ date: e.target.value })} /></label>
                    <label>Zahlungsziel<span className="suffix"><input type="number" min={0} value={inv.dueDays} disabled={!editable} onChange={(e) => update({ dueDays: Number(e.target.value) })} /><span>Tage</span></span></label>
                    <TaxPicker value={inv.tax} disabled={!editable} onChange={(tax) => update({ tax })} />
                    <label className="diag">Diagnose (ICD-10)<input value={inv.diagnosis} placeholder="leer = wird nicht gedruckt" disabled={!editable} onChange={(e) => update({ diagnosis: e.target.value })} /></label>
                  </div>
                  {layouts.length > 1 && (
                    <label>Layout
                      <select value={inv.layoutId} disabled={!editable} onChange={(e) => update({ layoutId: e.target.value })}>
                        {layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </label>
                  )}
                </fieldset>
              </div>

              <fieldset className="lines-box">
                <legend>Leistungen</legend>
                {inv.lines.length === 0 ? (
                  <div className="empty">
                    <p>Noch keine Leistungen erfasst.</p>
                    <Button variant="default" onClick={addLine} disabled={!editable}><IconPlus />Erste Position hinzufügen</Button>
                  </div>
                ) : (
                  <table className="lines">
                    <colgroup><col style={{ width: 138 }} /><col style={{ width: 84 }} /><col /><col style={{ width: 64 }} /><col style={{ width: 56 }} /><col style={{ width: 92 }} /><col style={{ width: 64 }} /></colgroup>
                    <thead><tr><th>Datum</th><th>Ziffer</th><th>Leistung</th><th className="num">Punkte</th><th className="num">Faktor</th><th className="num">Betrag</th><th><span className="sr">Aktionen</span></th></tr></thead>
                    <tbody>
                      {inv.lines.map((l, i) => {
                        const c = safeCents(l)
                        const first = i === 0 || inv.lines[i - 1].serviceDate !== l.serviceDate
                        const block = blocks.find((b) => i >= b.start && i < b.start + b.lines.length)!
                        const blockStart = block.start === i
                        const pb = blockStart && block.pageBreak
                        const inPkg = block.lines.length > 1
                        return (
                          <tr key={i} title={inPkg ? `Paket „${l.pkgName ?? 'Paket'}“: bleibt im Druck zusammen` : undefined} className={[first ? 'grp' : 'cont', pb && 'pb', inPkg && 'pkg', inPkg && blockStart && 'pkg-start', inPkg && i === block.start + block.lines.length - 1 && 'pkg-end'].filter(Boolean).join(' ')}>
                            <td><input type="date" aria-label="Datum" value={l.serviceDate} disabled={!editable} onChange={(e) => updateLine(i, { serviceDate: e.target.value })} /></td>
                            <td className="code">
                              <GopInput value={l.code} catalog={catalog} disabled={!editable} onChange={(code) => updateLine(i, { code })}
                                onPick={(it) => updateLine(i, { code: it.code, text: it.text, points: it.points, factor: it.defaultFactor ?? l.factor, fixedCents: it.fixedCents })} />
                            </td>
                            <td>
                              <GopInput value={l.text} catalog={catalog} disabled={!editable} label="Leistung" title={l.text} placeholder="Leistung oder Ziffer suchen"
                                onChange={(text) => updateLine(i, { text })}
                                onPick={(it) => updateLine(i, { code: it.code, text: it.text, points: it.points, factor: it.defaultFactor ?? l.factor, fixedCents: it.fixedCents })} />
                            </td>
                            <td><input className="num" aria-label="Punkte" inputMode="numeric" value={l.points ?? ''} disabled={!editable} onChange={(e) => updateLine(i, { points: e.target.value ? Number(e.target.value) : null })} /></td>
                            <td><input className="num" aria-label="Faktor" inputMode="decimal" value={l.factor?.replace('.', ',') ?? ''} disabled={!editable} onChange={(e) => updateLine(i, { factor: e.target.value ? e.target.value.replace(',', '.') : null })} /></td>
                            <td className="num amount">{c == null ? <span className="warn" title="Punkte und Faktor oder Festpreis fehlen">unvollständig</span> : formatEur(c)}</td>
                            <td className="row-acts">{blockStart && (editable || pb) && <button className={`icon-btn pb-btn${pb ? ' on' : ''}`} aria-pressed={pb} disabled={!editable}
                              aria-label={inPkg ? `Neue Seite ab Paket ${l.pkgName ?? ''}` : 'Neue Seite ab dieser Position'}
                              title={pb ? 'Seitenumbruch entfernen' : inPkg ? 'Dieses Paket auf einer neuen Seite beginnen' : 'Diese Position auf einer neuen Seite beginnen'}
                              onClick={() => update({ lines: inv.lines.map((x, j) => j < block.start || j >= block.start + block.lines.length ? x : { ...x, pageBreak: !pb && j === i ? true : undefined }) })}><BetweenHorizontalStart /></button>}
                              {editable && <button className="icon-btn del" aria-label="Position löschen" title="Position löschen" onClick={() => update({ lines: inv.lines.filter((_, j) => j !== i) })}><IconTrash /></button>}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </fieldset>
            </div>

            <footer className="totalbar">
              <div className="adds">
                {editable && <>
                  <button onClick={addLine}><IconPlus />Position</button>
                  <AddMenu label="Paket" items={[
                    {
                      label: 'Sitzung wiederholen', disabled: sessionToday,
                      hint: sessionToday ? 'heute schon eingetragen' : lastSessionDate ? `wie am ${formatDate(lastSessionDate)}, mit heutigem Datum` : 'leere Position für heute',
                      title: sessionToday ? 'Für heute ist schon eine Sitzung eingetragen' : 'Kopiert die Positionen des letzten Tages auf heute',
                      onSelect: addSession
                    },
                    ...packages.map((p, i) => ({ label: p.name, hint: packageHint(p), separatorBefore: i === 0, onSelect: () => addPackage(p) })),
                    { label: 'Pakete bearbeiten …', separatorBefore: true, onSelect: () => switchTab('catalog') }
                  ]} />
                </>}
              </div>
              <div className="sum">
                <span>{sessions} {sessions === 1 ? 'Sitzung' : 'Sitzungen'} · {inv.lines.length} {inv.lines.length === 1 ? 'Position' : 'Positionen'}</span>
                <b>{total}</b>
              </div>
            </footer>
          </section>
          <section className="preview" ref={previewRef} aria-label="Vorschau">
            <iframe title="Rechnungsvorschau" srcDoc={(guides ? withGuides(html) : html).replace('</head>', `<style>@media screen{html{zoom:${zoom.toFixed(3)}}}</style></head>`)} sandbox="" />
            {html && <GuidesToggle on={guides} onChange={setGuides} />}
            {resizing && <div className="drag-shield" />}
          </section>
          {designOpen && (
            <>
              <div className="resizer" role="separator" aria-orientation="vertical" aria-label="Breite der Gestaltung ändern" tabIndex={0}
                onPointerDown={startResize}
                onKeyDown={(e) => { if (e.key === 'ArrowLeft') setPanelWidth((w) => clampPanel(w + 20)); if (e.key === 'ArrowRight') setPanelWidth((w) => clampPanel(w - 20)) }} />
              <aside className="design-side" style={{ width: panelWidth }} aria-label="Gestaltung dieser Rechnung">
                <InvoiceDesignPanel invoice={inv} editable={editable} accent={accent} onChange={(design) => update({ design })} onClose={() => setDesignOpen(false)} />
              </aside>
            </>
          )}
        </main>
      ) : loaded ? (
        <main key="empty" className="single">
          <div className="empty-start">
            <FileText className="mx-auto mb-3 size-10 text-faint" strokeWidth={1.5} aria-hidden />
            <h2>Noch keine Rechnung</h2>
            {needsSetup
              ? <p>Bitte zuerst die <button className="link inline" onClick={() => switchTab('settings')}>Stammdaten der Praxis</button> ausfüllen. Danach mit „Neue Rechnung“ beginnen.</p>
              : <p>Mit „Neue Rechnung“ legst du die erste Rechnung an.</p>}
            <Button variant="default" size="lg" className="mt-3" onClick={() => void createNew()}><IconPlus />Neue Rechnung</Button>
          </div>
        </main>
      ) : (
        <main key="loading" className="single"><p className="muted" role="status">Lade …</p></main>
      )}

      <About open={aboutOpen} onOpenChange={setAboutOpen} />
    </div>
  )
}
