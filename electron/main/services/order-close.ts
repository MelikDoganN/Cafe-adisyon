import type { Prisma, PrismaClient } from '@prisma/client'

type Tx = Prisma.TransactionClient | PrismaClient

export type OrderCloseResult = {
  closed: boolean
  cancelled: boolean
  tableEmptied: boolean
}

function remainingKurus(total: number, paidAmount: number): number {
  return Math.max(0, total - paidAmount)
}

/** Aktif (iptal edilmemiş) kalemde ödenmemiş adet var mı? */
function hasUnpaidItems(
  items: Array<{ quantity: number; paidQuantity: number; isCancelled?: boolean }>
): boolean {
  return items.some((i) => !i.isCancelled && i.paidQuantity < i.quantity)
}

/**
 * Adisyon "anlamlı açık" mı?
 * - Kalan tutar > 0 VEYA ödenmemiş ürün var
 */
export function isMeaningfulOpenOrder(order: {
  status: string
  total: number
  paidAmount: number
  items: Array<{ quantity: number; paidQuantity: number; isCancelled?: boolean }>
}): boolean {
  if (order.status !== 'OPEN') return false
  if (remainingKurus(order.total, order.paidAmount) > 0) return true
  return hasUnpaidItems(order.items)
}

/**
 * Order tamamen ödendiyse CLOSED; boş/ürünüz/borçsuz ise CANCELLED.
 * Parent/child ve masa durumunu günceller.
 */
export async function settleOrderAfterPayment(
  tx: Tx,
  params: {
    orderId: string
    userId: string
    /** Zorunlu tam kapanış (tam ödeme alındı) */
    forceClose?: boolean
  }
): Promise<OrderCloseResult> {
  const order = await tx.order.findUnique({
    where: { id: params.orderId },
    include: {
      items: { where: { isCancelled: false } },
      childOrders: {
        where: { status: 'OPEN' },
        include: { items: { where: { isCancelled: false } } }
      }
    }
  })

  if (!order || order.status !== 'OPEN') {
    return { closed: false, cancelled: false, tableEmptied: false }
  }

  const remaining = remainingKurus(order.total, order.paidAmount)
  const unpaid = hasUnpaidItems(order.items)
  const noActiveItems = order.items.length === 0
  const emptyShell = noActiveItems && remaining <= 0 && order.paidAmount <= 0

  // Önce boş/settled child'ları kapat (kapanmayı engellemesinler)
  for (const child of order.childOrders) {
    const childRem = remainingKurus(child.total, child.paidAmount)
    const childUnpaid = hasUnpaidItems(child.items)
    if (childRem <= 0 && !childUnpaid) {
      const childEmpty = child.items.length === 0 && child.paidAmount <= 0
      await tx.order.update({
        where: { id: child.id },
        data: childEmpty
          ? {
              status: 'CANCELLED',
              cancelledAt: new Date(),
              cancelReason: 'Boş alt hesap otomatik kapatıldı',
              closedAt: new Date(),
              closedById: params.userId
            }
          : {
              status: 'CLOSED',
              closedAt: new Date(),
              closedById: params.userId,
              paidAmount: Math.max(child.paidAmount, child.total)
            }
      })
    }
  }

  const openChildrenLeft = await tx.order.count({
    where: { parentOrderId: order.id, status: 'OPEN' }
  })

  const settled = (remaining <= 0 && !unpaid) || params.forceClose === true
  const canCloseParentShell = emptyShell && openChildrenLeft === 0

  if (!settled && !canCloseParentShell) {
    return { closed: false, cancelled: false, tableEmptied: false }
  }

  // Parent'ta hâlâ borçlu açık child varsa yalnızca parent'ın kendi borcu settled ise kapat
  if (openChildrenLeft > 0 && emptyShell) {
    // Shell parent children varken iptal edilebilir (child'lar tableId tutar)
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: 'Ürün kalmayan ana adisyon kapatıldı',
        closedAt: new Date(),
        closedById: params.userId
      }
    })
    const tableEmptied = await syncTableOccupancy(tx, order.tableId)
    return { closed: false, cancelled: true, tableEmptied }
  }

  if (openChildrenLeft > 0 && !emptyShell && settled) {
    // Parent borcu bitti ama child açık — parent'ı kapat, masa child yüzünden dolu kalabilir
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CLOSED',
        closedAt: new Date(),
        closedById: params.userId,
        paidAmount: Math.max(order.paidAmount, order.total)
      }
    })
    for (const item of order.items) {
      if (item.paidQuantity < item.quantity) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: { paidQuantity: item.quantity }
        })
      }
    }
    const tableEmptied = await syncTableOccupancy(tx, order.tableId)
    return { closed: true, cancelled: false, tableEmptied }
  }

  if (emptyShell || (noActiveItems && remaining <= 0 && order.paidAmount <= 0)) {
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: order.cancelReason || 'Ürün eklenmeden kapatıldı',
        closedAt: new Date(),
        closedById: params.userId
      }
    })
    // Parent kapanınca yukarı bak
    if (order.parentOrderId) {
      await settleOrderAfterPayment(tx, {
        orderId: order.parentOrderId,
        userId: params.userId
      })
    }
    const tableEmptied = await syncTableOccupancy(tx, order.tableId)
    return { closed: false, cancelled: true, tableEmptied }
  }

  // Tam settled → CLOSED
  await tx.order.update({
    where: { id: order.id },
    data: {
      status: 'CLOSED',
      closedAt: new Date(),
      closedById: params.userId,
      paidAmount: Math.max(order.paidAmount, order.total)
    }
  })
  for (const item of order.items) {
    if (item.paidQuantity < item.quantity) {
      await tx.orderItem.update({
        where: { id: item.id },
        data: { paidQuantity: item.quantity }
      })
    }
  }

  if (order.parentOrderId) {
    await settleOrderAfterPayment(tx, {
      orderId: order.parentOrderId,
      userId: params.userId
    })
  }

  const tableEmptied = await syncTableOccupancy(tx, order.tableId)
  return { closed: true, cancelled: false, tableEmptied }
}

