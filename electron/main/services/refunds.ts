import type { Prisma, PrismaClient, RefundType } from '@prisma/client'
import { ok, fail, type IpcResult } from '../../../shared/types'
import {
  allocationMethod,
  canRefundQty,
  defaultRefundAllocation,
  refundLineAmount,
  validateAllocation,
  type RefundAllocation
} from '../../../shared/refund'
import { requireAdmin, requireSession, verifyPassword } from './auth'

type Tx = Prisma.TransactionClient

const refundLocks = new Set<string>()

function withRefundLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (refundLocks.has(key)) {
    return Promise.reject(new Error('Bu işlem zaten devam ediyor. Lütfen bekleyin.'))
  }
  refundLocks.add(key)
  return fn().finally(() => refundLocks.delete(key))
}

async function nextRefundNumber(tx: Tx): Promise<string> {
  // sale sequence helper pattern — ayrı sayaç
  const counter = await tx.sequenceCounter.upsert({
    where: { id: 'refund' },
    create: { id: 'refund', value: 1, prefix: 'RF' },
    update: { value: { increment: 1 } }
  })
  return `RF${String(counter.value).padStart(6, '0')}`
}

async function findOriginalDayEnd(
  tx: Tx,
  soldAt: Date
): Promise<{ id: string; dayEndNumber?: string } | null> {
  const closures = await tx.dayEndClosure.findMany({
    where: { isFinalized: true, periodStart: { lte: soldAt }, periodEnd: { gte: soldAt } },
    orderBy: { periodEnd: 'desc' },
    take: 1
  })
  if (closures[0]) return { id: closures[0].id }
  return null
}

async function isSaleInClosedPeriod(tx: Tx, soldAt: Date): Promise<boolean> {
  const last = await tx.dayEndClosure.findFirst({
    where: { isFinalized: true },
    orderBy: { periodEnd: 'desc' },
    select: { periodEnd: true }
  })
  if (!last) return false
  return soldAt.getTime() < last.periodEnd.getTime()
}

async function assertRefundPin(
  prisma: PrismaClient,
  pin?: string
): Promise<IpcResult<null> | null> {
  const setting = await prisma.appSetting.findUnique({ where: { key: 'refundRequirePin' } })
  if (!setting || setting.value !== 'true') return null
  if (!pin?.trim()) return fail('İade/iptal için PIN gerekli.')
  const admin = await prisma.user.findFirst({
    where: { isActive: true, role: 'ADMIN' },
    orderBy: { createdAt: 'asc' }
  })
  if (!admin) return fail('Operatör bulunamadı.')
  const valid = await verifyPassword(pin.trim(), admin.passwordHash)
  if (!valid) return fail('PIN hatalı.')
  return null
}

export type RefundRequest = {
  saleId?: string
  type?: 'ITEM' | 'FULL' | 'PARTIAL' | 'FULL_CANCELLATION'
  reason?: string
  note?: string
  items?: Array<{ saleItemId: string; quantity: number }>
  /** Tek yöntem kısayolu */
  refundMethod?: 'CASH' | 'CARD' | 'CREDIT' | 'COMP' | 'MIXED'
  allocation?: {
    cashAmount?: number
    cardAmount?: number
    creditAmount?: number
    compAmount?: number
  }
  idempotencyKey?: string
  pin?: string
  printReceipt?: boolean
}

function resolveAllocation(
  refundAmount: number,
  payments: Array<{ method: string; amount: number; status: string }>,
  data: RefundRequest
): RefundAllocation | { error: string } {
  if (data.allocation) {
    const alloc: RefundAllocation = {
      cashAmount: data.allocation.cashAmount ?? 0,
      cardAmount: data.allocation.cardAmount ?? 0,
      creditAmount: data.allocation.creditAmount ?? 0,
      compAmount: data.allocation.compAmount ?? 0,
      method: 'MIXED'
    }
    alloc.method = allocationMethod(alloc)
    if (!validateAllocation(refundAmount, alloc)) {
      return { error: 'İade yöntemi dağılımı tutarla eşleşmiyor.' }
    }
    return alloc
  }

  if (data.refundMethod && data.refundMethod !== 'MIXED') {
    const m = data.refundMethod
    const alloc: RefundAllocation = {
      cashAmount: m === 'CASH' ? refundAmount : 0,
      cardAmount: m === 'CARD' ? refundAmount : 0,
      creditAmount: m === 'CREDIT' ? refundAmount : 0,
      compAmount: m === 'COMP' ? refundAmount : 0,
      method: m
    }
    return alloc
  }

  return defaultRefundAllocation(refundAmount, payments)
}

