import type { PrismaClient, Prisma } from '@prisma/client'
import { calcLineTotal, calcOrderTotals } from '../../../shared/money'
import { ok, fail, type IpcResult } from '../../../shared/types'
import {
  TABLE_TRANSFER_BUSY_MSG,
  TABLE_TRANSFER_INACTIVE_MSG,
  TABLE_TRANSFER_NO_SOURCE_MSG,
  TABLE_TRANSFER_OCCUPIED_MSG,
  TABLE_TRANSFER_SAME_MSG,
  validateTransferTarget
} from '../../../shared/table-transfer'
import { nextOrderNumber, requireSession, requireAdmin } from './auth'
import { enrichOrderImages, orderItemProductInclude } from './products'
import { settleOrderAfterPayment, syncTableOccupancy } from './order-close'

/** Çift tıklama / paralel taşıma kilidi */
const transferInFlight = new Set<string>()

type Tx = Prisma.TransactionClient

function okOrder<T>(order: T): IpcResult<T> {
  return ok(enrichOrderImages(order))
}

const openOrderInclude = {
  items: { include: orderItemProductInclude, orderBy: { addedAt: 'asc' as const } },
  openedBy: true,
  table: { include: { area: true } }
} as const

async function recalcOrder(tx: Tx, orderId: string): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: true }
  })
  const totals = calcOrderTotals({
    items: order.items.map((i) => ({ lineTotal: i.lineTotal, isCancelled: i.isCancelled })),
    discountAmount: order.discountPercent > 0 ? undefined : order.discountAmount,
    discountPercent: order.discountPercent > 0 ? order.discountPercent : undefined
  })
  await tx.order.update({
    where: { id: orderId },
    data: {
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      total: totals.total
    }
  })
}

export async function openOrder(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { tableId?: string; guestCount?: number }
  if (!data.tableId) return fail('Masa seçilmedi.')

  return prisma.$transaction(async (tx) => {
    const table = await tx.table.findUnique({ where: { id: data.tableId } })
    if (!table || !table.isActive) return fail('Masa bulunamadı veya pasif.')
    if (table.status === 'INACTIVE') return fail('Pasif masa açılamaz.')

    const existing = await tx.order.findFirst({
      where: { tableId: data.tableId, status: 'OPEN' },
      include: {
        ...openOrderInclude
      }
    })
    if (existing) return okOrder(existing)

    const orderNumber = await nextOrderNumber(tx)
    const order = await tx.order.create({
      data: {
        orderNumber,
        tableId: data.tableId,
        guestCount: data.guestCount ?? 1,
        openedById: user.id,
        status: 'OPEN'
      }
    })
    await tx.table.update({
      where: { id: data.tableId },
      data: { status: 'OCCUPIED' }
    })
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'CREATE',
        entityType: 'Order',
        entityId: order.id,
        summary: `Masa açıldı: ${table.name} (${order.orderNumber})`
      }
    })

    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude
      }
    })
    return okOrder(full)
  })
}

export async function addOrderItem(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    orderId?: string
    productId?: string
    quantity?: number
    note?: string
  }
  if (!data.orderId || !data.productId) return fail('Sipariş bilgileri eksik.')
  const qty = data.quantity ?? 1
  if (qty < 1) return fail('Miktar en az 1 olmalı.')

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: data.orderId } })
    if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')

    const product = await tx.product.findUnique({ where: { id: data.productId } })
    if (!product || !product.isActive || !product.isAvailable) {
      return fail('Ürün satışa kapalı veya bulunamadı.')
    }

    const existing = await tx.orderItem.findFirst({
      where: {
        orderId: order.id,
        productId: product.id,
        isCancelled: false,
        note: data.note ?? null,
        isComplimentary: false,
        discountAmount: 0
      }
    })

    if (existing && !data.note) {
      const quantity = existing.quantity + qty
      const lineTotal = calcLineTotal(existing.unitPrice, quantity, existing.discountAmount)
      await tx.orderItem.update({
        where: { id: existing.id },
        data: { quantity, lineTotal }
      })
    } else {
      const lineTotal = calcLineTotal(product.salePrice, qty)
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: product.id,
          productName: product.name,
          unitPrice: product.salePrice,
          quantity: qty,
          note: data.note || null,
          lineTotal,
          vatRate: 0,
          addedById: user.id
        }
      })
    }

    await recalcOrder(tx, order.id)
    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude
      }
    })
    return okOrder(full)
  })
}

