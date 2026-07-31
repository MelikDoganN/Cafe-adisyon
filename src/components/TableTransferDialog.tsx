import * as React from 'react'
import { Armchair } from 'lucide-react'
import { formatTry } from '@shared/money'
import {
  buildTransferConfirmCopy,
  partitionTransferTargets,
  transferSuccessToast,
  type TransferTargetTable,
  TABLE_TRANSFER_OCCUPIED_MSG
} from '@shared/table-transfer'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toaster'
import { cn } from '@/lib/utils'

type AreaRow = { id: string; name: string; isActive?: boolean }

type TableListRow = {
  id: string
  name: string
  status: string
  isActive: boolean
  area: { id: string; name: string }
  orders: unknown[]
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  orderId: string
  orderNumber: string
  sourceTableId: string
  sourceTableName: string
  itemCount: number
  total: number
  onTransferred: (next: { tableId: string; tableName: string; order: unknown }) => void
}

export function TableTransferDialog({
  open,
  onOpenChange,
  orderId,
  orderNumber,
  sourceTableId,
  sourceTableName,
  itemCount,
  total,
  onTransferred
}: Props) {
  const { toast } = useToast()
  const [loading, setLoading] = React.useState(true)
  const [submitting, setSubmitting] = React.useState(false)
  const [step, setStep] = React.useState<'pick' | 'confirm'>('pick')
  const [areas, setAreas] = React.useState<AreaRow[]>([])
  const [areaFilter, setAreaFilter] = React.useState('all')
  const [targets, setTargets] = React.useState<TransferTargetTable[]>([])
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const submitLock = React.useRef(false)

  React.useEffect(() => {
    if (!open) return
    setSelectedId(null)
    setAreaFilter('all')
    setStep('pick')
    setLoading(true)
    void (async () => {
      const [tRes, aRes] = await Promise.all([
        window.api.tables.list(),
        window.api.areas.list()
      ])
      if (tRes.ok) {
        const rows = tRes.data as TableListRow[]
        setTargets(
          rows.map((t) => ({
            id: t.id,
            name: t.name,
            isActive: t.isActive,
            status: t.status,
            areaName: t.area?.name,
            hasOpenOrder: (t.orders?.length ?? 0) > 0
          }))
        )
      } else {
        toast({ title: 'Masalar yüklenemedi', description: tRes.error, variant: 'destructive' })
      }
      if (aRes.ok) {
        setAreas((aRes.data as AreaRow[]).filter((a) => a.isActive !== false))
      }
      setLoading(false)
    })()
  }, [open, toast])

  const filtered = React.useMemo(() => {
    const scoped =
      areaFilter === 'all'
        ? targets
        : targets.filter((t) => {
            const match = areas.find((a) => a.id === areaFilter)
            return match ? t.areaName === match.name : true
          })
    return partitionTransferTargets(sourceTableId, scoped)
  }, [targets, areaFilter, areas, sourceTableId])

  const selected = targets.find((t) => t.id === selectedId) ?? null
  const confirmCopy =
    selected &&
    buildTransferConfirmCopy({
      sourceName: sourceTableName,
      targetName: selected.name,
      itemCount,
      totalLabel: formatTry(total)
    })

  const goConfirm = () => {
    if (!selected || submitting) return
    if (selected.hasOpenOrder) {
      toast({ title: 'Taşıma engellendi', description: TABLE_TRANSFER_OCCUPIED_MSG, variant: 'destructive' })
      return
    }
    setStep('confirm')
  }

  const runTransfer = async () => {
    if (!selected || submitLock.current || submitting) return
    submitLock.current = true
    setSubmitting(true)
    try {
      const res = await window.api.orders.transfer({
        orderId,
        targetTableId: selected.id
      })
      if (!res.ok) {
        toast({ title: 'Masa taşınamadı', description: res.error, variant: 'destructive' })
        setStep('pick')
        return
      }
      const data = res.data as {
        transferMeta?: { targetTableId: string; targetName: string }
      }
      const nextId = data.transferMeta?.targetTableId ?? selected.id
      const nextName = data.transferMeta?.targetName ?? selected.name
      onOpenChange(false)
      toast({ title: transferSuccessToast(nextName), variant: 'success' })
      onTransferred({ tableId: nextId, tableName: nextName, order: res.data })
    } finally {
      setSubmitting(false)
      submitLock.current = false
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!submitting ? onOpenChange(v) : undefined)}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{step === 'confirm' ? 'Masa Taşınacak' : 'Masa Taşı'}</DialogTitle>
        </DialogHeader>

        {step === 'pick' ? (
          <>
            <div className="grid gap-3 rounded-xl border bg-secondary/40 px-4 py-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Mevcut masa</span>
                <span className="font-semibold">{sourceTableName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Adisyon</span>
                <span className="font-mono font-medium">{orderNumber}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Ürün sayısı</span>
                <span className="font-medium">{itemCount}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Adisyon toplamı</span>
                <span className="font-semibold tabular-nums">{formatTry(total)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Hedef bölüm</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={areaFilter === 'all' ? 'default' : 'outline'}
                  onClick={() => setAreaFilter('all')}
                >
                  Tümü
                </Button>
                {areas.map((a) => (
                  <Button
                    key={a.id}
                    type="button"
                    size="sm"
                    variant={areaFilter === a.id ? 'default' : 'outline'}
                    onClick={() => setAreaFilter(a.id)}
                  >
                    {a.name}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Uygun boş masalar</Label>
              {loading ? (
                <p className="text-sm text-muted-foreground">Masalar yükleniyor…</p>
              ) : filtered.empty.length === 0 ? (
                <p className="text-sm text-muted-foreground">Bu filtrede boş masa yok.</p>
              ) : (
                <div className="grid max-h-48 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                  {filtered.empty.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => setSelectedId(t.id)}
                      className={cn(
                        'rounded-xl border px-3 py-3 text-left transition-colors',
                        selectedId === t.id
                          ? 'border-primary bg-primary/10'
                          : 'hover:bg-secondary'
                      )}
                    >
                      <div className="flex items-center gap-2 font-semibold">
                        <Armchair className="h-4 w-4 shrink-0 opacity-70" />
                        {t.name}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{t.areaName || '—'}</div>
                      <div className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        Boş
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filtered.occupied.length > 0 ? (
              <div className="space-y-2 opacity-60">
                <Label className="text-muted-foreground">Dolu masalar (seçilemez)</Label>
                <div className="grid max-h-28 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
                  {filtered.occupied.map((t) => (
                    <div
                      key={t.id}
                      title={TABLE_TRANSFER_OCCUPIED_MSG}
                      className="cursor-not-allowed rounded-xl border px-3 py-2 text-left"
                    >
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-muted-foreground">{t.areaName || '—'}</div>
                      <div className="mt-1 text-[11px] leading-snug text-muted-foreground">
                        Bu masada açık adisyon var
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                Vazgeç
              </Button>
              <Button
                type="button"
                disabled={!selected || submitting || loading}
                onClick={goConfirm}
              >
                Masayı Taşı
              </Button>
            </DialogFooter>
          </>
        ) : confirmCopy ? (
          <>
            <div className="space-y-2 rounded-xl border bg-secondary/40 px-4 py-3 text-sm">
              {confirmCopy.lines.map((line) => (
                <div key={line} className="font-medium">
                  {line}
                </div>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{confirmCopy.message}</p>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setStep('pick')}
              >
                Vazgeç
              </Button>
              <Button type="button" disabled={submitting} onClick={() => void runTransfer()}>
                {submitting ? 'Taşınıyor…' : 'Taşımayı Onayla'}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
