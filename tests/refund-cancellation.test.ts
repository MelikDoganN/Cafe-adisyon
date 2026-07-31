import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'
import {
  canRefundQty,
  refundLineAmount,
  defaultRefundAllocation,
  validateAllocation,
  laterRefundBadge
} from '../shared/refund'

const root = process.cwd()

describe('backup restore removed from UI', () => {
  it('BackupPage has no Geri Yükle', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/OtherPages.tsx'), 'utf8')
    expect(src).not.toContain('Geri Yükle')
    expect(src).not.toContain('backup.restore')
    expect(src).toContain('Manuel Yedek Al')
    expect(src).toContain('Yedek Klasörünü Aç')
  })

  it('preload does not expose backup.restore', () => {
    const src = fs.readFileSync(path.join(root, 'electron/preload/index.ts'), 'utf8')
    expect(src).not.toMatch(/restore:\s*\(/)
    expect(src).toContain('BACKUP_CREATE')
    expect(src).toContain('BACKUP_LIST')
  })

  it('IPC restore channel rejects user calls', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/ipc/index.ts'), 'utf8')
    expect(src).toContain('Geri yükleme arayüzden kaldırıldı')
    expect(src).not.toMatch(/return restoreBackup\(/)
  })

  it('technical restoreBackup function still exists', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/backup.ts'), 'utf8')
    expect(src).toContain('export async function restoreBackup')
    expect(src).toContain('export async function createBackup')
  })
})

describe('refund math', () => {
  it('partial then remaining uses line total without kuruş leak', () => {
    expect(refundLineAmount(7000, 2, 0, 1)).toBe(3500)
    expect(refundLineAmount(7000, 2, 1, 1)).toBe(3500)
    expect(canRefundQty(2, 2, 1)).toBe(false)
  })

  it('discounted line remainder on last unit', () => {
    // 100.01 TL = 10001 kuruş, 3 adet — floor dağılım + kalan son birimde
    expect(refundLineAmount(10001, 3, 0, 1)).toBe(3333)
    expect(refundLineAmount(10001, 3, 1, 1)).toBe(3334)
    expect(refundLineAmount(10001, 3, 2, 1)).toBe(3334)
    expect(3333 + 3334 + 3334).toBe(10001)
  })

  it('blocks over-refund', () => {
    expect(canRefundQty(3, 0, 3)).toBe(true)
    expect(canRefundQty(3, 2, 2)).toBe(false)
  })

  it('default allocation for cash / card / mixed', () => {
    const cash = defaultRefundAllocation(5000, [{ method: 'CASH', amount: 5000, status: 'COMPLETED' }])
    expect(cash.method).toBe('CASH')
    expect(cash.cashAmount).toBe(5000)

    const card = defaultRefundAllocation(5000, [{ method: 'CARD', amount: 5000, status: 'COMPLETED' }])
    expect(card.method).toBe('CARD')
    expect(card.cardAmount).toBe(5000)
    expect(card.cashAmount).toBe(0)

    const mixed = defaultRefundAllocation(10000, [
      { method: 'CASH', amount: 6000, status: 'COMPLETED' },
      { method: 'CARD', amount: 4000, status: 'COMPLETED' }
    ])
    expect(mixed.method).toBe('MIXED')
    expect(validateAllocation(10000, mixed)).toBe(true)
  })

  it('later badge labels', () => {
    expect(laterRefundBadge('CANCELLED')).toBe('Sonradan İptal')
    expect(laterRefundBadge('REFUNDED')).toBe('Sonradan Tam İade')
    expect(laterRefundBadge('PARTIALLY_REFUNDED')).toBe('Sonradan Kısmi İade')
    expect(laterRefundBadge('COMPLETED')).toBeNull()
  })
})

describe('refund service guards', () => {
  it('processRefund uses transaction lock and idempotency', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/refunds.ts'), 'utf8')
    expect(src).toContain('idempotencyKey')
    expect(src).toContain('withRefundLock')
    expect(src).toContain('FULL_CANCELLATION')
    expect(src).toContain('isPriorPeriod')
    expect(src).toContain('originalDayEndClosureId')
    expect(src).not.toContain('order.status = \'OPEN\'')
  })

  it('dayend separates prior period refunds from net', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/dayend.ts'), 'utf8')
    expect(src).toContain('priorPeriodRefundTotal')
    expect(src).toContain('samePeriodRefunds')
    expect(src).toContain('isPriorPeriod')
  })

  it('UI has item refund and cancel actions', () => {
    const reports = fs.readFileSync(path.join(root, 'src/pages/ReportsPage.tsx'), 'utf8')
    expect(reports).toContain('Ürün İade Et')
    expect(reports).toContain('Satışı İptal Et')
    expect(reports).toContain('SaleRefundDialog')
    const dialog = fs.readFileSync(path.join(root, 'src/components/sales/SaleRefundDialog.tsx'), 'utf8')
    expect(dialog).toContain('İadeyi Onayla')
    expect(dialog).toContain('Satışı İptal Et')
    expect(dialog).toContain('ITEM_REFUND_REASONS')
    const shared = fs.readFileSync(path.join(root, 'shared/refund.ts'), 'utf8')
    expect(shared).toContain('Müşteri beğenmedi')
  })

  it('migration adds refund fields', () => {
    const mig = fs.readFileSync(
      path.join(root, 'prisma/migrations/20260731120000_refund_cancellation_fields/migration.sql'),
      'utf8'
    )
    expect(mig).toContain('refundNumber')
    expect(mig).toContain('isPriorPeriod')
    expect(mig).toContain('cancelledQuantity')
  })
})
