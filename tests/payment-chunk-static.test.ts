import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

describe('payment service load (no hashed sales chunk)', () => {
  it('IPC statically imports sales service', () => {
    const ipc = fs.readFileSync(path.join(process.cwd(), 'electron/main/ipc/index.ts'), 'utf8')
    expect(ipc).toContain("from '../services/sales'")
    expect(ipc).toContain('return payOrder(prisma, payload)')
    expect(ipc).toContain('return quickSale(prisma, payload)')
    expect(ipc).not.toMatch(/await import\(['"]\.\.\/services\/sales['"]\)/)
  })

  it('main vite build inlines dynamic imports (no sales-HASH chunks)', () => {
    const cfg = fs.readFileSync(path.join(process.cwd(), 'electron.vite.config.ts'), 'utf8')
    expect(cfg).toContain('inlineDynamicImports: true')
  })

  it('IPC sanitizes Cannot find module errors for users', () => {
    const ipc = fs.readFileSync(path.join(process.cwd(), 'electron/main/ipc/index.ts'), 'utf8')
    expect(ipc).toContain('toUserFacingError')
    expect(ipc).toContain('Ödeme servisi yüklenemedi')
  })
})

describe('SaleItem snapshot fields', () => {
  it('schema has categoryName and imageFileName', () => {
    const schema = fs.readFileSync(path.join(process.cwd(), 'prisma/schema.prisma'), 'utf8')
    expect(schema).toMatch(/model SaleItem[\s\S]*categoryName\s+String\?/)
    expect(schema).toMatch(/model SaleItem[\s\S]*imageFileName\s+String\?/)
  })

  it('migration exists for snapshot columns', () => {
    const mig = fs.readFileSync(
      path.join(process.cwd(), 'prisma/migrations/20260730220000_sale_item_snapshots/migration.sql'),
      'utf8'
    )
    expect(mig).toContain('categoryName')
    expect(mig).toContain('imageFileName')
  })
})
