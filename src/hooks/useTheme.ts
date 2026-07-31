import * as React from 'react'
import {
  applyTheme,
  getStoredTheme,
  resolveTheme,
  subscribeTheme,
  type ThemeMode
} from '@/lib/theme'

export function useTheme() {
  const [mode, setModeState] = React.useState<ThemeMode>(() => getStoredTheme())
  const [resolved, setResolved] = React.useState<'light' | 'dark'>(() =>
    resolveTheme(getStoredTheme())
  )

  React.useEffect(() => {
    setResolved(applyTheme(mode))
    return subscribeTheme(() => {
      const next = getStoredTheme()
      setModeState(next)
      setResolved(resolveTheme(next))
    })
  }, [mode])

  const setMode = React.useCallback((next: ThemeMode) => {
    setModeState(next)
    setResolved(applyTheme(next))
  }, [])

  const toggle = React.useCallback(() => {
    const next = resolved === 'dark' ? 'light' : 'dark'
    setMode(next)
  }, [resolved, setMode])

  return { mode, resolved, setMode, toggle, isDark: resolved === 'dark' }
}
