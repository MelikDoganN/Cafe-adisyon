import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { PageTransition } from './PageTransition'
import { cn } from '@/lib/utils'

const titles: Record<string, string> = {
  '/masalar': 'Masalar',
  '/hizli-satis': 'Hızlı Satış',
  '/urunler': 'Ürünler',
  '/kategoriler': 'Kategoriler',
  '/cariler': 'Cari Hesaplar',
  '/kasa': 'Kasa Hareketleri',
  '/gun-sonu': 'Gün Sonu',
  '/raporlar': 'Geçmiş Raporlar',
  '/ayarlar': 'Ayarlar',
  '/yedekleme': 'Yedekleme'
}

const POS_FULL = new Set(['/masalar', '/hizli-satis'])

export function AppLayout() {
  const location = useLocation()
  const title = titles[location.pathname] ?? 'Kafe Sanatt'
  const hideChrome = location.pathname === '/masalar'
  const fullBleed = POS_FULL.has(location.pathname)

  return (
    <div className="flex h-full w-full overflow-hidden bg-app-canvas">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        {!hideChrome ? <TopBar title={title} path={location.pathname} /> : null}
        <main
          className={cn(
            'app-main-surface min-h-0 flex-1',
            fullBleed ? 'overflow-hidden' : 'overflow-auto px-5 py-5 xl:px-7'
          )}
        >
          <PageTransition>
            <Outlet />
          </PageTransition>
        </main>
      </div>
    </div>
  )
}
