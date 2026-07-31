import * as React from 'react'
import { Minus, Plus, Search, Trash2, Star } from 'lucide-react'
import { formatTry } from '@shared/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/components/ui/toaster'
import { PaymentDialog } from '@/components/PaymentDialog'
import { afterPaymentPrint } from '@/lib/after-payment-print'
import { ProductImage } from '@/components/ProductImage'
import { confirmAction } from '@/stores/confirm-store'
import { cn } from '@/lib/utils'

type Product = {
  id: string
  name: string
  salePrice: number
  isActive: boolean
  isAvailable: boolean
  isFavorite?: boolean
  categoryId: string
  category: { id: string; name: string; color: string }
  images?: Array<{ filePath: string; imageUrl?: string }>
}

type CartItem = {
  productId: string
  name: string
  unitPrice: number
  quantity: number
  imageUrl?: string | null
  categoryName?: string | null
  categoryColor?: string | null
  flash?: boolean
}

export function QuickSalePage() {
  const { toast } = useToast()
  const [products, setProducts] = React.useState<Product[]>([])
  const [categories, setCategories] = React.useState<Array<{ id: string; name: string }>>([])
  const [categoryId, setCategoryId] = React.useState('all')
  const [search, setSearch] = React.useState('')
  const [cart, setCart] = React.useState<CartItem[]>([])
  const [showPay, setShowPay] = React.useState(false)
  const [paying, setPaying] = React.useState(false)
  const [flashId, setFlashId] = React.useState<string | null>(null)

  React.useEffect(() => {
    void (async () => {
      const [p, c] = await Promise.all([
        window.api.products.list({ pageSize: 200, isActive: true }),
        window.api.categories.list()
      ])
      if (p.ok) {
        setProducts(
          (p.data as { items: Product[] }).items.filter((x) => x.isActive && x.isAvailable)
        )
      }
      if (c.ok) {
        setCategories(
          (c.data as Array<{ id: string; name: string; isActive: boolean }>).filter((x) => x.isActive)
        )
      }
    })()
  }, [])

  const add = (p: Product) => {
    const imageUrl = p.images?.[0]?.imageUrl ?? null
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === p.id)
      if (existing) {
        return prev.map((i) =>
          i.productId === p.id
            ? {
                ...i,
                quantity: i.quantity + 1,
                flash: true,
                imageUrl: i.imageUrl ?? imageUrl,
                categoryName: i.categoryName ?? p.category.name,
                categoryColor: i.categoryColor ?? p.category.color
              }
            : i
        )
      }
      return [
        ...prev,
        {
          productId: p.id,
          name: p.name,
          unitPrice: p.salePrice,
          quantity: 1,
          imageUrl,
          categoryName: p.category.name,
          categoryColor: p.category.color,
          flash: true
        }
      ]
    })
    setFlashId(p.id)
    window.setTimeout(() => setFlashId(null), 280)
  }

  const total = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0)

  const filtered = products.filter((p) => {
    if (categoryId === 'favorites') return !!p.isFavorite
    if (categoryId !== 'all' && p.categoryId !== categoryId) return false
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const openPay = async () => {
    if (cart.length === 0 || paying) return
    const confirmed = await confirmAction({
      title: 'Satışı tamamla',
      description: 'Hızlı satış ödeme ekranına geçilecek.',
      amountLabel: formatTry(total),
      entityLabel: `${cart.reduce((s, i) => s + i.quantity, 0)} kalem`,
      confirmLabel: 'Ödemeye Geç'
    })
    if (!confirmed.confirmed) return
    setShowPay(true)
  }

  return (
    <div className="grid h-[calc(100vh-6.5rem)] grid-cols-1 gap-3 animate-page-fade xl:grid-cols-[160px_minmax(0,1fr)_340px]">
      <aside className="flex min-h-0 flex-col rounded-xl border border-border bg-card p-2 shadow-soft">
        <button
          type="button"
          className={cn(
            'mb-1 w-full rounded-xl px-3 py-3 text-left text-sm font-semibold pressable',
            categoryId === 'all' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
          )}
          onClick={() => setCategoryId('all')}
        >
          Tüm Ürünler
        </button>
        <button
          type="button"
          className={cn(
            'mb-2 flex w-full items-center gap-2 rounded-xl px-3 py-3 text-left text-sm font-semibold pressable',
            categoryId === 'favorites' ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
          )}
          onClick={() => setCategoryId('favorites')}
        >
          <Star className="h-4 w-4" /> Favoriler
        </button>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-auto">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={cn(
                'w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium pressable',
                categoryId === c.id ? 'bg-navy-soft text-navy' : 'text-muted-foreground hover:bg-secondary'
              )}
              onClick={() => setCategoryId(c.id)}
            >
              {c.name}
            </button>
          ))}
        </div>
      </aside>

      <div className="flex min-h-0 flex-col gap-3 rounded-xl border border-border bg-card p-3 shadow-soft">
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
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              {products.length === 0 ? 'Satışa açık ürün yok.' : 'Aramanıza uygun ürün bulunamadı.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 items-stretch gap-2 md:grid-cols-3 2xl:grid-cols-4">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => add(p)}
                  className={cn(
                    'flex h-full min-h-[210px] flex-col rounded-xl border border-border bg-card p-3 text-left shadow-soft card-lift pressable',
                    flashId === p.id && 'animate-highlight-flash ring-2 ring-primary/30'
                  )}
                >
                  <ProductImage
                    variant="card"
                    imageUrl={p.images?.[0]?.imageUrl}
                    categoryName={p.category.name}
                    categoryColor={p.category.color}
                    alt={p.name}
                  />
                  <div className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-tight text-navy">
                    {p.name}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{p.category.name}</div>
                  <div className="mt-auto pt-1 font-mono text-sm font-bold text-primary">
                    {formatTry(p.salePrice)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex min-h-0 flex-col rounded-xl border border-border bg-card shadow-soft">
        <div className="border-b border-border px-4 py-3 font-semibold text-navy">Sepet</div>
        <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
              <p className="text-sm font-medium text-navy">Sepet boş</p>
              <p className="text-xs text-muted-foreground">Ürün seçerek hızlı satışa başlayın</p>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.productId}
                className={cn(
                  'rounded-xl border border-border p-2',
                  item.flash && 'animate-highlight-flash'
                )}
              >
                <div className="flex items-start gap-2.5">
                  <ProductImage
                    variant="cart"
                    imageUrl={item.imageUrl}
                    categoryName={item.categoryName}
                    categoryColor={item.categoryColor}
                    alt={item.name}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="line-clamp-2 min-w-0 text-sm font-medium leading-snug text-navy">
                        {item.name}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <div className="font-mono text-sm font-bold text-navy">
                          {formatTry(item.unitPrice * item.quantity)}
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive pressable"
                          onClick={() =>
                            setCart((prev) => prev.filter((i) => i.productId !== item.productId))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {formatTry(item.unitPrice)}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8 pressable"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((i) =>
                                i.productId === item.productId
                                  ? { ...i, quantity: i.quantity - 1 }
                                  : i
                              )
                              .filter((i) => i.quantity > 0)
                          )
                        }
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-8 text-center font-semibold">{item.quantity}</span>
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8 pressable"
                        onClick={() =>
                          setCart((prev) =>
                            prev.map((i) =>
                              i.productId === item.productId
                                ? { ...i, quantity: i.quantity + 1 }
                                : i
                            )
                          )
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="space-y-3 border-t border-border p-4">
          <div className="flex justify-between text-lg font-bold">
            <span>Toplam</span>
            <span className="font-mono text-primary">{formatTry(total)}</span>
          </div>
          <Button
            className="w-full pressable"
            size="xl"
            disabled={cart.length === 0 || paying}
            onClick={() => void openPay()}
          >
            Satışı Tamamla
          </Button>
          <Button variant="outline" className="w-full pressable" onClick={() => setCart([])}>
            Sepeti Temizle
          </Button>
        </div>
      </div>

      {showPay ? (
        <PaymentDialog
          dueAmount={total}
          onClose={() => setShowPay(false)}
          onPaid={async (result) => {
            setShowPay(false)
            setPaying(false)
            setCart([])
            const sale = (result as { sale?: { id: string; saleNumber?: string } })?.sale
            if (sale?.id) {
              await afterPaymentPrint({
                saleId: sale.id,
                saleNumber: sale.saleNumber,
                toast
              })
            } else {
              toast({ title: 'Hızlı satış tamamlandı', variant: 'success' })
            }
          }}
          payFn={async (payload) => {
            if (paying) return { ok: false as const, error: 'Satış zaten işleniyor.' }
            setPaying(true)
            try {
              return await window.api.sales.quick({
                items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
                ...payload
              })
            } finally {
              setPaying(false)
            }
          }}
        />
      ) : null}
    </div>
  )
}
