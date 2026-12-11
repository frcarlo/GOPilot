// Erzeugt aus build/icon.svg alle App-Icons: build/icon.png (1024), build/icons/*.png (Linux),
// build/icon.ico (Windows), build/icon.icns (Mac) und resources/icon.png (Fenster-Icon).
// Aufruf: node scripts/make-icons.cjs  (braucht Playwright mit Chromium)
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const svg = fs.readFileSync(path.join(root, 'build/icon.svg'), 'utf8')

async function render(page, size) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
}

function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length)
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4)
  let off = head.length
  pngs.forEach(([size, buf], i) => {
    const e = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, e); head.writeUInt8(size >= 256 ? 0 : size, e + 1)
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6)
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(off, e + 12)
    off += buf.length
  })
  return Buffer.concat([head, ...pngs.map(([, b]) => b)])
}

function icns(entries) {
  const parts = entries.map(([type, buf]) => {
    const h = Buffer.alloc(8); h.write(type, 0, 'ascii'); h.writeUInt32BE(buf.length + 8, 4)
    return Buffer.concat([h, buf])
  })
  const body = Buffer.concat(parts)
  const h = Buffer.alloc(8); h.write('icns', 0, 'ascii'); h.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([h, body])
}

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
  const png = {}
  for (const s of sizes) png[s] = await render(page, s)
  await browser.close()

  fs.mkdirSync(path.join(root, 'build/icons'), { recursive: true })
  fs.mkdirSync(path.join(root, 'resources'), { recursive: true })
  fs.writeFileSync(path.join(root, 'build/icon.png'), png[1024])
  for (const s of [16, 24, 32, 48, 64, 128, 256, 512]) fs.writeFileSync(path.join(root, `build/icons/${s}x${s}.png`), png[s])
  fs.writeFileSync(path.join(root, 'resources/icon.png'), png[512])
  fs.writeFileSync(path.join(root, 'build/icon.ico'), ico([16, 24, 32, 48, 64, 128, 256].map((s) => [s, png[s]])))
  fs.writeFileSync(path.join(root, 'build/icon.icns'), icns([['icp4', png[16]], ['icp5', png[32]], ['icp6', png[64]], ['ic07', png[128]], ['ic08', png[256]], ['ic09', png[512]], ['ic10', png[1024]]]))
  console.log('Icons erzeugt.')
})()
