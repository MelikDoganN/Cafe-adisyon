/**
 * Packaged app / win-unpacked içerik denetimi.
 * Eksik zorunlu dosya veya kullanıcı verisi bulunursa exit 1.
 */
import fs from 'fs'
import path from 'path'

const root = process.cwd()
const unpacked = path.join(root, 'release', 'win-unpacked')
const resources = path.join(unpacked, 'resources')
const asar = path.join(resources, 'app.asar')
const asarUnpacked = path.join(resources, 'app.asar.unpacked')

const errors: string[] = []
const notes: string[] = []

function fail(msg: string): void {
  errors.push(msg)
}

function ok(msg: string): void {
  notes.push(`OK  ${msg}`)
}

function mustExist(p: string, label: string): void {
  if (fs.existsSync(p)) ok(label)
  else fail(`Eksik: ${label} → ${p}`)
}

function walkFiles(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) walkFiles(full, acc)
    else acc.push(full)
  }
  return acc
}

function readRendererIndex(): string {
  const htmlPath = path.join(root, 'out', 'renderer', 'index.html')
  if (!fs.existsSync(htmlPath)) {
    fail(`Renderer index yok: ${htmlPath}`)
    return ''
  }
  return fs.readFileSync(htmlPath, 'utf8')
}

function verifyOutBuild(): void {
  mustExist(path.join(root, 'out', 'main', 'index.js'), 'out/main/index.js')
  mustExist(path.join(root, 'out', 'preload', 'index.js'), 'out/preload/index.js')
  mustExist(path.join(root, 'out', 'renderer', 'index.html'), 'out/renderer/index.html')
  mustExist(path.join(root, 'prisma', 'baseline.sql'), 'prisma/baseline.sql')
  mustExist(path.join(root, 'prisma', 'schema.prisma'), 'prisma/schema.prisma')
  mustExist(path.join(root, 'prisma', 'migrations'), 'prisma/migrations')

  const chunksMain = path.join(root, 'out', 'main', 'chunks')
  if (fs.existsSync(chunksMain)) {
    fail('out/main/chunks var — main tek bundle olmalı (inlineDynamicImports)')
  } else {
    ok('out/main tek bundle (chunks yok)')
  }

  const html = readRendererIndex()
  const assetRefs = [...html.matchAll(/(?:src|href)="\.\/assets\/([^"]+)"/g)].map((m) => m[1])
  for (const asset of assetRefs) {
    const p = path.join(root, 'out', 'renderer', 'assets', asset)
    mustExist(p, `renderer asset ${asset}`)
  }

  const baseline = fs.readFileSync(path.join(root, 'prisma', 'baseline.sql'), 'utf8')
  if (!baseline.includes('CREATE TABLE "Business"')) {
    fail('baseline.sql içinde Business tablosu yok')
  } else {
    ok('baseline.sql Business içeriyor')
  }
}

function verifyUnpacked(): void {
  if (!fs.existsSync(unpacked)) {
    fail(`win-unpacked yok: ${unpacked} — önce npm run dist`)
    return
  }
  mustExist(path.join(unpacked, 'Kafe Sanatt.exe'), 'Kafe Sanatt.exe')
  mustExist(asar, 'app.asar')
  mustExist(path.join(resources, 'prisma', 'schema.prisma'), 'resources/prisma/schema.prisma')
  mustExist(path.join(resources, 'prisma', 'baseline.sql'), 'resources/prisma/baseline.sql')
  mustExist(path.join(resources, 'prisma', 'migrations'), 'resources/prisma/migrations')

  const engineCandidates = [
    path.join(asarUnpacked, 'node_modules', '.prisma', 'client', 'query_engine-windows.dll.node'),
    path.join(resources, 'prisma-engines', 'query_engine-windows.dll.node'),
    path.join(root, 'node_modules', '.prisma', 'client', 'query_engine-windows.dll.node')
  ]
  if (engineCandidates.some((p) => fs.existsSync(p))) {
    ok('Prisma query engine mevcut')
  } else {
    fail('Prisma query engine (query_engine-windows.dll.node) bulunamadı')
  }

  // Kullanıcı verisi sızıntısı
  const forbidden = walkFiles(resources).filter((f) => {
    const n = f.toLowerCase()
    return (
      n.endsWith('.db') ||
      n.endsWith('.db-wal') ||
      n.endsWith('.db-shm') ||
      (n.includes('backup') && n.endsWith('.zip')) ||
      n.includes(`${path.sep}product-images${path.sep}`) ||
      n.includes('kafe-sanatt.db')
    )
  })
  if (forbidden.length) {
    for (const f of forbidden) fail(`Kullanıcı/dev verisi pakette: ${f}`)
  } else {
    ok('resources içinde .db / backup zip / product-images yok')
  }

  // Setup exe
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    version: string
  }
  const setup = path.join(root, 'release', `Kafe Sanatt Setup ${pkg.version}.exe`)
  if (fs.existsSync(setup)) {
    const size = fs.statSync(setup).size
    if (size < 1_000_000) fail(`Installer çok küçük: ${setup} (${size})`)
    else ok(`Installer ${setup} (${Math.round(size / 1_048_576)} MB)`)
  } else {
    fail(`Installer yok: ${setup}`)
  }
}

function verifyPackageJson(): void {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
    main: string
    build: {
      files: unknown[]
      extraResources: Array<{ from: string; filter?: string[] }>
      asarUnpack?: string[]
    }
  }
  if (pkg.main !== 'out/main/index.js') fail(`main alanı beklenen değil: ${pkg.main}`)
  else ok('package.json main = out/main/index.js')

  const prismaRes = pkg.build.extraResources.find((r) => r.from === 'prisma')
  if (!prismaRes?.filter?.includes('baseline.sql')) {
    fail('extraResources prisma filter baseline.sql içermiyor')
  } else {
    ok('extraResources baseline.sql dahil')
  }
}

function main(): void {
  console.log('verify:package — Kafe Sanatt paket denetimi\n')
  verifyPackageJson()
  verifyOutBuild()
  verifyUnpacked()

  for (const n of notes) console.log(n)
  if (errors.length) {
    console.error('\nHATALAR:')
    for (const e of errors) console.error(` - ${e}`)
    process.exit(1)
  }
  console.log('\nPaket denetimi başarılı.')
}

main()
