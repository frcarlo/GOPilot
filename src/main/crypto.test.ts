import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { decField, decFile, encField, encFile, isEncrypted, makeBackup, newDataKey, readBackup, unwrapWithPassword, wrapWithPassword, WrongPasswordError } from './crypto'
import { Repo } from './db'

describe('Feldverschlüsselung', () => {
  const key = newDataKey()
  it('Roundtrip, Umlaute, leere Werte, Klartext bleibt lesbar', () => {
    const c = encField(key, 'F43.1 Posttraumatische Belastungsstörung')
    expect(c.startsWith('enc:v1:')).toBe(true)
    expect(c).not.toContain('Belastung')
    expect(decField(key, c)).toBe('F43.1 Posttraumatische Belastungsstörung')
    expect(encField(key, 'x')).not.toBe(encField(key, 'x')) // zufälliger IV
    expect(encField(key, '')).toBe('')
    expect(decField(key, 'alter Klartext')).toBe('alter Klartext')
    expect(encField(key, c)).toBe(c) // nicht doppelt
  })
  it('falscher Schlüssel oder Manipulation fällt auf', () => {
    const c = encField(key, 'geheim')
    expect(() => decField(newDataKey(), c)).toThrow()
    const raw = Buffer.from(c.slice(7), 'base64'); raw[raw.length - 1] ^= 1
    expect(() => decField(key, 'enc:v1:' + raw.toString('base64'))).toThrow()
  })
  it('Dateien', () => {
    const pdf = Buffer.from('%PDF-1.7 Testinhalt')
    const enc = encFile(key, pdf)
    expect(enc.includes(Buffer.from('Testinhalt'))).toBe(false)
    expect(decFile(key, enc).equals(pdf)).toBe(true)
  })
})

describe('Passwort', () => {
  it('umhüllt den Schlüssel, falsches Passwort wird erkannt', () => {
    const dek = newDataKey()
    const w = wrapWithPassword(dek, 'richtig-123')
    expect(unwrapWithPassword(w, 'richtig-123').equals(dek)).toBe(true)
    expect(() => unwrapWithPassword(w, 'falsch-123')).toThrow(WrongPasswordError)
    expect(() => wrapWithPassword(dek, 'kurz')).toThrow(/8 Zeichen/)
  })
})

describe('Sicherung', () => {
  it('Roundtrip mit eigenem Passwort, falsches Passwort und fremde Datei', () => {
    const dek = newDataKey(); const db = Buffer.from('SQLite format 3\u0000 Daten')
    const file = makeBackup(dek, db, 'wiederher-123', { app: 'GOPilot' })
    expect(file.includes(Buffer.from('Daten'))).toBe(false)
    const r = readBackup(file, 'wiederher-123')
    expect(r.dek.equals(dek)).toBe(true)
    expect(r.db.equals(db)).toBe(true)
    expect(r.header.app).toBe('GOPilot')
    expect(() => readBackup(file, 'falsch-12345')).toThrow(/Passwort ist falsch/)
    expect(() => readBackup(Buffer.from('irgendwas'), 'x')).toThrow(/keine GOPilot-Sicherung/)
  })
})

describe('Datenbank verschlüsselt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gopilot-'))
  const secret = ['Erika', 'Musterweg 12', 'F xy'] // „Mustermann“ steht auch im (unverschlüsselten) Praxisnamen

  it('speichert Personendaten und Diagnosen nur verschlüsselt', () => {
    const file = join(dir, 'neu.sqlite')
    const key = newDataKey()
    const repo = new Repo(file, key, { demo: true, numberScope: 'practice' })
    const inv = repo.getInvoice(repo.listInvoices()[0].id)
    repo.updateDraft({ ...inv, customer: { ...inv.customer, title: 'Dr.' } })
    repo.finalize(inv.id)
    expect(repo.getInvoice(inv.id).customer).toMatchObject({ firstName: 'Erika', lastName: 'Mustermann', title: 'Dr.' })
    expect(repo.listInvoices()[0].customerName).toBe('Dr. Erika Mustermann')
    repo.close()
    const raw = readFileSync(file).toString('latin1') + (() => { try { return readFileSync(file + '-wal').toString('latin1') } catch { return '' } })()
    for (const s of secret) expect(raw).not.toContain(s)
    // mit falschem Schlüssel nicht lesbar
    expect(() => new Repo(file, newDataKey()).getInvoice(inv.id)).toThrow()
    // ohne Schlüssel klare Meldung
    expect(() => new Repo(file).getInvoice(inv.id)).toThrow(/verschlüsselt/)
  })

  it('stellt eine bestehende Klartext-Datenbank um, ohne Daten zu verlieren', () => {
    const file = join(dir, 'alt.sqlite')
    const plain = new Repo(file, undefined, { demo: true, numberScope: 'practice' })
    const id = plain.listInvoices()[0].id
    plain.finalize(id)
    const before = plain.getInvoice(id)
    expect(plain.isPlaintext()).toBe(true)
    plain.close()
    const key = newDataKey()
    const enc = new Repo(file, key, { demo: true, numberScope: 'practice' })
    expect(enc.isPlaintext()).toBe(false)
    const after = enc.getInvoice(id)
    expect(after.customer).toEqual(before.customer)
    expect(after.diagnosis).toBe(before.diagnosis)
    expect(after.lines).toEqual(before.lines)
    enc.close()
    const db = new DatabaseSync(file)
    const row = db.prepare('SELECT last_name, diagnosis FROM customer').get() as { last_name: string; diagnosis: string }
    const snap = (db.prepare('SELECT snapshot FROM invoice WHERE id = ?').get(id) as { snapshot: string }).snapshot
    db.close()
    expect(isEncrypted(row.last_name) && isEncrypted(row.diagnosis) && isEncrypted(snap)).toBe(true)
  })

  it('Sicherung einer echten Datenbank lässt sich auf „anderem Rechner“ öffnen', () => {
    const file = join(dir, 'quelle.sqlite'); const key = newDataKey()
    const repo = new Repo(file, key, { demo: true, numberScope: 'practice' })
    const copy = join(dir, 'kopie.sqlite'); repo.backupTo(copy); repo.close()
    const backup = makeBackup(key, readFileSync(copy), 'umzug-12345')
    const { dek, db } = readBackup(backup, 'umzug-12345')
    const target = join(dir, 'ziel.sqlite'); writeFileSync(target, db)
    const other = new Repo(target, dek)
    expect(other.getInvoice(other.listInvoices()[0].id).customer.lastName).toBe('Mustermann')
    other.close()
  })
})
