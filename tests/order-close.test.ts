import { describe, expect, it } from 'vitest'
import { isMeaningfulOpenOrder } from '../electron/main/services/order-close'
import fs from 'fs'
import path from 'path'

describe('isMeaningfulOpenOrder', () => {
  it('treats unpaid remaining amount as occupied', () => {
    expect(
      isMeaningfulOpenOrder({
        status: 'OPEN',
        total: 15000,
        paidAmount: 0,
        items: [{ quantity: 1, paidQuantity: 0 }]
      })
    ).toBe(true)
  })

  it('treats 0 TL / 0 unpaid items as NOT meaningful', () => {
    expect(
      isMeaningfulOpenOrder({
        status: 'OPEN',
        total: 0,
        paidAmount: 0,
        items: []
      })
    ).toBe(false)
  })

  it('treats fully paid order as NOT meaningful even if still OPEN in DB', () => {
    expect(
      isMeaningfulOpenOrder({
        status: 'OPEN',
        total: 10000,
        paidAmount: 10000,
        items: [{ quantity: 2, paidQuantity: 2 }]
      })
    ).toBe(false)
  })

  it('treats partially paid with remaining as meaningful', () => {
    expect(
      isMeaningfulOpenOrder({
        status: 'OPEN',
        total: 10000,
        paidAmount: 4000,
        items: [{ quantity: 2, paidQuantity: 1 }]
      })
    ).toBe(true)
  })

  it('ignores cancelled-only leftover via empty active items + zero remaining', () => {
    expect(
      isMeaningfulOpenOrder({
        status: 'OPEN',
        total: 0,
        paidAmount: 0,
        items: [{ quantity: 1, paidQuantity: 0, isCancelled: true }]
      })
    ).toBe(false)
  })
})

describe('payment close contracts', () => {
  it('payOrder uses settleOrderAfterPayment', () => {
    const sales = fs.readFileSync(path.join(process.cwd(), 'electron/main/services/sales.ts'), 'utf8')
    expect(sales).toContain('settleOrderAfterPayment')
    expect(sales).toContain('forceClose: isFull')
    expect(sales).toContain('tableEmptied')
  })

  it('tables list filters meaningful open orders and repairs empties', () => {
    const ipc = fs.readFileSync(path.join(process.cwd(), 'electron/main/ipc/index.ts'), 'utf8')
    expect(ipc).toContain('repairEmptyOpenOrders')
    expect(ipc).toContain('isMeaningfulOpenOrder')
    expect(ipc).toContain('remainingAmount')
  })
})

describe('report UI simplification', () => {
  it('DayEndPage has no Ürün Özeti / Kategori Özeti sections', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/pages/DayEndPage.tsx'), 'utf8')
    expect(src).not.toContain('Ürün özeti')
    expect(src).not.toContain('Kategori özeti')
    expect(src).toContain('Masa satışları')
    expect(src).toContain('Hızlı satışlar')
    expect(src).toContain('Kasa özeti')
    expect(src).toContain('SaleDetailBody')
  })

  it('ReportsPage only has Satışlar / Gün Sonları / İadeler tabs', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/pages/ReportsPage.tsx'), 'utf8')
    expect(src).toContain("['sales', 'Satışlar']")
    expect(src).toContain("['dayends', 'Gün Sonları']")
    expect(src).toContain("['refunds', 'İadeler']")
    expect(src).not.toContain('Cari Hareketler')
    expect(src).not.toMatch(/\[\s*['"]cash['"]\s*,\s*['"]Kasa Hareketleri['"]\s*\]/)
  })

  it('OrderScreen returns to tables after full payment', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/pages/OrderScreen.tsx'), 'utf8')
    expect(src).toContain('Ödeme başarıyla alındı')
    expect(src).toContain('onBack()')
    expect(src).toContain('Boş Masayı Kapat')
    expect(src).toContain('Ürün eklenmeden kapatıldı')
  })
})
