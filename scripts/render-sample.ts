// Rendert die Beispielrechnung als HTML nach samples/ (für Layout-Arbeit ohne App).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Repo } from '../src/main/db'
import { loadLayout } from '../src/core/layout'
import { renderInvoiceHtml } from '../src/core/render'

const repo = new Repo(':memory:', undefined, { demo: true })
const inv = repo.getInvoice(repo.listInvoices()[0].id)
const layout = loadLayout(join(process.cwd(), 'layouts', 'modern'))
renderInvoiceHtml(inv, layout).then((html) => {
  mkdirSync('samples', { recursive: true })
  writeFileSync('samples/beispiel.html', html)
  console.log('samples/beispiel.html geschrieben')
})
