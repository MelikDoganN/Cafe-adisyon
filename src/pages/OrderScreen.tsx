import * as React from 'react'
import {
  ArrowLeft,
  Minus,
  Plus,
  Search,
  Trash2,
  CreditCard,
  Split,
  Users,
  ListChecks,
  MoreHorizontal,
  Printer,
  Percent,
  ArrowRightLeft
} from 'lucide-react'
import { formatTry } from '@shared/money'
import { formatDateTime, formatTime } from '@shared/datetime'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toaster'
import { PaymentDialog } from '@/components/PaymentDialog'
import { afterPaymentPrint } from '@/lib/after-payment-print'
import { useTheme } from '@/hooks/useTheme'
import { SplitPayDialog } from '@/components/SplitPayDialog'
import { ProductImage } from '@/components/ProductImage'
import { confirmAction } from '@/stores/confirm-store'
import { TableTransferDialog } from '@/components/TableTransferDialog'
import { cn } from '@/lib/utils'

type Product = {
  id: string
  name: string
  salePrice: number
  isActive: boolean
  isAvailable: boolean
  categoryId: string
  isFavorite?: boolean
  category: { id: string; name: string; color: string }
  images: Array<{ filePath: string; imageUrl?: string }>
}

type OrderItem = {
  id: string
  productName: string
  unitPrice: number
  quantity: number
  paidQuantity: number
  note: string | null
  lineTotal: number
  isCancelled: boolean
  isComplimentary: boolean
  addedAt: string
  addedBy: { displayName: string }
  imageUrl?: string | null
  categoryName?: string | null
  categoryColor?: string | null
}

type Order = {
  id: string
  orderNumber: string
  tableId?: string | null
  subtotal: number
  discountAmount: number
  total: number
  paidAmount: number
  note: string | null
  openedAt: string
  parentOrderId?: string | null
  items: OrderItem[]
  openedBy: { displayName: string }
  table: { id: string; name: string; area: { name: string } }
  childOrders?: Array<{
    id: string
    orderNumber: string
    total: number
    paidAmount: number
    items: OrderItem[]
  }>
}

type Props = {
  tableId: string
  tableName: string
  onBack: () => void
  /** Masa taşıma sonrası üst ekranın tableId/name güncellemesi */
  onTableMoved?: (next: { id: string; name: string }) => void
}

function categoryTone(
  name: string,
  color?: string,
  dark = false
): { bg: string; text: string; border: string; dot: string } {
  const text = dark ? '#E8EEF4' : '#17324D'
  if (color) {
    return {
      bg: dark ? 'rgba(140,168,200,0.12)' : '#E8F0F7',
      text,
      border: dark ? 'rgba(140,168,200,0.28)' : '#DCE5EC',
      dot: color
    }
  }
  const n = name.toLowerCase()
  if (n.includes('sıcak') || n.includes('sicak') || n.includes('kahve') || n.includes('çay')) {
    return {
      bg: dark ? 'rgba(255,101,71,0.14)' : '#FFF0EC',
      text,
      border: dark ? 'rgba(255,101,71,0.35)' : '#FFD2C8',
      dot: '#FF6B4A'
    }
  }
  if (n.includes('soğuk') || n.includes('soguk') || n.includes('içecek') || n.includes('icecek')) {
    return {
      bg: dark ? 'rgba(39,168,138,0.14)' : '#E4F6F1',
      text,
      border: dark ? 'rgba(39,168,138,0.35)' : '#BCE8DC',
      dot: '#20A486'
    }
  }
  if (n.includes('yemek') || n.includes('ana') || n.includes('kahvalt')) {
    return {
      bg: dark ? 'rgba(241,184,59,0.14)' : '#FFF6DB',
      text,
      border: dark ? 'rgba(241,184,59,0.35)' : '#F4B740',
      dot: '#F4B740'
    }
  }
  if (n.includes('tatlı') || n.includes('tatli') || n.includes('dessert')) {
    return {
      bg: dark ? 'rgba(120,103,232,0.16)' : '#F5F0FF',
      text,
      border: dark ? 'rgba(120,103,232,0.35)' : '#D8C9F8',
      dot: '#8B5CF6'
    }
  }
  return {
    bg: dark ? 'rgba(140,168,200,0.12)' : '#E8F0F7',
    text,
    border: dark ? 'rgba(140,168,200,0.28)' : '#DCE5EC',
    dot: dark ? '#C5D4E6' : '#17324D'
  }
}