export async function updateOrderItem(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  requireSession()
  const data = raw as {
    orderItemId?: string
    quantity?: number
    note?: string
    isComplimentary?: boolean
    discountAmount?: number
  }
  if (!data.orderItemId) return fail('Kalem seçilmedi.')

  return prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id: data.orderItemId } })
    if (!item || item.isCancelled) return fail('Kalem bulunamadı.')
    const order = await tx.order.findUnique({ where: { id: item.orderId } })
    if (!order || order.status !== 'OPEN') return fail('Adisyon kapalı.')

    const quantity = data.quantity ?? item.quantity
    if (quantity < 1) return fail('Miktar en az 1 olmalı.')

    const isComplimentary = data.isComplimentary ?? item.isComplimentary
    const discountAmount = data.discountAmount ?? item.discountAmount
    const lineTotal = calcLineTotal(item.unitPrice, quantity, discountAmount, isComplimentary)

    await tx.orderItem.update({
      where: { id: item.id },
      data: {
        quantity,
        note: data.note !== undefined ? data.note : item.note,
        isComplimentary,
        discountAmount,
        lineTotal
      }
    })
    await recalcOrder(tx, order.id)
    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude
      }
    })
    return okOrder(full)
  })
}

export async function cancelOrderItem(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { orderItemId?: string; reason?: string; quantity?: number }
  if (!data.orderItemId || !data.reason?.trim()) return fail('İptal sebebi zorunludur.')

  return prisma.$transaction(async (tx) => {
    const item = await tx.orderItem.findUnique({ where: { id: data.orderItemId } })
    if (!item || item.isCancelled) return fail('Kalem bulunamadı.')
    const order = await tx.order.findUnique({ where: { id: item.orderId } })
    if (!order || order.status !== 'OPEN') return fail('Adisyon kapalı.')

    const cancelQty = data.quantity ?? item.quantity
    if (cancelQty < 1 || cancelQty > item.quantity) return fail('İptal miktarı geçersiz.')

    await tx.orderItemCancellation.create({
      data: {
        orderItemId: item.id,
        quantity: cancelQty,
        reason: data.reason!.trim(),
        cancelledById: user.id
      }
    })

    if (cancelQty === item.quantity) {
      await tx.orderItem.update({
        where: { id: item.id },
        data: { isCancelled: true, lineTotal: 0 }
      })
    } else {
      const quantity = item.quantity - cancelQty
      const lineTotal = calcLineTotal(item.unitPrice, quantity, item.discountAmount, item.isComplimentary)
      await tx.orderItem.update({
        where: { id: item.id },
        data: { quantity, lineTotal }
      })
    }

    await recalcOrder(tx, order.id)
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'CANCEL',
        entityType: 'OrderItem',
        entityId: item.id,
        summary: `Kalem iptal: ${item.productName} x${cancelQty} — ${data.reason}`
      }
    })

    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude
      }
    })
    return okOrder(full)
  })
}

export async function applyOrderDiscount(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { orderId?: string; discountAmount?: number; discountPercent?: number }
  if (!data.orderId) return fail('Adisyon seçilmedi.')

  if (user.role !== 'ADMIN' && !user.canDiscount) {
    return fail('İndirim yetkiniz yok.')
  }
  if (
    user.role !== 'ADMIN' &&
    data.discountPercent != null &&
    data.discountPercent > user.maxDiscountPct
  ) {
    return fail(`En fazla %${user.maxDiscountPct} indirim uygulayabilirsiniz.`)
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: data.orderId } })
    if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')

    await tx.order.update({
      where: { id: order.id },
      data: {
        discountAmount: data.discountPercent ? 0 : data.discountAmount ?? 0,
        discountPercent: data.discountPercent ?? 0
      }
    })
    await recalcOrder(tx, order.id)
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'DISCOUNT',
        entityType: 'Order',
        entityId: order.id,
        summary: 'Adisyon indirimi uygulandı'
      }
    })
    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude
      }
    })
    return okOrder(full)
  })
}

