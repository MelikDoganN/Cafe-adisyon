import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import { formatTry } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import {
  cashMovementTypeLabel,
  paymentMethodLabel,
  saleStatusLabel
} from '@shared/labels'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Drawer } from '@/components/ui/drawer'
import { ProductImage } from '@/components/ProductImage'
import { SaleDetailBody } from '@/pages/DayEndPage'
import { useToast } from '@/components/ui/toaster'
import { cn } from '@/lib/utils'
import {
  methodAmount,
  saleHasMethod,
  type DetailReference,
  type SnapshotMovement,
  type SnapshotRefund,
  type SnapshotSale
} from './types'

type Props = {
  summary: Record<string, unknown>
  cashMovements: SnapshotMovement[]
}

type FinancialKind =
  | 'net'
  | 'cash'
  | 'card'
  | 'credit'
  | 'receipts'
  | 'refund'
  | 'expense'
  | 'expected'

const KPI: Array<{
  key: FinancialKind
  label: string
  field: string
  tone: string
}> = [
  { key: 'net', label: 'Net Satış', field: 'net', tone: 'kpi-net' },
  { key: 'cash', label: 'Nakit', field: 'cash', tone: 'kpi-cash' },
  { key: 'card', label: 'Kart', field: 'card', tone: 'kpi-card' },
  { key: 'credit', label: 'Cari', field: 'credit', tone: 'kpi-credit' },
  { key: 'receipts', label: 'Tahsilat', field: 'customerReceipts', tone: 'kpi-receipts' },
  { key: 'refund', label: 'İade', field: 'refundTotal', tone: 'kpi-refund' },
  { key: 'expense', label: 'Masraf', field: 'expenseTotal', tone: 'kpi-expense' },
  { key: 'expected', label: 'Beklenen Nakit', field: 'expectedCash', tone: 'kpi-expected' }
]

