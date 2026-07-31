import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import { calcExpectedCash } from '../shared/dayend'
import {
  methodAmount,
  saleHasMethod,
  type SnapshotSale
} from '../src/components/details/types'
import { paymentMethodLabel, saleStatusLabel } from '../shared/labels'

const root = process.cwd()

describe('payment modal fixed shell', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/PaymentDialog.tsx'), 'utf8')

  it('keeps fixed outer width and height for all methods', () => {
    expect(src).toContain('min(720px,calc(100vw-40px))')
    expect(src).toContain('min(520px, calc(100vh - 48px))')
    expect(src).toContain('maxHeight: \'calc(100vh - 48px)\'')
    expect(src).toContain('data-payment-modal="true"')
    expect(src).toContain('payment-modal-body')
  })

  it('has fixed header summary tabs and footer', () => {
    expect(src).toContain('Ödeme Al')
    expect(src).toContain('Ödemeyi Tamamla')
    expect(src).toContain("['MIXED', 'Karma']")
    expect(src).toContain("['CREDIT', 'Cari']")
    expect(src).toContain("['COMP', 'İkram']")
  })

  it('shows mixed three-column fields and requires customer when credit > 0', () => {
    expect(src).toContain('Nakit')
    expect(src).toContain('Kart')
    expect(src).toContain('Cari tutar için müşteri seçin')
    expect(src).toContain('parse(creditAmount) > 0')
  })

  it('animates method panel without remounting outer shell', () => {
    expect(src).toContain('payment-method-panel')
    expect(src).toContain('setPanelKey')
    // Outer dialog is not conditionally rendered per mode
    expect(src.match(/role="dialog"/g)?.length).toBe(1)
  })

  it('locks body scroll while open', () => {
    expect(src).toContain("document.body.style.overflow = 'hidden'")
  })
})

describe('day-end detail drill-down', () => {
  const panel = fs.readFileSync(
    path.join(root, 'src/components/details/DayEndDetailPanel.tsx'),
    'utf8'
  )
  const reports = fs.readFileSync(path.join(root, 'src/pages/ReportsPage.tsx'), 'utf8')
  const dayend = fs.readFileSync(path.join(root, 'electron/main/services/dayend.ts'), 'utf8')

  it('shows Kapanan Masalar count and compact accordion cards', () => {
    expect(panel).toContain('Kapanan Masalar ({tables.length})')
    expect(panel).toContain('Hızlı Satışlar ({quick.length})')
    expect(panel).toContain('expandedTable')
    expect(panel).toContain('SaleSnapshotBody')
  })

  it('financial KPI cards are clickable with aria-label', () => {
    expect(panel).toContain('detayını aç')
    expect(panel).toContain("kind: 'net'")
    expect(panel).toContain('FinancialDetailDialog')
    expect(panel).toContain('Beklenen nakit')
  })

  it('cash summary rows open real details', () => {
    expect(panel).toContain('openMovement')
    expect(panel).toContain('CUSTOMER_RECEIPT')
    expect(panel).toContain('EXPENSE')
  })

  it('snapshot includes saleId on movements and refundDetails', () => {
    expect(dayend).toContain('saleId: m.saleId')
    expect(dayend).toContain('refundDetails:')
    expect(dayend).toContain('paymentParts')
  })

  it('ReportsPage uses DayEndDetailPanel and no Cari/Kasa tabs', () => {
    expect(reports).toContain('DayEndDetailPanel')
    expect(reports).not.toContain('Cari Hareketler')
    expect(reports).not.toMatch(/\[\s*['"]cash['"]\s*,\s*['"]Kasa Hareketleri['"]\s*\]/)
  })

  it('filters sales by payment method helpers', () => {
    const sale: SnapshotSale = {
      saleId: '1',
      saleNumber: 'S1',
      source: 'TABLE',
      soldAt: new Date().toISOString(),
      itemCount: 1,
      subtotal: 1000,
      discountAmount: 0,
      total: 1000,
      paymentMethods: ['CASH', 'CARD'],
      paymentParts: [
        { method: 'CASH', amount: 400 },
        { method: 'CARD', amount: 600 }
      ]
    }
    expect(saleHasMethod(sale, 'CASH')).toBe(true)
    expect(methodAmount(sale, 'CARD')).toBe(600)
  })

  it('expected cash breakdown matches formula', () => {
    expect(
      calcExpectedCash({
        cashSales: 10000,
        cashCustomerReceipts: 2000,
        cashIn: 500,
        cashRefunds: 1000,
        cashOutAndExpense: 1500
      })
    ).toBe(10000 + 2000 + 500 - 1000 - 1500)
  })
})

describe('page transitions and theme', () => {
  it('PageTransition runs on every pathname including POS', () => {
    const src = fs.readFileSync(
      path.join(root, 'src/components/layout/PageTransition.tsx'),
      'utf8'
    )
    expect(src).toContain('location.pathname')
    expect(src).toContain('page-enter')
    expect(src).toContain('prefers-reduced-motion')
    expect(src).toContain('data-page-transition')
  })

  it('theme uses new canvas colors', () => {
    const css = fs.readFileSync(path.join(root, 'src/index.css'), 'utf8')
    expect(css).toContain('#edf3f8')
    expect(css).toContain('rgba(255, 101, 71, 0.1)')
    expect(css).toContain('rgba(39, 168, 138, 0.1)')
    expect(css).toContain('method-panel-in')
    expect(css).toContain('kpi-expected')
  })

  it('hides English codes from users via labels', () => {
    expect(paymentMethodLabel('CASH')).toBe('Nakit')
    expect(saleStatusLabel('COMPLETED')).toBe('Tamamlandı')
  })

  it('drawer sizes are controlled', () => {
    const src = fs.readFileSync(path.join(root, 'src/components/ui/drawer.tsx'), 'utf8')
    expect(src).toContain('min(720px,94vw)')
    expect(src).toContain('min(660px,92vw)')
  })
})
