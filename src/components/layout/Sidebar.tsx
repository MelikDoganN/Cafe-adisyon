import * as React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  Armchair,
  Zap,
  Package,
  Users,
  Wallet,
  CalendarCheck,
  History,
  Settings,
  HardDrive,
  Coffee
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/stores/app-store'
import { SIDEBAR_COLLAPSED_PX, SIDEBAR_EXPANDED_PX, SIDEBAR_CLOSE_DELAY_MS } from '@shared/sidebar'

const mainGroups: Array<{
  title: string
  items: Array<{ to: string; label: string; icon: typeof Armchair }>
}> = [
  {
    title: 'Ana İşlemler',
    items: [
      { to: '/masalar', label: 'Masalar', icon: Armchair },
      { to: '/hizli-satis', label: 'Hızlı Satış', icon: Zap }
    ]
  },
  {
    title: 'Yönetim',
    items: [
      { to: '/urunler', label: 'Ürünler', icon: Package },
      { to: '/cariler', label: 'Cari Hesaplar', icon: Users }
    ]
  },
  {
    title: 'Finans',
    items: [
      { to: '/kasa', label: 'Kasa Hareketleri', icon: Wallet },
      { to: '/gun-sonu', label: 'Gün Sonu', icon: CalendarCheck },
      { to: '/raporlar', label: 'Geçmiş Raporlar', icon: History }
    ]
  }
]

const systemItems = [
  { to: '/ayarlar', label: 'Ayarlar', icon: Settings },
  { to: '/yedekleme', label: 'Yedekleme', icon: HardDrive }
]

export function Sidebar() {
  const status = useAppStore((s) => s.status)
  const location = useLocation()
  const [expanded, setExpanded] = React.useState(false)
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearCloseTimer = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  const open = () => {
    clearCloseTimer()
    setExpanded(true)
  }

  const scheduleClose = () => {
    clearCloseTimer()
    closeTimer.current = setTimeout(() => {
      setExpanded(false)
    }, SIDEBAR_CLOSE_DELAY_MS)
  }

  React.useEffect(() => () => clearCloseTimer(), [])

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      'group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-btn cafe-ease',
      isActive
        ? 'bg-sidebar-active text-white shadow-sm'
        : 'text-sidebar-text hover:bg-white/[0.08] hover:text-white'
    )

  const renderItem = (item: { to: string; label: string; icon: typeof Armchair }) => {
    const active = location.pathname === item.to
    return (
      <NavLink
        key={item.to}
        to={item.to}
        className={linkClass}
        title={!expanded ? item.label : undefined}
        onFocus={open}
      >
        <item.icon
          className={cn(
            'h-5 w-5 shrink-0 transition-transform duration-btn cafe-ease',
            'group-hover:scale-105',
            active ? 'text-white' : 'text-sidebar-icon group-hover:text-white'
          )}
        />
        <span className="sidebar-label">{item.label}</span>
      </NavLink>
    )
  }

  return (
    <aside
      className="sidebar-rail relative z-20 flex shrink-0 flex-col border-r border-white/10 bg-sidebar"
      data-expanded={expanded ? 'true' : 'false'}
      style={{ width: expanded ? SIDEBAR_EXPANDED_PX : SIDEBAR_COLLAPSED_PX }}
      onMouseEnter={open}
      onMouseLeave={scheduleClose}
      onFocusCapture={open}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) scheduleClose()
      }}
    >
      <NavLink
        to="/masalar"
        className="flex h-[68px] items-center gap-3 border-b border-white/10 px-3.5"
        title={!expanded ? status?.businessName ?? 'Sanat Kafe' : undefined}
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-white shadow-coral">
          <Coffee className="h-5 w-5" />
        </div>
        <div className="sidebar-label min-w-0">
          <div className="truncate text-sm font-bold tracking-tight text-white">
            {status?.businessName ?? 'Sanat Kafe'}
          </div>
          <div className="truncate text-[11px] text-sidebar-muted">Adisyon & Kasa</div>
        </div>
      </NavLink>

      <nav className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-2 py-3">
        {mainGroups.map((group) => (
          <div key={group.title}>
            <div className="sidebar-group-title mb-1 px-3 text-[9px] font-medium uppercase tracking-[0.14em] text-sidebar-muted">
              {group.title}
            </div>
            <div className="space-y-0.5">{group.items.map(renderItem)}</div>
          </div>
        ))}
      </nav>

      <div className="space-y-0.5 border-t border-white/10 px-2 py-3">
        <div className="sidebar-group-title mb-1 px-3 text-[9px] font-medium uppercase tracking-[0.14em] text-sidebar-muted">
          Sistem
        </div>
        {systemItems.map(renderItem)}
      </div>
    </aside>
  )
}
