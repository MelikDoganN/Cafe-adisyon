import { describe, expect, it } from 'vitest'
import {
  canRefundQty,
  refundLineAmount,
  refundableQty
} from '../shared/refund'

describe('refund quantity guards', () => {
  it('blocks over-refund and second full refund', () => {
    expect(canRefundQty(3, 0, 3)).toBe(true)
    expect(canRefundQty(3, 2, 2)).toBe(false)
    expect(canRefundQty(3, 3, 1)).toBe(false)
    expect(refundableQty(3, 1)).toBe(2)
  })

  it('prices refund from original line total', () => {
    expect(refundLineAmount(3000, 3, 0, 1)).toBe(1000)
    expect(refundLineAmount(3000, 3, 0, 2)).toBe(2000)
    expect(refundLineAmount(3000, 3, 1, 2)).toBe(2000)
  })
})
