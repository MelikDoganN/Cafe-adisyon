import * as React from 'react'
import { formatDateTime } from '@shared/datetime'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/components/ui/toaster'

type BackupRow = {
  id: string
  filePath: string
  fileSize: number
  createdAt: string
  status: string
  isAutomatic?: boolean
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function fileName(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1] || filePath
}

export { CustomersPage } from './CustomersPage'
export { CashPage } from './CashPage'
export { ReportsPage } from './ReportsPage'
export { DayEndPage } from './DayEndPage'

export function BackupPage() {
  const { toast } = useToast()
  const [items, setItems] = React.useState<BackupRow[]>([])
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    const res = await window.api.backup.list()
    if (res.ok) setItems(res.data as BackupRow[])
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const lastOk = items.find((b) => b.status === 'SUCCESS')

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              const res = await window.api.backup.create({})
              if (!res.ok) toast({ title: 'Hata', description: res.error, variant: 'destructive' })
              else {
                toast({ title: 'Yedek alındı', variant: 'success' })
                void load()
              }
            } finally {
              setBusy(false)
            }
          }}
        >
          Manuel Yedek Al
        </Button>
        <Button
          variant="outline"
          onClick={async () => {
            const res = await window.api.app.openPath('backups')
            if (!res.ok) toast({ title: 'Klasör açılamadı', description: res.error, variant: 'destructive' })
          }}
        >
          Yedek Klasörünü Aç
        </Button>
      </div>

      {lastOk ? (
        <p className="text-sm text-muted-foreground">
          Son başarılı yedek: {formatDateTime(lastOk.createdAt)} ·{' '}
          {lastOk.isAutomatic ? 'Otomatik' : 'Manuel'} · {formatSize(lastOk.fileSize)}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Yedekler</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {items.length === 0 ? (
            <div className="text-sm text-muted-foreground">Henüz yedek yok.</div>
          ) : (
            items.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-3 border-b border-border py-2 text-sm"
                title={b.filePath}
              >
                <div className="min-w-0">
                  <div className="font-medium">{formatDateTime(b.createdAt)}</div>
                  <div className="text-xs text-muted-foreground">
                    {b.isAutomatic ? 'Otomatik' : 'Manuel'} · {fileName(b.filePath)}
                  </div>
                </div>
                <span className="shrink-0 font-mono text-xs">{formatSize(b.fileSize)}</span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
