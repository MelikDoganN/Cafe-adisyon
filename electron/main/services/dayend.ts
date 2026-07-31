import type { PrismaClient } from '@prisma/client'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { requireAdmin, requireSession } from './auth'
import {
  calcExpectedCash,
  cashPortionOfRefund,
  resolveDayEndPeriod
} from '../../../shared/dayend'
import { toLocalImgUrl } from '../../../shared/product-image'

function durationLabel(openedAt?: Date | string | null, closedAt?: Date | string | null): string {
  if (!openedAt || !closedAt) return '—'
  const ms = new Date(closedAt).getTime() - new Date(openedAt).getTime()
  if (ms < 0) return '—'
  const mins = Math.floor(ms / 60000)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}s ${m}dk` : `${m} dk`
}

async function resolvePeriodBounds(
  prisma: PrismaClient,
  raw?: { start?: string; end?: string }
): Promise<{ periodStart: Date; periodEnd: Date }> {
  if (raw?.start && raw?.end) {
    return resolveDayEndPeriod({ start: raw.start, end: raw.end })
  }

  const lastClosure = await prisma.dayEndClosure.findFirst({
    where: { isFinalized: true },
    orderBy: { periodEnd: 'desc' },
    select: { periodEnd: true, createdAt: true }
  })

  if (lastClosure) {
    return resolveDayEndPeriod({ lastClosurePeriodEnd: lastClosure.periodEnd })
  }

  const [firstSale, firstMovement] = await Promise.all([
    prisma.sale.findFirst({ orderBy: { soldAt: 'asc' }, select: { soldAt: true } }),
    prisma.cashMovement.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } })
  ])
  const candidates = [firstSale?.soldAt, firstMovement?.createdAt].filter(Boolean) as Date[]
  const firstFinancialAt =
    candidates.length > 0 ? new Date(Math.min(...candidates.map((d) => d.getTime()))) : null

  return resolveDayEndPeriod({ firstFinancialAt })
}

export async function buildDayEndSummary(
  prisma: PrismaClient,
  raw?: { start?: string; end?: string }
): Promise<Record<string, unknown>> {
  const { periodStart: start, periodEnd: end } = await resolvePeriodBounds(prisma, raw)

  const openOrders = await prisma.order.findMany({
    where: { status: 'OPEN' },
    include: { table: true, items: { where: { isCancelled: false } } }
  })

  const sales = await prisma.sale.findMany({
    where: { soldAt: { gte: start, lte: end } },
    include: {
      payments: true,
      items: true,
      createdBy: true,
      customer: true,
      order: true,
      refunds: { include: { items: true } }
    },
    orderBy: { soldAt: 'asc' }
  })

  const completed = sales.filter((s) => s.status === 'COMPLETED' || s.status === 'PARTIALLY_REFUNDED')
  const cancelled = sales.filter((s) => s.status === 'CANCELLED')
  const refunds = await prisma.refund.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { sale: { include: { payments: true } }, items: true }
  })

  const samePeriodRefunds = refunds.filter((r) => !r.isPriorPeriod)
  const priorPeriodRefunds = refunds.filter((r) => r.isPriorPeriod)

  let cash = 0
  let card = 0
  let credit = 0
  let gross = 0
  let discount = 0
  let tableSales = 0
  let quickSales = 0
  let paymentOpCount = 0
  let soldItemCount = 0

  for (const sale of completed) {
    gross += sale.subtotal
    discount += sale.discountAmount
    if (sale.source === 'TABLE') tableSales += sale.total
    else quickSales += sale.total
    for (const item of sale.items) {
      soldItemCount += item.quantity
    }
    for (const p of sale.payments) {
      if (p.status !== 'COMPLETED') continue
      paymentOpCount += 1
      if (p.method === 'CASH') cash += p.amount
      if (p.method === 'CARD') card += p.amount
      if (p.method === 'CREDIT') credit += p.amount
    }
  }

  const refundTotal = samePeriodRefunds.reduce((s, r) => s + r.amount, 0)
  const priorPeriodRefundTotal = priorPeriodRefunds.reduce((s, r) => s + r.amount, 0)
  let cashRefundTotal = 0
  for (const r of refunds) {
    // Nakit payı: kayıttaki cashAmount (yeni) veya oransal (eski)
    const cashPart =
      r.cashAmount > 0 || r.cardAmount > 0 || r.creditAmount > 0 || r.compAmount > 0
        ? r.cashAmount
        : cashPortionOfRefund(r.amount, r.sale.payments)
    cashRefundTotal += cashPart
  }

  // İptaller: bu dönemde satılıp iptal edilenler (soldAt dönem içi)
  const cancelTotal = cancelled.reduce((s, s2) => s + s2.total, 0)
  // Dönem neti: dönem satışları − dönem içi iadeler (geçmiş dönem iadeleri neti düşürmez)
  const net = Math.max(0, completed.reduce((s, x) => s + x.total, 0) - refundTotal)

  // Aktif dönem: henüz bir gün sonuna bağlanmamış hareketler (+ dönem zaman aralığı)
  const movements = await prisma.cashMovement.findMany({
    where: {
      dayEndClosureId: null,
      createdAt: { gte: start, lte: end }
    },
    orderBy: { createdAt: 'asc' }
  })

  const expenseTotal = movements
    .filter((m) => m.type === 'EXPENSE' || m.type === 'CASH_OUT')
    .reduce((s, m) => s + Math.abs(m.amount), 0)

  const cashIn = movements
    .filter((m) => m.type === 'CASH_IN')
    .reduce((s, m) => s + Math.max(0, m.amount), 0)

  const collections = movements.filter((m) => m.type === 'CUSTOMER_RECEIPT')
  let cashCustomerReceipts = 0
  let cardCustomerReceipts = 0
  for (const m of collections) {
    const cat = (m.category || '').toUpperCase()
    if (cat === 'CARD') cardCustomerReceipts += Math.max(0, m.amount)
    else cashCustomerReceipts += Math.max(0, m.amount)
  }
  const customerReceipts = cashCustomerReceipts + cardCustomerReceipts

  const expectedCash = calcExpectedCash({
    cashSales: cash,
    cashCustomerReceipts,
    cashIn,
    cashRefunds: cashRefundTotal,
    cashOutAndExpense: expenseTotal
  })

  const productMap = new Map<
    string,
    {
      name: string
      categoryName: string | null
      imageFileName: string | null
      imageUrl: string | null
      qty: number
      returnedQty: number
      netQty: number
      total: number
    }
  >()
  const categoryMap = new Map<string, { categoryName: string; qty: number; total: number }>()

  for (const sale of completed) {
    for (const item of sale.items) {
      const key = item.productId || item.productName
      const prev = productMap.get(key) ?? {
        name: item.productName,
        categoryName: item.categoryName ?? null,
        imageFileName: item.imageFileName ?? null,
        imageUrl: item.imageFileName ? toLocalImgUrl(item.imageFileName) : null,
        qty: 0,
        returnedQty: 0,
        netQty: 0,
        total: 0
      }
      prev.qty += item.quantity
      prev.returnedQty += item.returnedQuantity ?? 0
      prev.netQty = prev.qty - prev.returnedQty
      prev.total += item.lineTotal
      if (!prev.categoryName && item.categoryName) prev.categoryName = item.categoryName
      if (!prev.imageFileName && item.imageFileName) {
        prev.imageFileName = item.imageFileName
        prev.imageUrl = toLocalImgUrl(item.imageFileName)
      }
      productMap.set(key, prev)

      const cat = item.categoryName || 'Diğer'
      const cprev = categoryMap.get(cat) ?? { categoryName: cat, qty: 0, total: 0 }
      cprev.qty += item.quantity
      cprev.total += item.lineTotal
      categoryMap.set(cat, cprev)
    }
  }

  const mapSaleDetail = (sale: (typeof completed)[number]) => {
    const methods = sale.payments
      .filter((p) => p.status === 'COMPLETED')
      .map((p) => p.method)
    const openedAt = sale.openedAt ?? sale.order?.openedAt ?? null
    const closedAt = sale.closedAt ?? sale.soldAt
    const paymentParts = sale.payments
      .filter((p) => p.status === 'COMPLETED')
      .map((p) => ({ method: p.method, amount: p.amount }))
    return {
      saleId: sale.id,
      saleNumber: sale.saleNumber,
      source: sale.source,
      tableName: sale.tableName,
      orderNumber: sale.order?.orderNumber ?? null,
      openedAt: openedAt ? new Date(openedAt).toISOString() : null,
      closedAt: closedAt ? new Date(closedAt).toISOString() : null,
      soldAt: sale.soldAt.toISOString(),
      durationLabel: durationLabel(openedAt, closedAt),
      itemCount: sale.items.reduce((s, i) => s + i.quantity, 0),
      subtotal: sale.subtotal,
      discountAmount: sale.discountAmount,
      total: sale.total,
      paymentMethods: methods,
      paymentParts,
      customerName: sale.customer?.name ?? null,
      customerId: sale.customerId ?? null,
      items: sale.items.map((i) => ({
        productName: i.productName,
        categoryName: i.categoryName,
        imageFileName: i.imageFileName,
        imageUrl: i.imageFileName ? toLocalImgUrl(i.imageFileName) : null,
        quantity: i.quantity,
        returnedQuantity: i.returnedQuantity,
        unitPrice: i.unitPrice,
        discountAmount: i.discountAmount,
        lineTotal: i.lineTotal,
        note: i.note
      }))
    }
  }

  const tableSalesDetail = completed.filter((s) => s.source === 'TABLE').map(mapSaleDetail)
  const quickSalesDetail = completed.filter((s) => s.source === 'QUICK').map(mapSaleDetail)

  const cashOut = movements
    .filter((m) => m.type === 'CASH_OUT')
    .reduce((s, m) => s + Math.abs(m.amount), 0)
  const expensesOnly = movements
    .filter((m) => m.type === 'EXPENSE')
    .reduce((s, m) => s + Math.abs(m.amount), 0)

  return {
    periodStart: start.toISOString(),
    periodEnd: end.toISOString(),
    gross,
    discount,
    cancelTotal,
    refundTotal,
    priorPeriodRefundTotal,
    cashRefundTotal,
    net,
    cash,
    card,
    credit,
    customerReceipts,
    cashCustomerReceipts,
    cardCustomerReceipts,
    cashIn,
    expenseTotal,
    expectedCash,
    saleCount: completed.length,
    closedAccountCount: completed.filter((s) => s.source === 'TABLE').length,
    paymentOpCount,
    soldItemCount,
    cancelCount: cancelled.length,
    averageTicket: completed.length ? Math.round(net / completed.length) : 0,
    tableSales,
    quickSales,
    saleIds: completed.map((s) => s.id),
    tableSalesDetail,
    quickSalesDetail,
    productSummary: Array.from(productMap.values()).sort((a, b) => b.qty - a.qty),
    categorySummary: Array.from(categoryMap.values()).sort((a, b) => b.total - a.total),
    cashSummary: {
      cashSales: cash,
      cashCustomerReceipts,
      cashIn,
      expenses: expensesOnly,
      cashOut,
      cashRefunds: cashRefundTotal,
      expectedCash
    },
    movements: movements.map((m) => ({
      id: m.id,
      type: m.type,
      amount: m.amount,
      category: m.category,
      description: m.description,
      createdAt: m.createdAt.toISOString(),
      saleId: m.saleId,
      refundId: m.refundId,
      referenceNo: m.referenceNo
    })),
    refundDetails: refunds.map((r) => ({
      id: r.id,
      saleId: r.saleId,
      saleNumber: r.sale.saleNumber,
      tableName: r.sale.tableName,
      source: r.sale.source,
      amount: r.amount,
      reason: r.reason,
      type: r.type,
      refundMethod: r.refundMethod,
      isPriorPeriod: r.isPriorPeriod,
      createdAt: r.createdAt.toISOString(),
      items: r.items.map((it) => ({
        saleItemId: it.saleItemId,
        quantity: it.quantity,
        amount: it.amount,
        productNameSnapshot: it.productNameSnapshot
      })),
      paymentMethods: r.sale.payments
        .filter((p) => p.status === 'COMPLETED')
        .map((p) => p.method)
    })),
    priorPeriodRefundDetails: priorPeriodRefunds.map((r) => ({
      id: r.id,
      saleId: r.saleId,
      saleNumber: r.sale.saleNumber,
      amount: r.amount,
      reason: r.reason,
      type: r.type,
      originalDayEndClosureId: r.originalDayEndClosureId,
      createdAt: r.createdAt.toISOString()
    })),
    topProducts: Array.from(productMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10),
    openOrders: openOrders.map((o) => ({
      id: o.id,
      tableId: o.tableId,
      tableName: o.table?.name ?? null,
      total: o.total,
      orderNumber: o.orderNumber,
      itemCount: o.items.reduce((s, i) => s + i.quantity, 0)
    }))
  }
}

export async function previewDayEnd(
  prisma: PrismaClient,
  raw?: unknown
): Promise<IpcResult<unknown>> {
  requireAdmin()
  const data = (raw as { start?: string; end?: string }) ?? {}
  const summary = await buildDayEndSummary(prisma, data)
  return ok(summary)
}

export async function finalizeDayEnd(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireAdmin()
  const data = raw as { note?: string; force?: boolean }

  const preview = await previewDayEnd(prisma)
  if (!preview.ok) return preview
  const summary = preview.data as {
    openOrders: Array<{ tableName?: string | null; orderNumber: string }>
    periodStart: string
    periodEnd: string
    saleIds: string[]
  }

  if (summary.openOrders.length > 0 && !data.force) {
    const names = summary.openOrders
      .map((o) => o.tableName || o.orderNumber)
      .filter(Boolean)
      .slice(0, 8)
      .join(', ')
    return fail(
      `Gün sonu için önce masaları kapatın. Açık adisyonlar: ${names}${
        summary.openOrders.length > 8 ? '…' : ''
      }`
    )
  }

  const periodEnd = new Date()
  const payload = {
    ...summary,
    periodEnd: periodEnd.toISOString(),
    note: data.note ?? null,
    finalizedAt: periodEnd.toISOString(),
    finalizedBy: user.displayName
  }

  const periodStart = new Date(summary.periodStart)

  const closure = await prisma.$transaction(async (tx) => {
    // Döneme ait henüz arşivlenmemiş kasa hareketlerini kilitle/bağla
    const toArchive = await tx.cashMovement.findMany({
      where: {
        dayEndClosureId: null,
        createdAt: { gte: periodStart, lte: periodEnd }
      },
      select: { id: true }
    })

    const dayEnd = await tx.dayEndClosure.create({
      data: {
        cashSessionId: null,
        closedById: user.id,
        periodStart,
        periodEnd,
        summaryJson: JSON.stringify({
          ...payload,
          cashMovementIds: toArchive.map((m) => m.id),
          cashMovementCount: toArchive.length
        }),
        isFinalized: true,
        snapshot: {
          create: {
            payloadJson: JSON.stringify({
              ...payload,
              cashMovementIds: toArchive.map((m) => m.id),
              cashMovementCount: toArchive.length
            })
          }
        }
      },
      include: { snapshot: true }
    })

    if (toArchive.length > 0) {
      const linked = await tx.cashMovement.updateMany({
        where: {
          id: { in: toArchive.map((m) => m.id) },
          dayEndClosureId: null
        },
        data: { dayEndClosureId: dayEnd.id }
      })
      if (linked.count !== toArchive.length) {
        throw new Error('Kasa hareketleri arşivlenirken çakışma oluştu. İşlem geri alındı.')
      }
    }

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'DAY_END',
        entityType: 'DayEndClosure',
        entityId: dayEnd.id,
        summary: 'Gün sonu tamamlandı',
        afterJson: JSON.stringify({
          saleIds: summary.saleIds,
          saleCount: summary.saleIds?.length ?? 0,
          cashMovementCount: toArchive.length
        })
      }
    })

    return dayEnd
  })

  return ok(closure)
}

export async function listDayEndClosures(prisma: PrismaClient): Promise<IpcResult<unknown>> {
  requireSession()
  const items = await prisma.dayEndClosure.findMany({
    where: { isFinalized: true },
    orderBy: { periodEnd: 'desc' },
    take: 100,
    include: { closedBy: true }
  })
  return ok(
    items.map((item) => {
      let summary: Record<string, unknown> = {}
      try {
        summary = JSON.parse(item.summaryJson) as Record<string, unknown>
      } catch {
        summary = {}
      }
      return {
        id: item.id,
        periodStart: item.periodStart.toISOString(),
        periodEnd: item.periodEnd.toISOString(),
        createdAt: item.createdAt.toISOString(),
        closedBy: item.closedBy.displayName,
        net: Number(summary.net ?? 0),
        cash: Number(summary.cash ?? 0),
        card: Number(summary.card ?? 0),
        credit: Number(summary.credit ?? 0),
        customerReceipts: Number(summary.customerReceipts ?? 0),
        refundTotal: Number(summary.refundTotal ?? 0),
        expenseTotal: Number(summary.expenseTotal ?? 0),
        expectedCash: Number(summary.expectedCash ?? 0),
        closedAccountCount: Number(summary.closedAccountCount ?? summary.saleCount ?? 0),
        quickSales: Number(summary.quickSales ?? 0),
        tableSales: Number(summary.tableSales ?? 0),
        dayEndNumber: item.id.slice(-6).toUpperCase()
      }
    })
  )
}

export async function getDayEndClosure(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  requireSession()
  const id = (raw as { id?: string }).id
  if (!id) return fail('Gün sonu seçilmedi.')
  const item = await prisma.dayEndClosure.findUnique({
    where: { id },
    include: {
      snapshot: true,
      closedBy: true,
      cashMovements: { orderBy: { createdAt: 'asc' } }
    }
  })
  if (!item) return fail('Kayıt bulunamadı.')
  let payload: Record<string, unknown> = {}
  try {
    payload = JSON.parse(item.snapshot?.payloadJson || item.summaryJson) as Record<string, unknown>
  } catch {
    payload = {}
  }
  // Canlı arşiv kayıtları snapshot'taki movements listesini tamamlar / önceliklendirir
  const archivedMovements = item.cashMovements.map((m) => ({
    id: m.id,
    type: m.type,
    amount: Number(m.amount),
    category: m.category,
    description: m.description,
    createdAt: m.createdAt.toISOString(),
    saleId: m.saleId,
    refundId: m.refundId,
    referenceNo: m.referenceNo
  }))
  if (archivedMovements.length > 0) {
    payload = { ...payload, cashMovements: archivedMovements, movements: archivedMovements }
  }
  return ok({
    id: item.id,
    periodStart: item.periodStart.toISOString(),
    periodEnd: item.periodEnd.toISOString(),
    createdAt: item.createdAt.toISOString(),
    closedBy: item.closedBy.displayName,
    dayEndNumber: item.id.slice(-6).toUpperCase(),
    summary: payload,
    cashMovements: archivedMovements
  })
}
