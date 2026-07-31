import { describe, expect, it } from 'vitest'

/** Pure helpers mirroring TABLES_DELETE decision. */
export function resolveTableRemovalMode(input: {
  hasOpenOrder: boolean
  orderCount: number
  saleCount: number
}): 'blocked' | 'deleted' | 'deactivated' {
  if (input.hasOpenOrder) return 'blocked'
  if (input.orderCount > 0 || input.saleCount > 0) return 'deactivated'
  return 'deleted'
}

describe('table removal rules', () => {
  it('blocks occupied tables', () => {
    expect(resolveTableRemovalMode({ hasOpenOrder: true, orderCount: 1, saleCount: 0 })).toBe(
      'blocked'
    )
  })

  it('physically deletes unused tables', () => {
    expect(resolveTableRemovalMode({ hasOpenOrder: false, orderCount: 0, saleCount: 0 })).toBe(
      'deleted'
    )
  })

  it('soft-deactivates tables with history', () => {
    expect(resolveTableRemovalMode({ hasOpenOrder: false, orderCount: 2, saleCount: 0 })).toBe(
      'deactivated'
    )
    expect(resolveTableRemovalMode({ hasOpenOrder: false, orderCount: 0, saleCount: 1 })).toBe(
      'deactivated'
    )
  })
})
