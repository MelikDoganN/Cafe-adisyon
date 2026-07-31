import * as React from 'react'
import { ArrowDownLeft, ArrowUpRight, Receipt, Wallet } from 'lucide-react'
import { formatTry, toKurus } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import { cashMovementTypeLabel, paymentMethodLabel } from '@shared/labels'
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
import { useToast } from '@/components/ui/toaster'
import { confirmAction } from '@/stores/confirm-store'
import { PageHeader, PageShell } from '@/components/layout/PageShell'
import { StatCard } from '@/components/ui/stat-card'

type Movement = {
  id: string
  type: string
  amount: number
  category: string | null
  description: string | null
  createdAt: string
}

type Kpis = {
  cashIn: number
  cashOut: number
  expense: number
  netCash: number
}

const EXPENSE_CATS = ['Market', 'Temizlik', 'Personel', 'Bakım', 'Fatura', 'Diğer'] as const

export function CashPage() {
  const { toast } = useToast()
  const [movements, setMovements] = React.useState<Movement[]>([])
  const [kpis, setKpis] = React.useState<Kpis>({
    cashIn: 0,
    cashOut: 0,
    expense: 0,
    netCash: 0
  })
  const [periodStart, setPeriodStart] = React.useState<string | null>(null)
  const [typeFilter, setTypeFilter] = React.useState('all')
  const [methodFilter, setMethodFilter] = React.useState('all')
  const [startDate, setStartDate] = React.useState('')
  const [endDate, setEndDate] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [dialog, setDialog] = React.useState<'in' | 'out' | 'expense' | null>(null)
  const [amount, setAmount] = React.useState('')
  const [note, setNote] = React.useState('')
  const [expenseCat, setExpenseCat] = React.useState<string>(EXPENSE_CATS[0])
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    const m = await window.api.cash.movements({
      pageSize: 200,
      activePeriodOnly: true,
      type: typeFilter === 'all' ? undefined : typeFilter,
      paymentMethod: methodFilter === 'all' ? undefined : methodFilter,
      start: startDate ? new Date(startDate).toISOString() : undefined,
      end: endDate ? new Date(`${endDate}T23:59:59`).toISOString() : undefined,
      q: search.trim() || undefined
    })
    if (!m.ok) return
    const data = m.data as {
      items: Movement[]
      periodStart?: string | null
      kpis?: Kpis
    }
    setMovements(data.items)
    if (data.kpis) setKpis(data.kpis)
    setPeriodStart(data.periodStart ?? null)
  }, [typeFilter, methodFilter, startDate, endDate, search])

  React.useEffect(() => {
    void load()
  }, [load])

  const submit = async () => {
    const kurus = toKurus(Number(amount.replace(',', '.') || 0))
    if (kurus <= 0) {
      toast({ title: 'Geçerli tutar girin', variant: 'destructive' })
      return
    }
    const type = dialog === 'in' ? 'CASH_IN' : dialog === 'out' ? 'CASH_OUT' : 'EXPENSE'
    const label = dialog === 'in' ? 'Para girişi' : dialog === 'out' ? 'Para çıkışı' : 'Masraf'
    const conf = await confirmAction({
      title: `${label} onayla`,
      amountLabel: formatTry(kurus),
      description: note.trim() || (dialog === 'expense' ? expenseCat : undefined),
      confirmLabel: 'Kaydet'
    })
    if (!conf.confirmed) return
    setBusy(true)
    try {
      const res = await window.api.cash.addMovement({
        type,
        amount: kurus,
        category: dialog === 'expense' ? expenseCat : undefined,
        description:
          dialog === 'expense'
            ? `${expenseCat}${note.trim() ? ` — ${note.trim()}` : ''}`
            : note.trim() || label
      })
      if (!res.ok) {
        toast({ title: 'Hata', description: res.error, variant: 'destructive' })
        return
      }
      toast({ title: 'Hareket kaydedildi', variant: 'success' })
      setDialog(null)
      setAmount('')
      setNote('')
      await load()
    } finally {
      setBusy(false)
    }
  }

  const methodOf = (m: Movement) => {
    const cat = (m.category || '').toUpperCase()
    if (cat === 'CASH' || cat === 'CARD' || cat === 'CREDIT') return paymentMethodLabel(cat)
    if (m.type === 'CASH_IN' || m.type === 'CASH_OUT' || m.type === 'EXPENSE') return 'Nakit'
    return '—'
  }

  return (
    <PageShell className="space-y-4">
      <PageHeader
        title="Kasa Hareketleri"
        description="Aktif dönemin nakit giriş ve çıkışları"
        meta={
          periodStart ? (
            <span>Dönem başlangıcı: {formatDateTime(periodStart)}</span>
          ) : (
            <span>Henüz hareket yok — yeni dönem</span>
          )
        }
        actions={
          <>
            <Button className="pressable" onClick={() => setDialog('in')}>
              Para Girişi
            </Button>
            <Button variant="outline" className="pressable" onClick={() => setDialog('out')}>
              Para Çıkışı
            </Button>
            <Button variant="outline" className="pressable" onClick={() => setDialog('expense')}>
              Masraf Ekle
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          label="Nakit Giriş"
          value={formatTry(kpis.cashIn)}
          tone="teal"
          icon={<ArrowDownLeft className="h-5 w-5" />}
          className="animate-card-in"
        />
        <StatCard
          label="Nakit Çıkış"
          value={formatTry(kpis.cashOut)}
          tone="rose"
          icon={<ArrowUpRight className="h-5 w-5" />}
          className="animate-card-in"
        />
        <StatCard
          label="Masraf"
          value={formatTry(kpis.expense)}
          tone="coral"
          icon={<Receipt className="h-5 w-5" />}
          className="animate-card-in"
        />
        <StatCard
          label="Net Nakit"
          value={formatTry(kpis.netCash)}
          tone="navy"
          icon={<Wallet className="h-5 w-5" />}
          className="animate-card-in"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-[220px]"
          placeholder="Ara..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="h-11 rounded-[14px] border border-border bg-card px-3 text-sm"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
        >
          <option value="all">Hareket türü</option>
          <option value="SALE_RECEIPT">Satış tahsilatı</option>
          <option value="CUSTOMER_RECEIPT">Cari tahsilat</option>
          <option value="CASH_IN">Para girişi</option>
          <option value="CASH_OUT">Para çıkışı</option>
          <option value="EXPENSE">Masraf</option>
          <option value="REFUND">İade</option>
        </select>
        <select
          className="h-11 rounded-[14px] border border-border bg-card px-3 text-sm"
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
        >
          <option value="all">Ödeme yöntemi</option>
          <option value="CASH">Nakit</option>
          <option value="CARD">Kart</option>
        </select>
        <Input
          type="date"
          className="w-auto"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
        <Input
          type="date"
          className="w-auto"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
        />
      </div>

      <div className="overflow-hidden rounded-[14px] border border-border bg-card shadow-soft">
        <table className="data-table">
          <thead>
            <tr>
              <th>Tarih</th>
              <th>Tür</th>
              <th>Açıklama</th>
              <th>Ödeme</th>
              <th className="text-right">Giriş</th>
              <th className="text-right">Çıkış</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.id}>
                <td className="text-muted-foreground">{formatDateTime(m.createdAt)}</td>
                <td className="font-medium">{cashMovementTypeLabel(m.type)}</td>
                <td className="max-w-[280px] truncate">
                  {m.description ?? '—'}
                  {m.category && !['CASH', 'CARD', 'CREDIT'].includes(m.category.toUpperCase())
                    ? ` · ${m.category}`
                    : ''}
                </td>
                <td className="text-muted-foreground">{methodOf(m)}</td>
                <td className="text-right font-mono text-success">
                  {m.amount > 0 ? formatTry(m.amount) : '—'}
                </td>
                <td className="text-right font-mono text-destructive">
                  {m.amount < 0 ? formatTry(Math.abs(m.amount)) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {movements.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground">
            Aktif dönemde kasa hareketi yok. Yeni satış veya kasa işlemi burada görünecek.
          </div>
        ) : null}
      </div>

      <Dialog
        open={dialog !== null}
        onOpenChange={(o) => {
          if (!o) setDialog(null)
        }}
      >
        <DialogContent className="max-w-md rounded-modal">
          <DialogHeader>
            <DialogTitle>
              {dialog === 'in' ? 'Para Girişi' : dialog === 'out' ? 'Para Çıkışı' : 'Masraf Ekle'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5">
            {dialog === 'expense' ? (
              <div className="space-y-1.5">
                <Label>Masraf kategorisi</Label>
                <select
                  className="h-11 w-full rounded-[14px] border bg-card px-3"
                  value={expenseCat}
                  onChange={(e) => setExpenseCat(e.target.value)}
                >
                  {EXPENSE_CATS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label>Tutar (TL)</Label>
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Açıklama</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Vazgeç
            </Button>
            <Button className="pressable" disabled={busy} onClick={() => void submit()}>
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}