async function applyFinancialReversal(
  tx: Tx,
  params: {
    saleId: string
    saleNumber: string
    refundId: string
    alloc: RefundAllocation
    userId: string
    reason: string
    label: string
  }
): Promise<void> {
  const { alloc } = params

  if (alloc.cashAmount > 0) {
    await tx.cashMovement.create({
      data: {
        cashSessionId: null,
        type: 'REFUND',
        amount: -alloc.cashAmount,
        saleId: params.saleId,
        refundId: params.refundId,
        category: 'CASH',
        description: `${params.label} nakit ${params.saleNumber}: ${params.reason}`,
        createdById: params.userId
      }
    })
  }

  if (alloc.cardAmount > 0) {
    await tx.cashMovement.create({
      data: {
        cashSessionId: null,
        type: 'REFUND',
        amount: -alloc.cardAmount,
        saleId: params.saleId,
        refundId: params.refundId,
        category: 'CARD',
        description: `${params.label} kart ${params.saleNumber}: ${params.reason}`,
        createdById: params.userId
      }
    })
  }

  if (alloc.creditAmount > 0) {
    const sale = await tx.sale.findUnique({
      where: { id: params.saleId },
      include: { payments: true }
    })
    const creditPays =
      sale?.payments.filter((p) => p.method === 'CREDIT' && p.status === 'COMPLETED') ?? []
    let remaining = alloc.creditAmount
    for (const cp of creditPays) {
      if (remaining <= 0 || !cp.customerId) continue
      const portion = Math.min(remaining, cp.amount)
      remaining -= portion
      const customer = await tx.customer.findUniqueOrThrow({ where: { id: cp.customerId } })
      const newBalance = customer.balance - portion
      await tx.customer.update({ where: { id: customer.id }, data: { balance: newBalance } })
      await tx.customerLedgerEntry.create({
        data: {
          customerId: customer.id,
          type: 'REVERSAL',
          debit: 0,
          credit: portion,
          balanceAfter: newBalance,
          description: `${params.label} cari ters ${params.saleNumber}`,
          saleId: params.saleId,
          createdById: params.userId
        }
      })
    }
  }
  // COMP: finansal hareket yok
}

/**
 * Ürün bazlı iade veya tam iptal (ters kayıt). Satışı fiziksel silmez / masayı açmaz.
 */
