import { describe, expect, it } from 'vitest'
import {
  assertSplitTotalsConserved,
  equalSplitAmounts,
  selectedItemsPayable,
  splitLineDiscount,
  splitLineTotals
} from '../shared/split'
import { computeCollections, computeNetSales, summarizeFinancials } from '../shared/finance'

describe('adisyon bölme', () => {
  it('splits line by quantity with proportional discount', () => {
    const result = splitLineTotals(
      {
        id: '1',
        quantity: 3,
        paidQuantity: 0,
        unitPrice: 1000,
        discountAmount: 300,
        lineTotal: 2700,
        isCancelled: false,
        isComplimentary: false
      },
      1
    )
    expect(result.moveQty).toBe(1)
    expect(result.remainQty).toBe(2)
    expect(result.moveDiscount + result.remainDiscount).toBe(300)
    expect(result.moveLineTotal + result.remainLineTotal).toBe(2700)
  })

  it('rejects over-split quantity', () => {
    expect(() =>
      splitLineTotals(
        {
          id: '1',
          quantity: 2,
          paidQuantity: 1,
          unitPrice: 500,
          discountAmount: 0,
          lineTotal: 1000,
          isCancelled: false,
          isComplimentary: false
        },
        2
      )
    ).toThrow()
  })

  it('conserves parent+child totals', () => {
    expect(assertSplitTotalsConserved(10000, 6000, 4000)).toBe(true)
    expect(assertSplitTotalsConserved(10000, 6000, 3000)).toBe(false)
  })

  it('splits discount with floor remainder', () => {
    const { moveDiscount, remainDiscount } = splitLineDiscount(100, 3, 1)
    expect(moveDiscount + remainDiscount).toBe(100)
  })
})

describe('seçili ürün ödeme', () => {
  const items = [
    {
      id: 'a',
      quantity: 2,
      paidQuantity: 0,
      lineTotal: 2000,
      isCancelled: false,
      isComplimentary: false
    },
    {
      id: 'b',
      quantity: 1,
      paidQuantity: 0,
      lineTotal: 3000,
      isCancelled: false,
      isComplimentary: false
    }
  ]

  it('calculates payable for selected qty', () => {
    const r = selectedItemsPayable({
      items,
      selections: [{ orderItemId: 'a', quantity: 1 }],
      orderSubtotal: 5000,
      orderDiscountAmount: 500
    })
    expect(r.subtotal).toBe(1000)
    expect(r.discountShare).toBe(100)
    expect(r.payable).toBe(900)
  })

  it('blocks already paid quantity', () => {
    expect(() =>
      selectedItemsPayable({
        items: [{ ...items[0], paidQuantity: 2 }],
        selections: [{ orderItemId: 'a', quantity: 1 }],
        orderSubtotal: 5000,
        orderDiscountAmount: 0
      })
    ).toThrow()
  })
})

describe('eşit bölme', () => {
  it('splits equally with kurus on last parts', () => {
    const parts = equalSplitAmounts(10001, 3)
    expect(parts).toHaveLength(3)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10001)
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1)
  })

  it('rejects invalid person count', () => {
    expect(() => equalSplitAmounts(1000, 1)).toThrow()
    expect(() => equalSplitAmounts(1000, 21)).toThrow()
  })
})

describe('finansal eşitlikler', () => {
  it('computes net sales', () => {
    expect(computeNetSales({ gross: 100000, discounts: 5000, cancels: 2000, refunds: 3000 })).toBe(
      90000
    )
  })

  it('collections exclude credit and comp', () => {
    expect(computeCollections({ cash: 4000, card: 6000 })).toBe(10000)
  })

  it('summarizes without double counting payments as sales', () => {
    const summary = summarizeFinancials(
      [
        {
          status: 'COMPLETED',
          subtotal: 10000,
          discountAmount: 0,
          total: 10000,
          payments: [
            { method: 'CASH', status: 'COMPLETED', amount: 4000 },
            { method: 'CARD', status: 'COMPLETED', amount: 6000 }
          ]
        },
        {
          status: 'COMPLETED',
          subtotal: 5000,
          discountAmount: 0,
          total: 5000,
          payments: [{ method: 'CREDIT', status: 'COMPLETED', amount: 5000 }]
        }
      ],
      [{ amount: 1000 }]
    )
    expect(summary.net).toBe(14000)
    expect(summary.cash).toBe(4000)
    expect(summary.card).toBe(6000)
    expect(summary.credit).toBe(5000)
    expect(summary.collections).toBe(10000)
    expect(summary.refundTotal).toBe(1000)
  })
})