export async function setOrderNote(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  requireSession()
  const data = raw as { orderId?: string; note?: string }
  if (!data.orderId) return fail('Adisyon seçilmedi.')
  const order = await prisma.order.update({
    where: { id: data.orderId },
    data: { note: data.note ?? null },
    include: {
      ...openOrderInclude
    }
  })
  return okOrder(order)
}

export async function transferOrder(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { orderId?: string; targetTableId?: string }
  if (!data.orderId || !data.targetTableId) return fail('Aktarım bilgileri eksik.')

  if (transferInFlight.has(data.orderId)) return fail(TABLE_TRANSFER_BUSY_MSG)
  transferInFlight.add(data.orderId)

  try {
    return await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: data.orderId },
        include: {
          items: { where: { isCancelled: false } },
          table: { include: { area: true } }
        }
      })
      if (!order || order.status !== 'OPEN' || !order.tableId) {
        return fail(TABLE_TRANSFER_NO_SOURCE_MSG)
      }

      const sourceTableId = order.tableId
      const target = await tx.table.findUnique({
        where: { id: data.targetTableId },
        include: { area: true }
      })
      if (!target) return fail('Hedef masa bulunamadı.')

      const targetOpen = await tx.order.findFirst({
        where: { tableId: target.id, status: 'OPEN' },
        select: { id: true }
      })

      const validation = validateTransferTarget({
        sourceTableId,
        target: {
          id: target.id,
          name: target.name,
          isActive: target.isActive,
          status: target.status,
          hasOpenOrder: Boolean(targetOpen)
        }
      })
      if (!validation.ok) {
        if (validation.error === TABLE_TRANSFER_SAME_MSG) return fail(TABLE_TRANSFER_SAME_MSG)
        if (validation.error === TABLE_TRANSFER_INACTIVE_MSG) return fail(TABLE_TRANSFER_INACTIVE_MSG)
        if (validation.error === TABLE_TRANSFER_OCCUPIED_MSG) return fail(TABLE_TRANSFER_OCCUPIED_MSG)
        return fail(validation.error)
      }

      // Parent + child OPEN ailesinin tamamını taşı (ilişkiler korunur)
      const rootId = order.parentOrderId ?? order.id
      const family = await tx.order.findMany({
        where: {
          status: 'OPEN',
          OR: [{ id: rootId }, { parentOrderId: rootId }]
        },
        select: { id: true, orderNumber: true, tableId: true, parentOrderId: true }
      })
      if (!family.some((o) => o.id === order.id)) {
        return fail(TABLE_TRANSFER_NO_SOURCE_MSG)
      }

      const movedIds = family.map((o) => o.id)
      for (const o of family) {
        await tx.order.update({
          where: { id: o.id },
          data: { tableId: target.id }
        })
      }

      // Satış / ödeme oluşturulmaz — yalnızca tableId + masa durumu
      await syncTableOccupancy(tx, sourceTableId)
      await syncTableOccupancy(tx, target.id)

      const sourceName = order.table
        ? `${order.table.area?.name ? `${order.table.area.name} ` : ''}${order.table.name}`.trim()
        : sourceTableId
      const targetName = `${target.area?.name ? `${target.area.name} ` : ''}${target.name}`.trim()
      const itemCount = order.items.reduce((n, i) => n + i.quantity, 0)

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'TRANSFER',
          entityType: 'Order',
          entityId: order.id,
          summary: `Adisyon ${sourceName} → ${target.name} taşındı`,
          beforeJson: JSON.stringify({
            sourceTableId,
            sourceTableName: order.table?.name ?? null,
            sourceArea: order.table?.area?.name ?? null,
            orderId: order.id,
            orderNumber: order.orderNumber,
            parentOrderId: order.parentOrderId,
            tableId: sourceTableId,
            itemCount,
            total: order.total,
            paidAmount: order.paidAmount,
            discountAmount: order.discountAmount,
            discountPercent: order.discountPercent
          }),
          afterJson: JSON.stringify({
            targetTableId: target.id,
            targetTableName: target.name,
            targetArea: target.area?.name ?? null,
            orderId: order.id,
            orderNumber: order.orderNumber,
            parentOrderId: order.parentOrderId,
            tableId: target.id,
            movedOrderIds: movedIds,
            itemCount,
            total: order.total,
            paidAmount: order.paidAmount
          })
        }
      })

      const full = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: {
          ...openOrderInclude,
          childOrders: {
            where: { status: 'OPEN' },
            include: {
              items: { include: orderItemProductInclude, orderBy: { addedAt: 'asc' as const } }
            }
          }
        }
      })

      return okOrder({
        ...full,
        transferMeta: {
          sourceTableId,
          sourceName,
          targetTableId: target.id,
          targetName: target.name,
          targetDisplayName: targetName,
          movedOrderIds: movedIds
        }
      })
    })
  } finally {
    transferInFlight.delete(data.orderId)
  }
}

