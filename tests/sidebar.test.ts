import { describe, expect, it } from 'vitest'
import {
  SIDEBAR_CLOSE_DELAY_MS,
  SIDEBAR_COLLAPSED_PX,
  SIDEBAR_EXPANDED_PX,
  shouldCloseOnLeave,
  sidebarWidth
} from '../shared/sidebar'

describe('sidebar rail', () => {
  it('defaults to collapsed width', () => {
    expect(SIDEBAR_COLLAPSED_PX).toBe(72)
    expect(sidebarWidth(false)).toBe(72)
  })

  it('expands on hover width', () => {
    expect(SIDEBAR_EXPANDED_PX).toBe(240)
    expect(sidebarWidth(true)).toBe(240)
  })

  it('uses close delay to avoid flicker', () => {
    expect(SIDEBAR_CLOSE_DELAY_MS).toBeGreaterThanOrEqual(150)
    expect(SIDEBAR_CLOSE_DELAY_MS).toBeLessThanOrEqual(250)
  })

  it('keeps open while focus remains inside', () => {
    expect(shouldCloseOnLeave(true)).toBe(false)
    expect(shouldCloseOnLeave(false)).toBe(true)
  })
})