export async function processRefund(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireAdmin()
  const data = raw as RefundRequest
  if (!data.saleId || !data.reason?.trim()) return fail('İade sebebi zorunludur.')
  if (data.reason.trim() === 'Diğer' && !data.note?.trim()) {
    return fail('“Diğer” seçildiğinde açıklama zorunludur.')
  }

  const pinCheck = await assertRefundPin(prisma, data.pin)
  if (pinCheck) return pinCheck

  const lockKey = `refund:${data.saleId}`

  try {
    return await withRefundLock(lockKey, async () =>
      prisma.$transaction(async (tx) => {
        if (data.idempotencyKey) {
          const existing = await tx.refund.findUnique({
            where: { idempotencyKey: data.idempotencyKey }
          })
          if (existing) return ok(existing)
        }

        const sale = await tx.sale.findUnique({
          where: { id: data.saleId },
          include: { items: true, payments: true, refunds: true }
        })
        if (!sale) return fail('İade edilecek satış bulunamadı.')
        if (sale.status === 'CANCELLED' || sale.status === 'REFUNDED') {
          return fail('Bu satış zaten tamamen iade/iptal edilmiş.')
        }

        const isCancellation = data.type === 'FULL_CANCELLATION'
        const itemCreates: Array<{
          saleItemId: string
          quantity: number
          amount: number
          productNameSnapshot: string
          unitPrice: number
          discountShare: number
        }> = []

        let refundAmount = 0

        if (isCancellation || data.type === 'FULL' || (!data.items?.length && !data.type)) {
          for (const saleItem of sale.items) {
            const already = saleItem.returnedQuantity ?? 0
            const remaining = saleItem.quantity - already
            if (remaining <= 0) continue
            const lineRefund = refundLineAmount(
              saleItem.lineTotal,
              saleItem.quantity,
              already,
              remaining
            )
            const discShare =
              saleItem.quantity > 0
                ? Math.round((saleItem.discountAmount * remaining) / saleItem.quantity)
                : 0
            refundAmount += lineRefund
            itemCreates.push({
              saleItemId: saleItem.id,
              quantity: remaining,
              amount: lineRefund,
              productNameSnapshot: saleItem.productName,
              unitPrice: saleItem.unitPrice,
              discountShare: discShare
            })
          }
          if (refundAmount <= 0) return fail('İade/iptal edilecek tutar kalmadı.')
        } else if (data.items && data.items.length > 0) {
          for (const row of data.items) {
            const saleItem = sale.items.find((si) => si.id === row.saleItemId)
            if (!saleItem) return fail('Satır bulunamadı.')
            const already = saleItem.returnedQuantity ?? 0
            if (!canRefundQty(saleItem.quantity, already, row.quantity)) {
              return fail('İade miktarı geçersiz: ' + saleItem.productName)
            }
            const lineRefund = refundLineAmount(
              saleItem.lineTotal,
              saleItem.quantity,
              already,
              row.quantity
            )
            const discShare =
              saleItem.quantity > 0
                ? Math.round((saleItem.discountAmount * row.quantity) / saleItem.quantity)
                : 0
            refundAmount += lineRefund
            itemCreates.push({
              saleItemId: saleItem.id,
              quantity: row.quantity,
              amount: lineRefund,
              productNameSnapshot: saleItem.productName,
              unitPrice: saleItem.unitPrice,
              discountShare: discShare
            })
          }
          if (refundAmount <= 0) return fail('İade tutarı sıfır.')
        } else {
          return fail('İade kalemleri seçilmedi.')
        }

        const prior = sale.refunds.reduce((s, r) => s + r.amount, 0)
        if (prior + refundAmount > sale.total) return fail('İade tutarı satışı aşıyor.')

        const allocResult = resolveAllocation(refundAmount, sale.payments, data)
        if ('error' in allocResult) return fail(allocResult.error)
        const alloc = allocResult

        const priorPeriod = await isSaleInClosedPeriod(tx, sale.soldAt)
        const originalDayEnd = priorPeriod ? await findOriginalDayEnd(tx, sale.soldAt) : null

        const refundNumber = await nextRefundNumber(tx)
        const refundType: RefundType = isCancellation
          ? 'FULL_CANCELLATION'
          : prior + refundAmount >= sale.total
            ? 'FULL'
            : itemCreates.length
              ? 'ITEM'
              : 'PARTIAL'

        const refund = await tx.refund.create({
          data: {
            refundNumber,
            saleId: sale.id,
            type: refundType,
            amount: refundAmount,
            reason: data.reason!.trim(),
            note: data.note?.trim() || null,
            refundMethod: alloc.method,
            cashAmount: alloc.cashAmount,
            cardAmount: alloc.cardAmount,
            creditAmount: alloc.creditAmount,
            compAmount: alloc.compAmount,
            idempotencyKey: data.idempotencyKey || null,
            originalDayEndClosureId: originalDayEnd?.id ?? null,
            isPriorPeriod: priorPeriod,
            createdById: user.id,
            items: {
              create: itemCreates.map((it) => ({
                saleItemId: it.saleItemId,
                quantity: it.quantity,
                amount: it.amount,
                productNameSnapshot: it.productNameSnapshot,
                unitPrice: it.unitPrice,
                discountShare: it.discountShare
              }))
            }
          },
          include: { items: true }
        })

        for (const row of itemCreates) {
          const updateData: Prisma.SaleItemUpdateInput = {
            returnedQuantity: { increment: row.quantity }
          }
          if (isCancellation) {
            updateData.cancelledQuantity = { increment: row.quantity }
          }
          await tx.saleItem.update({ where: { id: row.saleItemId }, data: updateData })
        }

        const fullyReversed = prior + refundAmount >= sale.total
        await tx.sale.update({
          where: { id: sale.id },
          data: isCancellation
            ? {
                status: 'CANCELLED',
                cancelledAt: new Date(),
                cancelledById: user.id,
                cancelReason: data.reason!.trim()
              }
            : {
                status: fullyReversed ? 'REFUNDED' : 'PARTIALLY_REFUNDED'
              }
        })

        // Tam iptalde ödemeleri iptal işaretle (silme yok)
        if (isCancellation && fullyReversed) {
          await tx.payment.updateMany({
            where: { saleId: sale.id, status: 'COMPLETED' },
            data: { status: 'CANCELLED', cancelledAt: new Date() }
          })
        }

        await applyFinancialReversal(tx, {
          saleId: sale.id,
          saleNumber: sale.saleNumber,
          refundId: refund.id,
          alloc,
          userId: user.id,
          reason: data.reason!.trim(),
          label: isCancellation ? 'Satış iptal' : 'İade'
        })

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: isCancellation ? 'CANCEL' : 'REFUND',
            entityType: 'Sale',
            entityId: sale.id,
            summary: `${isCancellation ? 'Satış iptal' : 'İade'} ${refund.refundNumber}: ${sale.saleNumber} — ${data.reason}`
          }
        })

        // Masa / order'a dokunma
        return ok(refund)
      })
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'İade işlemi başarısız.'
    return fail(message)
  }
}

