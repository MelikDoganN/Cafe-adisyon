import * as React from 'react'
import { useNavigate } from 'react-router-dom'
import { Banknote, CreditCard, Receipt, Wallet } from 'lucide-react'
import { formatTry } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import { paymentMethodLabel, saleStatusLabel, refundTypeLabel, refundMethodLabel } from '@shared/labels'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { ProductImage } from '@/components/ProductImage'
import { PageHeader, PageShell } from '@/components/layout/PageShell'
import { StatCard } from '@/components/ui/stat-card'

type OpenOrder = {
  id: string
  tableId?: string | null
  tableName?: string | null
  total: number
  orderNumber: string
}

type SaleDetailRow = {
  saleId: string
  saleNumber: string
  tableName?: string | null
  orderNumber?: string | null
  openedAt?: string | null
  closedAt?: string | null
  soldAt: string
  durationLabel?: string
  itemCount: number
  subtotal: number
  discountAmount: number
  total: number
  paymentMethods: string[]
  customerName?: string | null
}

export function DayEndPage() {
  const { toast } = useToast()
  const navigate = useNavigate()
  const [summary, setSummary] = React.useState<Record<string, unknown> | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [now, setNow] = React.useState(() => new Date())
  const [saleDetail, setSaleDetail] = React.useState<Record<string, unknown> | null>(null)
  const [saleOpen, setSaleOpen] = React.useState(false)
  const [success, setSuccess] = React.useState<{
    dayEndNumber: string
    net: number
    expectedCash: number
  } | null>(null)

  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const load = React.useCallback(async () => {
    const res = await window.api.dayEnd.preview()
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    setSummary(res.data as Record<string, unknown>)
  }, [toast])

  React.useEffect(() => {
    void load()
  }, [load])

  const openSale = async (saleId: string) => {
    setSaleOpen(true)
    setSaleDetail(null)
    const res = await window.api.sales.get({ id: saleId })
    if (res.ok) setSaleDetail(res.data as Record<string, unknown>)
    else toast({ title: 'Satış yüklenemedi', description: res.error, variant: 'destructive' })
  }

  const finalize = async () => {
    const openOrders = (summary?.openOrders as OpenOrder[] | undefined)?.length ?? 0
    if (openOrders > 0) {
      toast({
        title: 'Açık adisyon var',
        description: 'Gün sonu tamamlanamaz. Önce masaları kapatın.',
        variant: 'destructive'
      })
      return
    }
    const conf = await confirmAction({
      title: 'Gün Sonunu Onayla',
      description:
        'Bu dönem kapatılacak ve geçmiş gün sonlarına eklenecektir. İşlem geri alınamaz.',
      amountLabel: formatTry(Number(summary?.net ?? 0)),
      entityLabel: `Nakit ${formatTry(Number(summary?.cash ?? 0))} · Kart ${formatTry(
        Number(summary?.card ?? 0)
      )} · Cari ${formatTry(Number(summary?.credit ?? 0))}`,
      paymentMethodLabel: `Tahsilat ${formatTry(Number(summary?.customerReceipts ?? 0))} · İade ${formatTry(
        Number(summary?.refundTotal ?? 0)
      )} · Masraf ${formatTry(Number(summary?.expenseTotal ?? 0))} · Beklenen nakit ${formatTry(
        Number(summary?.expectedCash ?? 0)
      )}`,
      confirmLabel: 'Gün Sonunu Onayla',
      variant: 'destructive'
    })
    if (!conf.confirmed) return
    setBusy(true)
    const res = await window.api.dayEnd.finalize({})
    setBusy(false)
    if (!res.ok) {
      toast({ title: 'Gün sonu tamamlanamadı', description: res.error, variant: 'destructive' })
      return
    }
    const closure = res.data as { id?: string }
    setSuccess({
      dayEndNumber: (closure.id ?? '').slice(-6).toUpperCase() || '——',
      net: Number(summary?.net ?? 0),
      expectedCash: Number(summary?.expectedCash ?? 0)
    })
    void load()
  }

  if (!summary) return <div className="text-muted-foreground">Gün sonu hesaplanıyor...</div>

  const openOrders = (summary.openOrders as OpenOrder[]) ?? []
  const tableRows = (summary.tableSalesDetail as SaleDetailRow[]) ?? []
  const quickRows = (summary.quickSalesDetail as SaleDetailRow[]) ?? []
  const cashSummary = (summary.cashSummary as Record<string, number>) ?? {}
  const canFinalize = openOrders.length === 0 && !busy

  return (
    <PageShell className="space-y-4">
      <PageHeader
        title="Gün Sonu"
        description="Önceki kapanıştan şu ana kadar dönem özeti"
        meta={<span className="font-mono tabular-nums">{formatDateTime(now)}</span>}
        actions={
          <>
            <Button onClick={() => void load()} variant="outline">
              Yenile
            </Button>
            <Button disabled={!canFinalize} className="pressable" onClick={() => void finalize()}>
              Gün Sonunu Tamamla
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                const res = await window.api.reports.exportPdf({ type: 'dayend' })
                if (!res.ok) {
                  if (res.code === 'CANCELLED' || res.error.includes('iptal')) {
                    toast({ title: 'Kayıt iptal edildi' })
                    return
                  }
                  toast({ title: 'PDF hatası', description: res.error, variant: 'destructive' })
                  return
                }
                toast({
                  title: 'PDF kaydedildi',
                  description: (res.data as { path: string }).path,
                  variant: 'success'
                })
              }}
            >
              PDF
            </Button>
          </>
        }
      />

      <Card className="rounded-[14px] shadow-soft">
        <CardContent className="grid gap-2 p-5 text-sm md:grid-cols-2">
          <div>
            <span className="text-muted-foreground">Dönem başlangıcı: </span>
            <span className="font-medium">{formatDateTime(String(summary.periodStart))}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Kapanış zamanı (şu an): </span>
            <span className="font-medium">{formatDateTime(String(summary.periodEnd))}</span>
          </div>
        </CardContent>
      </Card>

      {openOrders.length > 0 ? (
        <Card className="rounded-[14px] border-warning shadow-soft">
          <CardContent className="space-y-2 p-5 text-sm">
            <p className="font-medium text-warning">
              Gün sonu tamamlanamaz. {openOrders.length} açık adisyon var (0 TL dahil).
            </p>
            <ul className="space-y-1">
              {openOrders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className="text-left font-medium text-navy underline-offset-2 hover:underline"
                    onClick={() => navigate('/masalar')}
                  >
                    {o.tableName || o.orderNumber} · {formatTry(o.total)}
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Net Satış" value={formatTry(Number(summary.net) || 0)} tone="violet" icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Nakit" value={formatTry(Number(summary.cash) || 0)} tone="teal" icon={<Banknote className="h-5 w-5" />} />
        <StatCard label="Kart" value={formatTry(Number(summary.card) || 0)} tone="blue" icon={<CreditCard className="h-5 w-5" />} />
        <StatCard label="Cari" value={formatTry(Number(summary.credit) || 0)} tone="gold" />
        <StatCard label="Cari Tahsilat" value={formatTry(Number(summary.customerReceipts) || 0)} tone="teal" />
        <StatCard label="İade" value={formatTry(Number(summary.refundTotal) || 0)} tone="rose" icon={<Receipt className="h-5 w-5" />} />
        {Number(summary.priorPeriodRefundTotal) > 0 ? (
          <StatCard
            label="Geçmiş dönem iadesi"
            value={formatTry(Number(summary.priorPeriodRefundTotal) || 0)}
            tone="gold"
            icon={<Receipt className="h-5 w-5" />}
          />
        ) : null}
        <StatCard label="Masraf" value={formatTry(Number(summary.expenseTotal) || 0)} tone="coral" />
        <StatCard label="Beklenen Nakit" value={formatTry(Number(summary.expectedCash) || 0)} tone="teal" />
      </div>

      <Section title="Masa satışları">
        <DetailTable
          rows={tableRows}
          empty="Bu dönemde masa satışı yok."
          onOpen={(id) => void openSale(id)}
          kind="table"
        />
      </Section>

      <Section title="Hızlı satışlar">
        <DetailTable
          rows={quickRows}
          empty="Bu dönemde hızlı satış yok."
          onOpen={(id) => void openSale(id)}
          kind="quick"
        />
      </Section>

      <Section title="Kasa özeti">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['Nakit satış', cashSummary.cashSales],
              ['Nakit cari tahsilat', cashSummary.cashCustomerReceipts],
              ['Para girişleri', cashSummary.cashIn],
              ['Masraflar', cashSummary.expenses],
              ['Para çıkışları', cashSummary.cashOut],
              ['Nakit iadeler', cashSummary.cashRefunds],
              ['Beklenen nakit', cashSummary.expectedCash]
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="flex justify-between rounded-lg border px-3 py-2 text-sm">
              <span>{label}</span>
              <span className="font-mono font-semibold">{formatTry(Number(value) || 0)}</span>
            </div>
          ))}
        </div>
      </Section>

      <Drawer
        open={saleOpen}
        onOpenChange={setSaleOpen}
        title={String(saleDetail?.saleNumber ?? 'Satış Detayı')}
        description={
          saleDetail
            ? `${String(saleDetail.tableName || (saleDetail.source === 'QUICK' ? 'Hızlı Satış' : 'Satış'))} · ${formatDateTime(String(saleDetail.soldAt))} · ${saleStatusLabel(String(saleDetail.status ?? 'COMPLETED'))}`
            : undefined
        }
        size="md"
        footer={
          saleDetail ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  const res = await window.api.print.receipt({
                    saleId: String(saleDetail.id),
                    isCopy: true
                  })
                  if (!res.ok)
                    toast({ title: 'Yazdırılamadı', description: res.error, variant: 'destructive' })
                  else toast({ title: 'Fiş gönderildi', variant: 'success' })
                }}
              >
                Fişi Yazdır
              </Button>
              <Button
                variant="outline"
                onClick={async () => {
                  const res = await window.api.reports.exportPdf({
                    type: 'sales',
                    saleId: String(saleDetail.id)
                  })
                  if (res.ok) toast({ title: 'PDF kaydedildi', variant: 'success' })
                  else toast({ title: 'PDF hatası', description: res.error, variant: 'destructive' })
                }}
              >
                PDF
              </Button>
            </div>
          ) : null
        }
      >
        {saleDetail ? <SaleDetailBody sale={saleDetail} /> : <p className="text-sm text-muted-foreground">Yükleniyor...</p>}
      </Drawer>

      <Dialog open={!!success} onOpenChange={(o) => !o && setSuccess(null)}>
        <DialogContent className="max-w-md rounded-modal">
          <DialogHeader>
            <DialogTitle>Gün sonu tamamlandı</DialogTitle>
          </DialogHeader>
          {success ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Gün sonu no</span>
                <span className="font-semibold text-navy">{success.dayEndNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Net satış</span>
                <span className="font-mono font-semibold">{formatTry(success.net)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Beklenen nakit</span>
                <span className="font-mono font-semibold">{formatTry(success.expectedCash)}</span>
              </div>
              <p className="pt-2 text-xs text-muted-foreground">
                Kasa hareketleri bu güne arşivlendi. Yeni dönem sıfırdan başlar.
              </p>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => navigate('/kasa')}>
              Kasa Hareketleri
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                const res = await window.api.reports.exportPdf({ type: 'dayend' })
                if (res.ok) toast({ title: 'PDF kaydedildi', variant: 'success' })
              }}
            >
              PDF
            </Button>
            <Button className="pressable" onClick={() => setSuccess(null)}>
              Tamam
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function DetailTable({
  rows,
  empty,
  onOpen,
  kind
}: {
  rows: SaleDetailRow[]
  empty: string
  onOpen: (id: string) => void
  kind: 'table' | 'quick'
}) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            {kind === 'table' ? <th className="py-2 pr-2">Masa</th> : <th className="py-2 pr-2">No</th>}
            <th className="py-2 pr-2">Açılış</th>
            <th className="py-2 pr-2">Kapanış</th>
            <th className="py-2 pr-2">Süre</th>
            <th className="py-2 pr-2">Ürün</th>
            <th className="py-2 pr-2 text-right">Net</th>
            <th className="py-2 pr-2">Ödeme</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.saleId} className="border-t border-border">
              <td className="py-2 pr-2 font-medium">
                {kind === 'table' ? r.tableName || r.orderNumber || '—' : r.saleNumber}
              </td>
              <td className="py-2 pr-2 text-xs text-muted-foreground">
                {r.openedAt ? formatDateTime(r.openedAt) : '—'}
              </td>
              <td className="py-2 pr-2 text-xs text-muted-foreground">
                {formatDateTime(r.closedAt || r.soldAt)}
              </td>
              <td className="py-2 pr-2">{r.durationLabel || '—'}</td>
              <td className="py-2 pr-2">{r.itemCount}</td>
              <td className="py-2 pr-2 text-right font-mono font-semibold">{formatTry(r.total)}</td>
              <td className="py-2 pr-2 text-xs">
                {r.paymentMethods.map(paymentMethodLabel).join(', ') || '—'}
              </td>
              <td className="py-2 text-right">
                <Button size="sm" variant="outline" onClick={() => onOpen(r.saleId)}>
                  Detay
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function SaleDetailBody({
  sale,
  periodEnd
}: {
  sale: Record<string, unknown>
  /** Eski gün sonu dönemi bitişi — sonradan iade/iptal rozeti için */
  periodEnd?: string | null
}) {
  const items =
    (sale.items as Array<{
      productName: string
      categoryName?: string | null
      imageUrl?: string | null
      quantity: number
      unitPrice: number
      lineTotal: number
      note?: string | null
      returnedQuantity?: number
      discountAmount?: number
    }>) ?? []
  const payments = (sale.payments as Array<{ method: string; amount: number }>) ?? []
  const refunds =
    (sale.refunds as Array<{
      refundNumber?: string
      type: string
      amount: number
      reason: string
      refundMethod?: string
      isPriorPeriod?: boolean
      createdAt: string
      items?: Array<{ productNameSnapshot?: string | null; quantity: number; amount: number }>
    }>) ?? []

  const status = String(sale.status ?? '')
  let laterBadge: string | null = null
  if (periodEnd) {
    const pe = new Date(periodEnd).getTime()
    const later = refunds.some((r) => new Date(r.createdAt).getTime() > pe)
    if (later) {
      if (status === 'CANCELLED') laterBadge = 'Sonradan İptal'
      else if (status === 'REFUNDED') laterBadge = 'Sonradan Tam İade'
      else if (status === 'PARTIALLY_REFUNDED') laterBadge = 'Sonradan Kısmi İade'
    }
  }

  return (
    <div className="space-y-4 text-sm">
      {laterBadge ? (
        <div className="inline-flex rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-200">
          {laterBadge}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        <div>
          Kaynak:{' '}
          <strong>
            {String(sale.tableName || (sale.source === 'QUICK' ? 'Hızlı Satış' : sale.source))}
          </strong>
        </div>
        <div>
          No: <strong>{String(sale.saleNumber)}</strong>
        </div>
        <div>
          Durum: <strong>{saleStatusLabel(status)}</strong>
        </div>
        <div>
          Açılış:{' '}
          <strong>
            {sale.openedAt ? formatDateTime(String(sale.openedAt)) : formatDateTime(String(sale.soldAt))}
          </strong>
        </div>
        <div>
          Kapanış:{' '}
          <strong>
            {sale.closedAt ? formatDateTime(String(sale.closedAt)) : formatDateTime(String(sale.soldAt))}
          </strong>
        </div>
        <div>
          Ara:{' '}
          <strong className="font-mono">{formatTry(Number(sale.subtotal) || 0)}</strong>
        </div>
        <div>
          İndirim:{' '}
          <strong className="font-mono">{formatTry(Number(sale.discountAmount) || 0)}</strong>
        </div>
        <div>
          Toplam: <strong className="font-mono">{formatTry(Number(sale.total) || 0)}</strong>
        </div>
        {sale.customer ? (
          <div>
            Cari: <strong>{String((sale.customer as { name?: string }).name)}</strong>
          </div>
        ) : null}
      </div>
      <div className="space-y-2">
        <h4 className="font-semibold text-navy">Ürünler</h4>
        {items.map((it, i) => (
          <div key={i} className="flex items-start gap-3 rounded-xl border border-border p-2">
            <ProductImage
              variant="list"
              imageUrl={it.imageUrl}
              categoryName={it.categoryName}
              alt={it.productName}
            />
            <div className="min-w-0 flex-1">
              <div className="font-medium">{it.productName}</div>
              <div className="text-xs text-muted-foreground">
                {it.quantity} × {formatTry(it.unitPrice)}
                {it.returnedQuantity ? ` · iade ${it.returnedQuantity}` : ''}
              </div>
              {it.note ? <div className="text-xs text-accent">{it.note}</div> : null}
            </div>
            <div className="font-mono font-semibold">{formatTry(it.lineTotal)}</div>
          </div>
        ))}
      </div>
      <div>
        <h4 className="mb-1 font-semibold text-navy">Ödemeler</h4>
        {payments.map((p, i) => (
          <div key={i} className="flex justify-between">
            <span>{paymentMethodLabel(p.method)}</span>
            <span className="font-mono">{formatTry(p.amount)}</span>
          </div>
        ))}
      </div>
      {refunds.length > 0 ? (
        <div className="space-y-2">
          <h4 className="font-semibold text-navy">İade / İptal Kayıtları</h4>
          {refunds.map((r, i) => (
            <div key={i} className="rounded-xl border border-border p-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="font-medium">
                  {r.refundNumber ?? '—'} · {refundTypeLabel(r.type)}
                </span>
                <span className="font-mono">{formatTry(r.amount)}</span>
              </div>
              <div className="text-muted-foreground">
                {formatDateTime(r.createdAt)}
                {r.refundMethod ? ` · ${refundMethodLabel(r.refundMethod)}` : ''}
                {r.isPriorPeriod ? ' · geçmiş dönem' : ''}
              </div>
              <div>{r.reason}</div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
