import * as React from 'react'
import { useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'

/**
 * Route değişiminde ana içerik animasyonu.
 * Sidebar/topbar dışarıda kalır. Sepet güncellemesi pathname değiştirmez → animasyon yok.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  React.useEffect(() => {
    const el = document.querySelector('.app-main-surface')
    if (el) el.scrollTop = 0
  }, [location.pathname])

  return (
    <div
      key={location.pathname}
      data-page-transition="true"
      className={cn(
        'page-transition-root h-full min-h-0',
        !reduced && 'page-enter'
      )}
    >
      {children}
    </div>
  )
}