export async function mergeOrders(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { sourceTableId?: string; targetTableId?: string }
  if (!data.sourceTableId || !data.targetTableId) return fail('Birleştirme bilgileri eksik.')
  if (data.sourceTableId === data.targetTableId) return fail('Aynı masa birleştirilemez.')

  return prisma.$transaction(async (tx) => {
    const source = await tx.order.findFirst({
      where: { tableId: data.sourceTableId, status: 'OPEN' },
      include: { items: true }
    })
    const target = await tx.order.findFirst({
      where: { tableId: data.targetTableId, status: 'OPEN' }
    })
    if (!source || !target) return fail('Her iki masada da açık adisyon olmalı.')

    for (const item of source.items) {
      if (item.isCancelled) continue
      await tx.orderItem.create({
        data: {
          orderId: target.id,
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          note: item.note,
          isComplimentary: item.isComplimentary,
          discountAmount: item.discountAmount,
          lineTotal: item.lineTotal,
          vatRate: 0,
          addedById: item.addedById,
          addedAt: item.addedAt
        }
      })
    }

    await tx.order.update({
      where: { id: source.id },
      data: { status: 'TRANSFERRED', closedAt: new Date(), closedById: user.id }
    })
    await tx.table.update({
      where: { id: data.sourceTableId },
      data: { status: 'EMPTY', mergedIntoId: data.targetTableId }
    })
    await recalcOrder(tx, target.id)
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'MERGE',
        entityType: 'Order',
        entityId: target.id,
        summary: 'Masalar birleştirildi'
      }
    })
    return ok({ success: true, orderId: target.id })
  })
}

export async function cancelOrder(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { orderId?: string; reason?: string }
  if (!data.orderId || !data.reason?.trim()) return fail('İptal sebebi zorunludur.')

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: data.orderId },
      include: { items: { where: { isCancelled: false } } }
    })
    if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')
    if (order.paidAmount > 0) return fail('Kısmi ödeme alınmış adisyon iptal edilemez. İade kullanın.')

    const activeItems = order.items.filter((i) => i.quantity > 0)
    const isEmptyClose = activeItems.length === 0 && order.total <= 0
    if (!isEmptyClose && activeItems.length > 0) {
      // Ürünlü iptal — admin yolu (şimdilik oturum yeterli; ödeme yoksa)
      requireAdmin()
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: data.reason!.trim(),
        closedAt: new Date(),
        closedById: user.id
      }
    })

    if (order.parentOrderId) {
      await settleOrderAfterPayment(tx, {
        orderId: order.parentOrderId,
        userId: user.id
      })
    }

    await syncTableOccupancy(tx, order.tableId)

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'CANCEL',
        entityType: 'Order',
        entityId: order.id,
        summary: isEmptyClose
          ? `Boş masa kapatıldı: ${data.reason}`
          : `Adisyon iptal: ${data.reason}`
      }
    })
    return ok({ success: true, emptyClose: isEmptyClose })
  })
}

