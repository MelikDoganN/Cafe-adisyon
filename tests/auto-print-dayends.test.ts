import { describe, expect, it } from 'vitest'
import fs from 'fs'
import path from 'path'

const root = process.cwd()

describe('day ends reports preserved', () => {
  it('ReportsPage keeps Gün Sonları tab and clickable rows', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/ReportsPage.tsx'), 'utf8')
    expect(src).toContain("'dayends'")
    expect(src).toContain('Gün Sonları')
    expect(src).toContain('openDayEnd')
    expect(src).toContain('DayEndDetailPanel')
    expect(src).toContain('onClick={() => void openDayEnd(d.id)}')
  })

  it('DayEndDetailPanel has closed tables, quick sales, reprint', () => {
    const src = fs.readFileSync(
      path.join(root, 'src/components/details/DayEndDetailPanel.tsx'),
      'utf8'
    )
    expect(src).toContain('Kapanan Masalar')
    expect(src).toContain('Hızlı Satışlar')
    expect(src).toContain('Fişi Yazdır')
    expect(src).toContain('isCopy: true')
    expect(src).toContain('SaleSnapshotBody')
  })
})

describe('auto print after payment', () => {
  it('afterPaymentPrint respects autoPrintReceipt and offers reprint', () => {
    const src = fs.readFileSync(path.join(root, 'src/lib/after-payment-print.ts'), 'utf8')
    expect(src).toContain('autoPrintReceipt')
    expect(src).toContain('Tekrar Yazdır')
    expect(src).toContain('isCopy: true')
    expect(src).toContain('Ödeme alındı ancak fiş yazdırılamadı')
    expect(src).toContain("'skipped'")
  })

  it('OrderScreen/QuickSale/SplitPay use afterPaymentPrint after success', () => {
    for (const rel of [
      'src/pages/OrderScreen.tsx',
      'src/pages/QuickSalePage.tsx',
      'src/components/SplitPayDialog.tsx'
    ]) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8')
      expect(src).toContain('afterPaymentPrint')
    }
  })

  it('print service uses silent deviceName and PrintJob', () => {
    const src = fs.readFileSync(path.join(root, 'electron/main/services/print.ts'), 'utf8')
    expect(src).toContain('deviceName')
    expect(src).toContain('silent')
    expect(src).toContain('printJob.create')
    expect(src).toContain('FİŞ KOPYASI')
    expect(src).toContain('SATIŞ BİLGİ FİŞİ')
    expect(src).toContain('paperWidth === 58')
    expect(src).toContain("'80mm'")
    expect(src).toContain("'58mm'")
    expect(src.toLowerCase()).not.toMatch(/\bkdv\b/)
    expect(src.toLowerCase()).not.toMatch(/\bvergi\b/)
    expect(src).not.toMatch(/\bVAT\b/)
  })

  it('settings expose silent print, copies, status', () => {
    const src = fs.readFileSync(path.join(root, 'src/pages/SettingsPage.tsx'), 'utf8')
    expect(src).toContain('silentPrint')
    expect(src).toContain('receiptCopies')
    expect(src).toContain('Test Fişi Yazdır')
    expect(src).toContain('print.status')
    expect(src).toContain('80 mm')
  })

  it('migration adds print job fields', () => {
    const mig = fs.readFileSync(
      path.join(root, 'prisma/migrations/20260731140000_print_job_fields/migration.sql'),
      'utf8'
    )
    expect(mig).toContain('attemptCount')
    expect(mig).toContain('isCopy')
    expect(mig).toContain('jobKind')
  })
})
