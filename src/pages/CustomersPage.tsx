import * as React from 'react'
import { formatTry, toKurus } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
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
import { Search, Plus, Wallet } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ProductImage } from '@/components/ProductImage'
import { SaleDetailBody } from '@/pages/DayEndPage'

type Customer = {
  id: string
  name: string
  phone: string | null
  address?: string | null
  note?: string | null
  creditLimit?: number | null
  balance: number
  isActive: boolean
  updatedAt?: string
}

type LedgerEntry = {
  id: string
  type: string
  debit: number
  credit: number
  balanceAfter: number
  description: string | null
  saleId: string | null
  createdAt: string
  sale?: {
    id?: string
    saleNumber?: string
    tableName?: string | null
    source?: string
    soldAt?: string
    items?: Array<{
      productName: string
      quantity: number
      unitPrice: number
      lineTotal: number
      imageUrl?: string | null
      categoryName?: string | null
      note?: string | null
    }>
  } | null
}

export function CustomersPage() {
  const { toast } = useToast()
  const [items, setItems] = React.useState<Customer[]>([])
  const [search, setSearch] = React.useState('')
  const [createOpen, setCreateOpen] = React.useState(false)
  const [collectOpen, setCollectOpen] = React.useState(false)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [ledger, setLedger] = React.useState<LedgerEntry[]>([])
  const [detail, setDetail] = React.useState<Customer | null>(null)
  const [form, setForm] = React.useState({ name: '', phone: '', address: '', note: '', creditLimit: '' })
  const [collect, setCollect] = React.useState({
    customerId: '',
    amount: '',
    method: 'CASH' as 'CASH' | 'CARD',
    note: ''
  })
  const [todayCredit, setTodayCredit] = React.useState(0)
  const [todayCollect, setTodayCollect] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [saleOpen, setSaleOpen] = React.useState(false)
  const [saleDetail, setSaleDetail] = React.useState<Record<string, unknown> | null>(null)

  const load = React.useCallback(async () => {
    const res = await window.api.customers.list()
    if (res.ok) setItems(res.data as Customer[])
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const sales = await window.api.sales.list({ pageSize: 100 })
    if (sales.ok) {
      const list = (sales.data as { items: Array<{ soldAt: string; total: number; payments?: Array<{ method: string; amount: number }> }> }).items
      setTodayCredit(
        list
          .filter((s) => new Date(s.soldAt) >= start)
          .reduce(
            (sum, s) =>
              sum +
              (s.payments ?? [])
                .filter((p) => p.method === 'CREDIT')
                .reduce((a, p) => a + p.amount, 0),
            0
          )
      )
    }
    const mov = await window.api.cash.movements({
      pageSize: 200,
      type: 'CUSTOMER_RECEIPT',
      start: start.toISOString()
    })
    if (mov.ok) {
      const rows = (mov.data as { items: Array<{ amount: number }> }).items
      setTodayCollect(rows.reduce((s, m) => s + Math.abs(m.amount), 0))
    }
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const openDetail = async (id: string) => {
    setDetailId(id)
    const [c, l] = await Promise.all([
      window.api.customers.get({ id }),
      window.api.customers.ledger({ customerId: id, pageSize: 100 })
    ])
    if (c.ok) setDetail(c.data as Customer)
    if (l.ok) {
      const data = l.data as { items?: LedgerEntry[] } | LedgerEntry[]
      setLedger(Array.isArray(data) ? data : data.items ?? [])
    }
  }

  const filtered = items.filter((c) => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return c.name.toLowerCase().includes(q) || (c.phone ?? '').includes(q)
  })

  const totalReceivable = items.reduce((s, c) => s + Math.max(0, c.balance), 0)
  const selectedCollect = items.find((c) => c.id === collect.customerId)
  const collectKurus = toKurus(Number(collect.amount.replace(',', '.') || 0))

  const createCustomer = async () => {
    if (!form.name.trim()) {
      toast({ title: 'Ad gerekli', variant: 'destructive' })
      return
    }
    if (form.phone.trim()) {
      const dup = items.find((c) => c.phone && c.phone === form.phone.trim())
      if (dup) {
        const go = await confirmAction({
          title: 'Aynı telefon',
          description: `"${dup.name}" aynı telefonla kayıtlı. Yine de oluşturulsun mu?`,
          entityLabel: form.phone.trim(),
          confirmLabel: 'Yine de Oluştur'
        })
        if (!go.confirmed) return
      }
    }
    setBusy(true)
    try {
      const res = await window.api.customers.create({
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        address: form.address.trim() || undefined,
        note: form.note.trim() || undefined,
        creditLimit: form.creditLimit ? toKurus(Number(form.creditLimit.replace(',', '.'))) : undefined
      })
      if (!res.ok) {
        toast({ title: 'Hata', description: res.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Cari oluşturuldu', variant: 'success' })
      setCreateOpen(false)
      setForm({ name: '', phone: '', address: '', note: '', creditLimit: '' })
      await load()
    } finally {
      setBusy(false)
    }
  }

  const submitCollect = async () => {
    if (!collect.customerId || collectKurus <= 0) {
      toast({ title: 'Geçerli tutar girin', variant: 'destructive' })
      return
    }
    const cust = items.find((c) => c.id === collect.customerId)
    if (!cust) return
    if (collectKurus > cust.balance) {
      const warn = await confirmAction({
        title: 'Borçtan fazla tahsilat',
        description: 'Tahsilat bakiyeden yüksek. Devam edilsin mi?',
        amountLabel: formatTry(collectKurus),
        entityLabel: cust.name
      })
      if (!warn.confirmed) return
    }
    const okConfirm = await confirmAction({
      title: 'Tahsilatı onayla',
      description: `${cust.name} hesabından ${formatTry(collectKurus)} ${
        collect.method === 'CASH' ? 'nakit' : 'kart'
      } tahsilat alınacak.`,
      amountLabel: formatTry(collectKurus),
      entityLabel: cust.name,
      paymentMethodLabel: collect.method === 'CASH' ? 'Nakit' : 'Kart',
      confirmLabel: 'Tahsilatı Onayla'
    })
    if (!okConfirm.confirmed) return
    setBusy(true)
    try {
      const res = await window.api.customers.collect({
        customerId: collect.customerId,
        amount: collectKurus,
        method: collect.method,
        note: collect.note.trim() || undefined
      })
      if (!res.ok) {
        toast({ title: 'Tahsilat başarısız', description: res.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Tahsilat kaydedildi', variant: 'success' })
      setCollectOpen(false)
      setCollect({ customerId: '', amount: '', method: 'CASH', note: '' })
      await load()
      if (detailId === collect.customerId) await openDetail(collect.customerId)
    } finally {
      setBusy(false)
    }
  }

  const deactivate = async () => {
    if (!detail) return
    const conf = await confirmAction({
      title: 'Cariyi pasifleştir',
      entityLabel: detail.name,
      requireReason: true,
      variant: 'destructive',
      confirmLabel: 'Pasifleştir'
    })
    if (!conf.confirmed) return
    const res = await window.api.customers.update({ id: detail.id, isActive: false })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Cari pasifleştirildi', variant: 'success' })
    setDetailId(null)
    await load()
  }

  const addDebt = async () => {
    if (!detail) return
    const conf = await confirmAction({
      title: 'Manuel borç ekle',
      description: 'Borç tutarını onaylayın (TL cinsinden yazın — UI sadeleştirildi: 100 = 100 TL).',
      entityLabel: detail.name,
      requireReason: true,
      reasonLabel: 'Tutar (TL) *',
      reasonPlaceholder: 'Örn. 150',
      confirmLabel: 'Borç Ekle'
    })
    if (!conf.confirmed || !conf.reason) return
    const amount = toKurus(Number(conf.reason.replace(',', '.')))
    if (!(amount > 0)) {
      toast({ title: 'Geçersiz tutar', variant: 'destructive' })
      return
    }
    const res = await window.api.customers.adjust({
      customerId: detail.id,
      amount,
      type: 'DEBIT',
      description: 'Manuel borç'
    })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Borç eklendi', variant: 'success' })
    await openDetail(detail.id)
    await load()
  }

  return (
    <div className="space-y-4 animate-page-fade">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Toplam Cari', value: String(items.filter((c) => c.isActive).length) },
          { label: 'Toplam Alacak', value: formatTry(totalReceivable), mono: true },
          { label: 'Bugünkü Borca Satış', value: formatTry(todayCredit), mono: true },
          { label: 'Bugünkü Tahsilat', value: formatTry(todayCollect), mono: true }
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <div className="text-xs text-muted-foreground">{k.label}</div>
            <div className={cn('mt-1 text-xl font-bold text-navy', k.mono && 'font-mono')}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Cari ara..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button className="pressable" onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" /> Yeni Cari Hesap
        </Button>
        <Button variant="outline" className="pressable" onClick={() => setCollectOpen(true)}>
          <Wallet className="h-4 w-4" /> Tahsilat Al
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left">
            <tr>
              <th className="px-4 py-3">Ad soyad</th>
              <th className="px-4 py-3">Telefon</th>
              <th className="px-4 py-3 text-right">Güncel borç</th>
              <th className="px-4 py-3">Durum</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id} className="border-t border-border">
                <td className="px-4 py-3">
                  <button type="button" className="font-medium text-navy hover:underline" onClick={() => void openDetail(c.id)}>
                    {c.name}
                  </button>
                </td>
                <td className="px-4 py-3">{c.phone ?? '—'}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold">{formatTry(c.balance)}</td>
                <td className="px-4 py-3">
                  <Badge variant={c.isActive ? 'success' : 'secondary'}>{c.isActive ? 'Aktif' : 'Pasif'}</Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button size="sm" variant="outline" className="pressable" onClick={() => void openDetail(c.id)}>
                    Detay
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground">
            {items.length === 0 ? 'Henüz cari hesap yok.' : 'Aramanıza uygun cari bulunamadı.'}
          </div>
        ) : null}
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni Cari Hesap</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Ad soyad *">
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Telefon">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Adres">
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label="Açıklama">
              <Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
            <Field label="Borç limiti (TL)">
              <Input value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Vazgeç
            </Button>
            <Button className="pressable" disabled={busy} onClick={() => void createCustomer()}>
              Cari Hesabı Oluştur
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={collectOpen} onOpenChange={setCollectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tahsilat Al</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Cari">
              <select
                className="h-11 w-full rounded-xl border bg-card px-3"
                value={collect.customerId}
                onChange={(e) => setCollect({ ...collect, customerId: e.target.value })}
              >
                <option value="">Seçin</option>
                {items.filter((c) => c.isActive).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {formatTry(c.balance)}
                  </option>
                ))}
              </select>
            </Field>
            {selectedCollect ? (
              <p className="text-sm text-muted-foreground">
                Güncel borç: <span className="font-mono font-semibold text-navy">{formatTry(selectedCollect.balance)}</span>
                {collectKurus > 0 ? (
                  <>
                    {' '}
                    · Sonrası:{' '}
                    <span className="font-mono font-semibold">
                      {formatTry(Math.max(0, selectedCollect.balance - collectKurus))}
                    </span>
                  </>
                ) : null}
              </p>
            ) : null}
            <Field label="Tutar (TL)">
              <Input value={collect.amount} onChange={(e) => setCollect({ ...collect, amount: e.target.value })} />
            </Field>
            <Field label="Ödeme">
              <select
                className="h-11 w-full rounded-xl border bg-card px-3"
                value={collect.method}
                onChange={(e) => setCollect({ ...collect, method: e.target.value as 'CASH' | 'CARD' })}
              >
                <option value="CASH">Nakit</option>
                <option value="CARD">Kart</option>
              </select>
            </Field>
            <Field label="Açıklama">
              <Input value={collect.note} onChange={(e) => setCollect({ ...collect, note: e.target.value })} />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCollectOpen(false)}>
              Vazgeç
            </Button>
            <Button className="pressable" disabled={busy} onClick={() => void submitCollect()}>
              Tahsilatı Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Drawer
        open={!!detailId}
        onOpenChange={(o) => {
          if (!o) setDetailId(null)
        }}
        title={detail?.name ?? 'Cari Detay'}
        description={detail?.phone ?? undefined}
        size="lg"
        footer={
          detail ? (
            <div className="flex flex-wrap gap-2">
              <Button
                className="pressable"
                onClick={() => {
                  setCollect({ customerId: detail.id, amount: '', method: 'CASH', note: '' })
                  setCollectOpen(true)
                }}
              >
                Tahsilat Al
              </Button>
              <Button variant="outline" className="pressable" onClick={() => void addDebt()}>
                Manuel Borç Ekle
              </Button>
              <Button variant="destructive" className="pressable" onClick={() => void deactivate()}>
                Pasifleştir
              </Button>
            </div>
          ) : null
        }
      >
        {detail ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Güncel borç" value={formatTry(detail.balance)} />
              <Stat label="Durum" value={detail.isActive ? 'Aktif' : 'Pasif'} />
              <Stat
                label="Toplam borca alış"
                value={formatTry(ledger.reduce((s, e) => s + (e.debit || 0), 0))}
              />
              <Stat
                label="Toplam tahsilat"
                value={formatTry(ledger.reduce((s, e) => s + (e.credit || 0), 0))}
              />
            </div>
            <div>
              <h3 className="mb-2 font-semibold text-navy">Hareket geçmişi</h3>
              <div className="space-y-2">
                {ledger.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Hareket yok.</p>
                ) : (
                  ledger.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className="w-full rounded-xl border border-border p-3 text-left text-sm transition hover:border-info"
                      onClick={async () => {
                        if (!e.saleId && !e.sale?.id) return
                        const id = e.saleId || e.sale?.id
                        if (!id) return
                        setSaleOpen(true)
                        setSaleDetail(null)
                        const res = await window.api.sales.get({ id })
                        if (res.ok) setSaleDetail(res.data as Record<string, unknown>)
                      }}
                    >
                      <div className="flex justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-medium">
                            {e.type === 'SALE_DEBIT'
                              ? 'Borca satış'
                              : e.type === 'PAYMENT_CREDIT'
                                ? 'Tahsilat'
                                : e.type}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {formatDateTime(e.createdAt)}
                            {e.sale?.saleNumber ? ` · ${e.sale.saleNumber}` : ''}
                            {e.sale?.tableName
                              ? ` · ${e.sale.tableName}`
                              : e.sale?.source === 'QUICK'
                                ? ' · Hızlı Satış'
                                : ''}
                          </div>
                          {e.sale?.items?.length ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {e.sale.items.slice(0, 4).map((it, idx) => (
                                <div key={idx} className="flex items-center gap-1.5">
                                  <ProductImage
                                    variant="list"
                                    imageUrl={it.imageUrl}
                                    categoryName={it.categoryName}
                                    alt={it.productName}
                                    className="!h-8 !w-8"
                                  />
                                  <span className="text-xs">
                                    {it.productName} ×{it.quantity}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          {e.description ? (
                            <div className="mt-1 text-xs text-muted-foreground">{e.description}</div>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right">
                          {e.debit > 0 ? (
                            <div className="font-mono text-destructive">+{formatTry(e.debit)}</div>
                          ) : null}
                          {e.credit > 0 ? (
                            <div className="font-mono text-success">-{formatTry(e.credit)}</div>
                          ) : null}
                          <div className="text-xs text-muted-foreground">
                            Bakiye {formatTry(e.balanceAfter)}
                          </div>
                          {e.saleId ? (
                            <div className="mt-1 text-[11px] text-info">Detay →</div>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Yükleniyor...</p>
        )}
      </Drawer>

      <Drawer
        open={saleOpen}
        onOpenChange={setSaleOpen}
        title={String(saleDetail?.saleNumber ?? 'Satış Detayı')}
        description={
          saleDetail ? formatDateTime(String(saleDetail.soldAt ?? saleDetail.createdAt)) : undefined
        }
        size="lg"
      >
        {saleDetail ? (
          <SaleDetailBody sale={saleDetail} />
        ) : (
          <p className="text-sm text-muted-foreground">Yükleniyor...</p>
        )}
      </Drawer>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-secondary/40 px-3 py-2">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold text-navy">{value}</div>
    </div>
  )
}
