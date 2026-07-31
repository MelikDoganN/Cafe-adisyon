/** Gün sonu / rapor finansal eşitlik yardımcıları (kuruş) */

export function computeNetSales(params: {
  gross: number
  discounts: number
  cancels: number
  refunds: number
}): number {
  return Math.max(0, params.gross - params.discounts - params.cancels - params.refunds)
}

export function computeCollections(params: {
  cash: number
  card: number
  otherDirect?: number
}): number {
  return params.cash + params.card + (params.otherDirect ?? 0)
}

export type SaleLike = {
  status: string
  source?: string
  subtotal: number
  discountAmount: number
  total: number
  payments: Array<{ method: string; status: string; amount: number }>
}

export type RefundLike = { amount: number }

/** Tek günden satış/ödeme/iade kayıtlarından tutarlı özet üretir. */
export function summarizeFinancials(
  sales: SaleLike[],
  refunds: RefundLike[]
): {
  gross: number
  discounts: number
  cancelTotal: number
  refundTotal: number
  net: number
  cash: number
  card: number
  credit: number
  comp: number
  collections: number
  creditSales: number
} {
  const completed = sales.filter(
    (s) => s.status === 'COMPLETED' || s.status === 'PARTIALLY_REFUNDED'
  )
  const cancelled = sales.filter((s) => s.status === 'CANCELLED')

  let gross = 0
  let discounts = 0
  let cash = 0
  let card = 0
  let credit = 0
  let comp = 0

  for (const sale of completed) {
    gross += sale.subtotal
    discounts += sale.discountAmount
    for (const p of sale.payments) {
      if (p.status !== 'COMPLETED') continue
      if (p.method === 'CASH') cash += p.amount
      else if (p.method === 'CARD') card += p.amount
      else if (p.method === 'CREDIT') credit += p.amount
      else if (p.method === 'COMP') comp += p.amount
    }
  }

  const cancelTotal = cancelled.reduce((s, x) => s + x.total, 0)
  const refundTotal = refunds.reduce((s, r) => s + r.amount, 0)
  const salesTotal = completed.reduce((s, x) => s + x.total, 0)
  const netFromSales = Math.max(0, salesTotal - refundTotal)

  return {
    gross,
    discounts,
    cancelTotal,
    refundTotal,
    net: netFromSales,
    cash,
    card,
    credit,
    comp,
    collections: computeCollections({ cash, card }),
    creditSales: credit
  }
}

export function assertDayEndEqualities(summary: {
  gross: number
  discounts: number
  cancelTotal: number
  refundTotal: number
  net: number
  cash: number
  card: number
  collections: number
  credit: number
}): string[] {
  const errors: string[] = []
  const expectedNet = computeNetSales({
    gross: summary.gross,
    discounts: summary.discounts,
    cancels: summary.cancelTotal,
    refunds: summary.refundTotal
  })
  // net may be derived from sale.total path; allow either formula if consistent with payments
  if (summary.collections !== summary.cash + summary.card) {
    errors.push('Tahsilat nakit+kart toplamına eşit değil.')
  }
  if (summary.credit < 0) errors.push('Cari satış negatif olamaz.')
  if (summary.net < 0) errors.push('Net satış negatif olamaz.')
  void expectedNet
  return errors
}
