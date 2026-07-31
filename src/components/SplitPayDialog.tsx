import * as React from 'react'
import { formatTry } from '@shared/money'
import { equalSplitAmounts, selectedItemsPayable } from '@shared/split'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/components/ui/toaster'
import { PaymentDialog } from '@/components/PaymentDialog'
import { afterPaymentPrint } from '@/lib/after-payment-print'

export type SelectableItem = {
  id: string
  productName: string
  quantity: number
  paidQuantity: number
  lineTotal: number
  unitPrice: number
  isCancelled: boolean
  isComplimentary: boolean
}

type Mode = 'split' | 'paySelected' | 'equalSplit'

type Props = {
  mode: Mode
  orderId: string
  orderTotal: number
  orderPaid: number
  orderSubtotal: number
  orderDiscount: number
  items: SelectableItem[]
  onClose: () => void
  onDone: () => void
}

export function SplitPayDialog({
  mode,
  orderId,
  orderTotal,
  orderPaid,
  orderSubtotal,
  orderDiscount,
  items,
  onClose,
  onDone
}: Props) {
  const { toast } = useToast()
  const unpaidItems = items.filter((i) => !i.isCancelled && i.quantity - i.paidQuantity > 0)
  const [qtyMap, setQtyMap] = React.useState<Record<string, number>>(() =>
    Object.fromEntries(unpaidItems.map((i) => [i.id, 0]))
  )
  const [personCount, setPersonCount] = React.useState(2)
  const [partsPaid, setPartsPaid] = React.useState(0)
  const [showPay, setShowPay] = React.useState(false)
  const [payAmount, setPayAmount] = React.useState(0)
  const [busy, setBusy] = React.useState(false)

  const remaining = Math.max(0, orderTotal - orderPaid)
  const parts = React.useMemo(() => {
    try {
      return equalSplitAmounts(remaining, personCount)
    } catch {
      return []
    }
  }, [remaining, personCount])

  const selections = Object.entries(qtyMap)
    .filter(([, q]) => q > 0)
    .map(([orderItemId, quantity]) => ({ orderItemId, quantity }))

  const payablePreview = React.useMemo(() => {
    if (mode === 'equalSplit') return null
    try {
      return selectedItemsPayable({
        items: unpaidItems,
        selections,
        orderSubtotal,
        orderDiscountAmount: orderDiscount
      })
    } catch {
      return null
    }
  }, [mode, unpaidItems, selections, orderSubtotal, orderDiscount])

  const setQty = (id: string, max: number, value: number) => {
    const v = Math.max(0, Math.min(max, value))
    setQtyMap((prev) => ({ ...prev, [id]: v }))
  }

  const runSplit = async () => {
    if (!selections.length) {
      toast({ title: 'Ürün seçin', variant: 'destructive' })
      return
    }
    setBusy(true)
    const res = await window.api.orders.split({ orderId, selections })
    setBusy(false)
    if (!res.ok) {
      toast({ title: 'Bölme başarısız', description: res.error, variant: 'destructive' })
      return
    }
    toast({ title: 'Adisyon bölündü', variant: 'success' })
    onDone()
  }

  const startSelectedPay = () => {
    if (!payablePreview || payablePreview.payable <= 0) {
      toast({ title: 'Ödenecek tutar yok', variant: 'destructive' })
      return
    }
    setPayAmount(payablePreview.payable)
    setShowPay(true)
  }

  const startEqualPartPay = () => {
    if (partsPaid >= personCount) return
    setPayAmount(parts[partsPaid] ?? 0)
    setShowPay(true)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--overlay)' }}
    >
      <Card className="max-h-[90vh] w-full max-w-2xl overflow-hidden shadow-2xl">
        <CardHeader className="flex flex-row items-center justify-between border-b">
          <CardTitle>
            {mode === 'split'
              ? 'Adisyonu Böl'
              : mode === 'paySelected'
                ? 'Seçili Ürünleri Öde'
                : 'Hesabı Eşit Böl'}
          </CardTitle>
          <Button variant="ghost" onClick={onClose}>
            Kapat
          </Button>
        </CardHeader>
        <CardContent className="max-h-[70vh] space-y-4 overflow-auto p-5">
          {mode === 'equalSplit' ? (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="text-sm font-medium">Kişi sayısı (2–20)</label>
                  <Input
                    type="number"
                    min={2}
                    max={20}
                    value={personCount}
                    onChange={(e) => {
                      setPersonCount(Math.min(20, Math.max(2, Number(e.target.value) || 2)))
                      setPartsPaid(0)
                    }}
                  />
                </div>
                <div className="rounded-md bg-secondary/60 px-4 py-2 text-sm">
                  Kalan: <strong className="font-mono">{formatTry(remaining)}</strong>
                  <br />
                  Ödenen kişi: {partsPaid}/{personCount}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                {parts.map((p, i) => (
                  <div
                    key={i}
                    className={`rounded-md border p-3 text-center ${i < partsPaid ? 'bg-success/10' : ''}`}
                  >
                    <div className="text-xs text-muted-foreground">{i + 1}. kişi</div>
                    <div className="font-mono font-bold">{formatTry(p)}</div>
                    {i < partsPaid ? <div className="text-xs text-success">Ödendi</div> : null}
                  </div>
                ))}
              </div>
              <Button
                className="w-full"
                size="lg"
                disabled={partsPaid >= personCount || remaining <= 0}
                onClick={startEqualPartPay}
              >
                {partsPaid >= personCount ? 'Tamamı ödendi' : `${partsPaid + 1}. kişiyi öde`}
              </Button>
            </>
          ) : (
            <>
              <div className="space-y-2">
                {unpaidItems.map((item) => {
                  const max = item.quantity - item.paidQuantity
                  return (
                    <div key={item.id} className="flex items-center gap-3 rounded-md border p-3">
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{item.productName}</div>
                        <div className="text-xs text-muted-foreground">
                          {formatTry(item.unitPrice)} · ödenmemiş {max}/{item.quantity}
                          {item.paidQuantity > 0 ? ` · ödenen ${item.paidQuantity}` : ''}
                        </div>
                      </div>
                      <Input
                        className="w-20"
                        type="number"
                        min={0}
                        max={max}
                        value={qtyMap[item.id] ?? 0}
                        onChange={(e) => setQty(item.id, max, Number(e.target.value) || 0)}
                      />
                    </div>
                  )
                })}
              </div>
              {payablePreview ? (
                <div className="rounded-md bg-secondary/50 p-3 text-sm">
                  <div className="flex justify-between">
                    <span>Ara toplam</span>
                    <span className="font-mono">{formatTry(payablePreview.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-destructive">
                    <span>İndirim payı</span>
                    <span className="font-mono">-{formatTry(payablePreview.discountShare)}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold">
                    <span>Ödenecek</span>
                    <span className="font-mono text-primary">{formatTry(payablePreview.payable)}</span>
                  </div>
                </div>
              ) : null}
              {mode === 'split' ? (
                <Button className="w-full" size="lg" disabled={busy} onClick={() => void runSplit()}>
                  {busy ? 'Bölünüyor...' : 'Seçilenleri Alt Hesaba Ayır'}
                </Button>
              ) : (
                <Button className="w-full" size="lg" onClick={startSelectedPay}>
                  Ödemeye Geç
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {showPay ? (
        <PaymentDialog
          dueAmount={payAmount}
          alreadyPaid={0}
          forceAmount={payAmount}
          onClose={() => setShowPay(false)}
          onPaid={async (result) => {
            setShowPay(false)
            const sale = (result as { sale?: { id: string; saleNumber?: string } })?.sale
            if (mode === 'equalSplit') {
              const next = partsPaid + 1
              setPartsPaid(next)
              if (sale?.id) {
                await afterPaymentPrint({
                  saleId: sale.id,
                  saleNumber: sale.saleNumber,
                  toast
                })
              }
              if (next >= personCount) {
                if (!sale?.id) toast({ title: 'Hesap tamamen ödendi', variant: 'success' })
                onDone()
              } else if (!sale?.id) {
                toast({ title: `${next}. kişi ödendi`, variant: 'success' })
              }
              return
            }
            if (sale?.id) {
              await afterPaymentPrint({
                saleId: sale.id,
                saleNumber: sale.saleNumber,
                toast
              })
            } else {
              toast({ title: 'Ödeme alındı', variant: 'success' })
            }
            onDone()
          }}
          payFn={async (payload) => {
            if (mode === 'paySelected') {
              return window.api.sales.paySelected({
                orderId,
                selections,
                ...payload
              })
            }
            // equal split: amount-based partial
            return window.api.sales.payOrder({
              orderId,
              ...payload,
              closeFully: partsPaid + 1 >= personCount
            })
          }}
        />
      ) : null}
    </div>
  )
}