/** @deprecated alias — sales.refund IPC */
export async function refundSale(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  return processRefund(prisma, raw)
}

/** Tam satış iptali — ters kayıt; open order cancel ile karıştırma. */
export async function cancelSale(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const data = raw as RefundRequest
  return processRefund(prisma, {
    ...data,
    type: 'FULL_CANCELLATION',
    items: undefined
  })
}

export async function listRefunds(
  prisma: PrismaClient,
  raw?: unknown
): Promise<IpcResult<unknown>> {
  requireSession()
  const data = (raw as {
    page?: number
    pageSize?: number
    type?: string
    method?: string
    saleNumber?: string
    tableName?: string
    customerId?: string
    start?: string
    end?: string
  }) ?? {}
  const page = data.page ?? 1
  const pageSize = Math.min(data.pageSize ?? 50, 100)

  const where: Prisma.RefundWhereInput = {}
  if (data.type === 'ITEM') where.type = { in: ['ITEM', 'PARTIAL', 'FULL'] }
  if (data.type === 'FULL_CANCELLATION') where.type = 'FULL_CANCELLATION'
  if (data.method) where.refundMethod = data.method
  if (data.start || data.end) {
    where.createdAt = {}
    if (data.start) where.createdAt.gte = new Date(data.start)
    if (data.end) where.createdAt.lte = new Date(data.end)
  }
  if (data.saleNumber || data.tableName || data.customerId) {
    where.sale = {}
    if (data.saleNumber) where.sale.saleNumber = { contains: data.saleNumber }
    if (data.tableName) where.sale.tableName = { contains: data.tableName }
    if (data.customerId) where.sale.customerId = data.customerId
  }

  const [items, total] = await Promise.all([
    prisma.refund.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        sale: { include: { customer: true, payments: true } },
        items: true,
        createdBy: true
      }
    }),
    prisma.refund.count({ where })
  ])

  return ok({
    items: items.map((r) => ({
      id: r.id,
      refundNumber: r.refundNumber,
      type: r.type,
      amount: r.amount,
      reason: r.reason,
      note: r.note,
      refundMethod: r.refundMethod,
      cashAmount: r.cashAmount,
      cardAmount: r.cardAmount,
      creditAmount: r.creditAmount,
      isPriorPeriod: r.isPriorPeriod,
      createdAt: r.createdAt.toISOString(),
      saleId: r.saleId,
      saleNumber: r.sale.saleNumber,
      saleSoldAt: r.sale.soldAt.toISOString(),
      tableName: r.sale.tableName,
      source: r.sale.source,
      customerName: r.sale.customer?.name ?? null,
      itemSummary:
        r.type === 'FULL_CANCELLATION'
          ? 'Tam Satış'
          : r.items.map((i) => i.productNameSnapshot || '').filter(Boolean).join(', ') ||
            `${r.items.length} kalem`,
      items: r.items
    })),
    total,
    page,
    pageSize
  })
}