function elapsed(openedAt: string): string {
  const ms = Date.now() - new Date(openedAt).getTime()
  const mins = Math.floor(ms / 60000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}s ${m}dk` : `${m} dk`
}

export function OrderScreen({ tableId, tableName, onBack, onTableMoved }: Props) {
  const { toast } = useToast()
  const { isDark } = useTheme()
  const [order, setOrder] = React.useState<Order | null>(null)
  const [products, setProducts] = React.useState<Product[]>([])
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string; color?: string }>>([])
  const [categoryId, setCategoryId] = React.useState<string>('all')
  const [search, setSearch] = React.useState('')
  const [showPay, setShowPay] = React.useState(false)
  const [splitMode, setSplitMode] = React.useState<'split' | 'paySelected' | 'equalSplit' | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [moreOpen, setMoreOpen] = React.useState(false)
  const [transferOpen, setTransferOpen] = React.useState(false)
  const [headerTableName, setHeaderTableName] = React.useState(tableName)

  React.useEffect(() => {
    setHeaderTableName(tableName)
  }, [tableName])
  const [prompt, setPrompt] = React.useState<
    | null
    | { type: 'cancel'; item: OrderItem; value: string }
    | { type: 'note'; item: OrderItem; value: string }
    | { type: 'discount'; value: string }
  >(null)
  const [flashId, setFlashId] = React.useState<string | null>(null)

  const loadCatalog = React.useCallback(async () => {
    const [p, c] = await Promise.all([
      window.api.products.list({ pageSize: 100, page: 1, isActive: true }),
      window.api.categories.list()
    ])
    if (p.ok) {
      const data = p.data as { items: Product[]; total: number }
      let all = data.items.filter((x) => x.isActive)
      if (data.total > all.length) {
        const more = await window.api.products.list({ pageSize: 100, page: 2, isActive: true })
        if (more.ok) all = [...all, ...(more.data as { items: Product[] }).items.filter((x) => x.isActive)]
      }
      setProducts(all)
    }
    if (c.ok) {
      setCategories(
        (c.data as Array<{ id: string; name: string; color?: string; isActive: boolean }>).filter(
          (x) => x.isActive
        )
      )
    }
  }, [])

  const loadOrder = React.useCallback(
    async (preferId?: string) => {
      if (preferId) {
        const res = await window.api.orders.get({ id: preferId })
        if (res.ok) {
          setOrder(res.data as Order)
          return
        }
      }
      const existing = await window.api.orders.getOpenByTable({ tableId })
      if (existing.ok && existing.data) {
        setOrder(existing.data as Order)
        return
      }
      const opened = await window.api.orders.open({ tableId })
      if (!opened.ok) {
        toast({ title: 'Masa açılamadı', description: opened.error, variant: 'destructive' })
        onBack()
        return
      }
      setOrder(opened.data as Order)
    },
    [tableId, toast, onBack]
  )

  React.useEffect(() => {
    void loadCatalog()
    void loadOrder()
  }, [loadCatalog, loadOrder])

  const refresh = async (res: { ok: true; data: unknown } | { ok: false; error: string }) => {
    if (!res.ok) {
      toast({ title: 'İşlem başarısız', description: res.error, variant: 'destructive' })
      return
    }
    const data = res.data as Order | { parent?: Order; child?: Order }
    if (data && typeof data === 'object' && 'parent' in data && data.parent) {
      setOrder(data.parent)
      return
    }
    setOrder(data as Order)
  }

  const addProduct = async (product: Product) => {
    if (!order || busy) return
    if (!product.isAvailable) {
      toast({ title: 'Ürün stokta yok', variant: 'destructive' })
      return
    }
    setBusy(true)
    setFlashId(product.id)
    setTimeout(() => setFlashId(null), 300)
    const res = await window.api.orders.addItem({ orderId: order.id, productId: product.id })
    setBusy(false)
    await refresh(res)
  }

  const changeQty = async (item: OrderItem, delta: number) => {
    if (!order || item.isCancelled) return
    if (item.paidQuantity > 0) {
      toast({ title: 'Kısmen ödenmiş kalemde miktar değiştirilemez', variant: 'destructive' })
      return
    }
    const quantity = item.quantity + delta
    if (quantity < 1) return
    const res = await window.api.orders.updateItem({ orderItemId: item.id, quantity })
    await refresh(res)
  }

  const submitPrompt = async () => {
    if (!prompt || !order) return
    if (prompt.type === 'cancel') {
      if (!prompt.value.trim()) return
      const res = await window.api.orders.cancelItem({
        orderItemId: prompt.item.id,
        reason: prompt.value.trim()
      })
      setPrompt(null)
      await refresh(res)
      return
    }
    if (prompt.type === 'note') {
      const res = await window.api.orders.updateItem({
        orderItemId: prompt.item.id,
        note: prompt.value
      })
      setPrompt(null)
      await refresh(res)
      return
    }
    const discountPercent = Number(prompt.value)
    if (Number.isNaN(discountPercent)) return
    const res = await window.api.orders.applyDiscount({ orderId: order.id, discountPercent })
    setPrompt(null)
    await refresh(res)
  }

  const filtered = products.filter((p) => {
    if (categoryId === 'favorites') return p.isFavorite
    if (categoryId !== 'all' && p.categoryId !== categoryId) return false
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const activeItems = order?.items.filter((i) => !i.isCancelled) ?? []
  const remaining = order ? Math.max(0, order.total - order.paidAmount) : 0

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <div className="text-lg font-bold">
              {headerTableName}
              {order ? (
                <span className="ml-2 font-mono text-sm font-medium text-muted-foreground">
                  {order.orderNumber}
                </span>
              ) : null}
            </div>
            {order ? (
              <div className="text-xs text-muted-foreground">
                {formatDateTime(order.openedAt)} · {elapsed(order.openedAt)}
                {order.table?.area ? ` · ${order.table.area.name}` : ''}
              </div>
            ) : null}
          </div>
        </div>
        <div className="relative flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={!order}
            onClick={() => setPrompt({ type: 'discount', value: '10' })}
          >
            <Percent className="h-4 w-4" /> İndirim
          </Button>
          <Button variant="outline" onClick={() => setMoreOpen((v) => !v)}>
            <MoreHorizontal className="h-4 w-4" /> Diğer
          </Button>
          {moreOpen ? (
            <div className="absolute right-28 top-12 z-30 min-w-[200px] rounded-xl border bg-card p-1 shadow-lift">
              {activeItems.length === 0 &&
              order &&
              (order.paidAmount ?? 0) <= 0 &&
              (order.total ?? 0) <= 0 ? (
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-destructive hover:bg-secondary"
                  onClick={() => {
                    setMoreOpen(false)
                    void (async () => {
                      const conf = await confirmAction({
                        title: 'Boş Masayı Kapat',
                        description:
                          'Bu masada kayıtlı ürün bulunmuyor. Masayı boş duruma getirmek istiyor musunuz?',
                        entityLabel: tableName,
                        confirmLabel: 'Masayı Kapat'
                      })
                      if (!conf.confirmed) return
                      const res = await window.api.orders.cancel({
                        orderId: order.id,
                        reason: 'Ürün eklenmeden kapatıldı'
                      })
                      if (!res.ok) {
                        toast({
                          title: 'Masa kapatılamadı',
                          description: res.error,
                          variant: 'destructive'
                        })
                        return
                      }
                      toast({ title: 'Masa boşaltıldı', variant: 'success' })
                      onBack()
                    })()
                  }}
                >
                  Boş Masayı Kapat
                </button>
              ) : null}
              {order && (order.tableId || order.table?.id) ? (
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-secondary"
                  onClick={() => {
                    setMoreOpen(false)
                    setTransferOpen(true)
                  }}
                >
                  <ArrowRightLeft className="h-4 w-4" /> Masa Taşı
                </button>
              ) : null}
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-secondary"
                onClick={() => {
                  setMoreOpen(false)
                  setSplitMode('split')
                }}
              >
                <Split className="h-4 w-4" /> Adisyonu Böl
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-secondary"
                onClick={() => {
                  setMoreOpen(false)
                  setSplitMode('paySelected')
                }}
              >
                <ListChecks className="h-4 w-4" /> Seçili ürünleri öde
              </button>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-secondary"
                onClick={() => {
                  setMoreOpen(false)
                  setSplitMode('equalSplit')
                }}
              >
                <Users className="h-4 w-4" /> Eşit böl
              </button>
            </div>
          ) : null}
          <Button
            size="lg"
            variant="accent"
            disabled={!order || remaining <= 0}
            onClick={() => setShowPay(true)}
          >
            <CreditCard className="h-5 w-5" />
            Ödeme Al
          </Button>
        </div>
      </div>

      {order?.childOrders && order.childOrders.length > 0 ? (
        <div className="flex flex-wrap gap-2 border-b px-4 py-2">
          <Button size="sm" variant="default" onClick={() => void loadOrder(order.id)}>
            Ana ({order.orderNumber})
          </Button>
          {order.childOrders.map((c) => (
            <Button key={c.id} size="sm" variant="outline" onClick={() => void loadOrder(c.id)}>
              Alt {c.orderNumber} · {formatTry(c.total - c.paidAmount)}
            </Button>
          ))}
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[160px_minmax(0,1fr)_340px]">
        <aside className="hidden min-h-0 overflow-y-auto border-r border-border bg-secondary/50 p-2 lg:block">
          <button
            type="button"
            onClick={() => setCategoryId('all')}
            className={cn(
              'mb-1 w-full rounded-xl border px-3 py-3 text-left text-sm font-semibold transition-colors duration-btn',
              categoryId === 'all'
                ? 'border-navy bg-navy text-white'
                : 'border-transparent text-navy hover:bg-navy-soft'
            )}
          >
            Tüm Ürünler
          </button>
          <button
            type="button"
            onClick={() => setCategoryId('favorites')}
            className={cn(
              'mb-1 w-full rounded-xl border px-3 py-3 text-left text-sm font-semibold transition-colors duration-btn',
              categoryId === 'favorites'
                ? 'border-navy bg-navy text-white'
                : 'border-transparent text-navy hover:bg-navy-soft'
            )}
          >
            Favoriler
          </button>
          {categories.map((c) => {
            const tone = categoryTone(c.name, c.color, isDark)
            const active = categoryId === c.id
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategoryId(c.id)}
                className={cn(
                  'mb-1 flex w-full items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-medium transition-colors duration-btn',
                  active
                    ? 'border-navy bg-navy text-white shadow-sm'
                    : 'border-transparent text-navy hover:bg-navy-soft'
                )}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: tone.dot }} />
                <span className="truncate">{c.name}</span>
              </button>
            )
          })}
        </aside>

        <section className="flex min-h-0 flex-col gap-3 p-3">
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Ürün ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="grid grid-cols-2 items-stretch gap-2 md:grid-cols-3 xl:grid-cols-4">
              {filtered.map((p) => {
                const tone = categoryTone(p.category.name, p.category.color, isDark)
                return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!p.isAvailable || busy}
                  onClick={() => void addProduct(p)}
                  className={cn(
                    'flex h-full min-h-[200px] flex-col rounded-2xl border border-border bg-card p-3 text-left shadow-soft transition-all duration-btn cafe-ease',
                    'hover:-translate-y-[2px] hover:border-info hover:shadow-lift active:scale-[0.98]',
                    flashId === p.id && 'ring-2 ring-primary',
                    !p.isAvailable && 'opacity-50'
                  )}
                >
                  <ProductImage
                    variant="card"
                    imageUrl={p.images?.[0]?.imageUrl}
                    categoryName={p.category.name}
                    categoryColor={tone.dot}
                    alt={p.name}
                  />
                  <div className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-tight text-navy">
                    {p.name}
                  </div>
                  <div className="mt-auto pt-1 font-mono text-sm font-bold text-primary">
                    {formatTry(p.salePrice)}
                  </div>
                </button>
              )})}
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 flex-col border-l border-border bg-card">
          <div className="border-b border-border px-4 py-3 font-semibold text-navy">Adisyon</div>
          <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
            {activeItems.length === 0 ? (
              <div className="space-y-3 py-8 text-center">
                <p className="text-sm text-muted-foreground">Ürün eklemek için sola dokunun</p>
                {order && (order.paidAmount ?? 0) <= 0 && (order.total ?? 0) <= 0 ? (
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const conf = await confirmAction({
                        title: 'Boş Masayı Kapat',
                        description:
                          'Bu masada kayıtlı ürün bulunmuyor. Masayı boş duruma getirmek istiyor musunuz?',
                        entityLabel: tableName,
                        confirmLabel: 'Masayı Kapat'
                      })
                      if (!conf.confirmed) return
                      const res = await window.api.orders.cancel({
                        orderId: order.id,
                        reason: 'Ürün eklenmeden kapatıldı'
                      })
                      if (!res.ok) {
                        toast({
                          title: 'Masa kapatılamadı',
                          description: res.error,
                          variant: 'destructive'
                        })
                        return
                      }
                      toast({ title: 'Masa boşaltıldı', variant: 'success' })
                      onBack()
                    }}
                  >
                    Boş Masayı Kapat
                  </Button>
                ) : null}
              </div>
            ) : (
              activeItems.map((item) => {
                const fullyPaid = (item.paidQuantity ?? 0) >= item.quantity
                const partial = (item.paidQuantity ?? 0) > 0 && !fullyPaid
                return (
                  <div key={item.id} className="rounded-xl border border-border p-2">
                    <div className="flex items-start gap-2.5">
                      <ProductImage
                        variant="cart"
                        imageUrl={item.imageUrl}
                        categoryName={item.categoryName}
                        categoryColor={item.categoryColor}
                        alt={item.productName}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="line-clamp-2 text-sm font-medium leading-snug text-navy">
                              {item.productName}
                            </div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                              {formatTry(item.unitPrice)} · {formatTime(item.addedAt)}
                            </div>
                            {item.note ? (
                              <div className="text-xs text-accent">{item.note}</div>
                            ) : null}
                            {fullyPaid ? <Badge variant="success">Ödendi</Badge> : null}
                            {partial ? (
                              <Badge variant="info">
                                Kısmi {item.paidQuantity}/{item.quantity}
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <div className="font-mono text-sm font-bold text-navy">
                              {formatTry(item.lineTotal)}
                            </div>
                            {!fullyPaid ? (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-destructive"
                                onClick={() => setPrompt({ type: 'cancel', item, value: '' })}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                          </div>
                        </div>
                        {!fullyPaid ? (
                          <div className="mt-2 flex flex-wrap items-center gap-1">
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8"
                              disabled={(item.paidQuantity ?? 0) > 0}
                              onClick={() => void changeQty(item, -1)}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <span className="w-8 text-center font-semibold">{item.quantity}</span>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-8 w-8"
                              disabled={(item.paidQuantity ?? 0) > 0}
                              onClick={() => void changeQty(item, 1)}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setPrompt({ type: 'note', item, value: item.note ?? '' })
                              }
                            >
                              Not
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
          <div className="space-y-1 border-t border-border bg-secondary/60 px-4 py-3 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Ara toplam</span>
              <span className="font-mono text-navy">{formatTry(order?.subtotal ?? 0)}</span>
            </div>
            <div className="flex justify-between text-destructive">
              <span>İndirim</span>
              <span className="font-mono">-{formatTry(order?.discountAmount ?? 0)}</span>
            </div>
            {order && order.paidAmount > 0 ? (
              <div className="flex justify-between text-muted-foreground">
                <span>Ödenen</span>
                <span className="font-mono text-navy">{formatTry(order.paidAmount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-semibold text-navy">
              <span>Kalan</span>
              <span className="font-mono">{formatTry(remaining)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold">
              <span className="text-navy">Toplam</span>
              <span className="font-mono text-primary">{formatTry(order?.total ?? 0)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  toast({ title: 'Adisyon kaydedildi', variant: 'success' })
                  onBack()
                }}
              >
                Kaydet
              </Button>
              <Button
                variant="outline"
                disabled={!order}
                onClick={async () => {
                  toast({ title: 'Fiş için önce ödeme alın', description: 'Ödeme sonrası otomatik yazdırılır.' })
                }}
              >
                <Printer className="h-4 w-4" /> Fiş
              </Button>
              <Button
                className="col-span-2"
                size="lg"
                variant="success"
                disabled={!order || remaining <= 0}
                onClick={() => setShowPay(true)}
              >
                <CreditCard className="h-5 w-5" /> Ödeme Al
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={!!prompt} onOpenChange={(o) => !o && setPrompt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {prompt?.type === 'cancel'
                ? 'Kalem iptali'
                : prompt?.type === 'note'
                  ? 'Sipariş notu'
                  : 'İndirim uygula'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>
              {prompt?.type === 'discount' ? 'İndirim yüzdesi' : prompt?.type === 'cancel' ? 'İptal sebebi' : 'Not'}
            </Label>
            <Input
              autoFocus
              value={prompt?.value ?? ''}
              onChange={(e) =>
                setPrompt((prev) => (prev ? { ...prev, value: e.target.value } : prev))
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPrompt(null)}>
              Vazgeç
            </Button>
            <Button onClick={() => void submitPrompt()}>Onayla</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showPay && order ? (
        <PaymentDialog
          dueAmount={order.total}
          alreadyPaid={order.paidAmount}
          onClose={() => setShowPay(false)}
          onPaid={async (result) => {
            setShowPay(false)
            const payload = result as {
              sale?: { id: string; saleNumber?: string }
              closed?: boolean
              tableEmptied?: boolean
            }
            const saleId = payload?.sale?.id
            const closed = !!payload?.closed || !!payload?.tableEmptied
            if (saleId) {
              await afterPaymentPrint({
                saleId,
                saleNumber: payload.sale?.saleNumber,
                toast
              })
            } else {
              toast({
                title: 'Ödeme başarıyla alındı',
                description: closed ? 'Masa kapatılıyor…' : 'Kalan tutar güncellendi.',
                variant: 'success'
              })
            }
            if (closed) {
              window.setTimeout(() => onBack(), 650)
            } else {
              void loadOrder(order.id)
            }
          }}
          payFn={async (payload) =>
            window.api.sales.payOrder({ orderId: order.id, ...payload, closeFully: true })
          }
        />
      ) : null}

      {splitMode && order ? (
        <SplitPayDialog
          mode={splitMode}
          orderId={order.id}
          orderTotal={order.total}
          orderPaid={order.paidAmount}
          orderSubtotal={order.subtotal}
          orderDiscount={order.discountAmount}
          items={order.items.map((i) => ({ ...i, paidQuantity: i.paidQuantity ?? 0 }))}
          onClose={() => setSplitMode(null)}
          onDone={() => {
            setSplitMode(null)
            void loadOrder(order.id)
          }}
        />
      ) : null}

      {order && (order.tableId || order.table?.id) ? (
        <TableTransferDialog
          open={transferOpen}
          onOpenChange={setTransferOpen}
          orderId={order.id}
          orderNumber={order.orderNumber}
          sourceTableId={order.tableId || order.table.id || tableId}
          sourceTableName={headerTableName}
          itemCount={activeItems.reduce((n, i) => n + i.quantity, 0)}
          total={order.total}
          onTransferred={({ tableId: nextId, tableName: nextName, order: nextOrder }) => {
            setHeaderTableName(nextName)
            setOrder(nextOrder as Order)
            onTableMoved?.({ id: nextId, name: nextName })
          }}
        />
      ) : null}
    </div>
  )
}
