// Lädt das Electron-Programm nach, falls "npm install" das Postinstall-Skript von electron
// nicht ausgeführt hat (z. B. wegen ignore-scripts). Sonst meldet electron-vite "Electron uninstall".
import { existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const dir = dirname(require.resolve('electron/package.json'))
const pathFile = join(dir, 'path.txt')
const ok = existsSync(pathFile) && existsSync(join(dir, 'dist', readFileSync(pathFile, 'utf8').trim()))
if (!ok) {
  console.log('Electron-Programm fehlt, wird heruntergeladen …')
  execFileSync(process.execPath, [join(dir, 'install.js')], { stdio: 'inherit' })
}
