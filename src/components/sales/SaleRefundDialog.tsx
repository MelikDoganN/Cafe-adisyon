import * as React from 'react'
import { formatTry } from '@shared/money'
import { formatDateTime } from '@shared/datetime'
import {
  ITEM_REFUND_REASONS,
  SALE_CANCEL_REASONS,
  defaultRefundAllocation,
  refundLineAmount,
  canRefundQty
} from '@shared/refund'
import { paymentMethodLabel } from '@shared/labels'
import { ProductImage } from '@/components/ProductImage'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/toaster'

type SaleItem = {
  id: string
  productName: string
  quantity: number
  returnedQuantity?: number
  refundableQty?: number
  unitPrice: number
  lineTotal: number
  discountAmount?: number
  imageUrl?: string | null
  categoryName?: string | null
}

type SaleDetail = {
  id: string
  saleNumber: string
  status: string
  total: number
  source: string
  tableName?: string | null
  soldAt: string
  remainingRefundable?: number
  canRefund?: boolean
  items: SaleItem[]
  payments: Array<{ method: string; amount: number; status?: string }>
}

type Props = {
  sale: SaleDetail | null
  mode: 'item' | 'cancel' | null
  onClose: () => void
  onDone: () => void
}

function newIdempotencyKey(): string {
  return `rf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function SaleRefundDialog({ sale, mode, onClose, onDone }: Props) {
  const { toast } = useToast()
  const [step, setStep] = React.useState<'form' | 'confirm'>('form')
  const [busy, setBusy] = React.useState(false)
  const [qtyMap, setQtyMap] = React.useState<Record<string, number>>({})
  const [reason, setReason] = React.useState('')
  const [note, setNote] = React.useState('')
  const [method, setMethod] = React.useState<'CASH' | 'CARD' | 'CREDIT' | 'COMP' | 'MIXED'>('CASH')
  const [cashAmt, setCashAmt] = React.useState(0)
  const [cardAmt, setCardAmt] = React.useState(0)
  const [creditAmt, setCreditAmt] = React.useState(0)
  const [compAmt, setCompAmt] = React.useState(0)
  const [pin, setPin] = React.useState('')
  const [requirePin, setRequirePin] = React.useState(false)
  const idemRef = React.useRef(newIdempotencyKey())

  React.useEffect(() => {
    if (!sale || !mode) return
    setStep('form')
    setBusy(false)
    setReason('')
    setNote('')
    setPin('')
    idemRef.current = newIdempotencyKey()
    const init: Record<string, number> = {}
    for (const it of sale.items) {
      init[it.id] = mode === 'cancel' ? Math.max(0, it.quantity - (it.returnedQuantity ?? 0)) : 0
    }
    setQtyMap(init)
    const payments = sale.payments.filter((p) => !p.status || p.status === 'COMPLETED')
    const previewTotal =
      mode === 'cancel'
        ? sale.remainingRefundable ?? sale.total
        : 0
    const alloc = defaultRefundAllocation(Math.max(previewTotal, 1), payments)
    setMethod(alloc.method)
    void window.api.settings.get().then((res: { ok: boolean; data?: unknown }) => {
      if (res.ok) {
        const s = res.data as Record<string, string>
        setRequirePin(s.refundRequirePin === 'true')
      }
    })
  }, [sale, mode])

  const selectedItems = React.useMemo(() => {
    if (!sale) return []
    return sale.items
      .map((it) => {
        const qty = qtyMap[it.id] ?? 0
        const already = it.returnedQuantity ?? 0
        const amount =
          qty > 0 ? refundLineAmount(it.lineTotal, it.quantity, already, qty) : 0
        return { it, qty, amount }
      })
      .filter((x) => x.qty > 0)
  }, [sale, qtyMap])

  const refundTotal = selectedItems.reduce((s, x) => s + x.amount, 0)

  React.useEffect(() => {
    if (!sale || refundTotal <= 0) {
      setCashAmt(0)
      setCardAmt(0)
      setCreditAmt(0)
      setCompAmt(0)
      return
    }
    const payments = sale.payments.filter((p) => !p.status || p.status === 'COMPLETED')
    if (method === 'CASH' || method === 'CARD' || method === 'CREDIT' || method === 'COMP') {
      setCashAmt(method === 'CASH' ? refundTotal : 0)
      setCardAmt(method === 'CARD' ? refundTotal : 0)
      setCreditAmt(method === 'CREDIT' ? refundTotal : 0)
      setCompAmt(method === 'COMP' ? refundTotal : 0)
      return
    }
    const alloc = defaultRefundAllocation(refundTotal, payments)
    setCashAmt(alloc.cashAmount)
    setCardAmt(alloc.cardAmount)
    setCreditAmt(alloc.creditAmount)
    setCompAmt(alloc.compAmount)
  }, [refundTotal, method, sale])

  if (!sale || !mode) return null

  const reasons = mode === 'cancel' ? SALE_CANCEL_REASONS : ITEM_REFUND_REASONS
  const title = mode === 'cancel' ? 'Satış İptal Edilecek' : 'Ürün İade Et'
  const allocSum = cashAmt + cardAmt + creditAmt + compAmt
  const allocOk = refundTotal > 0 && allocSum === refundTotal

  const goConfirm = () => {
    if (selectedItems.length === 0) {
      toast({ title: 'Ürün seçin', variant: 'destructive' })
      return
    }
    if (!reason) {
      toast({ title: 'Sebep seçin', variant: 'destructive' })
      return
    }
    if (reason === 'Diğer' && !note.trim()) {
      toast({ title: 'Açıklama zorunlu', description: '“Diğer” için açıklama yazın.', variant: 'destructive' })
      return
    }
    if (!allocOk) {
      toast({ title: 'Dağılım hatalı', description: 'Yöntem tutarları iade toplamına eşit olmalı.', variant: 'destructive' })
      return
    }
    setStep('confirm')
  }

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      const payload = {
        saleId: sale.id,
        type: mode === 'cancel' ? 'FULL_CANCELLATION' : 'ITEM',
        reason,
        note: note.trim() || undefined,
        items:
          mode === 'cancel'
            ? undefined
            : selectedItems.map((x) => ({ saleItemId: x.it.id, quantity: x.qty })),
        refundMethod: method,
        allocation: { cashAmount: cashAmt, cardAmount: cardAmt, creditAmount: creditAmt, compAmount: compAmt },
        idempotencyKey: idemRef.current,
        pin: requirePin ? pin : undefined,
        printReceipt: true
      }
      const res =
        mode === 'cancel'
          ? await window.api.sales.cancel(payload)
          : await window.api.sales.refund(payload)
      if (!res.ok) {
        toast({ title: 'İşlem başarısız', description: res.error, variant: 'destructive' })
        return
      }
      const refundId = (res.data as { id?: string })?.id
      toast({
        title: mode === 'cancel' ? 'Satış iptal edildi' : 'İade kaydedildi',
        variant: 'success'
      })
      if (refundId) {
        void window.api.print.refund({ refundId }).then((pr: { ok: boolean }) => {
          if (!pr.ok) {
            toast({
              title: 'Fiş yazdırılamadı',
              description: 'İşlem kaydı tamam; fiş tekrar yazdırılabilir.',
              variant: 'destructive'
            })
          }
        })
      }
      onDone()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!mode} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className={mode === 'cancel' && step === 'confirm' ? 'text-destructive' : ''}>
            {step === 'confirm' && mode === 'cancel' ? 'Satış İptal Edilecek' : title}
          </DialogTitle>
          <DialogDescription>
            {sale.saleNumber} · {sale.tableName || (sale.source === 'QUICK' ? 'Hızlı Satış' : 'Masa')}
          </DialogDescription>
        </DialogHeader>

        {step === 'form' ? (
          <div className="space-y-4">
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {sale.items.map((it) => {
                const already = it.returnedQuantity ?? 0
                const remain = it.refundableQty ?? Math.max(0, it.quantity - already)
                const qty = qtyMap[it.id] ?? 0
                const amt = qty > 0 ? refundLineAmount(it.lineTotal, it.quantity, already, qty) : 0
                return (
                  <div key={it.id} className="flex items-start gap-3 rounded-xl border border-border p-2">
                    <ProductImage
                      variant="list"
                      imageUrl={it.imageUrl}
                      categoryName={it.categoryName}
                      alt={it.productName}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{it.productName}</div>
                      <div className="text-xs text-muted-foreground">
                        Satılan {it.quantity} · İade edilen {already} · Kalan {remain} ·{' '}
                        {formatTry(it.unitPrice)}
                        {(it.discountAmount ?? 0) > 0 ? ` · indirim ${formatTry(it.discountAmount!)}` : ''}
                      </div>
                      {mode === 'item' && remain > 0 ? (
                        <div className="mt-1 flex items-center gap-2">
                          <label className="text-xs">İade adet</label>
                          <input
                            type="number"
                            min={0}
                            max={remain}
                            className="h-8 w-16 rounded-lg border px-2 text-sm"
                            value={qty}
                            onChange={(e) => {
                              const v = Math.max(0, Math.min(remain, Number(e.target.value) || 0))
                              if (!canRefundQty(it.quantity, already, v) && v !== 0) return
                              setQtyMap((m) => ({ ...m, [it.id]: v }))
                            }}
                          />
                          <span className="font-mono text-xs">{formatTry(amt)}</span>
                        </div>
                      ) : null}
                      {mode === 'cancel' && remain > 0 ? (
                        <div className="mt-1 text-xs">
                          İptal: {remain} adet · {formatTry(amt || refundLineAmount(it.lineTotal, it.quantity, already, remain))}
                        </div>
                      ) : null}
                      {remain <= 0 ? (
                        <div className="mt-1 text-xs text-muted-foreground">Tamamen iade edilmiş</div>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Sebep</label>
                <select
                  className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  <option value="">Seçin</option>
                  {reasons.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">İade yöntemi</label>
                <select
                  className="h-10 w-full rounded-xl border bg-card px-3 text-sm"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as typeof method)}
                >
                  <option value="CASH">Nakit İade</option>
                  <option value="CARD">Kart İade</option>
                  <option value="CREDIT">Cari Borçtan Düş</option>
                  <option value="COMP">İkram (finansal yok)</option>
                  <option value="MIXED">Karma</option>
                </select>
              </div>
            </div>

            {method === 'MIXED' ? (
              <div className="grid grid-cols-3 gap-2 text-sm">
                <label className="space-y-1">
                  <span className="text-xs">Nakit</span>
                  <input
                    type="number"
                    className="h-9 w-full rounded-lg border px-2 font-mono"
                    value={cashAmt}
                    onChange={(e) => setCashAmt(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs">Kart</span>
                  <input
                    type="number"
                    className="h-9 w-full rounded-lg border px-2 font-mono"
                    value={cardAmt}
                    onChange={(e) => setCardAmt(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs">Cari</span>
                  <input
                    type="number"
                    className="h-9 w-full rounded-lg border px-2 font-mono"
                    value={creditAmt}
                    onChange={(e) => setCreditAmt(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Yöntem: {paymentMethodLabel(method)} · {formatTry(refundTotal)}
              </p>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium">Açıklama{reason === 'Diğer' ? ' (zorunlu)' : ''}</label>
              <textarea
                className="min-h-[64px] w-full rounded-xl border bg-card px-3 py-2 text-sm"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div className="rounded-xl bg-secondary/60 px-3 py-2 text-sm">
              Toplam iade: <strong className="font-mono">{formatTry(refundTotal)}</strong>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div>Satış: <strong>{sale.saleNumber}</strong></div>
              <div>
                {sale.tableName || (sale.source === 'QUICK' ? 'Hızlı Satış' : 'Masa')}
              </div>
              <div>Tarih: {formatDateTime(new Date().toISOString())}</div>
              <div>
                Yöntem: <strong>{paymentMethodLabel(method)}</strong>
              </div>
              <div>
                Sebep: <strong>{reason}</strong>
              </div>
              <div>
                Tutar: <strong className="font-mono">{formatTry(refundTotal)}</strong>
              </div>
            </div>
            <ul className="list-inside list-disc text-xs text-muted-foreground">
              {selectedItems.map((x) => (
                <li key={x.it.id}>
                  {x.it.productName} × {x.qty} = {formatTry(x.amount)}
                </li>
              ))}
            </ul>
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              {mode === 'cancel'
                ? 'Bu satış silinmeyecek; finansal etkisini tersine çeviren iptal kaydı oluşturulacaktır.'
                : 'Bu işlem satış kaydını silmez. Seçilen ürünler için ters finansal hareket oluşturur.'}
            </p>
            {requirePin ? (
              <div className="space-y-1">
                <label className="text-xs font-medium">Uygulama PIN</label>
                <input
                  type="password"
                  autoComplete="off"
                  className="h-10 w-full rounded-xl border px-3"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                />
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          {step === 'form' ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={busy}>
                Vazgeç
              </Button>
              <Button onClick={goConfirm} disabled={busy || refundTotal <= 0}>
                Devam
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setStep('form')} disabled={busy}>
                Vazgeç
              </Button>
              <Button
                variant={mode === 'cancel' ? 'destructive' : 'default'}
                disabled={busy || (requirePin && !pin)}
                onClick={() => void submit()}
              >
                {busy ? 'İşleniyor…' : mode === 'cancel' ? 'Satışı İptal Et' : 'İadeyi Onayla'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
