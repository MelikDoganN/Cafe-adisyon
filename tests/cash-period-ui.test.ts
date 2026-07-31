import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  cashMovementTypeLabel,
  paymentMethodLabel,
  saleStatusLabel
} from '../shared/labels'

const root = process.cwd()

describe('cash period archive (schema + day-end)', () => {
  it('CashMovement has dayEndClosureId in schema and migration', () => {
    const schema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8')
    expect(schema).toContain('dayEndClosureId')
    expect(schema).toMatch(/model CashMovement[\s\S]*dayEndClosureId/)
    expect(schema).toMatch(/model DayEndClosure[\s\S]*cashMovements/)

    const mig = fs.readFileSync(
      path.join(root, 'prisma/migrations/20260730230000_cash_movement_dayend/migration.sql'),
      'utf8'
    )
    expect(mig).toContain('dayEndClosureId')
  })

  it('finalizeDayEnd links unarchived movements in a transaction', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/dayend.ts'), 'utf8')
    expect(src).toContain('dayEndClosureId: null')
    expect(src).toContain('updateMany')
    expect(src).toContain('dayEndClosureId: dayEnd.id')
    expect(src).toContain('$transaction')
    expect(src).toContain('cashMovements')
  })

  it('active cash movements IPC defaults to dayEndClosureId null', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/ipc/index.ts'), 'utf8')
    expect(src).toContain('activePeriodOnly')
    expect(src).toContain('where.dayEndClosureId = null')
    expect(src).toContain('kpis')
  })
})

describe('page transition + reduced motion', () => {
  it('PageTransition animates on pathname (cart updates do not remount)', () => {
    const src = fs.readFileSync(
      path.join(root, 'src/components/layout/PageTransition.tsx'),
      'utf8'
    )
    expect(src).toContain('location.pathname')
    expect(src).toContain('prefers-reduced-motion')
    expect(src).toContain('page-enter')
    expect(src).toContain('key={location.pathname}')
  })

  it('CSS defines page-enter and respects reduced motion', () => {
    const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8')
    expect(css).toContain('@keyframes page-enter')
    expect(css).toContain('.page-enter')
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toContain('#edf3f8')
    expect(css).toContain('rgba(255, 101, 71, 0.1)')
  })

  it('AppLayout wraps Outlet with PageTransition', () => {
    const src = fs.readFileSync(path.join(root, 'src/components/layout/AppLayout.tsx'), 'utf8')
    expect(src).toContain('PageTransition')
    expect(src).toContain('app-main-surface')
  })

  it('PageShell caps management content at 1560px', () => {
    const src = fs.readFileSync(path.join(root, 'src/components/layout/PageShell.tsx'), 'utf8')
    expect(src).toContain('max-w-[1560px]')
  })
})

describe('UI acceptance labels and sections', () => {
  it('maps English codes to Turkish for users', () => {
    expect(paymentMethodLabel('CASH')).toBe('Nakit')
    expect(paymentMethodLabel('CARD')).toBe('Kart')
    expect(paymentMethodLabel('CREDIT')).toBe('Cari')
    expect(saleStatusLabel('COMPLETED')).toBe('Tamamlandı')
    expect(saleStatusLabel('REFUNDED')).toBe('Tam İade')
    expect(cashMovementTypeLabel('EXPENSE')).toBe('Masraf')
  })

  it('ReportsPage has no Cari / Kasa Hareketleri tabs', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/ReportsPage.tsx'), 'utf8')
    expect(src).toContain("['sales', 'Satışlar']")
    expect(src).toContain("['dayends', 'Gün Sonları']")
    expect(src).toContain("['refunds', 'İadeler']")
    expect(src).not.toContain('Cari Hareketler')
    expect(src).not.toMatch(/\[\s*['"]cash['"]\s*,\s*['"]Kasa Hareketleri['"]\s*\]/)
    expect(src).toContain('DayEndDetailPanel')
    expect(src).toContain('cashMovements')
    const panel = fs.readFileSync(
      path.join(root, 'src/components/details/DayEndDetailPanel.tsx'),
      'utf8'
    )
    expect(panel).toContain('Kasa özeti')
  })

  it('DayEndPage has no product/category summaries', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/DayEndPage.tsx'), 'utf8')
    expect(src).not.toContain('Ürün özeti')
    expect(src).not.toContain('Kategori özeti')
    expect(src).not.toContain('Ürün Özeti')
    expect(src).not.toContain('Kategori Özeti')
  })

  it('CashPage uses active period KPIs and modal forms', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/CashPage.tsx'), 'utf8')
    expect(src).toContain('activePeriodOnly: true')
    expect(src).toContain('Nakit Giriş')
    expect(src).toContain('Dialog')
    expect(src).toContain('Aktif dönemin nakit')
  })

  it('Drawer max width is controlled', () => {
    const src = fs.readFileSync(path.join(root, 'src/components/ui/drawer.tsx'), 'utf8')
    expect(src).toContain('min(720px,94vw)')
    expect(src).toContain("overflow = 'hidden'")
  })
})
