import * as React from 'react'
import { formatTry } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import {
  saleSourceLabel,
  saleStatusLabel,
  refundTypeLabel,
  refundMethodLabel
} from '@shared/labels'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toaster'
import { Drawer } from '@/components/ui/drawer'
import { SaleDetailBody } from '@/pages/DayEndPage'
import { SaleRefundDialog } from '@/components/sales/SaleRefundDialog'
import { PageHeader, PageShell } from '@/components/layout/PageShell'
import { StatCard } from '@/components/ui/stat-card'
import { DayEndDetailPanel } from '@/components/details/DayEndDetailPanel'
import type { SnapshotMovement } from '@/components/details/types'

type SaleRow = {
  id: string
  saleNumber: string
  soldAt: string
  total: number
  discountAmount: number
  status: string
  source: string
  tableName: string | null
}

type DayEndRow = {
  id: string
  dayEndNumber: string
  periodStart: string
  periodEnd: string
  net: number
  cash: number
  card: number
  credit: number
  customerReceipts: number
  refundTotal: number
  expenseTotal: number
  expectedCash: number
  closedAccountCount: number
  quickSales: number
}

type RefundRow = {
  id: string
  refundNumber: string
  type: string
  amount: number
  reason: string
  refundMethod: string
  createdAt: string
  saleNumber: string
  saleSoldAt: string
  tableName: string | null
  source: string
  customerName: string | null
  itemSummary: string
  isPriorPeriod?: boolean
}

