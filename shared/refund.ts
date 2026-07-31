/** İade/iptal tutar ve dağılım hesapları — kuruş cinsinden integer. */

export type RefundPaymentSlice = {
  method: 'CASH' | 'CARD' | 'CREDIT' | 'COMP'
  amount: number
}

export type RefundAllocation = {
  cashAmount: number
  cardAmount: number
  creditAmount: number
  compAmount: number
  method: 'CASH' | 'CARD' | 'CREDIT' | 'COMP' | 'MIXED'
}

export function refundableQty(quantity: number, returnedQuantity: number): number {
  return Math.max(0, quantity - returnedQuantity)
}

/**
 * Satır net tutarından iade (kuruş).
 * Oransal taban + kalan miktar için satır bakiyesi — kuruş sızıntısı olmaz.
 */
export function refundLineAmount(
  lineTotal: number,
  quantity: number,
  returnedQuantity: number,
  requestQty: number
): number {
  if (quantity <= 0 || requestQty <= 0) return 0
  const remaining = refundableQty(quantity, returnedQuantity)
  if (requestQty > remaining) return 0
  const refundedSoFar = Math.floor((lineTotal * returnedQuantity) / quantity)
  if (requestQty === remaining) return lineTotal - refundedSoFar
  const after = Math.floor((lineTotal * (returnedQuantity + requestQty)) / quantity)
  return after - refundedSoFar
}

export function canRefundQty(
  quantity: number,
  returnedQuantity: number,
  requestQty: number
): boolean {
  return requestQty > 0 && requestQty <= refundableQty(quantity, returnedQuantity)
}

/** Ödeme listesinden varsayılan iade dağılımı (oransal). */
export function defaultRefundAllocation(
  refundAmount: number,
  payments: Array<{ method: string; amount: number; status?: string }>
): RefundAllocation {
  const completed = payments.filter((p) => !p.status || p.status === 'COMPLETED')
  const cashPay = completed.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0)
  const cardPay = completed.filter((p) => p.method === 'CARD').reduce((s, p) => s + p.amount, 0)
  const creditPay = completed.filter((p) => p.method === 'CREDIT').reduce((s, p) => s + p.amount, 0)
  const compPay = completed.filter((p) => p.method === 'COMP').reduce((s, p) => s + p.amount, 0)
  const total = cashPay + cardPay + creditPay + compPay

  if (refundAmount <= 0 || total <= 0) {
    return { cashAmount: 0, cardAmount: 0, creditAmount: 0, compAmount: 0, method: 'COMP' }
  }

  // Tek yöntem
  const methods = [
    cashPay > 0 ? 'CASH' : null,
    cardPay > 0 ? 'CARD' : null,
    creditPay > 0 ? 'CREDIT' : null,
    compPay > 0 ? 'COMP' : null
  ].filter(Boolean) as Array<'CASH' | 'CARD' | 'CREDIT' | 'COMP'>

  if (methods.length === 1) {
    const m = methods[0]
    return {
      cashAmount: m === 'CASH' ? refundAmount : 0,
      cardAmount: m === 'CARD' ? refundAmount : 0,
      creditAmount: m === 'CREDIT' ? refundAmount : 0,
      compAmount: m === 'COMP' ? refundAmount : 0,
      method: m
    }
  }

  let cashAmount = Math.round((refundAmount * cashPay) / total)
  let cardAmount = Math.round((refundAmount * cardPay) / total)
  let creditAmount = Math.round((refundAmount * creditPay) / total)
  let compAmount = refundAmount - cashAmount - cardAmount - creditAmount
  // Kuruş düzeltmesi
  const sum = cashAmount + cardAmount + creditAmount + compAmount
  if (sum !== refundAmount) {
    const diff = refundAmount - sum
    if (cashPay > 0) cashAmount += diff
    else if (cardPay > 0) cardAmount += diff
    else if (creditPay > 0) creditAmount += diff
    else compAmount += diff
  }

  return {
    cashAmount,
    cardAmount,
    creditAmount,
    compAmount,
    method: 'MIXED'
  }
}

export function validateAllocation(
  refundAmount: number,
  alloc: Pick<RefundAllocation, 'cashAmount' | 'cardAmount' | 'creditAmount' | 'compAmount'>
): boolean {
  const sum = alloc.cashAmount + alloc.cardAmount + alloc.creditAmount + alloc.compAmount
  return (
    sum === refundAmount &&
    alloc.cashAmount >= 0 &&
    alloc.cardAmount >= 0 &&
    alloc.creditAmount >= 0 &&
    alloc.compAmount >= 0
  )
}

export function allocationMethod(
  alloc: Pick<RefundAllocation, 'cashAmount' | 'cardAmount' | 'creditAmount' | 'compAmount'>
): RefundAllocation['method'] {
  const parts = [
    alloc.cashAmount > 0 ? 'CASH' : null,
    alloc.cardAmount > 0 ? 'CARD' : null,
    alloc.creditAmount > 0 ? 'CREDIT' : null,
    alloc.compAmount > 0 ? 'COMP' : null
  ].filter(Boolean) as Array<'CASH' | 'CARD' | 'CREDIT' | 'COMP'>
  if (parts.length === 0) return 'COMP'
  if (parts.length === 1) return parts[0]
  return 'MIXED'
}

export const ITEM_REFUND_REASONS = [
  'Müşteri beğenmedi',
  'Yanlış ürün verildi',
  'Ürün hatalıydı',
  'Sipariş yanlış girildi',
  'Fazla ürün girildi',
  'Diğer'
] as const

export const SALE_CANCEL_REASONS = [
  'Yanlış satış girildi',
  'Yanlış ödeme yöntemi seçildi',
  'Müşteri işlemi iptal etti',
  'Mükerrer satış',
  'Teknik hata',
  'Diğer'
] as const

export function laterRefundBadge(status: string): string | null {
  if (status === 'CANCELLED') return 'Sonradan İptal'
  if (status === 'REFUNDED') return 'Sonradan Tam İade'
  if (status === 'PARTIALLY_REFUNDED') return 'Sonradan Kısmi İade'
  return null
}
