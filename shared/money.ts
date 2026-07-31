/** Tutarlar kuruş (integer) cinsinden saklanır. 1 TL = 100 kuruş. */

export function toKurus(tl: number): number {
  return Math.round(tl * 100)
}

export function fromKurus(kurus: number): number {
  return kurus / 100
}

export function formatTry(kurus: number): string {
  const negative = kurus < 0
  const abs = Math.abs(kurus)
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  const wholeStr = whole.toLocaleString('tr-TR')
  const fracStr = frac.toString().padStart(2, '0')
  return `${negative ? '-' : ''}${wholeStr},${fracStr} ₺`
}

export function parseTryInput(input: string): number | null {
  const cleaned = input.trim().replace(/\s/g, '').replace('₺', '').replace(/\./g, '').replace(',', '.')
  if (!cleaned || Number.isNaN(Number(cleaned))) return null
  return toKurus(Number(cleaned))
}

export function calcLineTotal(unitPrice: number, quantity: number, discountAmount = 0, isComplimentary = false): number {
  if (isComplimentary) return 0
  return Math.max(0, unitPrice * quantity - discountAmount)
}

export function calcOrderTotals(params: {
  items: Array<{ lineTotal: number; isCancelled?: boolean }>
  discountAmount?: number
  discountPercent?: number
}): { subtotal: number; discountAmount: number; total: number } {
  const subtotal = params.items
    .filter((i) => !i.isCancelled)
    .reduce((sum, i) => sum + i.lineTotal, 0)

  let discountAmount = params.discountAmount ?? 0
  if (params.discountPercent && params.discountPercent > 0) {
    discountAmount = Math.round((subtotal * params.discountPercent) / 100)
  }
  discountAmount = Math.min(discountAmount, subtotal)
  const total = Math.max(0, subtotal - discountAmount)
  return { subtotal, discountAmount, total }
}

export function calcChange(received: number, due: number): number {
  return Math.max(0, received - due)
}

export function validateMixedPayment(
  due: number,
  parts: { cash?: number; card?: number; credit?: number; comp?: number }
): { ok: boolean; sum: number; message?: string } {
  const sum = (parts.cash ?? 0) + (parts.card ?? 0) + (parts.credit ?? 0) + (parts.comp ?? 0)
  if (sum !== due) {
    return {
      ok: false,
      sum,
      message: `Ödeme parçaları toplamı (${formatTry(sum)}) ödenecek tutarla (${formatTry(due)}) eşleşmiyor.`
    }
  }
  return { ok: true, sum }
}

export function applyPercentChange(price: number, percent: number): number {
  return Math.max(0, Math.round(price * (1 + percent / 100)))
}

export function applyFixedChange(price: number, delta: number): number {
  return Math.max(0, price + delta)
}

export function netSales(gross: number, discounts: number, cancels: number, refunds: number): number {
  return Math.max(0, gross - discounts - cancels - refunds)
}