export function ReportsPage() {
  const { toast } = useToast()
  const [tab, setTab] = React.useState<'sales' | 'dayends' | 'refunds'>('sales')
  const [summary, setSummary] = React.useState<Record<string, unknown> | null>(null)
  const [sales, setSales] = React.useState<SaleRow[]>([])
  const [dayEnds, setDayEnds] = React.useState<DayEndRow[]>([])
  const [dayEndDetail, setDayEndDetail] = React.useState<Record<string, unknown> | null>(null)
  const [refunds, setRefunds] = React.useState<RefundRow[]>([])
  const [refundDetail, setRefundDetail] = React.useState<RefundRow | null>(null)
  const [page, setPage] = React.useState(1)
  const [total, setTotal] = React.useState(0)
  const [detailId, setDetailId] = React.useState<string | null>(null)
  const [detail, setDetail] = React.useState<Record<string, unknown> | null>(null)
  const [refundMode, setRefundMode] = React.useState<'item' | 'cancel' | null>(null)
  const [filterType, setFilterType] = React.useState('')
  const [filterMethod, setFilterMethod] = React.useState('')

  const load = React.useCallback(async () => {
    const [s, list, de, rf] = await Promise.all([
      window.api.reports.summary({}),
      window.api.sales.list({ page, pageSize: 20 }),
      window.api.dayEnd.list(),
      window.api.refunds.list({
        page: 1,
        pageSize: 100,
        type: filterType || undefined,
        method: filterMethod || undefined
      })
    ])
    if (s.ok) setSummary(s.data as Record<string, unknown>)
    if (list.ok) {
      const data = list.data as { items: SaleRow[]; total: number }
      setSales(data.items)
      setTotal(data.total)
    }
    if (de.ok) setDayEnds(de.data as DayEndRow[])
    if (rf.ok) {
      const data = rf.data as { items: RefundRow[] }
      setRefunds(data.items)
    }
  }, [page, filterType, filterMethod])

  React.useEffect(() => {
    void load()
  }, [load])

  const openDayEnd = async (id: string) => {
    const res = await window.api.dayEnd.get({ id })
    if (res.ok) setDayEndDetail(res.data as Record<string, unknown>)
    else toast({ title: 'Gün sonu yüklenemedi', description: res.error, variant: 'destructive' })
  }

  const openDetail = async (id: string) => {
    setDetailId(id)
    const res = await window.api.sales.get({ id })
    if (res.ok) setDetail(res.data as Record<string, unknown>)
  }

  const pageCount = Math.max(1, Math.ceil(total / 20))
  const canRefund = detail && detail.canRefund === true
  const canCancel =
    detail &&
    detail.canRefund === true &&
    Number(detail.remainingRefundable ?? 0) > 0 &&
    detail.status !== 'CANCELLED' &&
    detail.status !== 'REFUNDED'

  const tabs = [
    ['sales', 'Satışlar'],
    ['dayends', 'Gün Sonları'],
    ['refunds', 'İadeler']
  ] as const

  return (
    <PageShell className="space-y-4">
      <PageHeader
        title="Geçmiş Raporlar"
        description="Satışlar, gün sonları ve iadeler"
        actions={
          <Button
            className="pressable"
            variant="outline"
            onClick={async () => {
              const res = await window.api.reports.exportCsv({})
              if (!res.ok) toast({ title: 'Hata', description: res.error, variant: 'destructive' })
              else toast({ title: 'CSV kaydedildi', variant: 'success' })
            }}
          >
            CSV Dışa Aktar
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, label]) => (
          <Button
            key={id}
            variant={tab === id ? 'default' : 'outline'}
            className="pressable"
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {summary && tab === 'sales' ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <StatCard label="Net satış" value={formatTry(Number(summary.net) || 0)} tone="violet" />
          <StatCard label="Nakit" value={formatTry(Number(summary.cash) || 0)} tone="teal" />
          <StatCard label="Kart" value={formatTry(Number(summary.card) || 0)} tone="blue" />
          <StatCard label="Cari" value={formatTry(Number(summary.credit) || 0)} tone="gold" />
        </div>
      ) : null}

      {tab === 'dayends' ? (
        <div className="overflow-hidden rounded-[14px] border border-border bg-card shadow-soft">
          <table className="data-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Dönem</th>
                <th>Kapanış</th>
                <th className="text-right">Net</th>
                <th className="text-right">Nakit</th>
                <th className="text-right">Kart</th>
                <th className="text-right">Cari</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {dayEnds.map((d) => (
                <tr
                  key={d.id}
                  className="clickable group cursor-pointer"
                  onClick={() => void openDayEnd(d.id)}
                >
                  <td className="font-medium">{d.dayEndNumber}</td>
                  <td className="text-xs text-muted-foreground">{formatDateTime(d.periodStart)}</td>
                  <td className="text-xs text-muted-foreground">{formatDateTime(d.periodEnd)}</td>
                  <td className="text-right font-mono">{formatTry(d.net)}</td>
                  <td className="text-right font-mono">{formatTry(d.cash)}</td>
                  <td className="text-right font-mono">{formatTry(d.card)}</td>
                  <td className="text-right font-mono">{formatTry(d.credit)}</td>
                  <td className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        void openDayEnd(d.id)
                      }}
                    >
                      Detay
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {dayEnds.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">Henüz gün sonu yok.</div>
          ) : null}
        </div>
      ) : null}

      {tab === 'sales' ? (
        <>
          <div className="overflow-hidden rounded-[14px] border border-border bg-card shadow-soft">
            <table className="data-table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>Tarih</th>
                  <th>Kaynak</th>
                  <th>Durum</th>
                  <th className="text-right">Net</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id} className="clickable">
                    <td className="font-medium">{s.saleNumber}</td>
                    <td className="text-muted-foreground">{formatDateTime(s.soldAt)}</td>
                    <td>{saleSourceLabel(s.source, s.tableName)}</td>
                    <td>{saleStatusLabel(s.status)}</td>
                    <td className="text-right font-mono font-semibold">{formatTry(s.total)}</td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="pressable"
                        onClick={() => void openDetail(s.id)}
                      >
                        Detay
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {sales.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">Satış kaydı yok.</div>
            ) : null}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Sayfa {page} / {pageCount} · {total} satış
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Önceki
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
              >
                Sonraki
              </Button>
            </div>
          </div>
        </>
      ) : null}

      {tab === 'refunds' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              className="h-10 rounded-xl border bg-card px-3 text-sm"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
            >
              <option value="">Tüm türler</option>
              <option value="ITEM">Ürün İadesi</option>
              <option value="FULL_CANCELLATION">Tam Satış İptali</option>
            </select>
            <select
              className="h-10 rounded-xl border bg-card px-3 text-sm"
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value)}
            >
              <option value="">Tüm yöntemler</option>
              <option value="CASH">Nakit</option>
              <option value="CARD">Kart</option>
              <option value="CREDIT">Cari</option>
              <option value="MIXED">Karma</option>
            </select>
          </div>
          <div className="overflow-hidden rounded-[14px] border border-border bg-card shadow-soft">
            <table className="data-table">
              <thead>
                <tr>
                  <th>İşlem</th>
                  <th>Tür</th>
                  <th>Tarih</th>
                  <th>Satış</th>
                  <th>Kaynak</th>
                  <th>Ürün</th>
                  <th className="text-right">Tutar</th>
                  <th>Yöntem</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((r) => (
                  <tr
                    key={r.id}
                    className="clickable"
                    onClick={() => setRefundDetail(r)}
                  >
                    <td className="font-medium">{r.refundNumber}</td>
                    <td>{refundTypeLabel(r.type)}</td>
                    <td className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</td>
                    <td>
                      <div className="font-medium">{r.saleNumber}</div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(r.saleSoldAt)}
                      </div>
                    </td>
                    <td>{saleSourceLabel(r.source, r.tableName)}</td>
                    <td className="max-w-[140px] truncate text-xs">{r.itemSummary}</td>
                    <td className="text-right font-mono">{formatTry(r.amount)}</td>
                    <td>{refundMethodLabel(r.refundMethod)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {refunds.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">İade/iptal kaydı yok.</div>
            ) : null}
          </div>
        </div>
      ) : null}

      <Drawer
        open={!!detailId}
        onOpenChange={(o) => {
          if (!o) {
            setDetailId(null)
            setDetail(null)
          }
        }}
        title={String(detail?.saleNumber ?? 'Satış Detayı')}
        description={
          detail
            ? `${formatDateTime(String(detail.soldAt))} · ${saleStatusLabel(String(detail.status ?? ''))}`
            : undefined
        }
        size="md"
        footer={
          detail ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className="pressable"
                onClick={async () => {
                  const res = await window.api.print.receipt({ saleId: detailId!, isCopy: true })
                  if (!res.ok)
                    toast({ title: 'Yazdırılamadı', description: res.error, variant: 'destructive' })
                  else toast({ title: 'Fiş gönderildi', variant: 'success' })
                }}
              >
                Fişi Yazdır
              </Button>
              {canRefund ? (
                <Button variant="outline" className="pressable" onClick={() => setRefundMode('item')}>
                  Ürün İade Et
                </Button>
              ) : null}
              {canCancel ? (
                <Button
                  variant="destructive"
                  className="pressable"
                  onClick={() => setRefundMode('cancel')}
                >
                  Satışı İptal Et
                </Button>
              ) : null}
            </div>
          ) : null
        }
      >
        {detail ? <SaleDetailBody sale={detail} /> : <p className="text-muted-foreground">Yükleniyor...</p>}
      </Drawer>

      <SaleRefundDialog
        sale={
          detail
            ? (detail as unknown as React.ComponentProps<typeof SaleRefundDialog>['sale'])
            : null
        }
        mode={refundMode}
        onClose={() => setRefundMode(null)}
        onDone={async () => {
          if (detailId) await openDetail(detailId)
          await load()
        }}
      />

      <Drawer
        open={!!refundDetail}
        onOpenChange={(o) => {
          if (!o) setRefundDetail(null)
        }}
        title={refundDetail?.refundNumber ?? 'İade Detayı'}
        description={refundDetail ? refundTypeLabel(refundDetail.type) : undefined}
        size="md"
        footer={
          refundDetail ? (
            <Button
              variant="outline"
              onClick={async () => {
                const res = await window.api.print.refund({ refundId: refundDetail.id })
                if (!res.ok)
                  toast({ title: 'Yazdırılamadı', description: res.error, variant: 'destructive' })
                else toast({ title: 'İade fişi gönderildi', variant: 'success' })
              }}
            >
              İade Fişi Yazdır
            </Button>
          ) : null
        }
      >
        {refundDetail ? (
          <div className="space-y-2 text-sm">
            <div>Satış: <strong>{refundDetail.saleNumber}</strong></div>
            <div>Orijinal tarih: {formatDateTime(refundDetail.saleSoldAt)}</div>
            <div>İşlem tarihi: {formatDateTime(refundDetail.createdAt)}</div>
            <div>Kaynak: {saleSourceLabel(refundDetail.source, refundDetail.tableName)}</div>
            <div>Ürün: {refundDetail.itemSummary}</div>
            <div>Tutar: <strong className="font-mono">{formatTry(refundDetail.amount)}</strong></div>
            <div>Yöntem: {refundMethodLabel(refundDetail.refundMethod)}</div>
            <div>Sebep: {refundDetail.reason}</div>
            {refundDetail.isPriorPeriod ? (
              <div className="rounded-lg bg-amber-500/10 px-2 py-1 text-xs">Geçmiş dönem satışı iadesi</div>
            ) : null}
            {refundDetail.customerName ? <div>Cari: {refundDetail.customerName}</div> : null}
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={!!dayEndDetail}
        onOpenChange={(o) => {
          if (!o) setDayEndDetail(null)
        }}
        title={`Gün Sonu ${String((dayEndDetail as { dayEndNumber?: string } | null)?.dayEndNumber ?? '')}`}
        description={
          dayEndDetail
            ? `${formatDateTime(String((dayEndDetail as { periodStart: string }).periodStart))} → ${formatDateTime(String((dayEndDetail as { periodEnd: string }).periodEnd))}`
            : undefined
        }
        size="lg"
      >
        {dayEndDetail ? (
          <DayEndDetailPanel
            summary={
              ((dayEndDetail as { summary?: Record<string, unknown> }).summary ??
                {}) as Record<string, unknown>
            }
            cashMovements={
              ((dayEndDetail as { cashMovements?: SnapshotMovement[] }).cashMovements ??
                ((dayEndDetail as { summary?: { movements?: SnapshotMovement[] } }).summary
                  ?.movements as SnapshotMovement[] | undefined) ??
                []) as SnapshotMovement[]
            }
          />
        ) : null}
      </Drawer>
    </PageShell>
  )
}
