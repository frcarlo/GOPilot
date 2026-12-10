import { describe, expect, it } from 'vitest'
import { Repo } from './db'
import { computeTotals } from '../core/calc'

describe('Datenbank', () => {
  it('legt Beispieldaten an und liefert die Rechnung', () => {
    const repo = new Repo(':memory:')
    const list = repo.listInvoices()
    expect(list).toHaveLength(1)
    expect(list[0].number).toBe('2-2026') // wie in der Vorlage
    const inv = repo.getInvoice(list[0].id)
    expect(inv.lines).toHaveLength(16)
    expect(computeTotals(inv).totalCents).toBe(107256)
    const codes = repo.listCatalog().map((c) => c.code)
    expect(codes).toHaveLength(42)
    expect(codes).toEqual(expect.arrayContaining(['801', '804', '806', '860', '870', '871', '95']))
    repo.close()
  })
  it('vergibt fortlaufende Nummern', () => {
    const repo = new Repo(':memory:')
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    const id = repo.createInvoice({ date: '2026-12-10', issuerId: inv.issuer.id, customerId: inv.customer.id, diagnosis: '', lines: inv.lines })
    expect(repo.getInvoice(id).number).toBe('3-2026')
    repo.close()
  })
  it('ändert die Stammdaten des Rechnungsstellers', () => {
    const repo = new Repo(':memory:')
    const i = repo.getIssuer()
    repo.updateIssuer({ ...i, name: 'Dr. Neu', iban: 'DE02 1203 0000 0000 2020 51' })
    expect(repo.getIssuer()).toMatchObject({ name: 'Dr. Neu', iban: 'DE02 1203 0000 0000 2020 51' })
    expect(repo.getInvoice(repo.listInvoices()[0].id).issuer.name).toBe('Dr. Neu')
    repo.close()
  })
  it('speichert den Empfänger mit der Rechnung', () => {
    const repo = new Repo(':memory:')
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    repo.updateDraft({ ...inv, diagnosis: '', customer: { ...inv.customer, salutation: 'Herr', lastName: 'Beispiel', street: 'Neuer Weg 1' } })
    const back = repo.getInvoice(inv.id)
    expect(back.customer).toMatchObject({ salutation: 'Herr', lastName: 'Beispiel', street: 'Neuer Weg 1' })
    expect(back.diagnosis).toBe('')
    repo.close()
  })
  it('schließt ab, sperrt, markiert bezahlt, storniert und kopiert', () => {
    const repo = new Repo(':memory:')
    const id = repo.listInvoices()[0].id
    const fin = repo.finalize(id)
    expect(fin.status).toBe('final')
    expect(fin.finalizedAt).toBeTruthy()
    expect(() => repo.updateDraft({ ...fin, diagnosis: 'x' })).toThrow(/nicht mehr geändert/)
    expect(() => repo.finalize(id)).toThrow()
    // Snapshot: spätere Stammdaten-Änderung ändert die fertige Rechnung nicht
    repo.updateIssuer({ ...repo.getIssuer(), name: 'Jemand anderes' })
    expect(repo.getInvoice(id).issuer.name).toBe('Dipl.-Psych. Max Mustermann')
    expect(repo.setPaid(id, true, '2026-12-20')).toMatchObject({ status: 'paid', paidAt: '2026-12-20' })
    expect(repo.setPaid(id, false).status).toBe('final')
    const sid = repo.cancel(id, '2026-12-21')
    const storno = repo.getInvoice(sid)
    expect(storno).toMatchObject({ kind: 'storno', status: 'final', refNumber: '2-2026', number: '3-2026' })
    expect(computeTotals(storno).totalCents).toBe(-107256)
    expect(repo.getInvoice(id)).toMatchObject({ status: 'cancelled', refNumber: '3-2026' })
    expect(() => repo.cancel(sid, '2026-12-21')).toThrow()
    const cid = repo.copy(id, '2026-12-22')
    const copy = repo.getInvoice(cid)
    expect(copy).toMatchObject({ status: 'draft', number: '4-2026' })
    expect(copy.lines).toHaveLength(16)
    expect(copy.customer.id).not.toBe(storno.customer.id)
    repo.close()
  })
  it('meldet fehlende Angaben vor dem Abschließen', () => {
    const repo = new Repo(':memory:')
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    expect(repo.checkFinalizable(inv)).toEqual([])
    const bad = { ...inv, lines: [], customer: { ...inv.customer, lastName: '' } }
    expect(repo.checkFinalizable(bad).length).toBe(2)
    repo.close()
  })
})
