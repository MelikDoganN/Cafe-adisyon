import * as React from 'react'
import { formatTry, calcChange, toKurus } from '@shared/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toaster'
import { confirmAction } from '@/stores/confirm-store'
import { cn } from '@/lib/utils'

type PaymentMethod = 'CASH' | 'CARD' | 'CREDIT' | 'COMP'

type Customer = { id: string; name: string; balance: number }

type Props = {
  dueAmount: number
  alreadyPaid?: number
  forceAmount?: number
  onClose: () => void
  onPaid: (result: unknown) => void
  payFn: (payload: {
    payments: Array<{ method: PaymentMethod; amount: number; receivedAmount?: number }>
    customerId?: string
  }) => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>
}

const MODES = [
  ['CASH', 'Nakit'],
  ['CARD', 'Kart'],
  ['MIXED', 'Karma'],
  ['CREDIT', 'Cari'],
  ['COMP', 'İkram']
] as const

export function PaymentDialog({
  dueAmount,
  alreadyPaid = 0,
  forceAmount,
  onClose,
  onPaid,
  payFn
}: Props) {
  const { toast } = useToast()
  const remaining = forceAmount != null ? forceAmount : Math.max(0, dueAmount - alreadyPaid)
  const [mode, setMode] = React.useState<(typeof MODES)[number][0]>('CASH')
  const [cashAmount, setCashAmount] = React.useState(String(remaining / 100))
  const [cardAmount, setCardAmount] = React.useState('0')
  const [creditAmount, setCreditAmount] = React.useState('0')
  const [received, setReceived] = React.useState(String(remaining / 100))
  const [customers, setCustomers] = React.useState<Customer[]>([])
  const [customerId, setCustomerId] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [panelKey, setPanelKey] = React.useState(0)

  React.useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  React.useEffect(() => {
    void (async () => {
      const res = await window.api.customers.list()
      if (res.ok) setCustomers(res.data as Customer[])
    })()
  }, [])

  React.useEffect(() => {
    // Yöntem değişince tutarları iş kuralına göre sıfırla; modal boyutu değişmez
    setCashAmount(String(remaining / 100))
    setReceived(String(remaining / 100))
    setCardAmount('0')
    setCreditAmount('0')
    setPanelKey((k) => k + 1)
  }, [remaining, mode])

  const parse = (v: string) => toKurus(Number(v.replace(',', '.')) || 0)

  const changeMode = (next: (typeof MODES)[number][0]) => {
    if (next === mode) return
    setMode(next)
  }

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      let payments: Array<{ method: PaymentMethod; amount: number; receivedAmount?: number }> = []

      if (mode === 'CASH') {
        const amount = remaining
        const receivedAmt = parse(received)
        if (receivedAmt < amount) {
          toast({
            title: 'Yetersiz tutar',
            description: 'Alınan para ödenecek tutardan az.',
            variant: 'destructive'
          })
          return
        }
        payments = [{ method: 'CASH', amount, receivedAmount: receivedAmt }]
      } else if (mode === 'CARD') {
        payments = [{ method: 'CARD', amount: remaining }]
      } else if (mode === 'COMP') {
        payments = [{ method: 'COMP', amount: remaining }]
      } else if (mode === 'CREDIT') {
        if (!customerId) {
          toast({ title: 'Müşteri seçin', variant: 'destructive' })
          return
        }
        const cust = customers.find((c) => c.id === customerId)
        const conf = await confirmAction({
          title: 'Cari satışı onayla',
          description: `${cust?.name ?? 'Cari'} hesabına ${formatTry(remaining)} borç yazılacak.`,
          amountLabel: formatTry(remaining),
          entityLabel: cust
            ? `${cust.name} · Mevcut borç ${formatTry(cust.balance)} · Sonrası ${formatTry(cust.balance + remaining)}`
            : undefined,
          paymentMethodLabel: 'Cari',
          confirmLabel: 'Cariye Yaz'
        })
        if (!conf.confirmed) return
        payments = [{ method: 'CREDIT', amount: remaining }]
      } else {
        const cash = parse(cashAmount)
        const card = parse(cardAmount)
        const credit = parse(creditAmount)
        if (cash + card + credit !== remaining) {
          toast({
            title: 'Karma ödeme tutarsız',
            description: 'Parçalar toplamı ödenecek tutara eşit olmalı.',
            variant: 'destructive'
          })
          return
        }
        payments = []
        if (cash > 0) payments.push({ method: 'CASH', amount: cash, receivedAmount: cash })
        if (card > 0) payments.push({ method: 'CARD', amount: card })
        if (credit > 0) {
          if (!customerId) {
            toast({ title: 'Cari tutar için müşteri seçin', variant: 'destructive' })
            return
          }
          payments.push({ method: 'CREDIT', amount: credit })
        }
      }

      const res = await payFn({
        payments,
        customerId: customerId || undefined
      })
      if (!res.ok) {
        toast({ title: 'Ödeme başarısız', description: res.error, variant: 'destructive' })
        return
      }
      onPaid(res.data)
    } finally {
      setBusy(false)
    }
  }

  const change = mode === 'CASH' ? calcChange(parse(received), remaining) : 0
  const showCustomer =
    mode === 'CREDIT' || (mode === 'MIXED' && parse(creditAmount) > 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-5 animate-fade-soft"
      style={{ backgroundColor: 'var(--overlay)' }}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ödeme Al"
        data-payment-modal="true"
        className="payment-modal flex w-[min(720px,calc(100vw-40px))] flex-col overflow-hidden rounded-[18px] border border-border bg-card shadow-lift"
        style={{
          height: 'min(520px, calc(100vh - 48px))',
          maxHeight: 'calc(100vh - 48px)'
        }}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-lg font-semibold text-navy">Ödeme Al</h2>
          <Button variant="ghost" onClick={onClose}>
            Kapat
          </Button>
        </header>

        <div className="shrink-0 grid grid-cols-3 gap-3 border-b border-border bg-secondary/50 px-5 py-3.5 text-center">
          <div>
            <div className="text-xs text-muted-foreground">Ödenecek</div>
            <div className="font-mono text-xl font-bold text-navy">{formatTry(dueAmount)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Ödenen</div>
            <div className="font-mono text-xl font-bold">{formatTry(alreadyPaid)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Kalan</div>
            <div className="font-mono text-xl font-bold text-primary">{formatTry(remaining)}</div>
          </div>
        </div>

        <div className="shrink-0 grid grid-cols-5 gap-2 px-5 py-3">
          {MODES.map(([key, label]) => (
            <Button
              key={key}
              type="button"
              variant={mode === key ? 'default' : 'outline'}
              className="pressable h-11"
              onClick={() => changeMode(key)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="payment-modal-body relative min-h-0 flex-1 overflow-y-auto px-5 pb-2">
          <div
            key={panelKey}
            className="payment-method-panel min-h-[200px] space-y-3.5"
          >
            {mode === 'CASH' ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Alınan para (TL)</Label>
                  <Input
                    autoFocus
                    value={received}
                    onChange={(e) => setReceived(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Para üstü</Label>
                  <div className="flex h-11 items-center rounded-[14px] border bg-card px-3 font-mono font-bold">
                    {formatTry(change)}
                  </div>
                </div>
                <div className="col-span-2 flex flex-wrap gap-2">
                  {[remaining, remaining + 500, remaining + 1000, 5000, 10000, 20000].map((v) => (
                    <Button
                      key={v}
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => setReceived(String(v / 100))}
                    >
                      {formatTry(v)}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            {mode === 'CARD' ? (
              <div className="flex min-h-[160px] flex-col items-center justify-center rounded-[14px] border border-dashed border-border bg-secondary/40 px-4 text-center">
                <p className="text-sm font-medium text-navy">Kart ile tahsilat</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatTry(remaining)} tutarı kart terminalinden alınacak.
                </p>
              </div>
            ) : null}

            {mode === 'MIXED' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label>Nakit</Label>
                  <Input value={cashAmount} onChange={(e) => setCashAmount(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Kart</Label>
                  <Input value={cardAmount} onChange={(e) => setCardAmount(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label>Cari</Label>
                  <Input value={creditAmount} onChange={(e) => setCreditAmount(e.target.value)} />
                </div>
              </div>
            ) : null}

            {mode === 'CREDIT' ? (
              <div className="rounded-[14px] border border-border bg-secondary/30 p-3 text-sm text-muted-foreground">
                Tutar cari hesaba borç olarak yazılacak:{' '}
                <span className="font-mono font-semibold text-navy">{formatTry(remaining)}</span>
              </div>
            ) : null}

            {mode === 'COMP' ? (
              <div className="flex min-h-[160px] flex-col items-center justify-center rounded-[14px] border border-dashed border-border bg-secondary/40 px-4 text-center">
                <p className="text-sm font-medium text-navy">İkram</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatTry(remaining)} tutarı ikram olarak kapatılacak.
                </p>
              </div>
            ) : null}

            <div
              className={cn(
                'space-y-2 transition-opacity duration-150',
                showCustomer ? 'opacity-100' : 'pointer-events-none opacity-0'
              )}
              aria-hidden={!showCustomer}
              style={{ display: showCustomer ? 'block' : 'none' }}
            >
              <Label>Cari müşteri {mode === 'MIXED' ? '(zorunlu)' : ''}</Label>
              <select
                className="h-11 w-full rounded-[14px] border bg-card px-3"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                tabIndex={showCustomer ? 0 : -1}
              >
                <option value="">Seçin</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — bakiye {formatTry(c.balance)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-border px-5 py-3.5">
          <Button
            className="pressable w-full"
            size="xl"
            disabled={busy || remaining <= 0}
            onClick={() => void submit()}
          >
            {busy ? 'İşleniyor...' : 'Ödemeyi Tamamla'}
          </Button>
        </footer>
      </div>
    </div>
  )
}