export async function splitOrder(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    orderId?: string
    selections?: Array<{ orderItemId: string; quantity: number }>
  }
  if (!data.orderId || !data.selections?.length) return fail('Bölme bilgileri eksik.')

  const { splitLineTotals, assertSplitTotalsConserved } = await import('../../../shared/split')

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: data.orderId },
      include: { items: true, table: true }
    })
    if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')
    if (order.paidAmount > 0) {
      return fail('Kısmi ödeme alınmış adisyon kalem bölme yerine “Seçili Ürünleri Öde” kullanın.')
    }

    const beforeTotal = order.total
    const childNumber = await nextOrderNumber(tx)
    const child = await tx.order.create({
      data: {
        orderNumber: childNumber,
        tableId: order.tableId,
        parentOrderId: order.id,
        guestCount: 1,
        openedById: user.id,
        status: 'OPEN',
        note: `Bölünen hesap ← ${order.orderNumber}`
      }
    })

    for (const sel of data.selections!) {
      const item = order.items.find((i) => i.id === sel.orderItemId)
      if (!item || item.isCancelled) return fail('Geçersiz kalem.')
      if (item.paidQuantity > 0) return fail('Kısmen ödenmiş kalem bölünemez.')

      let result
      try {
        result = splitLineTotals(
          {
            id: item.id,
            quantity: item.quantity,
            paidQuantity: item.paidQuantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount,
            lineTotal: item.lineTotal,
            isCancelled: item.isCancelled,
            isComplimentary: item.isComplimentary
          },
          sel.quantity
        )
      } catch (e) {
        return fail(e instanceof Error ? e.message : 'Bölme hatası')
      }

      await tx.orderItem.create({
        data: {
          orderId: child.id,
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.unitPrice,
          quantity: result.moveQty,
          paidQuantity: 0,
          note: item.note,
          isComplimentary: item.isComplimentary,
          discountAmount: result.moveDiscount,
          lineTotal: result.moveLineTotal,
          vatRate: 0,
          addedById: user.id,
          sourceItemId: item.id
        }
      })

      if (result.remainQty === 0) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: {
            isCancelled: true,
            quantity: 0,
            lineTotal: 0,
            discountAmount: 0
          }
        })
      } else {
        await tx.orderItem.update({
          where: { id: item.id },
          data: {
            quantity: result.remainQty,
            discountAmount: result.remainDiscount,
            lineTotal: result.remainLineTotal
          }
        })
      }
    }

    await recalcOrder(tx, order.id)
    await recalcOrder(tx, child.id)

    const parentAfter = await tx.order.findUniqueOrThrow({ where: { id: order.id } })
    const childAfter = await tx.order.findUniqueOrThrow({ where: { id: child.id } })
    if (!assertSplitTotalsConserved(beforeTotal, parentAfter.total, childAfter.total)) {
      // Orantılı adisyon indirimini yeniden dağıt
      const parentShare =
        beforeTotal === 0
          ? 0
          : Math.round((parentAfter.subtotal * order.discountAmount) / Math.max(1, order.subtotal))
      await tx.order.update({
        where: { id: order.id },
        data: {
          discountAmount: Math.min(parentShare, parentAfter.subtotal),
          discountPercent: 0
        }
      })
      await tx.order.update({
        where: { id: child.id },
        data: {
          discountAmount: Math.max(0, order.discountAmount - Math.min(parentShare, parentAfter.subtotal)),
          discountPercent: 0
        }
      })
      await recalcOrder(tx, order.id)
      await recalcOrder(tx, child.id)
    }

    const parentFinal = await tx.order.findUniqueOrThrow({ where: { id: order.id } })
    const childFinal = await tx.order.findUniqueOrThrow({ where: { id: child.id } })
    if (!assertSplitTotalsConserved(beforeTotal, parentFinal.total, childFinal.total)) {
      // Son güvence: farkı parent'a uygula
      const diff = beforeTotal - (parentFinal.total + childFinal.total)
      if (diff !== 0) {
        await tx.order.update({
          where: { id: order.id },
          data: { total: parentFinal.total + diff }
        })
      }
    }

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'SPLIT',
        entityType: 'Order',
        entityId: order.id,
        summary: `Adisyon bölündü → ${child.orderNumber}`,
        afterJson: JSON.stringify({ childOrderId: child.id, selections: data.selections })
      }
    })

    const fullChild = await tx.order.findUniqueOrThrow({
      where: { id: child.id },
      include: {
        ...openOrderInclude,
        parentOrder: true
      }
    })
    const fullParent = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        ...openOrderInclude,
        childOrders: {
          where: { status: 'OPEN' },
          include: {
            items: { include: orderItemProductInclude, orderBy: { addedAt: 'asc' as const } }
          }
        }
      }
    })
    return ok({
      parent: enrichOrderImages(fullParent),
      child: enrichOrderImages(fullChild)
    })
  })
}

