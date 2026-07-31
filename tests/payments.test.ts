import { describe, expect, it } from 'vitest'
import { calcOrderTotals, validateMixedPayment, calcChange, netSales } from '../shared/money'

describe('payment scenarios', () => {
  it('supports partial payment remaining balance', () => {
    const orderTotal = 10000
    const paid = 4000
    const remaining = orderTotal - paid
    expect(remaining).toBe(6000)
    expect(validateMixedPayment(remaining, { cash: 2000, card: 4000 }).ok).toBe(true)
  })

  it('calculates change for overpay cash', () => {
    expect(calcChange(20000, 17550)).toBe(2450)
  })

  it('keeps cancelled items out of totals', () => {
    const totals = calcOrderTotals({
      items: [
        { lineTotal: 5000, isCancelled: false },
        { lineTotal: 3000, isCancelled: true }
      ],
      discountAmount: 500
    })
    expect(totals.subtotal).toBe(5000)
    expect(totals.total).toBe(4500)
  })

  it('net sales after refunds', () => {
    expect(netSales(50000, 2000, 1000, 3000)).toBe(44000)
  })
})
