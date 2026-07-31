import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const root = process.cwd()

describe('production bootstrap / clean install schema', () => {
  it('ships baseline.sql with core tables', () => {
    const baseline = fs.readFileSync(path.join(root, 'prisma/baseline.sql'), 'utf8')
    expect(baseline).toContain('CREATE TABLE "Business"')
    expect(baseline).toContain('CREATE TABLE "AppSetting"')
    expect(baseline).toContain('CREATE TABLE "Sale"')
    expect(baseline).toContain('setupCompleted')
  })

  it('db.ts applies baseline on empty packaged DB', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/db.ts'), 'utf8')
    expect(src).toContain('getBaselineSqlPath')
    expect(src).toContain('baseline.sql')
    expect(src).toContain('baseline_full_schema')
    expect(src).toContain('listUserTables')
  })

  it('toUserFacingError does not treat stack out/main as missing files', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/ipc/index.ts'), 'utf8')
    expect(src).toContain('does not exist in the current database')
    expect(src).not.toMatch(/chunks\[\/\\\\\]\|out\[\/\\\\\]main/)
    expect(src).toContain('Cannot find module')
    expect(src).toContain('chunks')
  })

  it('startup logs diagnostics to main.log', () => {
    const logger = fs.readFileSync(path.join(root, 'electron/main/logger.ts'), 'utf8')
    const main = fs.readFileSync(path.join(root, 'electron/main/index.ts'), 'utf8')
    expect(logger).toContain('main.log')
    expect(logger).toContain('logStartupDiagnostics')
    expect(main).toContain('logStartupDiagnostics')
    expect(main).toContain('preload-error')
    expect(main).toContain("join(__dirname, '../preload/index.js')")
  })

  it('electron-vite inlines main/preload dynamic imports', () => {
    const cfg = fs.readFileSync(path.join(root, 'electron.vite.config.ts'), 'utf8')
    expect(cfg).toContain('inlineDynamicImports: true')
    expect(cfg).toContain("entryFileNames: 'index.js'")
  })

  it('SetupWizard shown when setupCompleted is false', () => {
    const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8')
    expect(app).toContain('SetupWizard')
    expect(app).toContain('setupCompleted')
  })

  it('package.json includes verify:package and baseline in resources', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>
      build: { extraResources: Array<{ from: string; filter?: string[] }> }
    }
    expect(pkg.scripts['verify:package']).toBeTruthy()
    const prisma = pkg.build.extraResources.find((r) => r.from === 'prisma')
    expect(prisma?.filter).toContain('baseline.sql')
  })
})
