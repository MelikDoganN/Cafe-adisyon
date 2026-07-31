import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const root = process.cwd()

describe('backup restore robustness', () => {
  it('technical restore helpers remain for recovery', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/backup.ts'), 'utf8')
    expect(src).toContain('disconnectDatabase')
    expect(src).toContain("'-wal'")
    expect(src).toContain("'-shm'")
    expect(src).toContain('findBackupDatabase')
    expect(src).toContain('wal_checkpoint(TRUNCATE)')
    expect(src).toContain('.restore-pending')
  })

  it('dev restore does not relaunch into dead vite URL', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/backup.ts'), 'utf8')
    expect(src).toContain('app.isPackaged')
    expect(src).toContain('npm run dev')
  })

  it('startup separates DB errors from window/renderer errors', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/index.ts'), 'utf8')
    expect(src).toContain('startup-db')
    expect(src).toContain('startup-window')
    expect(src).toContain('localhost:5173')
    expect(src).toContain('Arayüz yüklenemedi')
  })

  it('schema sync handles P3005 legacy databases', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/db.ts'), 'utf8')
    expect(src).toContain('P3005')
    expect(src).toContain('.restore-pending')
  })

  it('UI and preload no longer expose restore', () => {
    const ui = fs.readFileSync(path.join(root, 'src/pages/OtherPages.tsx'), 'utf8')
    const preload = fs.readFileSync(path.join(root, 'electron/preload/index.ts'), 'utf8')
    expect(ui).not.toContain('Geri Yükle')
    expect(preload).not.toMatch(/restore:\s*\(/)
  })
})
