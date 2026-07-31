import { describe, expect, it } from 'vitest'
import {
  applyFixedChange,
  applyPercentChange,
  calcChange,
  calcLineTotal,
  calcOrderTotals,
  formatTry,
  netSales,
  toKurus,
  validateMixedPayment
} from '../shared/money'

describe('money helpers', () => {
  it('formats TRY correctly', () => {
    expect(formatTry(125000)).toBe('1.250,00 ₺')
    expect(formatTry(0)).toBe('0,00 ₺')
    expect(formatTry(50)).toBe('0,50 ₺')
  })

  it('converts TL to kurus', () => {
    expect(toKurus(12.5)).toBe(1250)
    expect(toKurus(1.25)).toBe(125)
    expect(toKurus(1.26)).toBe(126)
  })

  it('calculates line totals', () => {
    expect(calcLineTotal(1000, 3, 200)).toBe(2800)
    expect(calcLineTotal(1000, 2, 0, true)).toBe(0)
  })

  it('calculates order totals with percent discount', () => {
    const result = calcOrderTotals({
      items: [{ lineTotal: 10000 }, { lineTotal: 5000 }],
      discountPercent: 10
    })
    expect(result.subtotal).toBe(15000)
    expect(result.discountAmount).toBe(1500)
    expect(result.total).toBe(13500)
  })

  it('calculates change', () => {
    expect(calcChange(20000, 17500)).toBe(2500)
    expect(calcChange(10000, 15000)).toBe(0)
  })

  it('validates mixed payments', () => {
    expect(validateMixedPayment(10000, { cash: 4000, card: 6000 }).ok).toBe(true)
    expect(validateMixedPayment(10000, { cash: 4000, card: 5000 }).ok).toBe(false)
  })

  it('applies price changes', () => {
    expect(applyPercentChange(10000, 10)).toBe(11000)
    expect(applyFixedChange(10000, -1500)).toBe(8500)
  })

  it('calculates net sales', () => {
    expect(netSales(100000, 5000, 2000, 3000)).toBe(90000)
  })
})
