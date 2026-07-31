/**
 * Render theme-preview.html panels to PNG via Electron BrowserWindow.capturePage.
 * Usage: npx electron scripts/capture-theme-screenshots.mjs
 */
import { app, BrowserWindow } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outDir = path.join(root, 'docs', 'screenshots')
const html = path.join(outDir, 'theme-preview.html')

fs.mkdirSync(outDir, { recursive: true })

const shots = [
  { name: '01-palette.png', y: 0, h: 220 },
  { name: '02-sidebar-collapsed.png', y: 220, h: 340 },
  { name: '03-sidebar-open.png', y: 220, h: 340 },
  { name: '04-tables.png', y: 560, h: 260 },
  { name: '05-categories-order.png', y: 820, h: 340 },
  { name: '06-settings-customers.png', y: 1160, h: 280 },
  { name: '00-full-theme-board.png', y: 0, h: 1500 }
]

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    webPreferences: { sandbox: true }
  })
  await win.loadFile(html)
  await new Promise((r) => setTimeout(r, 800))

  const full = await win.webContents.capturePage()
  fs.writeFileSync(path.join(outDir, '00-full-theme-board.png'), full.toPNG())

  // Also capture full window as primary visual proof
  for (const s of shots.slice(0, -1)) {
    // crop via nativeImage
    const img = full.crop({
      x: 0,
      y: Math.max(0, Math.round(s.y * (full.getSize().height / 1600))),
      width: full.getSize().width,
      height: Math.min(
        Math.round(s.h * (full.getSize().height / 1600)),
        full.getSize().height
      )
    })
    fs.writeFileSync(path.join(outDir, s.name), img.toPNG())
  }

  const readme = `# Tema ekran görüntüleri

Kaynak: \`theme-preview.html\` (yeni lacivert–mercan–turkuaz sistem mock’u)

Canlı uygulama doğrulaması: \`npm run preview\` veya \`release\\\\win-unpacked\\\\Kafe Sanatt.exe\`

| Dosya | İçerik |
|-------|--------|
| 00-full-theme-board.png | Tam tema panosu |
| 01-palette.png | Renk sistemi |
| 02-sidebar-collapsed.png | Sol menü kapalı |
| 03-sidebar-open.png | Sol menü açık |
| 04-tables.png | Boş/dolu masalar |
| 05-categories-order.png | Kategoriler + adisyon kartları |
| 06-settings-customers.png | Ayarlar / butonlar |

Bej/kahverengi tonlar kaldırıldı.
`
  fs.writeFileSync(path.join(outDir, 'README.md'), readme)
  console.log(JSON.stringify({ ok: true, outDir, files: fs.readdirSync(outDir) }, null, 2))
  app.exit(0)
})
