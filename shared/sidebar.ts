export const SIDEBAR_COLLAPSED_PX = 72
export const SIDEBAR_EXPANDED_PX = 240
export const SIDEBAR_CLOSE_DELAY_MS = 200

export function sidebarWidth(expanded: boolean): number {
  return expanded ? SIDEBAR_EXPANDED_PX : SIDEBAR_COLLAPSED_PX
}

export function shouldCloseOnLeave(hasFocusInside: boolean): boolean {
  return !hasFocusInside
}
