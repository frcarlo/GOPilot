/**
 * Aufbewahrung des Datenschlüssels (DEK) in <userData>/gopilot.key.
 *
 * Modus "os":       DEK mit safeStorage geschützt (Windows DPAPI, macOS-Schlüsselbund, Linux libsecret/kwallet).
 * Modus "password": DEK nur mit dem App-Passwort umhüllt (scrypt + AES-GCM). Ohne Passwort kein Zugriff.
 * Modus "plain":    Linux ohne Schlüsselbund: DEK liegt ungeschützt neben der Datenbank (Warnung in der App,
 *                   App-Passwort wird empfohlen).
 */
import { safeStorage } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { newDataKey, unwrapWithPassword, wrapWithPassword, type PasswordWrap } from './crypto'

export type KeyMode = 'os' | 'password' | 'plain'

interface KeyFile {
  v: 1
  mode: KeyMode
  os?: string
  plain?: string
  password?: PasswordWrap
}

export interface KeyStatus {
  mode: KeyMode
  locked: boolean
  osAvailable: boolean
  backend: string
}

let osAvailable = false

/**
 * Prüft einmal beim Start, ob der Schlüsselbund nutzbar ist (nach app.whenReady aufrufen).
 * Ersetzt das veraltete, synchrone safeStorage.isEncryptionAvailable().
 */
export async function initOsProtection(): Promise<void> {
  osAvailable = await safeStorage.isAsyncEncryptionAvailable()
}

export function osProtectionAvailable(): { ok: boolean; backend: string } {
  const ok = osAvailable
  const backend = process.platform === 'linux' ? safeStorage.getSelectedStorageBackend?.() ?? 'unknown' : process.platform === 'win32' ? 'dpapi' : 'keychain'
  // "basic_text" verschlüsselt unter Linux nur mit einem festen Schlüssel: zählt nicht als Schutz.
  return { ok: ok && backend !== 'basic_text', backend }
}

export class KeyStore {
  private dek: Buffer | null = null
  constructor(private readonly file: string) {}

  private read(): KeyFile | null {
    return existsSync(this.file) ? (JSON.parse(readFileSync(this.file, 'utf8')) as KeyFile) : null
  }

  private write(k: KeyFile): void {
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(k, null, 1), { mode: 0o600 })
    renameSync(tmp, this.file)
  }

  private storeFor(dek: Buffer, mode: Exclude<KeyMode, 'password'>): KeyFile {
    if (mode === 'os') return { v: 1, mode, os: safeStorage.encryptString(dek.toString('base64')).toString('base64') }
    return { v: 1, mode, plain: dek.toString('base64') }
  }

  /** Bester verfügbarer Modus ohne Passwort. */
  private defaultMode(): 'os' | 'plain' {
    return osProtectionAvailable().ok ? 'os' : 'plain'
  }

  forget(): void {
    this.dek?.fill(0)
    this.dek = null
  }

  get key(): Buffer | null {
    return this.dek
  }

  status(): KeyStatus {
    const k = this.read()
    const os = osProtectionAvailable()
    return { mode: k?.mode ?? this.defaultMode(), locked: !this.dek, osAvailable: os.ok, backend: os.backend }
  }

  /** Lädt den Schlüssel (oder legt ihn beim ersten Start an). Gibt null zurück, wenn ein Passwort nötig ist. */
  open(): Buffer | null {
    const k = this.read()
    if (!k) {
      const dek = newDataKey()
      this.write(this.storeFor(dek, this.defaultMode()))
      return (this.dek = dek)
    }
    if (k.mode === 'password') return null
    if (k.mode === 'os') {
      if (!k.os) throw new Error('Schlüsseldatei beschädigt')
      return (this.dek = Buffer.from(safeStorage.decryptString(Buffer.from(k.os, 'base64')), 'base64'))
    }
    const dek = Buffer.from(k.plain ?? '', 'base64')
    // Schlüsselbund inzwischen verfügbar? Dann gleich besser schützen.
    if (osProtectionAvailable().ok) this.write(this.storeFor(dek, 'os'))
    return (this.dek = dek)
  }

  unlock(password: string): Buffer {
    const k = this.read()
    if (!k?.password) throw new Error('Kein App-Passwort eingerichtet')
    return (this.dek = unwrapWithPassword(k.password, password))
  }

  enablePassword(password: string): void {
    if (!this.dek) throw new Error('Gesperrt')
    this.write({ v: 1, mode: 'password', password: wrapWithPassword(this.dek, password) })
  }

  changePassword(oldPw: string, newPw: string): void {
    const k = this.read()
    if (!k?.password) throw new Error('Kein App-Passwort eingerichtet')
    const dek = unwrapWithPassword(k.password, oldPw)
    this.write({ v: 1, mode: 'password', password: wrapWithPassword(dek, newPw) })
    this.dek = dek
  }

  disablePassword(password: string): void {
    const k = this.read()
    if (!k?.password) return
    const dek = unwrapWithPassword(k.password, password)
    this.write(this.storeFor(dek, this.defaultMode()))
    this.dek = dek
  }

  /** Übernimmt einen Schlüssel aus einer Sicherung. Im Passwort-Modus wird das aktuelle Passwort gebraucht. */
  adopt(dek: Buffer, password?: string): void {
    const k = this.read()
    if (k?.mode === 'password') {
      if (!password) throw new Error('Zum Übernehmen der Sicherung wird das App-Passwort gebraucht.')
      unwrapWithPassword(k.password!, password) // prüft das Passwort
      this.write({ v: 1, mode: 'password', password: wrapWithPassword(dek, password) })
    } else {
      this.write(this.storeFor(dek, this.defaultMode()))
    }
    this.dek = dek
  }
}
