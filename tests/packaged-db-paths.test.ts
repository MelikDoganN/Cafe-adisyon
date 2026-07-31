import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const root = process.cwd()

describe('packaged prisma paths', () => {
  it('db rejects asar schema paths for CLI', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/db.ts'), 'utf8')
    expect(src).toContain('app.asar')
    expect(src).toContain('isUsableFsPath')
    expect(src).toContain('process.resourcesPath')
    expect(src).toContain('baseline.sql')
    expect(src).toContain('applySqlMigrations')
  })

  it('extraResources include prisma schema folder', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      build: { extraResources: Array<{ from: string; to: string; filter?: string[] }> }
    }
    const froms = pkg.build.extraResources.map((r) => r.from)
    expect(froms).toContain('prisma')
  })

  it('electron-builder excludes SQLite DBs, backups and product-images from package', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as {
      build: {
        files: Array<string | { from?: string; filter?: string[] }>
        extraResources: Array<{ from: string; filter?: string[] }>
      }
    }
    const prismaFile = pkg.build.files.find(
      (f) => typeof f === 'object' && f.from === 'prisma'
    ) as { filter?: string[] }
    const prismaRes = pkg.build.extraResources.find((r) => r.from === 'prisma')
    for (const filter of [prismaFile?.filter, prismaRes?.filter]) {
      expect(filter).toBeTruthy()
      expect(filter!.some((x) => x.includes('*.db'))).toBe(true)
      expect(filter!.some((x) => x.includes('*.zip'))).toBe(true)
      expect(filter!.some((x) => x.includes('product-images'))).toBe(true)
      expect(filter!.some((x) => x.includes('backups'))).toBe(true)
      expect(filter).toContain('schema.prisma')
      expect(filter).toContain('baseline.sql')
      expect(filter).toContain('migrations/**/*')
    }
  })

  it('packaged mode applies SQL migrations without prisma CLI', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/db.ts'), 'utf8')
    expect(src).toContain('applySqlMigrations')
    expect(src).toContain('_kafe_migrations')
    expect(src).toContain('app.isPackaged')
  })

  it('startup shows boot splash before db sync', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/index.ts'), 'utf8')
    expect(src).toContain('createBootSplash')
    expect(src).toContain('Veritabanı hazırlanıyor')
  })
})
