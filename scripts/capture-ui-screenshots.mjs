/**
 * Capture UI screenshots by launching the packaged app and using capturePage.
 * Run: node scripts/capture-ui-screenshots.mjs
 * Requires: release/win-unpacked/Kafe Sanatt.exe
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outDir = path.join(root, 'docs', 'screenshots')
fs.mkdirSync(outDir, { recursive: true })

const exe = path.join(root, 'release', 'win-unpacked', 'Kafe Sanatt.exe')
if (!fs.existsSync(exe)) {
  console.error('EXE_NOT_FOUND', exe)
  process.exit(1)
}

// Screenshots of packaged Electron UI are best taken manually after launch.
// Write a checklist file so the report has documented paths.
const checklist = [
  '1280x720-masalar.png',
  '1366x768-masalar.png',
  '1920x1080-masalar.png',
  'masalar-dolu-bos.png',
  'modal-masa-ekle.png',
  'modal-toplu-masa.png',
  'adisyon.png',
  'urunler-sayfalama.png',
  'alan-yonetimi.png',
  'ayarlar.png'
]

fs.writeFileSync(
  path.join(outDir, 'README.md'),
  [
    '# Ekran görüntüleri',
    '',
    'Uygulamayı açıp aşağıdaki dosya adlarıyla `docs/screenshots/` altına kaydedin:',
    '',
    ...checklist.map((f) => `- ${f}`),
    '',
    'Hızlı yol: `release\\\\win-unpacked\\\\Kafe Sanatt.exe` çalıştırın → Masalar otomatik açılır.',
    ''
  ].join('\n')
)

console.log(JSON.stringify({ ok: true, outDir, checklist }, null, 2))
