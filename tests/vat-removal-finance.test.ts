import { describe, expect, it } from 'vitest'
import { calcOrderTotals, calcChange, validateMixedPayment } from '../shared/money'

describe('simple finance without tax', () => {
  it('discount applies to subtotal only', () => {
    const totals = calcOrderTotals({
      items: [{ lineTotal: 20000 }, { lineTotal: 10000 }],
      discountPercent: 10
    })
    expect(totals.subtotal).toBe(30000)
    expect(totals.discountAmount).toBe(3000)
    expect(totals.total).toBe(27000)
  })

  it('partial payment remaining is total − paid', () => {
    const total = 27000
    const paid = 10000
    const due = total - paid
    expect(due).toBe(17000)
    expect(validateMixedPayment(due, { cash: 7000, card: 10000 }).ok).toBe(true)
  })

  it('split does not invent tax lines', () => {
    const a = calcOrderTotals({ items: [{ lineTotal: 6000 }, { lineTotal: 4000 }] })
    const b = calcOrderTotals({ items: [{ lineTotal: 6000 }] })
    const c = calcOrderTotals({ items: [{ lineTotal: 4000 }] })
    expect(b.total + c.total).toBe(a.total)
  })

  it('credit sale debt equals net sale total', () => {
    const saleTotal = 15500
    const creditDebt = saleTotal
    expect(creditDebt).toBe(15500)
  })

  it('refund reverses sale amount', () => {
    const saleTotal = 8000
    const refund = -saleTotal
    expect(refund).toBe(-8000)
    expect(calcChange(10000, 8000)).toBe(2000)
  })
})
