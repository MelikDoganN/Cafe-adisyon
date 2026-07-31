export type ThemeMode = 'light' | 'dark' | 'system'

export const THEME_STORAGE_KEY = 'kafe-theme'

export function getStoredTheme(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    /* ignore */
  }
  return 'system'
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

export function applyTheme(mode: ThemeMode): 'light' | 'dark' {
  const resolved = resolveTheme(mode)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.dataset.theme = resolved
  root.style.colorScheme = resolved
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(
    new CustomEvent('kafe-theme-change', { detail: { mode, resolved } })
  )
  return resolved
}

export function isDarkResolved(): boolean {
  return document.documentElement.classList.contains('dark')
}

/** Tema değişince yeniden render için abone ol */
export function subscribeTheme(cb: () => void): () => void {
  const onCustom = () => cb()
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY) cb()
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onMq = () => {
    if (getStoredTheme() === 'system') {
      applyTheme('system')
      cb()
    }
  }
  window.addEventListener('kafe-theme-change', onCustom)
  window.addEventListener('storage', onStorage)
  mq.addEventListener?.('change', onMq)
  return () => {
    window.removeEventListener('kafe-theme-change', onCustom)
    window.removeEventListener('storage', onStorage)
    mq.removeEventListener?.('change', onMq)
  }
}
