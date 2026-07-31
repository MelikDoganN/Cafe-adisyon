import * as React from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toaster'
import { Check, MoreHorizontal, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

type Category = {
  id: string
  name: string
  description: string | null
  color: string
  isActive: boolean
  _count: { products: number }
}

const PALETTE = [
  '#FF6B4A',
  '#20A486',
  '#3B82F6',
  '#F4B740',
  '#8B5CF6',
  '#EC4899',
  '#E5484D',
  '#17324D'
] as const

export function CategoriesPage() {
  const { toast } = useToast()
  const [items, setItems] = React.useState<Category[]>([])
  const [name, setName] = React.useState('')
  const [color, setColor] = React.useState<string>(PALETTE[0])
  const [menuId, setMenuId] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    const res = await window.api.categories.list()
    if (res.ok) setItems(res.data as Category[])
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  React.useEffect(() => {
    const close = () => setMenuId(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  const create = async () => {
    if (!name.trim()) return
    const res = await window.api.categories.create({ name: name.trim(), color })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Kategori eklendi', variant: 'success' })
    setName('')
    setColor(PALETTE[0])
    void load()
  }

  const toggle = async (c: Category) => {
    setMenuId(null)
    const res = await window.api.categories.setActive({ id: c.id, isActive: !c.isActive })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: c.isActive ? 'Kategori pasifleştirildi' : 'Kategori aktifleştirildi', variant: 'success' })
    void load()
  }

  return (
    <div className="space-y-4">
      <Card className="border-border shadow-soft">
        <CardContent className="flex flex-wrap items-end gap-4 p-4">
          <div className="min-w-[220px] flex-1 space-y-2">
            <label className="text-sm font-medium text-navy">Kategori adı</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Örn. Soğuk İçecekler" />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium text-navy">Renk</label>
            <div className="flex flex-wrap gap-2">
              {PALETTE.map((c) => {
                const selected = color.toLowerCase() === c.toLowerCase()
                return (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    onClick={() => setColor(c)}
                    className={cn(
                      'relative flex h-9 w-9 items-center justify-center rounded-full transition-all duration-btn',
                      selected ? 'ring-2 ring-navy ring-offset-2' : 'hover:scale-105'
                    )}
                    style={{ backgroundColor: c }}
                  >
                    {selected ? <Check className="h-4 w-4 text-white drop-shadow" /> : null}
                  </button>
                )
              })}
            </div>
          </div>
          <Button onClick={() => void create()}>
            <Plus className="h-4 w-4" /> Kategori Ekle
          </Button>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((c, index) => (
          <Card
            key={c.id}
            className={cn(
              'border-border shadow-soft transition-all duration-btn cafe-ease hover:-translate-y-0.5 hover:shadow-lift',
              index < 12 && 'animate-card-in'
            )}
            style={index < 12 ? { animationDelay: `${Math.min(index * 40, 320)}ms` } : undefined}
          >
            <CardContent className="relative flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white shadow-sm"
                  style={{ backgroundColor: c.color }}
                />
                <div className="min-w-0">
                  <div className="truncate text-lg font-semibold text-navy">{c.name}</div>
                  <div className="text-sm text-muted-foreground">{c._count.products} ürün</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={c.isActive ? 'success' : 'secondary'}
                  className={c.isActive ? 'bg-info-soft text-info' : undefined}
                >
                  {c.isActive ? 'Aktif' : 'Pasif'}
                </Badge>
                <div className="relative">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 text-muted-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      setMenuId((id) => (id === c.id ? null : c.id))
                    }}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                  {menuId === c.id ? (
                    <div
                      className="absolute right-0 z-20 mt-1 min-w-[140px] rounded-xl border border-border bg-card p-1 shadow-lift"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="w-full rounded-lg px-3 py-2 text-left text-sm text-navy hover:bg-navy-soft"
                        onClick={() => void toggle(c)}
                      >
                        {c.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
