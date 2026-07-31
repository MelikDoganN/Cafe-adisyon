import * as React from 'react'
import { Link } from 'react-router-dom'
import { formatDateTime } from '@shared/datetime'
import { Moon, Settings, Sun } from 'lucide-react'
import { useAppStore } from '@/stores/app-store'
import { useTheme } from '@/hooks/useTheme'
import { Button } from '@/components/ui/button'

/** İnce üst şerit — sayfa başlığı PageHeader'da; burada tekrar edilmez. */
export function TopBar({ title: _title, path: _path }: { title: string; path: string }) {
  const status = useAppStore((s) => s.status)
  const { isDark, toggle } = useTheme()
  const [now, setNow] = React.useState(() => new Date())

  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-border/80 bg-card/90 px-5 backdrop-blur-sm">
      <div className="min-w-0 text-sm text-muted-foreground">
        {status?.businessName ?? 'Kafe Sanatt'}
      </div>
      <div className="flex items-center gap-2">
        <div className="hidden text-right sm:block">
          <div className="font-mono text-sm font-medium tabular-nums text-navy">
            {formatDateTime(now)}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="text-muted-foreground hover:bg-navy-soft hover:text-navy"
          onClick={toggle}
          aria-label={isDark ? 'Açık temaya geç' : 'Koyu temaya geç'}
          title={isDark ? 'Açık tema' : 'Koyu tema'}
        >
          {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          asChild
          className="text-muted-foreground hover:bg-navy-soft hover:text-navy"
        >
          <Link to="/ayarlar" aria-label="Ayarlar">
            <Settings className="h-5 w-5" />
          </Link>
        </Button>
      </div>
    </header>
  )
}
