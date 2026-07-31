import { describe, expect, it } from 'vitest'
import {
  calcExpectedCash,
  cashPortionOfRefund,
  resolveDayEndPeriod
} from '../shared/dayend'
import fs from 'fs'
import path from 'path'

describe('day-end period without shifts', () => {
  it('uses last closure periodEnd as next period start', () => {
    const last = new Date('2026-07-29T22:15:00.000Z')
    const now = new Date('2026-07-30T18:00:00.000Z')
    const { periodStart, periodEnd } = resolveDayEndPeriod({
      lastClosurePeriodEnd: last,
      now
    })
    expect(periodStart.toISOString()).toBe(last.toISOString())
    expect(periodEnd.toISOString()).toBe(now.toISOString())
  })

  it('falls back to lastClosureCreatedAt for compatibility', () => {
    const last = new Date('2026-07-29T22:15:00.000Z')
    const { periodStart } = resolveDayEndPeriod({ lastClosureCreatedAt: last })
    expect(periodStart.toISOString()).toBe(last.toISOString())
  })

  it('falls back to first financial activity when no prior day-end', () => {
    const first = new Date('2026-07-28T09:00:00.000Z')
    const now = new Date('2026-07-30T12:00:00.000Z')
    const { periodStart } = resolveDayEndPeriod({ firstFinancialAt: first, now })
    expect(periodStart.toISOString()).toBe(first.toISOString())
  })

  it('does not re-include prior day-end window when last closure exists', () => {
    const last = new Date('2026-07-29T23:00:00.000Z')
    const olderSale = new Date('2026-07-29T10:00:00.000Z')
    const { periodStart } = resolveDayEndPeriod({ lastClosureCreatedAt: last })
    expect(olderSale.getTime()).toBeLessThan(periodStart.getTime())
  })
})

describe('expected cash without opening balance', () => {
  it('sums cash sales + cash collections + cash in − refunds − expenses', () => {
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

  it('excludes credit sales and card sales from expected cash inputs', () => {
    // Caller only passes cash sales — credit/card not included
    expect(
      calcExpectedCash({
        cashSales: 3000,
        cashCustomerReceipts: 0,
        cashIn: 0,
        cashRefunds: 0,
        cashOutAndExpense: 0
      })
    ).toBe(3000)
  })

  it('includes cash customer receipt only', () => {
    expect(
      calcExpectedCash({
        cashSales: 0,
        cashCustomerReceipts: 4500,
        cashIn: 0,
        cashRefunds: 0,
        cashOutAndExpense: 0
      })
    ).toBe(4500)
  })

  it('subtracts expenses from expected cash', () => {
    expect(
      calcExpectedCash({
        cashSales: 8000,
        cashCustomerReceipts: 0,
        cashIn: 0,
        cashRefunds: 0,
        cashOutAndExpense: 1200
      })
    ).toBe(6800)
  })

  it('allocates refund cash portion from sale payments', () => {
    expect(
      cashPortionOfRefund(10000, [
        { method: 'CASH', amount: 6000, status: 'COMPLETED' },
        { method: 'CARD', amount: 4000, status: 'COMPLETED' }
      ])
    ).toBe(6000)
  })

  it('card-only sale refund contributes 0 to cash expected', () => {
    expect(
      cashPortionOfRefund(5000, [{ method: 'CARD', amount: 5000, status: 'COMPLETED' }])
    ).toBe(0)
  })
})

describe('UI has no shift / kasa açık-kapalı', () => {
  it('removes vardiya and kasa açık/kapalı from src pages', () => {
    const files = [
      'src/components/layout/TopBar.tsx',
      'src/pages/TablesPage.tsx',
      'src/pages/OtherPages.tsx'
    ]
    for (const rel of files) {
      const text = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
      const lower = text.toLowerCase()
      expect(lower).not.toMatch(/kasa açık/)
      expect(lower).not.toMatch(/kasa kapalı/)
      expect(lower).not.toMatch(/\bvardiya\b/)
      expect(lower).not.toMatch(/açılış bakiyesi/)
      expect(lower).not.toMatch(/açık vardiya/)
    }
  })
})
