import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export type BlockMode = 'fixed' | 'textblock' | 'editable'

export interface BlockConfig {
  mode?: BlockMode
  visible?: boolean
  label?: string
  default?: string
  source?: 'issuer' | 'customer'
}

export interface LayoutConfig {
  id: string
  name: string
  description?: string
  template: string
  stylesheet: string
  fonts?: { family: string; weight: number; file: string }[]
  theme?: Record<string, string>
  texts?: Record<string, string>
  blocks: Record<string, BlockConfig>
}

export interface LoadedLayout {
  /** @font-face-Regeln je Schriftfamilie (data-URL). */
  fontFaces: Record<string, string>
  dir: string
  config: LayoutConfig
  template: string
  css: string
}

export function loadLayout(dir: string): LoadedLayout {
  const config = JSON.parse(readFileSync(join(dir, 'layout.json'), 'utf8')) as LayoutConfig
  const template = readFileSync(join(dir, config.template), 'utf8')
  let css = readFileSync(join(dir, config.stylesheet), 'utf8')
  // Schriften als data-URL einbetten: Vorschau und PDF sehen auf jedem System gleich aus.
  // Nur die gewählte Schrift wird eingebettet (fontFaces je Familie, siehe render.ts).
  const fontFaces: Record<string, string> = {}
  for (const f of config.fonts ?? []) {
    const b64 = readFileSync(join(dir, f.file)).toString('base64')
    fontFaces[f.family] = (fontFaces[f.family] ?? '') +
      `@font-face{font-family:'${f.family}';font-weight:${f.weight};src:url(data:font/woff2;base64,${b64}) format('woff2');}\n`
  }
  const vars = Object.entries(config.theme ?? {}).map(([k, v]) => `--${k}:${v};`).join('')
  css = `:root{${vars}}\n${css}`
  return { dir, config, template, css, fontFaces }
}

/** Alle Layouts aus einem oder mehreren Ordnern (Benutzerordner überschreibt mitgelieferte). */
export function listLayouts(roots: string[]): LoadedLayout[] {
  const byId = new Map<string, LoadedLayout>()
  for (const root of roots) {
    if (!existsSync(root)) continue
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(root, entry.name, 'layout.json'))) {
        const l = loadLayout(join(root, entry.name))
        byId.set(l.config.id, l)
      }
    }
  }
  return [...byId.values()]
}