export async function syncTableOccupancy(tx: Tx, tableId: string | null | undefined): Promise<boolean> {
  if (!tableId) return false
  const openOrders = await tx.order.findMany({
    where: { tableId, status: 'OPEN' },
    include: { items: { where: { isCancelled: false } } }
  })
  const meaningful = openOrders.filter((o) => isMeaningfulOpenOrder(o))
  if (meaningful.length === 0) {
    await tx.table.update({
      where: { id: tableId },
      data: { status: 'EMPTY', mergedIntoId: null }
    })
    // Anlamsız kalan OPEN kabukları da kapat
    for (const o of openOrders) {
      if (!isMeaningfulOpenOrder(o)) {
        await tx.order.update({
          where: { id: o.id },
          data: {
            status: o.paidAmount > 0 || o.total > 0 ? 'CLOSED' : 'CANCELLED',
            closedAt: new Date(),
            cancelledAt: o.paidAmount > 0 || o.total > 0 ? undefined : new Date(),
            cancelReason:
              o.paidAmount > 0 || o.total > 0 ? undefined : 'Boş / bakiyesiz adisyon otomatik kapatıldı'
          }
        })
      }
    }
    return true
  }
  await tx.table.update({
    where: { id: tableId },
    data: { status: 'OCCUPIED' }
  })
  return false
}

/**
 * Idempotent onarım: 0 ürün / 0 TL OPEN adisyonları ve masa durumlarını düzeltir.
 * Geçmiş Sale/Payment silmez.
 */
export async function repairEmptyOpenOrders(prisma: PrismaClient): Promise<{
  closedOrders: number
  emptiedTables: number
}> {
  const openOrders = await prisma.order.findMany({
    where: { status: 'OPEN' },
    include: {
      items: { where: { isCancelled: false } },
      childOrders: { where: { status: 'OPEN' }, select: { id: true } }
    }
  })

  let closedOrders = 0
  const touchedTables = new Set<string>()

  await prisma.$transaction(async (tx) => {
    for (const order of openOrders) {
      const remaining = remainingKurus(order.total, order.paidAmount)
      const unpaid = hasUnpaidItems(order.items)
      if (remaining > 0 || unpaid) continue

      // Settled veya tamamen boş
      const result = await settleOrderAfterPayment(tx, {
        orderId: order.id,
        userId: order.openedById,
        forceClose: order.paidAmount > 0 || order.total > 0
      })
      if (result.closed || result.cancelled) {
        closedOrders += 1
        if (order.tableId) touchedTables.add(order.tableId)
      }
    }

    // OCCUPIED ama anlamlı açık adisyonu olmayan masalar
    const occupied = await tx.table.findMany({
      where: { status: 'OCCUPIED', isActive: true },
      select: { id: true }
    })
    for (const t of occupied) {
      const emptied = await syncTableOccupancy(tx, t.id)
      if (emptied) touchedTables.add(t.id)
    }
  })

  if (closedOrders > 0 || touchedTables.size > 0) {
    const actorId =
      openOrders[0]?.openedById ||
      (await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } }))?.id
    if (actorId) {
      await prisma.auditLog.create({
        data: {
          userId: actorId,
          action: 'UPDATE',
          entityType: 'Order',
          entityId: 'empty-open-orders',
          summary: `Boş/bakiyesiz açık adisyon onarımı: ${closedOrders} adisyon, ${touchedTables.size} masa`
        }
      })
    }
  }

  return { closedOrders, emptiedTables: touchedTables.size }
}