/** Ödenmemiş bölünmüş hesabı ana adisyona geri birleştirir. */
export async function cancelSplit(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as { childOrderId?: string }
  if (!data.childOrderId) return fail('Alt hesap seçilmedi.')

  return prisma.$transaction(async (tx) => {
    const child = await tx.order.findUnique({
      where: { id: data.childOrderId },
      include: { items: true }
    })
    if (!child || child.status !== 'OPEN' || !child.parentOrderId) {
      return fail('Geri alınacak bölünmüş hesap bulunamadı.')
    }
    if (child.paidAmount > 0) return fail('Ödeme alınmış alt hesap geri alınamaz.')

    const parent = await tx.order.findUnique({ where: { id: child.parentOrderId } })
    if (!parent || parent.status !== 'OPEN') return fail('Ana adisyon açık değil.')

    for (const item of child.items) {
      if (item.isCancelled) continue
      if (item.sourceItemId) {
        const source = await tx.orderItem.findUnique({ where: { id: item.sourceItemId } })
        if (source && !source.isCancelled) {
          const quantity = source.quantity + item.quantity
          const discountAmount = source.discountAmount + item.discountAmount
          const lineTotal = source.lineTotal + item.lineTotal
          await tx.orderItem.update({
            where: { id: source.id },
            data: { quantity, discountAmount, lineTotal }
          })
          continue
        }
        if (source && source.isCancelled) {
          await tx.orderItem.update({
            where: { id: source.id },
            data: {
              isCancelled: false,
              quantity: item.quantity,
              discountAmount: item.discountAmount,
              lineTotal: item.lineTotal,
              paidQuantity: 0
            }
          })
          continue
        }
      }
      await tx.orderItem.create({
        data: {
          orderId: parent.id,
          productId: item.productId,
          productName: item.productName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          note: item.note,
          isComplimentary: item.isComplimentary,
          discountAmount: item.discountAmount,
          lineTotal: item.lineTotal,
          vatRate: 0,
          addedById: item.addedById
        }
      })
    }

    await tx.order.update({
      where: { id: child.id },
      data: {
        status: 'TRANSFERRED',
        closedAt: new Date(),
        closedById: user.id,
        note: `${child.note ?? ''} [geri birleştirildi]`
      }
    })
    await recalcOrder(tx, parent.id)
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'MERGE',
        entityType: 'Order',
        entityId: parent.id,
        summary: `Bölünmüş hesap geri alındı: ${child.orderNumber}`
      }
    })

    const full = await tx.order.findUniqueOrThrow({
      where: { id: parent.id },
      include: {
        ...openOrderInclude,
        childOrders: {
          where: { status: 'OPEN' },
          include: {
            items: { include: orderItemProductInclude, orderBy: { addedAt: 'asc' as const } }
          }
        }
      }
    })
    return okOrder(full)
  })
}
