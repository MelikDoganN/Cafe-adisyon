import * as React from 'react'
import { formatTry } from '@shared/money'
import { formatTime } from '@shared/datetime'
import { Search, Plus, Armchair, RefreshCw, Coffee, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Drawer } from '@/components/ui/drawer'
import { useToast } from '@/components/ui/toaster'
import { confirmAction } from '@/stores/confirm-store'
import { cn } from '@/lib/utils'
import { OrderScreen } from './OrderScreen'

type AreaRow = { id: string; name: string; isActive: boolean }

type TableRow = {
  id: string
  name: string
  status: 'EMPTY' | 'OCCUPIED' | 'BILL_REQUESTED' | 'RESERVED' | 'INACTIVE'
  isActive: boolean
  area: { id: string; name: string }
  orders: Array<{
    id: string
    openedAt: string
    total: number
    paidAmount?: number
    remainingAmount?: number
    itemCount?: number
    items: unknown[]
  }>
}

type DisplayStatus = 'EMPTY' | 'OCCUPIED'
type StatusFilter = 'all' | DisplayStatus

const NEW_AREA = '__new__'

function elapsed(openedAt: string): string {
  const ms = Date.now() - new Date(openedAt).getTime()
  const mins = Math.floor(ms / 60000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}s ${m}dk` : `${m} dk`
}

function displayStatus(table: TableRow): DisplayStatus {
  // Liste API'si yalnızca anlamlı açık adisyonları döner; 0 TL/0 ürün dolu sayılmaz.
  return table.orders.length > 0 ? 'OCCUPIED' : 'EMPTY'
}

function orderDisplayTotal(order: TableRow['orders'][0]): number {
  if (typeof order.remainingAmount === 'number') return order.remainingAmount
  return Math.max(0, order.total - (order.paidAmount ?? 0))
}

function orderDisplayItemCount(order: TableRow['orders'][0]): number {
  if (typeof order.itemCount === 'number') return order.itemCount
  return order.items?.length ?? 0
}

export function TablesPage() {
  const { toast } = useToast()
  const [tables, setTables] = React.useState<TableRow[]>([])
  const [areas, setAreas] = React.useState<AreaRow[]>([])
  const [areaFilter, setAreaFilter] = React.useState('all')
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>('all')
  const [search, setSearch] = React.useState('')
  const [loading, setLoading] = React.useState(true)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  const [now, setNow] = React.useState(() => new Date())
  const [activeTable, setActiveTable] = React.useState<{ id: string; name: string } | null>(null)

  const [createOpen, setCreateOpen] = React.useState(false)
  const [editOpen, setEditOpen] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [createForm, setCreateForm] = React.useState({
    name: '',
    areaId: '',
    newAreaName: ''
  })
  const [editRows, setEditRows] = React.useState<
    Array<{ id: string; name: string; areaId: string; occupied: boolean }>
  >([])

  const load = React.useCallback(async () => {
    try {
      const [tRes, aRes] = await Promise.all([
        window.api.tables.list(),
        window.api.areas.list()
      ])
      if (!tRes.ok) {
        setLoadError(tRes.error)
        setLoading(false)
        return
      }
      setLoadError(null)
      setTables(tRes.data as TableRow[])
      if (aRes.ok) {
        setAreas((aRes.data as AreaRow[]).filter((a) => a.isActive !== false))
      }
      setLoading(false)
    } catch {
      setLoadError('Masalar yüklenirken bir hata oluştu.')
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    if (activeTable) return
    void load()
    const t = setInterval(() => void load(), 10000)
    return () => clearInterval(t)
  }, [load, activeTable])

  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  if (activeTable) {
    return (
      <OrderScreen
        tableId={activeTable.id}
        tableName={activeTable.name}
        onBack={() => {
          setActiveTable(null)
          void load()
        }}
        onTableMoved={(next) => {
          setActiveTable(next)
        }}
      />
    )
  }

  const activeTables = tables.filter((t) => t.isActive && t.status !== 'INACTIVE')
  const filtered = activeTables.filter((t) => {
    if (areaFilter !== 'all' && t.area.id !== areaFilter) return false
    const status = displayStatus(t)
    if (statusFilter !== 'all' && status !== statusFilter) return false
    if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const stats = {
    total: activeTables.length,
    empty: activeTables.filter((t) => displayStatus(t) === 'EMPTY').length,
    occupied: activeTables.filter((t) => displayStatus(t) === 'OCCUPIED').length,
    openTotal: activeTables.reduce(
      (sum, t) => sum + (t.orders[0] ? orderDisplayTotal(t.orders[0]) : 0),
      0
    )
  }

  const openCreate = () => {
    setCreateForm({
      name: '',
      areaId: areaFilter !== 'all' ? areaFilter : areas[0]?.id || NEW_AREA,
      newAreaName: ''
    })
    setCreateOpen(true)
  }

  const openEdit = () => {
    setEditRows(
      activeTables.map((t) => ({
        id: t.id,
        name: t.name,
        areaId: t.area.id,
        occupied: displayStatus(t) === 'OCCUPIED'
      }))
    )
    setEditOpen(true)
  }

  const submitCreate = async () => {
    const name = createForm.name.trim()
    if (!name) {
      toast({ title: 'Masa adı gerekli', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      let areaId = createForm.areaId
      if (areaId === NEW_AREA) {
        const areaName = createForm.newAreaName.trim()
        if (!areaName) {
          toast({ title: 'Bölüm adı gerekli', variant: 'destructive' })
          return
        }
        const areaRes = await window.api.areas.create({ name: areaName })
        if (!areaRes.ok) {
          toast({ title: 'Bölüm eklenemedi', description: areaRes.error, variant: 'destructive' })
          return
        }
        areaId = (areaRes.data as { id: string }).id
      }
      if (!areaId) {
        toast({ title: 'Bölüm seçin', variant: 'destructive' })
        return
      }
      const res = await window.api.tables.create({ areaId, name, capacity: 4 })
      if (!res.ok) {
        toast({ title: 'Masa eklenemedi', description: res.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Masa başarıyla eklendi', variant: 'success' })
      setCreateOpen(false)
      setAreaFilter(areaId)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const saveEditRow = async (row: { id: string; name: string; areaId: string }) => {
    const name = row.name.trim()
    if (!name) {
      toast({ title: 'Masa adı gerekli', variant: 'destructive' })
      return
    }
    const res = await window.api.tables.update({ id: row.id, name, areaId: row.areaId })
    if (!res.ok) {
      toast({ title: 'Güncellenemedi', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Masa güncellendi', variant: 'success' })
    await load()
    setEditRows((rows) =>
      rows.map((r) => (r.id === row.id ? { ...r, name, areaId: row.areaId } : r))
    )
  }

  const deleteTable = async (row: { id: string; name: string; occupied: boolean }) => {
    if (row.occupied) {
      toast({ title: 'Dolu masa silinemez', variant: 'destructive' })
      return
    }
    const confirmed = await confirmAction({
      title: 'Masayı sil',
      description: 'Kullanılmamış masa kalıcı silinir. Geçmişi olan masa pasifleştirilir.',
      entityLabel: row.name,
      requireReason: true,
      reasonPlaceholder: 'Silme sebebini yazın',
      confirmLabel: 'Sil / Pasifleştir',
      variant: 'destructive'
    })
    if (!confirmed.confirmed) return
    const res = await window.api.tables.delete({ id: row.id, reason: confirmed.reason })
    if (!res.ok) {
      toast({ title: 'İşlem başarısız', description: res.error, variant: 'destructive' })
      return
    }
    const mode = (res.data as { mode: string }).mode
    toast({
      title: mode === 'deleted' ? 'Masa silindi' : 'Masa pasifleştirildi',
      variant: 'success'
    })
    setEditRows((rows) => rows.filter((r) => r.id !== row.id))
    await load()
  }

  const hasAnyTables = activeTables.length > 0
  const filterEmpty = hasAnyTables && filtered.length === 0

  return (
    <div className="flex h-full flex-col overflow-hidden animate-page-fade">
      <div className="shrink-0 space-y-3 border-b border-border/60 bg-card/50 px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-navy">Masalar</h1>
            <p className="text-sm text-muted-foreground">Masa seçerek sipariş oluşturun</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-xl bg-secondary px-3 py-1.5 text-right">
              <div className="font-mono text-sm font-semibold tabular-nums">
                {now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
            <Button variant="outline" className="pressable" onClick={openEdit}>
              <Pencil className="h-4 w-4" /> Masaları Düzenle
            </Button>
            <Button className="pressable" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Yeni Masa
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex gap-2">
            {[
              { label: 'Toplam', value: stats.total },
              { label: 'Boş', value: stats.empty, tone: 'text-table-empty' },
              { label: 'Dolu', value: stats.occupied, tone: 'text-table-occupied' }
            ].map((s) => (
              <div
                key={s.label}
                className="min-w-[88px] rounded-xl border border-border bg-card px-3 py-1.5 shadow-soft"
              >
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{s.label}</div>
                <div className={cn('text-base font-bold tabular-nums', s.tone)}>{s.value}</div>
              </div>
            ))}
          </div>
          {stats.openTotal > 0 ? (
            <p className="pb-1 text-sm text-muted-foreground">
              Açık hesap:{' '}
              <span className="font-mono font-semibold text-foreground">{formatTry(stats.openTotal)}</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAreaFilter('all')}
            className={cn(
              'rounded-full px-3 py-1 text-sm font-medium transition pressable',
              areaFilter === 'all'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-foreground hover:bg-secondary/80'
            )}
          >
            Tümü
          </button>
          {areas.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAreaFilter(a.id)}
              className={cn(
                'rounded-full px-3 py-1 text-sm font-medium transition pressable',
                areaFilter === a.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-secondary text-foreground hover:bg-secondary/80'
              )}
            >
              {a.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full max-w-[240px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-9 pl-9"
              placeholder="Masa ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {(
            [
              ['all', 'Tümü'],
              ['EMPTY', 'Boş'],
              ['OCCUPIED', 'Dolu']
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={statusFilter === key ? 'default' : 'outline'}
              className="h-9 pressable"
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4">
        {loading ? (
          <div className="py-16 text-center text-muted-foreground">Masalar yükleniyor...</div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16">
            <p className="text-destructive">{loadError}</p>
            <Button onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Tekrar Dene
            </Button>
          </div>
        ) : !hasAnyTables ? (
          <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-success-soft text-table-empty">
              <Armchair className="h-8 w-8" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-navy">Henüz masa eklenmemiş</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Sipariş almaya başlamak için ilk masanızı oluşturun.
              </p>
            </div>
            <Button className="pressable" onClick={openCreate}>
              İlk Masayı Ekle
            </Button>
          </div>
        ) : filterEmpty ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center animate-fade-soft">
            <p className="text-muted-foreground">Aramanıza uygun masa bulunamadı.</p>
            <Button
              variant="outline"
              onClick={() => {
                setSearch('')
                setStatusFilter('all')
                setAreaFilter('all')
              }}
            >
              Filtreleri Temizle
            </Button>
          </div>
        ) : (
          <div
            key={`${statusFilter}-${areaFilter}-${search}-${filtered.length}`}
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 animate-fade-soft"
          >
            {filtered.map((table, index) => {
              const order = table.orders[0]
              const occupied = displayStatus(table) === 'OCCUPIED'
              return (
                <button
                  key={table.id}
                  type="button"
                  onClick={() => setActiveTable({ id: table.id, name: table.name })}
                  style={
                    index < 18 ? { animationDelay: `${Math.min(index * 24, 280)}ms` } : undefined
                  }
                  className={cn(
                    'group relative flex min-h-[152px] flex-col overflow-hidden rounded-[14px] border border-border bg-card p-3 text-left shadow-soft',
                    'card-lift pressable',
                    index < 18 && 'animate-card-in'
                  )}
                >
                  <span
                    className={cn(
                      'absolute bottom-0 left-0 top-0 w-1',
                      occupied ? 'bg-table-occupied' : 'bg-table-empty'
                    )}
                  />
                  <div className="mb-2 flex items-start justify-between gap-2 pl-1.5">
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-base font-bold leading-snug text-navy">
                        {table.name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{table.area.name}</div>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        occupied
                          ? 'bg-accent-soft text-table-occupied'
                          : 'bg-success-soft text-table-empty'
                      )}
                    >
                      {occupied ? 'Dolu' : 'Boş'}
                    </span>
                  </div>

                  <div className="min-h-[52px] flex-1 pl-1.5">
                    {occupied && order ? (
                      <>
                        <div className="font-mono text-lg font-bold tabular-nums text-navy">
                          {formatTry(orderDisplayTotal(order))}
                        </div>
                        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                          <span>{formatTime(order.openedAt)}</span>
                          <span>{elapsed(order.openedAt)}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {orderDisplayItemCount(order)} ürün
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full items-center text-table-empty/70">
                        <Coffee className="h-5 w-5" />
                      </div>
                    )}
                  </div>

                  <div
                    className={cn(
                      'mt-2 flex h-9 w-full items-center justify-center rounded-xl text-sm font-semibold text-white transition-colors duration-btn',
                      occupied
                        ? 'bg-primary group-hover:bg-primary-hover'
                        : 'bg-success group-hover:bg-success-hover'
                    )}
                  >
                    {occupied ? 'Adisyona Git' : 'Sipariş Aç'}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni Masa Ekle</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Masa adı *</Label>
              <Input
                autoFocus
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                placeholder="Örn. Salon 11"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submitCreate()
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Bölüm *</Label>
              <select
                className="h-11 w-full rounded-xl border bg-card px-3"
                value={createForm.areaId}
                onChange={(e) => setCreateForm({ ...createForm, areaId: e.target.value })}
              >
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
                <option value={NEW_AREA}>Yeni bölüm ekle</option>
              </select>
            </div>
            {createForm.areaId === NEW_AREA ? (
              <div className="space-y-1.5">
                <Label>Bölüm adı *</Label>
                <Input
                  value={createForm.newAreaName}
                  onChange={(e) => setCreateForm({ ...createForm, newAreaName: e.target.value })}
                  placeholder="Örn. Teras"
                />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>
              Vazgeç
            </Button>
            <Button className="pressable" onClick={() => void submitCreate()} disabled={saving}>
              {saving ? 'Ekleniyor...' : 'Masayı Ekle'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Drawer
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Masaları Düzenle"
        description="Ad, bölüm değiştirin veya masayı silin / pasifleştirin."
        size="lg"
      >
        <div className="space-y-3">
          {editRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Düzenlenecek masa yok.</p>
          ) : (
            editRows.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-[1fr_1fr_auto_auto]"
              >
                <Input
                  value={row.name}
                  onChange={(e) =>
                    setEditRows((rows) =>
                      rows.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                    )
                  }
                />
                <select
                  className="h-11 w-full rounded-xl border bg-card px-3"
                  value={row.areaId}
                  onChange={(e) =>
                    setEditRows((rows) =>
                      rows.map((r) => (r.id === row.id ? { ...r, areaId: e.target.value } : r))
                    )
                  }
                >
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  className="pressable"
                  onClick={() => void saveEditRow(row)}
                >
                  Kaydet
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="pressable"
                  disabled={row.occupied}
                  title={row.occupied ? 'Dolu masa silinemez' : 'Sil / pasifleştir'}
                  onClick={() => void deleteTable(row)}
                >
                  Sil
                </Button>
              </div>
            ))
          )}
        </div>
      </Drawer>
    </div>
  )
}
