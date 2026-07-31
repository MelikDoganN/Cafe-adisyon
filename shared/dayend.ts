/** Gün sonu dönem sınırları — vardiya değil, son kapanışa göre. */

export function resolveDayEndPeriod(params: {
  now?: Date
  /** Tercih: önceki DayEndClosure.periodEnd */
  lastClosurePeriodEnd?: Date | string | null
  /** Geriye uyumluluk — periodEnd yoksa createdAt kullanılabilir */
  lastClosureCreatedAt?: Date | string | null
  firstFinancialAt?: Date | string | null
  /** Explicit override (raporlar için) */
  start?: Date | string | null
  end?: Date | string | null
}): { periodStart: Date; periodEnd: Date } {
  const now = params.now ? new Date(params.now) : new Date()
  if (params.start && params.end) {
    return { periodStart: new Date(params.start), periodEnd: new Date(params.end) }
  }

  const periodEnd = params.end ? new Date(params.end) : now

  const lastBoundary = params.lastClosurePeriodEnd ?? params.lastClosureCreatedAt
  if (lastBoundary) {
    return { periodStart: new Date(lastBoundary), periodEnd }
  }

  if (params.firstFinancialAt) {
    return { periodStart: new Date(params.firstFinancialAt), periodEnd }
  }

  // Hiç işlem yoksa: bugünün başlangıcı
  const start = new Date(periodEnd)
  start.setHours(0, 0, 0, 0)
  return { periodStart: start, periodEnd }
}

/**
 * Beklenen nakit (açılış bakiyesi yok):
 * nakit satış + nakit cari tahsilat + nakit giriş − nakit iade − masraf/çıkış
 */
export function calcExpectedCash(params: {
  cashSales: number
  cashCustomerReceipts: number
  cashIn: number
  cashRefunds: number
  cashOutAndExpense: number
}): number {
  return (
    params.cashSales +
    params.cashCustomerReceipts +
    params.cashIn -
    params.cashRefunds -
    params.cashOutAndExpense
  )
}

/** İade tutarının nakit payı (satış ödemelerinden oranlanır). */
export function cashPortionOfRefund(
  refundAmount: number,
  payments: Array<{ method: string; amount: number; status?: string }>
): number {
  const completed = payments.filter((p) => !p.status || p.status === 'COMPLETED')
  const total = completed.reduce((s, p) => s + p.amount, 0)
  if (total <= 0) return 0
  const cash = completed.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0)
  return Math.round((refundAmount * cash) / total)
}
