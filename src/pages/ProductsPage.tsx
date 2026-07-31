import * as React from 'react'
import { formatTry, toKurus } from '@shared/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/components/ui/toaster'
import { ProductImage } from '@/components/ProductImage'
import { Drawer } from '@/components/ui/drawer'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { confirmAction } from '@/stores/confirm-store'
import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ImagePlus,
  Tags,
  Pencil,
  Package,
  RefreshCw,
  Check
} from 'lucide-react'
import { cn } from '@/lib/utils'

type Product = {
  id: string
  name: string
  shortName: string | null
  description: string | null
  productCode: string | null
  barcode: string | null
  salePrice: number
  isFavorite: boolean
  isActive: boolean
  isAvailable: boolean
  categoryId: string
  category: { id: string; name: string; color: string }
  images: Array<{ filePath: string; imageUrl?: string }>
}

type Category = {
  id: string
  name: string
  color: string
  isActive: boolean
  _count?: { products: number }
}

type SortKey = 'name' | 'price' | 'newest' | 'category'

type FormState = {
  id?: string
  name: string
  shortName: string
  categoryId: string
  salePrice: string
  productCode: string
  barcode: string
  description: string
  isFavorite: boolean
  isAvailable: boolean
  pendingFileName: string | null
  previewUrl: string | null
  removeExisting: boolean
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

const emptyForm = (): FormState => ({
  name: '',
  shortName: '',
  categoryId: '',
  salePrice: '',
  productCode: '',
  barcode: '',
  description: '',
  isFavorite: false,
  isAvailable: true,
  pendingFileName: null,
  previewUrl: null,
  removeExisting: false
})

function formSnapshot(f: FormState): string {
  return JSON.stringify({
    name: f.name,
    shortName: f.shortName,
    categoryId: f.categoryId,
    salePrice: f.salePrice,
    productCode: f.productCode,
    barcode: f.barcode,
    description: f.description,
    isFavorite: f.isFavorite,
    isAvailable: f.isAvailable,
    pendingFileName: f.pendingFileName,
    previewUrl: f.previewUrl,
    removeExisting: f.removeExisting
  })
}

export function ProductsPage() {
  const { toast } = useToast()
  const [items, setItems] = React.useState<Product[]>([])
  const [total, setTotal] = React.useState(0)
  const [categories, setCategories] = React.useState<Category[]>([])
  const [search, setSearch] = React.useState('')
  const [debouncedSearch, setDebouncedSearch] = React.useState('')
  const [categoryId, setCategoryId] = React.useState('')
  const [status, setStatus] = React.useState<'all' | 'active' | 'inactive'>('all')
  const [sort, setSort] = React.useState<SortKey>('name')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(20)
  const [loading, setLoading] = React.useState(false)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  const [drawerOpen, setDrawerOpen] = React.useState(false)
  const [form, setForm] = React.useState<FormState>(emptyForm())
  const baselineRef = React.useRef(formSnapshot(emptyForm()))
  const [busy, setBusy] = React.useState(false)
  const [imageBusy, setImageBusy] = React.useState(false)

  const [catDialogOpen, setCatDialogOpen] = React.useState(false)
  const [catName, setCatName] = React.useState('')
  const [catColor, setCatColor] = React.useState<string>(PALETTE[0])
  const [catBusy, setCatBusy] = React.useState(false)

  const [catEditOpen, setCatEditOpen] = React.useState(false)
  const [catEditRows, setCatEditRows] = React.useState<Category[]>([])
  const [catEditBusy, setCatEditBusy] = React.useState<string | null>(null)

  const reqSeq = React.useRef(0)

  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250)
    return () => clearTimeout(t)
  }, [search])

  React.useEffect(() => {
    setPage(1)
  }, [debouncedSearch, categoryId, status, sort, pageSize])

  const loadCategories = React.useCallback(async () => {
    const c = await window.api.categories.list()
    if (c.ok) setCategories(c.data as Category[])
    return c
  }, [])

  const load = React.useCallback(async () => {
    const seq = ++reqSeq.current
    setLoading(true)
    setLoadError(null)
    const [p, c] = await Promise.all([
      window.api.products.list({
        search: debouncedSearch || undefined,
        categoryId: categoryId || undefined,
        page,
        pageSize,
        isActive: status === 'all' ? 'all' : status === 'active',
        sort
      }),
      window.api.categories.list()
    ])
    if (seq !== reqSeq.current) return
    if (c.ok) setCategories(c.data as Category[])
    if (!p.ok) {
      setLoadError(p.error || 'Ürünler yüklenemedi.')
      setItems([])
      setTotal(0)
      setLoading(false)
      return
    }
    const data = p.data as { items: Product[]; total: number; page: number; pageSize: number }
    setItems(data.items)
    setTotal(data.total)
    const maxPage = Math.max(1, Math.ceil(data.total / data.pageSize) || 1)
    if (data.page > maxPage) setPage(maxPage)
    setLoading(false)
  }, [debouncedSearch, categoryId, page, pageSize, status, sort])

  React.useEffect(() => {
    void load()
  }, [load])

  const hasFilters = Boolean(debouncedSearch || categoryId || status !== 'all')
  const pageCount = Math.max(1, Math.ceil(total / pageSize) || 1)
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)
  const formCategory = categories.find((c) => c.id === form.categoryId)
  const isDirty = drawerOpen && formSnapshot(form) !== baselineRef.current

  const discardPending = async (fileName: string | null) => {
    if (!fileName) return
    await window.api.products.discardPendingImage({ fileName })
  }

  const resetFormState = async () => {
    await discardPending(form.pendingFileName)
    setForm(emptyForm())
    baselineRef.current = formSnapshot(emptyForm())
  }

  const closeDrawer = async (force = false) => {
    if (!force && isDirty) {
      const { confirmed } = await confirmAction({
        title: 'Kaydedilmemiş değişiklikler',
        description: 'Çıkarsanız değişiklikler kaybolur.',
        confirmLabel: 'Çık',
        cancelLabel: 'Devam et',
        variant: 'destructive'
      })
      if (!confirmed) return
    }
    await resetFormState()
    setDrawerOpen(false)
  }

  const handleDrawerOpenChange = (open: boolean) => {
    if (!open) void closeDrawer()
    else setDrawerOpen(true)
  }

  const openCreate = () => {
    const next = emptyForm()
    if (categories.find((c) => c.isActive)) {
      const first = categories.find((c) => c.isActive)
      if (first) next.categoryId = first.id
    }
    setForm(next)
    baselineRef.current = formSnapshot(next)
    setDrawerOpen(true)
  }

  const openEdit = (p: Product) => {
    const img = p.images?.[0]
    const next: FormState = {
      id: p.id,
      name: p.name,
      shortName: p.shortName ?? '',
      categoryId: p.categoryId || p.category.id,
      salePrice: (p.salePrice / 100).toFixed(2).replace('.', ','),
      productCode: p.productCode ?? '',
      barcode: p.barcode ?? '',
      description: p.description ?? '',
      isFavorite: !!p.isFavorite,
      isAvailable: p.isAvailable !== false,
      pendingFileName: null,
      previewUrl: img?.imageUrl || null,
      removeExisting: false
    }
    setForm(next)
    baselineRef.current = formSnapshot(next)
    setDrawerOpen(true)
  }

  // Image: always pending until save. products.update accepts imageFileName (attaches via attachProductImage).
  const pickImage = async () => {
    setImageBusy(true)
    const res = await window.api.products.pickImage()
    setImageBusy(false)
    if (!res.ok) {
      toast({ title: 'Görsel seçilemedi', description: res.error, variant: 'destructive' })
      return
    }
    const data = res.data as {
      canceled?: boolean
      fileName?: string
      imageUrl?: string
    }
    if (data.canceled) return
    if (!data.fileName || !data.imageUrl) return

    if (form.pendingFileName) {
      await discardPending(form.pendingFileName)
    }
    setForm((f) => ({
      ...f,
      pendingFileName: data.fileName!,
      previewUrl: data.imageUrl!,
      removeExisting: false
    }))
  }

  const clearImage = async () => {
    if (form.pendingFileName) {
      await discardPending(form.pendingFileName)
    }
    setForm((f) => ({
      ...f,
      previewUrl: null,
      pendingFileName: null,
      removeExisting: true
    }))
  }

  const save = async () => {
    if (!form.name.trim() || !form.categoryId || !form.salePrice) {
      toast({ title: 'Eksik bilgi', description: 'Ad, kategori ve fiyat gerekli.', variant: 'destructive' })
      return
    }
    const price = toKurus(Number(form.salePrice.replace(',', '.')))
    if (Number.isNaN(price) || price < 0) {
      toast({ title: 'Geçersiz fiyat', variant: 'destructive' })
      return
    }

    setBusy(true)
    const payloadBase = {
      name: form.name.trim(),
      shortName: form.shortName.trim() || undefined,
      categoryId: form.categoryId,
      salePrice: price,
      productCode: form.productCode.trim() || undefined,
      barcode: form.barcode.trim() || undefined,
      description: form.description.trim() || undefined,
      isFavorite: form.isFavorite
    }

    if (form.id) {
      const res = await window.api.products.update({
        id: form.id,
        ...payloadBase,
        isAvailable: form.isAvailable,
        imageFileName: form.pendingFileName || undefined,
        removeImage: form.removeExisting && !form.pendingFileName
      })
      setBusy(false)
      if (!res.ok) {
        toast({ title: 'Hata', description: res.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Ürün güncellendi', variant: 'success' })
    } else {
      const res = await window.api.products.create({
        ...payloadBase,
        imageFileName: form.pendingFileName || undefined
      })
      if (!res.ok) {
        setBusy(false)
        toast({ title: 'Hata', description: res.error, variant: 'destructive' })
        return
      }
      const created = res.data as Product
      if (!form.isAvailable && created?.id) {
        await window.api.products.update({ id: created.id, isAvailable: false })
      }
      setBusy(false)
      toast({ title: 'Ürün eklendi', variant: 'success' })
    }

    setForm(emptyForm())
    baselineRef.current = formSnapshot(emptyForm())
    setDrawerOpen(false)
    void load()
  }

  const toggleActive = async (p: Product) => {
    if (p.isActive) {
      const { confirmed } = await confirmAction({
        title: 'Ürünü pasifleştir',
        description: 'Pasif ürünler satışa sunulmaz.',
        entityLabel: p.name,
        requireReason: true,
        reasonLabel: 'Sebep',
        reasonPlaceholder: 'Pasifleştirme sebebini yazın',
        confirmLabel: 'Pasifleştir',
        variant: 'destructive'
      })
      if (!confirmed) return
    }
    const res = await window.api.products.setActive({ id: p.id, isActive: !p.isActive })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({
      title: p.isActive ? 'Ürün pasifleştirildi' : 'Ürün aktifleştirildi',
      variant: 'success'
    })
    void load()
  }

  const createCategory = async () => {
    if (!catName.trim()) {
      toast({ title: 'Kategori adı gerekli', variant: 'destructive' })
      return
    }
    setCatBusy(true)
    const res = await window.api.categories.create({ name: catName.trim(), color: catColor })
    setCatBusy(false)
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    const created = res.data as Category
    toast({ title: 'Kategori eklendi', variant: 'success' })
    setCatName('')
    setCatColor(PALETTE[0])
    setCatDialogOpen(false)
    await loadCategories()
    if (!form.categoryId && drawerOpen) {
      setForm((f) => ({ ...f, categoryId: created.id }))
    }
  }

  const openCategoryEdit = () => {
    setCatEditRows(categories.map((c) => ({ ...c })))
    setCatEditOpen(true)
  }

  const saveCategoryRow = async (row: Category) => {
    if (!row.name.trim()) {
      toast({ title: 'Kategori adı gerekli', variant: 'destructive' })
      return
    }
    setCatEditBusy(row.id)
    const res = await window.api.categories.update({
      id: row.id,
      name: row.name.trim(),
      color: row.color
    })
    setCatEditBusy(null)
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Kategori güncellendi', variant: 'success' })
    await loadCategories()
  }

  const toggleCategoryActive = async (row: Category) => {
    if (row.isActive) {
      const { confirmed } = await confirmAction({
        title: 'Kategoriyi pasifleştir',
        description: 'Pasif kategoriler ürün formunda seçilemez.',
        entityLabel: row.name,
        requireReason: true,
        reasonLabel: 'Sebep',
        reasonPlaceholder: 'Pasifleştirme sebebini yazın',
        confirmLabel: 'Pasifleştir',
        variant: 'destructive'
      })
      if (!confirmed) return
    }
    setCatEditBusy(row.id)
    const res = await window.api.categories.setActive({ id: row.id, isActive: !row.isActive })
    setCatEditBusy(null)
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({
      title: row.isActive ? 'Kategori pasifleştirildi' : 'Kategori aktifleştirildi',
      variant: 'success'
    })
    const refreshed = await loadCategories()
    if (refreshed.ok) {
      setCatEditRows((refreshed.data as Category[]).map((c) => ({ ...c })))
    }
  }

  const activeCategories = categories.filter((c) => c.isActive)
  const categoryOptions = form.id
    ? categories
    : activeCategories.length
      ? activeCategories
      : categories

  return (
    <div className="space-y-4 animate-page-fade">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-navy">Ürünler</h2>
          <p className="text-sm text-muted-foreground">Menünüzdeki ürünleri ve fiyatları yönetin</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="pressable" onClick={() => setCatDialogOpen(true)}>
            <Tags className="h-4 w-4" /> Kategori Ekle
          </Button>
          <Button variant="outline" className="pressable" onClick={openCategoryEdit}>
            <Pencil className="h-4 w-4" /> Kategorileri Düzenle
          </Button>
          <Button className="pressable" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Ürün Ekle
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
          <Input
            className="pl-10"
            placeholder="Ürün, barkod, kod veya kısa ad ara..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="h-11 rounded-xl border bg-card px-3"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
        >
          <option value="">Tüm kategoriler</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {!c.isActive ? ' (pasif)' : ''}
            </option>
          ))}
        </select>
        <select
          className="h-11 rounded-xl border bg-card px-3"
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
        >
          <option value="all">Tüm durumlar</option>
          <option value="active">Aktif</option>
          <option value="inactive">Pasif</option>
        </select>
        <select
          className="h-11 rounded-xl border bg-card px-3"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
        >
          <option value="name">Ada göre</option>
          <option value="price">Fiyata göre</option>
          <option value="newest">En yeni</option>
          <option value="category">Kategoriye göre</option>
        </select>
        <select
          className="h-11 rounded-xl border bg-card px-3"
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
        >
          {[10, 20, 50, 100].map((n) => (
            <option key={n} value={n}>
              {n} / sayfa
            </option>
          ))}
        </select>
      </div>

      {loadError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border bg-card py-16 shadow-soft">
          <p className="text-destructive">{loadError}</p>
          <Button className="pressable" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Tekrar Dene
          </Button>
        </div>
      ) : !loading && items.length === 0 && !hasFilters ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border bg-card py-16 text-center shadow-soft">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary text-navy">
            <Package className="h-8 w-8" />
          </div>
          <div>
            <h3 className="text-lg font-semibold text-navy">Henüz ürün yok</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Menünüze ilk ürünü ekleyerek satışa başlayın.
            </p>
          </div>
          <Button className="pressable" onClick={openCreate}>
            <Plus className="h-4 w-4" /> İlk Ürünü Ekle
          </Button>
        </div>
      ) : !loading && items.length === 0 && hasFilters ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border bg-card py-16 text-center shadow-soft animate-fade-soft">
          <p className="text-muted-foreground">Filtrelere uygun ürün bulunamadı.</p>
          <Button
            variant="outline"
            className="pressable"
            onClick={() => {
              setSearch('')
              setCategoryId('')
              setStatus('all')
            }}
          >
            Filtreleri Temizle
          </Button>
        </div>
      ) : (
        <>
          <div className={cn('overflow-hidden rounded-2xl border bg-card shadow-soft', loading && 'opacity-70')}>
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 text-left">
                <tr>
                  <th className="px-4 py-3">Ürün</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3 text-right">Fiyat</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductImage
                          variant="list"
                          imageUrl={p.images?.[0]?.imageUrl}
                          categoryName={p.category.name}
                          categoryColor={p.category.color}
                          alt={p.name}
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            className="text-left font-medium hover:underline pressable"
                            onClick={() => openEdit(p)}
                          >
                            {p.name}
                          </button>
                          {p.shortName ? (
                            <div className="truncate text-xs text-muted-foreground">{p.shortName}</div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.category.color }}
                        />
                        {p.category.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">
                      {formatTry(p.salePrice)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={p.isActive ? 'success' : 'secondary'}>
                          {p.isActive ? 'Aktif' : 'Pasif'}
                        </Badge>
                        {!p.isAvailable ? <Badge variant="secondary">Satışa kapalı</Badge> : null}
                        {p.isFavorite ? <Badge variant="secondary">Favori</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="pressable"
                          onClick={() => openEdit(p)}
                        >
                          Düzenle
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="pressable"
                          onClick={() => void toggleActive(p)}
                        >
                          {p.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-muted-foreground">
              {from}–{to} / {total} ürün
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="outline"
                className="pressable"
                disabled={page <= 1}
                onClick={() => setPage(1)}
              >
                <ChevronsLeft className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="pressable"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="px-3 text-sm font-medium">
                {page} / {pageCount}
              </span>
              <Button
                size="icon"
                variant="outline"
                className="pressable"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="pressable"
                disabled={page >= pageCount}
                onClick={() => setPage(pageCount)}
              >
                <ChevronsRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}

      <Drawer
        open={drawerOpen}
        onOpenChange={handleDrawerOpenChange}
        title={form.id ? 'Ürün Düzenle' : 'Yeni Ürün'}
        description="Ürün bilgilerini kaydedene kadar görsel bekleyen dosya olarak tutulur."
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="pressable" onClick={() => void closeDrawer()}>
              İptal
            </Button>
            <Button className="pressable" disabled={busy} onClick={() => void save()}>
              Kaydet
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label>Ürün Görseli</Label>
            <div className="flex flex-wrap items-start gap-4">
              <ProductImage
                variant="detail"
                imageUrl={form.previewUrl}
                categoryName={formCategory?.name || form.name || 'Ürün'}
                categoryColor={formCategory?.color || '#FF6B4A'}
                alt={form.name}
              />
              <div className="flex flex-col gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="pressable"
                  disabled={imageBusy}
                  onClick={() => void pickImage()}
                >
                  <ImagePlus className="mr-2 h-4 w-4" />
                  {form.previewUrl ? 'Değiştir' : 'Görsel Seç'}
                </Button>
                {form.previewUrl ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="pressable"
                    disabled={imageBusy}
                    onClick={() => void clearImage()}
                  >
                    Görseli Kaldır
                  </Button>
                ) : null}
                <p className="max-w-xs text-xs text-muted-foreground">
                  JPG, PNG veya WebP · en fazla 5 MB. Kayda kadar geçici dosya olarak tutulur.
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Ürün adı *</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Örn. Filtre Kahve"
            />
          </div>
          <div className="space-y-2">
            <Label>Kısa ad</Label>
            <Input
              value={form.shortName}
              onChange={(e) => setForm({ ...form, shortName: e.target.value })}
              placeholder="Örn. Filtre"
            />
          </div>
          <div className="space-y-2">
            <Label>Kategori *</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Seçin</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {!c.isActive ? ' (pasif)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label>Satış fiyatı (TL) *</Label>
            <Input
              value={form.salePrice}
              onChange={(e) => setForm({ ...form, salePrice: e.target.value })}
              placeholder="25,00"
            />
          </div>
          <div className="space-y-2">
            <Label>Ürün kodu</Label>
            <Input
              value={form.productCode}
              onChange={(e) => setForm({ ...form, productCode: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label>Barkod</Label>
            <Input
              value={form.barcode}
              onChange={(e) => setForm({ ...form, barcode: e.target.value })}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Açıklama</Label>
            <textarea
              className="min-h-[88px] w-full rounded-xl border bg-card px-3 py-2 text-sm outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-3 rounded-xl border bg-secondary/40 px-4 py-3">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={form.isFavorite}
              onChange={(e) => setForm({ ...form, isFavorite: e.target.checked })}
            />
            <span className="text-sm font-medium">Favori ürün</span>
          </label>
          <label className="flex items-center gap-3 rounded-xl border bg-secondary/40 px-4 py-3">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={form.isAvailable}
              onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
            />
            <span className="text-sm font-medium">Satışa açık</span>
          </label>
        </div>
      </Drawer>

      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Kategori Ekle</DialogTitle>
            <DialogDescription>Yeni bir menü kategorisi oluşturun.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Kategori adı</Label>
              <Input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Örn. Soğuk İçecekler"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createCategory()
                }}
              />
            </div>
            <div className="space-y-2">
              <Label>Renk</Label>
              <div className="flex flex-wrap gap-2">
                {PALETTE.map((c) => {
                  const selected = catColor.toLowerCase() === c.toLowerCase()
                  return (
                    <button
                      key={c}
                      type="button"
                      title={c}
                      onClick={() => setCatColor(c)}
                      className={cn(
                        'relative flex h-9 w-9 items-center justify-center rounded-full transition-all pressable',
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
          </div>
          <DialogFooter>
            <Button variant="outline" className="pressable" onClick={() => setCatDialogOpen(false)}>
              İptal
            </Button>
            <Button className="pressable" disabled={catBusy} onClick={() => void createCategory()}>
              Ekle
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Drawer
        open={catEditOpen}
        onOpenChange={setCatEditOpen}
        title="Kategorileri Düzenle"
        description="Ad, renk ve durumu güncelleyin."
        size="lg"
      >
        <div className="space-y-3">
          {catEditRows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Kategori bulunamadı.</p>
          ) : (
            catEditRows.map((row) => (
              <div
                key={row.id}
                className="space-y-3 rounded-xl border border-border bg-secondary/30 p-3"
              >
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-[180px] flex-1 space-y-1">
                    <Label className="text-xs">Ad</Label>
                    <Input
                      value={row.name}
                      onChange={(e) =>
                        setCatEditRows((rows) =>
                          rows.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Durum</Label>
                    <div>
                      <Badge variant={row.isActive ? 'success' : 'secondary'}>
                        {row.isActive ? 'Aktif' : 'Pasif'}
                      </Badge>
                      {row._count ? (
                        <span className="ml-2 text-xs text-muted-foreground">
                          {row._count.products} ürün
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Renk</Label>
                  <div className="flex flex-wrap gap-2">
                    {PALETTE.map((c) => {
                      const selected = row.color.toLowerCase() === c.toLowerCase()
                      return (
                        <button
                          key={c}
                          type="button"
                          title={c}
                          onClick={() =>
                            setCatEditRows((rows) =>
                              rows.map((r) => (r.id === row.id ? { ...r, color: c } : r))
                            )
                          }
                          className={cn(
                            'relative flex h-8 w-8 items-center justify-center rounded-full pressable',
                            selected ? 'ring-2 ring-navy ring-offset-2' : ''
                          )}
                          style={{ backgroundColor: c }}
                        >
                          {selected ? <Check className="h-3.5 w-3.5 text-white drop-shadow" /> : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className="pressable"
                    disabled={catEditBusy === row.id}
                    onClick={() => void saveCategoryRow(row)}
                  >
                    Kaydet
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="pressable"
                    disabled={catEditBusy === row.id}
                    onClick={() => void toggleCategoryActive(row)}
                  >
                    {row.isActive ? 'Pasifleştir' : 'Aktifleştir'}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Drawer>
    </div>
  )
}