export function DayEndDetailPanel({ summary, cashMovements }: Props) {
  const { toast } = useToast()
  const tables = (summary.tableSalesDetail as SnapshotSale[]) ?? []
  const quick = (summary.quickSalesDetail as SnapshotSale[]) ?? []
  const refunds = (summary.refundDetails as SnapshotRefund[]) ?? []
  const cashSummary = (summary.cashSummary as Record<string, number>) ?? {}
  const movements =
    cashMovements.length > 0
      ? cashMovements
      : ((summary.movements as SnapshotMovement[] | undefined) ?? [])

  const [expandedTable, setExpandedTable] = React.useState<string | null>(null)
  const [expandedQuick, setExpandedQuick] = React.useState<string | null>(null)
  const [financial, setFinancial] = React.useState<DetailReference | null>(null)
  const [movementDetail, setMovementDetail] = React.useState<SnapshotMovement | null>(null)
  const [refundDetail, setRefundDetail] = React.useState<SnapshotRefund | null>(null)
  const [saleId, setSaleId] = React.useState<string | null>(null)
  const [sale, setSale] = React.useState<Record<string, unknown> | null>(null)

  const openSale = async (id: string) => {
    setSaleId(id)
    setSale(null)
    const res = await window.api.sales.get({ id })
    if (res.ok) setSale(res.data as Record<string, unknown>)
    else
      toast({
        title: 'Satış yüklenemedi',
        description: res.error,
        variant: 'destructive'
      })
  }

  const openMovement = (m: SnapshotMovement) => {
    if (m.saleId) {
      void openSale(m.saleId)
      return
    }
    if (m.refundId) {
      const r = refunds.find((x) => x.id === m.refundId)
      if (r) {
        setRefundDetail(r)
        return
      }
      if (m.saleId) {
        void openSale(m.saleId)
        return
      }
    }
    if (m.type === 'CUSTOMER_RECEIPT' || m.type === 'EXPENSE' || m.type === 'CASH_IN' || m.type === 'CASH_OUT') {
      setMovementDetail(m)
      return
    }
    toast({
      title: 'Detay yok',
      description: 'Bu eski kayıt için ayrıntılı bağlantı bulunmuyor.',
      variant: 'destructive'
    })
  }

  let running = 0
  const withBalance = movements.map((m) => {
    running += Number(m.amount)
    return { ...m, balance: running }
  })

  return (
    <div className="space-y-5 text-sm">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {KPI.map((k) => (
          <button
            key={k.key}
            type="button"
            className={cn(
              'group relative rounded-[14px] border px-3 py-2.5 text-left transition-all duration-150 cafe-ease',
              'hover:-translate-y-0.5 hover:shadow-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              'active:scale-[0.99] cursor-pointer',
              k.tone
            )}
            aria-label={`${k.label} detayını aç`}
            onClick={() => setFinancial({ type: 'FINANCIAL', kind: k.key })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setFinancial({ type: 'FINANCIAL', kind: k.key })
              }
            }}
          >
            <div className="flex items-start justify-between gap-1">
              <div className="text-xs font-medium text-muted-foreground">{k.label}</div>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint transition-transform duration-150 group-hover:translate-x-[3px]" />
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold text-navy">
              {formatTry(Number(summary[k.field]) || 0)}
            </div>
          </button>
        ))}
      </div>

      <section>
        <h4 className="mb-2 font-semibold text-navy">Kasa özeti</h4>
        {withBalance.length === 0 ? (
          <p className="text-muted-foreground">Bu dönemde arşivlenmiş kasa hareketi yok.</p>
        ) : (
          <div className="rounded-[14px] border border-border overflow-hidden">
            <table className="data-table w-full table-fixed">
              <thead>
                <tr>
                  <th className="w-[22%]">Tarih</th>
                  <th className="w-[18%]">Tür</th>
                  <th className="w-[28%]">Açıklama</th>
                  <th className="w-[12%] text-right">Giriş</th>
                  <th className="w-[12%] text-right">Çıkış</th>
                  <th className="w-8"></th>
                </tr>
              </thead>
              <tbody>
                {withBalance.map((m) => (
                  <tr
                    key={m.id}
                    className="clickable group cursor-pointer"
                    onClick={() => openMovement(m)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openMovement(m)
                      }
                    }}
                  >
                    <td className="truncate text-xs text-muted-foreground">
                      {formatDateTime(m.createdAt)}
                    </td>
                    <td className="truncate">{cashMovementTypeLabel(m.type)}</td>
                    <td className="truncate" title={m.description ?? undefined}>
                      {m.description ?? '—'}
                    </td>
                    <td className="text-right font-mono text-success">
                      {m.amount > 0 ? formatTry(m.amount) : '—'}
                    </td>
                    <td className="text-right font-mono text-destructive">
                      {m.amount < 0 ? formatTry(Math.abs(m.amount)) : '—'}
                    </td>
                    <td className="text-right">
                      <ChevronRight className="ml-auto h-4 w-4 text-faint opacity-0 transition-all group-hover:translate-x-[3px] group-hover:opacity-100" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h4 className="mb-2 font-semibold text-navy">
          Kapanan Masalar ({tables.length})
        </h4>
        <div className="space-y-2">
          {tables.map((t) => {
            const open = expandedTable === t.saleId
            return (
              <div
                key={t.saleId}
                className="overflow-hidden rounded-[14px] border border-border bg-card/90 shadow-soft"
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-secondary/50 active:scale-[0.99]"
                  onClick={() => setExpandedTable(open ? null : t.saleId)}
                  aria-expanded={open}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-navy">
                      {t.tableName || 'Masa'}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {t.saleNumber}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {t.openedAt ? formatDateTime(t.openedAt).split(' ').pop() : '—'} →{' '}
                      {t.closedAt ? formatDateTime(t.closedAt).split(' ').pop() : '—'}
                      {t.durationLabel ? ` · ${t.durationLabel}` : ''} · {t.itemCount} ürün ·{' '}
                      {t.paymentMethods.map(paymentMethodLabel).join(', ')}
                    </div>
                  </div>
                  <div className="shrink-0 font-mono font-semibold text-navy">
                    {formatTry(t.total)}
                  </div>
                  <ChevronRight
                    className={cn(
                      'h-4 w-4 shrink-0 text-faint transition-transform duration-200',
                      open && 'rotate-90'
                    )}
                  />
                </button>
                {open ? (
                  <div className="accordion-panel space-y-3 border-t border-border px-3 py-3">
                    <SaleSnapshotBody sale={t} />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation()
                          void openSale(t.saleId)
                        }}
                      >
                        Tam detay
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await window.api.print.receipt({ saleId: t.saleId, isCopy: true })
                          if (res.ok) toast({ title: 'Fiş gönderildi', variant: 'success' })
                          else
                            toast({
                              title: 'Yazdırılamadı',
                              description: res.error,
                              variant: 'destructive'
                            })
                        }}
                      >
                        Fişi Yazdır
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await window.api.reports.exportPdf({
                            type: 'sales',
                            saleId: t.saleId
                          })
                          if (res.ok) toast({ title: 'PDF kaydedildi', variant: 'success' })
                        }}
                      >
                        PDF
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
          {tables.length === 0 ? (
            <p className="text-muted-foreground">Bu dönemde kapanan masa yok.</p>
          ) : null}
        </div>
      </section>

      <section>
        <h4 className="mb-2 font-semibold text-navy">Hızlı Satışlar ({quick.length})</h4>
        <div className="space-y-2">
          {quick.map((q) => {
            const open = expandedQuick === q.saleId
            return (
              <div
                key={q.saleId}
                className="overflow-hidden rounded-[14px] border border-border bg-card/90 shadow-soft"
              >
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-secondary/50 active:scale-[0.99]"
                  onClick={() => setExpandedQuick(open ? null : q.saleId)}
                  aria-expanded={open}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-navy">{q.saleNumber}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDateTime(q.closedAt || q.soldAt)} · {q.itemCount} ürün ·{' '}
                      {q.paymentMethods.map(paymentMethodLabel).join(', ')}
                    </div>
                  </div>
                  <div className="font-mono font-semibold">{formatTry(q.total)}</div>
                  <ChevronRight
                    className={cn(
                      'h-4 w-4 text-faint transition-transform',
                      open && 'rotate-90'
                    )}
                  />
                </button>
                {open ? (
                  <div className="accordion-panel space-y-3 border-t px-3 py-3">
                    <SaleSnapshotBody sale={q} />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => void openSale(q.saleId)}>
                        Tam detay
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await window.api.print.receipt({
                            saleId: q.saleId,
                            isCopy: true
                          })
                          if (res.ok) toast({ title: 'Fiş gönderildi', variant: 'success' })
                          else
                            toast({
                              title: 'Yazdırılamadı',
                              description: res.error,
                              variant: 'destructive'
                            })
                        }}
                      >
                        Fişi Yazdır
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
          {quick.length === 0 ? (
            <p className="text-muted-foreground">Bu dönemde hızlı satış yok.</p>
          ) : null}
        </div>
      </section>

      {(refunds.length > 0 ||
        movements.some((m) => m.type === 'EXPENSE')) && (
        <section>
          <h4 className="mb-2 font-semibold text-navy">İadeler ve masraflar</h4>
          <div className="space-y-2">
            {refunds.map((r) => (
              <button
                key={r.id}
                type="button"
                className="flex w-full items-center justify-between rounded-[14px] border px-3 py-2.5 text-left hover:bg-secondary/50"
                onClick={() => setRefundDetail(r)}
              >
                <div>
                  <div className="font-medium">İade · {r.saleNumber}</div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(r.createdAt)} · {r.reason}
                  </div>
                </div>
                <span className="font-mono text-destructive">{formatTry(r.amount)}</span>
              </button>
            ))}
            {movements
              .filter((m) => m.type === 'EXPENSE')
              .map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="flex w-full items-center justify-between rounded-[14px] border px-3 py-2.5 text-left hover:bg-secondary/50"
                  onClick={() => setMovementDetail(m)}
                >
                  <div>
                    <div className="font-medium">Masraf · {m.category || 'Diğer'}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {m.description ?? '—'}
                    </div>
                  </div>
                  <span className="font-mono text-destructive">
                    {formatTry(Math.abs(m.amount))}
                  </span>
                </button>
              ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            const res = await window.api.reports.exportPdf({ type: 'dayend' })
            if (res.ok) toast({ title: 'PDF kaydedildi', variant: 'success' })
          }}
        >
          PDF
        </Button>
      </div>

      <FinancialDetailDialog
        open={!!financial && financial.type === 'FINANCIAL'}
        kind={financial?.type === 'FINANCIAL' ? financial.kind : 'net'}
        summary={summary}
        tables={tables}
        quick={quick}
        movements={movements}
        refunds={refunds}
        cashSummary={cashSummary}
        onClose={() => setFinancial(null)}
        onOpenSale={(id) => void openSale(id)}
        onOpenMovement={openMovement}
        onOpenRefund={setRefundDetail}
      />

      <Dialog open={!!movementDetail} onOpenChange={(o) => !o && setMovementDetail(null)}>
        <DialogContent className="max-w-[min(760px,calc(100vw-40px))] rounded-modal">
          <DialogHeader>
            <DialogTitle>
              {movementDetail
                ? cashMovementTypeLabel(movementDetail.type)
                : 'Hareket detayı'}
            </DialogTitle>
          </DialogHeader>
          {movementDetail ? (
            <div className="space-y-2 text-sm">
              <Row label="Tarih" value={formatDateTime(movementDetail.createdAt)} />
              <Row
                label="Ödeme"
                value={
                  ['CASH', 'CARD', 'CREDIT'].includes(
                    (movementDetail.category || '').toUpperCase()
                  )
                    ? paymentMethodLabel(movementDetail.category!.toUpperCase())
                    : 'Nakit'
                }
              />
              <Row label="Tutar" value={formatTry(Math.abs(movementDetail.amount))} />
              <Row label="Kategori" value={movementDetail.category || '—'} />
              <Row label="Açıklama" value={movementDetail.description || '—'} />
              {movementDetail.referenceNo ? (
                <Row label="Referans" value={movementDetail.referenceNo} />
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setMovementDetail(null)}>Kapat</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!refundDetail} onOpenChange={(o) => !o && setRefundDetail(null)}>
        <DialogContent className="max-w-[min(760px,calc(100vw-40px))] rounded-modal">
          <DialogHeader>
            <DialogTitle>İade detayı</DialogTitle>
          </DialogHeader>
          {refundDetail ? (
            <div className="space-y-2 text-sm">
              <Row label="Satış" value={refundDetail.saleNumber} />
              <Row label="Masa" value={refundDetail.tableName || '—'} />
              <Row label="Tutar" value={formatTry(refundDetail.amount)} />
              <Row label="Sebep" value={refundDetail.reason} />
              <Row label="Tarih" value={formatDateTime(refundDetail.createdAt)} />
              <Row
                label="Ödeme yöntemleri"
                value={
                  (refundDetail.paymentMethods ?? []).map(paymentMethodLabel).join(', ') || '—'
                }
              />
            </div>
          ) : null}
          <DialogFooter>
            {refundDetail?.saleId ? (
              <Button
                variant="outline"
                onClick={() => {
                  const id = refundDetail.saleId
                  setRefundDetail(null)
                  void openSale(id)
                }}
              >
                Satışı aç
              </Button>
            ) : null}
            <Button onClick={() => setRefundDetail(null)}>Kapat</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Drawer
        open={!!saleId}
        onOpenChange={(o) => {
          if (!o) {
            setSaleId(null)
            setSale(null)
          }
        }}
        title={String(sale?.saleNumber ?? 'Satış Detayı')}
        description={
          sale
            ? `${formatDateTime(String(sale.soldAt))} · ${saleStatusLabel(String(sale.status ?? 'COMPLETED'))}`
            : undefined
        }
        size="md"
        footer={
          saleId ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={async () => {
                  const res = await window.api.print.receipt({ saleId, isCopy: true })
                  if (res.ok) toast({ title: 'Fiş gönderildi', variant: 'success' })
                  else
                    toast({
                      title: 'Yazdırılamadı',
                      description: res.error,
                      variant: 'destructive'
                    })
                }}
              >
                Fişi Yazdır
              </Button>
              <Button
                variant="outline"
                onClick={async () => {
                  const res = await window.api.reports.exportPdf({ type: 'sales', saleId })
                  if (res.ok) toast({ title: 'PDF kaydedildi', variant: 'success' })
                }}
              >
                PDF
              </Button>
            </div>
          ) : null
        }
      >
        {sale ? (
          <SaleDetailBody
            sale={sale}
            periodEnd={String(summary.periodEnd ?? '') || null}
          />
        ) : (
          <p className="text-muted-foreground">Yükleniyor...</p>
        )}
      </Drawer>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/60 py-1.5 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="max-w-[60%] text-right font-medium text-navy">{value}</span>
    </div>
  )
}

function SaleSnapshotBody({ sale }: { sale: SnapshotSale }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <div>
          Ara: <span className="font-mono text-navy">{formatTry(sale.subtotal)}</span>
        </div>
        <div>
          İndirim:{' '}
          <span className="font-mono text-navy">{formatTry(sale.discountAmount)}</span>
        </div>
        <div>
          Toplam: <span className="font-mono font-semibold text-navy">{formatTry(sale.total)}</span>
        </div>
        {sale.customerName ? <div>Cari: {sale.customerName}</div> : null}
      </div>
      <div className="space-y-1.5">
        {(sale.items ?? []).map((it, i) => (
          <div key={i} className="flex items-center gap-2 rounded-xl border border-border/80 p-2">
            <ProductImage
              variant="list"
              imageUrl={it.imageUrl}
              categoryName={it.categoryName}
              alt={it.productName}
              className="!h-11 !w-11"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{it.productName}</div>
              <div className="text-xs text-muted-foreground">
                {it.quantity} × {formatTry(it.unitPrice)}
                {it.returnedQuantity ? ` · iade ${it.returnedQuantity}` : ''}
              </div>
              {it.note ? <div className="text-xs text-accent">{it.note}</div> : null}
            </div>
            <div className="font-mono text-sm font-semibold">{formatTry(it.lineTotal)}</div>
          </div>
        ))}
      </div>
      <div className="space-y-1">
        <div className="text-xs font-semibold text-navy">Ödemeler</div>
        {(sale.paymentParts ?? sale.paymentMethods.map((m) => ({ method: m, amount: sale.total }))).map(
          (p, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span>{paymentMethodLabel(p.method)}</span>
              <span className="font-mono">{formatTry(p.amount)}</span>
            </div>
          )
        )}
      </div>
    </div>
  )
}

function FinancialDetailDialog({
  open,
  kind,
  summary,
  tables,
  quick,
  movements,
  refunds,
  cashSummary,
  onClose,
  onOpenSale,
  onOpenMovement,
  onOpenRefund
}: {
  open: boolean
  kind: 'net' | 'cash' | 'card' | 'credit' | 'receipts' | 'refund' | 'expense' | 'expected'
  summary: Record<string, unknown>
  tables: SnapshotSale[]
  quick: SnapshotSale[]
  movements: SnapshotMovement[]
  refunds: SnapshotRefund[]
  cashSummary: Record<string, number>
  onClose: () => void
  onOpenSale: (id: string) => void
  onOpenMovement: (m: SnapshotMovement) => void
  onOpenRefund: (r: SnapshotRefund) => void
}) {
  const titles: Record<typeof kind, string> = {
    net: 'Net Satış detayı',
    cash: 'Nakit detayı',
    card: 'Kart detayı',
    credit: 'Cari satışlar',
    receipts: 'Cari tahsilatlar',
    refund: 'İadeler',
    expense: 'Masraflar',
    expected: 'Beklenen nakit hesabı'
  }

  const allSales = [...tables, ...quick]

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] max-w-[min(760px,calc(100vw-40px))] overflow-y-auto rounded-modal">
        <DialogHeader>
          <DialogTitle>{titles[kind]}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          {kind === 'net' ? (
            <>
              <Row label="Masa satışları" value={formatTry(Number(summary.tableSales) || 0)} />
              <Row label="Hızlı satışlar" value={formatTry(Number(summary.quickSales) || 0)} />
              <Row label="Brüt" value={formatTry(Number(summary.gross) || 0)} />
              <Row label="İndirim" value={formatTry(Number(summary.discount) || 0)} />
              <Row label="İade" value={formatTry(Number(summary.refundTotal) || 0)} />
              <Row label="Net satış" value={formatTry(Number(summary.net) || 0)} />
              <Row label="Satış sayısı" value={String(Number(summary.saleCount) || 0)} />
              <Row
                label="Kapanan hesap"
                value={String(Number(summary.closedAccountCount) || tables.length)}
              />
              <div className="pt-2">
                <div className="mb-1 text-xs font-semibold text-navy">Satışlar</div>
                {allSales.map((s) => (
                  <ClickRow
                    key={s.saleId}
                    title={s.tableName || s.saleNumber}
                    meta={`${formatDateTime(s.soldAt)} · ${s.paymentMethods.map(paymentMethodLabel).join(', ')}`}
                    amount={formatTry(s.total)}
                    onClick={() => onOpenSale(s.saleId)}
                  />
                ))}
              </div>
            </>
          ) : null}

          {kind === 'cash' ? (
            <>
              {allSales
                .filter((s) => saleHasMethod(s, 'CASH'))
                .map((s) => (
                  <ClickRow
                    key={s.saleId}
                    title={`Nakit · ${s.tableName || s.saleNumber}`}
                    meta={formatDateTime(s.soldAt)}
                    amount={formatTry(methodAmount(s, 'CASH'))}
                    onClick={() => onOpenSale(s.saleId)}
                  />
                ))}
              {movements
                .filter(
                  (m) =>
                    m.type === 'CUSTOMER_RECEIPT' &&
                    (m.category || 'CASH').toUpperCase() !== 'CARD'
                )
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title="Nakit cari tahsilat"
                    meta={m.description ?? ''}
                    amount={formatTry(Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              {movements
                .filter((m) => m.type === 'CASH_IN')
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title="Para girişi"
                    meta={m.description ?? ''}
                    amount={formatTry(Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              {movements
                .filter((m) => m.type === 'CASH_OUT' || m.type === 'EXPENSE' || m.type === 'REFUND')
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title={cashMovementTypeLabel(m.type)}
                    meta={m.description ?? ''}
                    amount={formatTry(-Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              <Row
                label="Net nakit (özet)"
                value={formatTry(Number(summary.cash) || 0)}
              />
            </>
          ) : null}

          {kind === 'card' ? (
            <>
              {allSales
                .filter((s) => saleHasMethod(s, 'CARD'))
                .map((s) => (
                  <ClickRow
                    key={s.saleId}
                    title={s.tableName || s.saleNumber}
                    meta={formatDateTime(s.soldAt)}
                    amount={formatTry(methodAmount(s, 'CARD'))}
                    onClick={() => onOpenSale(s.saleId)}
                  />
                ))}
              {movements
                .filter(
                  (m) =>
                    m.type === 'CUSTOMER_RECEIPT' &&
                    (m.category || '').toUpperCase() === 'CARD'
                )
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title="Kart cari tahsilat"
                    meta={m.description ?? ''}
                    amount={formatTry(Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              <Row label="Net kart" value={formatTry(Number(summary.card) || 0)} />
            </>
          ) : null}

          {kind === 'credit' ? (
            <>
              {allSales
                .filter((s) => saleHasMethod(s, 'CREDIT'))
                .map((s) => (
                  <ClickRow
                    key={s.saleId}
                    title={s.customerName || s.tableName || s.saleNumber}
                    meta={`${s.source === 'QUICK' ? 'Hızlı Satış' : s.tableName || 'Masa'} · ${formatDateTime(s.soldAt)}`}
                    amount={formatTry(methodAmount(s, 'CREDIT'))}
                    onClick={() => onOpenSale(s.saleId)}
                  />
                ))}
              {allSales.filter((s) => saleHasMethod(s, 'CREDIT')).length === 0 ? (
                <p className="text-muted-foreground">Cari satış yok.</p>
              ) : null}
            </>
          ) : null}

          {kind === 'receipts' ? (
            <>
              {movements
                .filter((m) => m.type === 'CUSTOMER_RECEIPT')
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title={m.description || 'Cari tahsilat'}
                    meta={`${formatDateTime(m.createdAt)} · ${
                      (m.category || 'CASH').toUpperCase() === 'CARD' ? 'Kart' : 'Nakit'
                    }`}
                    amount={formatTry(Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              {movements.filter((m) => m.type === 'CUSTOMER_RECEIPT').length === 0 ? (
                <p className="text-muted-foreground">Tahsilat yok.</p>
              ) : null}
            </>
          ) : null}

          {kind === 'refund' ? (
            <>
              {refunds.map((r) => (
                <ClickRow
                  key={r.id}
                  title={`${r.saleNumber}${r.tableName ? ` · ${r.tableName}` : ''}`}
                  meta={`${formatDateTime(r.createdAt)} · ${r.reason}`}
                  amount={formatTry(r.amount)}
                  onClick={() => onOpenRefund(r)}
                />
              ))}
              {refunds.length === 0 ? (
                <p className="text-muted-foreground">İade yok.</p>
              ) : null}
            </>
          ) : null}

          {kind === 'expense' ? (
            <>
              {movements
                .filter((m) => m.type === 'EXPENSE')
                .map((m) => (
                  <ClickRow
                    key={m.id}
                    title={m.category || 'Masraf'}
                    meta={`${formatDateTime(m.createdAt)} · ${m.description ?? ''}`}
                    amount={formatTry(Math.abs(m.amount))}
                    onClick={() => onOpenMovement(m)}
                  />
                ))}
              {movements.filter((m) => m.type === 'EXPENSE').length === 0 ? (
                <p className="text-muted-foreground">Masraf yok.</p>
              ) : null}
            </>
          ) : null}

          {kind === 'expected' ? (
            <>
              <Row
                label="Nakit satışlar"
                value={formatTry(Number(cashSummary.cashSales) || 0)}
              />
              <Row
                label="+ Nakit cari tahsilatlar"
                value={formatTry(Number(cashSummary.cashCustomerReceipts) || 0)}
              />
              <Row
                label="+ Diğer nakit girişleri"
                value={formatTry(Number(cashSummary.cashIn) || 0)}
              />
              <Row
                label="- Nakit iadeler"
                value={formatTry(Number(cashSummary.cashRefunds) || 0)}
              />
              <Row
                label="- Masraflar"
                value={formatTry(Number(cashSummary.expenses) || 0)}
              />
              <Row
                label="- Diğer nakit çıkışları"
                value={formatTry(Number(cashSummary.cashOut) || 0)}
              />
              <div className="border-t pt-2">
                <Row
                  label="= Beklenen nakit"
                  value={formatTry(Number(cashSummary.expectedCash ?? summary.expectedCash) || 0)}
                />
              </div>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Kapat</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ClickRow({
  title,
  meta,
  amount,
  onClick
}: {
  title: string
  meta: string
  amount: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="group flex w-full items-center gap-2 rounded-xl border border-border/80 px-3 py-2 text-left transition-colors hover:bg-secondary/60 active:scale-[0.99]"
      onClick={onClick}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-navy">{title}</div>
        <div className="truncate text-xs text-muted-foreground">{meta}</div>
      </div>
      <span className="shrink-0 font-mono text-sm font-semibold">{amount}</span>
      <ChevronRight className="h-4 w-4 shrink-0 text-faint transition-transform group-hover:translate-x-[3px]" />
    </button>
  )
}
