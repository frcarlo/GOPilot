/**
 * Verschlüsselung für Gesundheitsdaten (nur node:crypto, ohne Electron, testbar).
 *
 * - Ein zufälliger 256-Bit-Datenschlüssel (DEK) verschlüsselt einzelne Felder mit AES-256-GCM.
 * - Der DEK selbst wird „umhüllt“: mit dem Schlüsselbund des Betriebssystems (safeStorage, siehe keystore.ts)
 *   oder mit einem aus einem Passwort abgeleiteten Schlüssel (scrypt).
 * - Verschlüsselte Felder beginnen mit "enc:v1:", alte Klartextwerte bleiben lesbar.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export const FIELD_PREFIX = 'enc:v1:'
const IV_LEN = 12
const TAG_LEN = 16

export function newDataKey(): Buffer {
  return randomBytes(32)
}

function seal(key: Buffer, plain: Buffer, aad?: string): Buffer {
  const iv = randomBytes(IV_LEN)
  const c = createCipheriv('aes-256-gcm', key, iv)
  if (aad) c.setAAD(Buffer.from(aad))
  const ct = Buffer.concat([c.update(plain), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), ct])
}

function open(key: Buffer, box: Buffer, aad?: string): Buffer {
  if (box.length < IV_LEN + TAG_LEN) throw new Error('Verschlüsselte Daten sind beschädigt')
  const d = createDecipheriv('aes-256-gcm', key, box.subarray(0, IV_LEN))
  if (aad) d.setAAD(Buffer.from(aad))
  d.setAuthTag(box.subarray(IV_LEN, IV_LEN + TAG_LEN))
  return Buffer.concat([d.update(box.subarray(IV_LEN + TAG_LEN)), d.final()])
}

export const isEncrypted = (v: unknown): v is string => typeof v === 'string' && v.startsWith(FIELD_PREFIX)

/** Feld verschlüsseln. Leere Werte bleiben leer (verrät nur „nicht ausgefüllt“). */
export function encField(key: Buffer, v: string | null | undefined): string {
  if (v == null || v === '') return v ?? ''
  if (isEncrypted(v)) return v
  return FIELD_PREFIX + seal(key, Buffer.from(v, 'utf8')).toString('base64')
}

export function decField(key: Buffer, v: string | null | undefined): string {
  if (!isEncrypted(v)) return v ?? ''
  return open(key, Buffer.from(v.slice(FIELD_PREFIX.length), 'base64')).toString('utf8')
}

/** Ganze Dateien (PDF, Backup) mit Kopfzeile, damit man sie erkennt. */
const FILE_MAGIC = Buffer.from('GOPILOT-ENC1\n')
export function encFile(key: Buffer, data: Buffer): Buffer {
  return Buffer.concat([FILE_MAGIC, seal(key, data, 'file')])
}
export function decFile(key: Buffer, data: Buffer): Buffer {
  if (!data.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)) throw new Error('Keine GOPilot-verschlüsselte Datei')
  return open(key, data.subarray(FILE_MAGIC.length), 'file')
}
export const isEncFile = (data: Buffer) => data.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)

/** Mit Passwort umhüllter Schlüssel (scrypt N=2^15, r=8, p=1 ≈ 32 MB, ~100 ms). */
export interface PasswordWrap {
  kdf: 'scrypt'
  N: number
  r: number
  p: number
  salt: string
  box: string
  check: string
}

const SCRYPT = { N: 1 << 15, r: 8, p: 1 }

function kek(password: string, salt: Buffer, params: { N: number; r: number; p: number }): Buffer {
  return scryptSync(password.normalize('NFC'), salt, 32, { ...params, maxmem: 128 * params.N * params.r * 2 })
}

export function wrapWithPassword(dek: Buffer, password: string, purpose = 'dek'): PasswordWrap {
  if (password.length < 8) throw new Error('Das Passwort muss mindestens 8 Zeichen haben.')
  const salt = randomBytes(16)
  const k = kek(password, salt, SCRYPT)
  return { kdf: 'scrypt', ...SCRYPT, salt: salt.toString('base64'), box: seal(k, dek, purpose).toString('base64'), check: seal(k, Buffer.from('ok'), 'check').toString('base64') }
}

export class WrongPasswordError extends Error {
  constructor() { super('Das Passwort ist falsch.') }
}

export function unwrapWithPassword(w: PasswordWrap, password: string, purpose = 'dek'): Buffer {
  const k = kek(password, Buffer.from(w.salt, 'base64'), w)
  try {
    const ok = open(k, Buffer.from(w.check, 'base64'), 'check')
    if (!timingSafeEqual(ok, Buffer.from('ok'))) throw new Error()
    return open(k, Buffer.from(w.box, 'base64'), purpose)
  } catch {
    throw new WrongPasswordError()
  }
}

/** Backup: Datenschlüssel + Datenbank, gemeinsam mit einem eigenen Wiederherstellungs-Passwort verschlüsselt. */
const BACKUP_MAGIC = 'GOPILOT-BACKUP1'
export function makeBackup(dek: Buffer, db: Buffer, password: string, meta: Record<string, unknown> = {}): Buffer {
  const fileKey = newDataKey()
  const header = { magic: BACKUP_MAGIC, created: new Date().toISOString(), ...meta, key: wrapWithPassword(fileKey, password, 'backup') }
  const payload = Buffer.concat([Buffer.from([dek.length]), dek, db])
  const h = Buffer.from(JSON.stringify(header))
  const len = Buffer.alloc(4); len.writeUInt32BE(h.length)
  return Buffer.concat([len, h, seal(fileKey, payload, 'backup')])
}

export function readBackup(file: Buffer, password: string): { dek: Buffer; db: Buffer; header: Record<string, unknown> } {
  let header: Record<string, unknown> & { magic?: string; key?: PasswordWrap }
  let hl = 0
  try {
    hl = file.readUInt32BE(0)
    header = JSON.parse(file.subarray(4, 4 + hl).toString('utf8'))
  } catch {
    throw new Error('Das ist keine GOPilot-Sicherung.')
  }
  if (header.magic !== BACKUP_MAGIC || !header.key) throw new Error('Das ist keine GOPilot-Sicherung.')
  const fileKey = unwrapWithPassword(header.key, password, 'backup')
  const payload = open(fileKey, file.subarray(4 + hl), 'backup')
  const n = payload[0]
  const { key: _k, ...rest } = header
  return { dek: payload.subarray(1, 1 + n), db: payload.subarray(1 + n), header: rest }
}
