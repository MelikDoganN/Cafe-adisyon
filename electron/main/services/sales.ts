import type { PrismaClient, PaymentMethod, Prisma } from '@prisma/client'
import { calcChange, validateMixedPayment } from '../../../shared/money'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { productImageFileName } from '../../../shared/product-image'
import { nextSaleNumber, requireSession } from './auth'
import { settleOrderAfterPayment } from './order-close'

type Tx = Prisma.TransactionClient

type ProductSnap = { categoryName: string | null; imageFileName: string | null }

async function loadProductSnapshots(
  tx: Tx,
  productIds: Array<string | null | undefined>
): Promise<Map<string, ProductSnap>> {
  const ids = [...new Set(productIds.filter((id): id is string => !!id))]
  const map = new Map<string, ProductSnap>()
  if (ids.length === 0) return map
  const products = await tx.product.findMany({
    where: { id: { in: ids } },
    include: { category: true, images: true }
  })
  for (const p of products) {
    const file = p.images?.[0]?.filePath ? productImageFileName(p.images[0].filePath) : ''
    map.set(p.id, {
      categoryName: p.category?.name ?? null,
      imageFileName: file || null
    })
  }
  return map
}

const paymentLocks = new Set<string>()

function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (paymentLocks.has(key)) {
    return Promise.reject(new Error('Bu işlem zaten devam ediyor. Lütfen bekleyin.'))
  }
  paymentLocks.add(key)
  return fn().finally(() => paymentLocks.delete(key))
}

async function createCashMovement(
  tx: Tx,
  params: {
    type: 'SALE_RECEIPT' | 'CUSTOMER_RECEIPT' | 'REFUND' | 'CANCEL_REVERSAL'
    amount: number
    saleId?: string
    refundId?: string
    description: string
    userId: string
    category?: string
  }
): Promise<void> {
  await tx.cashMovement.create({
    data: {
      cashSessionId: null,
      type: params.type,
      amount: params.amount,
      saleId: params.saleId,
      refundId: params.refundId,
      category: params.category,
      description: params.description,
      createdById: params.userId
    }
  })
}

export async function payOrder(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    orderId?: string
    payments?: Array<{
      method: PaymentMethod
      amount: number
      receivedAmount?: number
    }>
    customerId?: string
    printReceipt?: boolean
    closeFully?: boolean
  }

  if (!data.orderId || !data.payments?.length) return fail('Ödeme bilgileri eksik.')

  return withLock(`order:${data.orderId}`, async () =>
    prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: data.orderId },
        include: {
          items: { where: { isCancelled: false } },
          table: true
        }
      })
      if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')

      const remaining = order.total - order.paidAmount
      if (remaining <= 0) return fail('Ödenecek tutar kalmadı.')

      const paySum = data.payments!.reduce((s, p) => s + p.amount, 0)
      if (paySum <= 0) return fail('Ödeme tutarı geçersiz.')
      if (paySum > remaining) return fail('Ödeme tutarı kalan borçtan fazla olamaz.')

      const hasCredit = data.payments!.some((p) => p.method === 'CREDIT')
      if (hasCredit && !data.customerId) return fail('Cari ödeme için müşteri seçilmeli.')

      if (data.customerId) {
        const customer = await tx.customer.findUnique({ where: { id: data.customerId } })
        if (!customer || !customer.isActive) return fail('Cari müşteri bulunamadı.')
        const creditAmount = data.payments!.filter((p) => p.method === 'CREDIT').reduce((s, p) => s + p.amount, 0)
        if (customer.creditLimit != null && customer.balance + creditAmount > customer.creditLimit) {
          return fail('Müşteri borç limiti aşıldı.')
        }
      }

      // Mixed validation when closing fully with multiple methods covering exact remaining
      if (data.closeFully !== false && paySum === remaining && data.payments!.length > 1) {
        const parts = {
          cash: data.payments!.filter((p) => p.method === 'CASH').reduce((s, p) => s + p.amount, 0),
          card: data.payments!.filter((p) => p.method === 'CARD').reduce((s, p) => s + p.amount, 0),
          credit: data.payments!.filter((p) => p.method === 'CREDIT').reduce((s, p) => s + p.amount, 0),
          comp: data.payments!.filter((p) => p.method === 'COMP').reduce((s, p) => s + p.amount, 0)
        }
        const check = validateMixedPayment(remaining, parts)
        if (!check.ok) return fail(check.message ?? 'Karma ödeme tutarsız.')
      }

      const saleNumber = await nextSaleNumber(tx)
      let changeAmount = 0
      const cashPay = data.payments!.find((p) => p.method === 'CASH')
      if (cashPay?.receivedAmount != null) {
        changeAmount = calcChange(cashPay.receivedAmount, cashPay.amount)
      }

      const isFull = paySum === remaining
      const snaps = await loadProductSnapshots(
        tx,
        order.items.map((i) => i.productId)
      )
      const now = new Date()
      const sale = await tx.sale.create({
        data: {
          saleNumber,
          source: 'TABLE',
          status: 'COMPLETED',
          orderId: order.id,
          tableId: order.tableId,
          tableName: order.table?.name,
          customerId: data.customerId || null,
          guestCount: order.guestCount,
          subtotal: isFull ? order.subtotal : paySum,
          discountAmount: isFull ? order.discountAmount : 0,
          total: paySum,
          paidAmount: paySum,
          changeAmount,
          openedAt: order.openedAt,
          closedAt: now,
          createdById: user.id,
          items: {
            create: isFull
              ? order.items.map((item) => {
                  const snap = item.productId ? snaps.get(item.productId) : undefined
                  return {
                    orderItemId: item.id,
                    productId: item.productId,
                    productName: item.productName,
                    categoryName: snap?.categoryName ?? null,
                    imageFileName: snap?.imageFileName ?? null,
                    unitPrice: item.unitPrice,
                    quantity: item.quantity,
                    discountAmount: item.discountAmount,
                    lineTotal: item.lineTotal,
                    vatRate: 0,
                    isComplimentary: item.isComplimentary,
                    note: item.note
                  }
                })
              : [
                  {
                    productName: 'Kısmi ödeme',
                    unitPrice: paySum,
                    quantity: 1,
                    lineTotal: paySum,
                    vatRate: 0
                  }
                ]
          }
        },
        include: { items: true, payments: true }
      })

      for (const p of data.payments!) {
        await tx.payment.create({
          data: {
            saleId: sale.id,
            method: p.method,
            amount: p.amount,
            receivedAmount: p.receivedAmount,
            changeAmount: p.method === 'CASH' && p.receivedAmount != null
              ? calcChange(p.receivedAmount, p.amount)
              : null,
            customerId: p.method === 'CREDIT' ? data.customerId : null,
            createdById: user.id
          }
        })

        if (p.method === 'CASH' || p.method === 'CARD') {
          await createCashMovement(tx, {
            type: 'SALE_RECEIPT',
            amount: p.amount,
            saleId: sale.id,
            description: `${p.method === 'CASH' ? 'Nakit' : 'Kart'} tahsilat — ${saleNumber}`,
            userId: user.id,
            category: p.method
          })
        }

        if (p.method === 'CREDIT' && data.customerId) {
          const customer = await tx.customer.findUniqueOrThrow({ where: { id: data.customerId } })
          const newBalance = customer.balance + p.amount
          await tx.customer.update({
            where: { id: customer.id },
            data: { balance: newBalance }
          })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              type: 'SALE_DEBIT',
              debit: p.amount,
              credit: 0,
              balanceAfter: newBalance,
              description: `Cari satış ${saleNumber}`,
              referenceNo: saleNumber,
              saleId: sale.id,
              createdById: user.id
            }
          })
        }
      }

      const newPaid = order.paidAmount + paySum
      await tx.order.update({
        where: { id: order.id },
        data: { paidAmount: newPaid }
      })

      if (isFull) {
        for (const item of order.items) {
          if (!item.isCancelled && item.paidQuantity < item.quantity) {
            await tx.orderItem.update({
              where: { id: item.id },
              data: { paidQuantity: item.quantity }
            })
          }
        }
      }

      const settle = await settleOrderAfterPayment(tx, {
        orderId: order.id,
        userId: user.id,
        forceClose: isFull
      })

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'PAYMENT',
          entityType: 'Sale',
          entityId: sale.id,
          summary: `Ödeme alındı: ${saleNumber} (${paySum} kuruş)`,
          afterJson: JSON.stringify({
            closed: settle.closed || settle.cancelled,
            tableEmptied: settle.tableEmptied,
            isFull
          })
        }
      })

      const full = await tx.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: {
          items: true,
          payments: true,
          customer: true,
          createdBy: true,
          table: true
        }
      })

      return ok({
        sale: full,
        closed: isFull || settle.closed || settle.cancelled,
        tableEmptied: settle.tableEmptied,
        printReceipt: data.printReceipt !== false
      })
    })
  ).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Ödeme işlemi başarısız.'
    return fail(message)
  })
}

export async function quickSale(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    items?: Array<{
      productId: string
      quantity: number
      note?: string
      discountAmount?: number
      isComplimentary?: boolean
    }>
    discountAmount?: number
    discountPercent?: number
    payments?: Array<{
      method: PaymentMethod
      amount: number
      receivedAmount?: number
    }>
    customerId?: string
    note?: string
  }

  if (!data.items?.length || !data.payments?.length) return fail('Satış bilgileri eksik.')

  return withLock(`quick:${user.id}`, async () =>
    prisma.$transaction(async (tx) => {
      const lines: Array<{
        productId: string
        productName: string
        categoryName: string | null
        imageFileName: string | null
        unitPrice: number
        costPrice: number | null
        quantity: number
        discountAmount: number
        lineTotal: number
        vatRate: number
        isComplimentary: boolean
        note: string | null
      }> = []

      const snaps = await loadProductSnapshots(
        tx,
        data.items!.map((i) => i.productId)
      )

      let subtotal = 0
      for (const item of data.items!) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
          include: { category: true, images: true }
        })
        if (!product || !product.isActive || !product.isAvailable) {
          return fail(`Ürün satışa kapalı: ${item.productId}`)
        }
        const discountAmount = item.discountAmount ?? 0
        const isComplimentary = item.isComplimentary ?? false
        const lineTotal = isComplimentary
          ? 0
          : Math.max(0, product.salePrice * item.quantity - discountAmount)
        subtotal += lineTotal
        const snap = snaps.get(product.id)
        const file = product.images?.[0]?.filePath
          ? productImageFileName(product.images[0].filePath)
          : ''
        lines.push({
          productId: product.id,
          productName: product.name,
          categoryName: snap?.categoryName ?? product.category?.name ?? null,
          imageFileName: snap?.imageFileName || file || null,
          unitPrice: product.salePrice,
          costPrice: product.costPrice,
          quantity: item.quantity,
          discountAmount,
          lineTotal,
          vatRate: 0,
          isComplimentary,
          note: item.note ?? null
        })
      }

      let discountAmount = data.discountAmount ?? 0
      if (data.discountPercent && data.discountPercent > 0) {
        discountAmount = Math.round((subtotal * data.discountPercent) / 100)
      }
      discountAmount = Math.min(discountAmount, subtotal)
      const total = Math.max(0, subtotal - discountAmount)
      const paySum = data.payments!.reduce((s, p) => s + p.amount, 0)
      if (paySum !== total) {
        return fail('Ödeme toplamı satış tutarıyla eşleşmiyor.')
      }

      const hasCredit = data.payments!.some((p) => p.method === 'CREDIT')
      if (hasCredit && !data.customerId) return fail('Cari satış için müşteri seçilmeli.')

      const saleNumber = await nextSaleNumber(tx)
      let changeAmount = 0
      const cashPay = data.payments!.find((p) => p.method === 'CASH')
      if (cashPay?.receivedAmount != null) {
        changeAmount = calcChange(cashPay.receivedAmount, cashPay.amount)
      }

      const now = new Date()
      const sale = await tx.sale.create({
        data: {
          saleNumber,
          source: 'QUICK',
          status: 'COMPLETED',
          customerId: data.customerId || null,
          subtotal,
          discountAmount,
          total,
          paidAmount: paySum,
          changeAmount,
          openedAt: now,
          closedAt: now,
          note: data.note,
          createdById: user.id,
          items: { create: lines }
        }
      })

      for (const p of data.payments!) {
        await tx.payment.create({
          data: {
            saleId: sale.id,
            method: p.method,
            amount: p.amount,
            receivedAmount: p.receivedAmount,
            changeAmount:
              p.method === 'CASH' && p.receivedAmount != null
                ? calcChange(p.receivedAmount, p.amount)
                : null,
            customerId: p.method === 'CREDIT' ? data.customerId : null,
            createdById: user.id
          }
        })
        if (p.method === 'CASH' || p.method === 'CARD') {
          await createCashMovement(tx, {
            type: 'SALE_RECEIPT',
            amount: p.amount,
            saleId: sale.id,
            description: `Hızlı satış ${saleNumber}`,
            userId: user.id,
            category: p.method
          })
        }
        if (p.method === 'CREDIT' && data.customerId) {
          const customer = await tx.customer.findUniqueOrThrow({ where: { id: data.customerId } })
          const newBalance = customer.balance + p.amount
          await tx.customer.update({ where: { id: customer.id }, data: { balance: newBalance } })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              type: 'SALE_DEBIT',
              debit: p.amount,
              credit: 0,
              balanceAfter: newBalance,
              description: `Hızlı cari satış ${saleNumber}`,
              referenceNo: saleNumber,
              saleId: sale.id,
              createdById: user.id
            }
          })
        }
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'PAYMENT',
          entityType: 'Sale',
          entityId: sale.id,
          summary: `Hızlı satış: ${saleNumber}`
        }
      })

      const full = await tx.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: { items: true, payments: true, customer: true, createdBy: true }
      })
      return ok({ sale: full, printReceipt: true })
    })
  ).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Hızlı satış başarısız.'
    return fail(message)
  })
}

export { refundSale, cancelSale } from './refunds'

/** Seçili ürün/adetleri ayrı öde — her kalem paidQuantity ile izlenir. */
export async function paySelectedItems(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    orderId?: string
    selections?: Array<{ orderItemId: string; quantity: number }>
    payments?: Array<{ method: PaymentMethod; amount: number; receivedAmount?: number }>
    customerId?: string
    printReceipt?: boolean
  }
  if (!data.orderId || !data.selections?.length || !data.payments?.length) {
    return fail('Seçili ödeme bilgileri eksik.')
  }

  const { selectedItemsPayable } = await import('../../../shared/split')

  return withLock(`order:${data.orderId}`, async () =>
    prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: data.orderId },
        include: { items: true, table: true }
      })
      if (!order || order.status !== 'OPEN') return fail('Açık adisyon bulunamadı.')

      let payableInfo
      try {
        payableInfo = selectedItemsPayable({
          items: order.items,
          selections: data.selections!,
          orderSubtotal: order.subtotal,
          orderDiscountAmount: order.discountAmount
        })
      } catch (e) {
        return fail(e instanceof Error ? e.message : 'Seçim geçersiz.')
      }

      const paySum = data.payments!.reduce((s, p) => s + p.amount, 0)
      if (paySum !== payableInfo.payable) {
        return fail(
          `Ödeme tutarı seçili ürün tutarıyla eşleşmiyor (${payableInfo.payable} kuruş).`
        )
      }

      const hasCredit = data.payments!.some((p) => p.method === 'CREDIT')
      if (hasCredit && !data.customerId) return fail('Cari ödeme için müşteri seçilmeli.')

      const saleItemsData: Array<{
        orderItemId: string
        productId: string | null
        productName: string
        categoryName: string | null
        imageFileName: string | null
        unitPrice: number
        quantity: number
        discountAmount: number
        lineTotal: number
        vatRate: number
        isComplimentary: boolean
        note: string | null
      }> = []

      const snaps = await loadProductSnapshots(
        tx,
        order.items.map((i) => i.productId)
      )

      for (const sel of data.selections!) {
        const item = order.items.find((i) => i.id === sel.orderItemId)!
        const unpaid = item.quantity - item.paidQuantity
        if (sel.quantity > unpaid) return fail('Kalem zaten ödenmiş veya yetersiz adet.')

        const unitNet = item.quantity > 0 ? Math.floor(item.lineTotal / item.quantity) : 0
        let line = unitNet * sel.quantity
        if (item.paidQuantity + sel.quantity === item.quantity) {
          line = item.lineTotal - unitNet * item.paidQuantity
        }
        const itemDiscShare =
          item.quantity > 0 ? Math.floor((item.discountAmount * sel.quantity) / item.quantity) : 0
        const snap = item.productId ? snaps.get(item.productId) : undefined

        saleItemsData.push({
          orderItemId: item.id,
          productId: item.productId,
          productName: item.productName,
          categoryName: snap?.categoryName ?? null,
          imageFileName: snap?.imageFileName ?? null,
          unitPrice: item.unitPrice,
          quantity: sel.quantity,
          discountAmount: itemDiscShare,
          lineTotal: item.isComplimentary ? 0 : Math.max(0, line),
          vatRate: 0,
          isComplimentary: item.isComplimentary,
          note: item.note
        })

        await tx.orderItem.update({
          where: { id: item.id },
          data: { paidQuantity: item.paidQuantity + sel.quantity }
        })
      }

      const saleNumber = await nextSaleNumber(tx)
      let changeAmount = 0
      const cashPay = data.payments!.find((p) => p.method === 'CASH')
      if (cashPay?.receivedAmount != null) {
        changeAmount = calcChange(cashPay.receivedAmount, cashPay.amount)
      }

      const sale = await tx.sale.create({
        data: {
          saleNumber,
          source: 'TABLE',
          status: 'COMPLETED',
          orderId: order.id,
          tableId: order.tableId,
          tableName: order.table?.name,
          customerId: data.customerId || null,
          guestCount: 1,
          subtotal: payableInfo.subtotal,
          discountAmount: payableInfo.discountShare,
          total: payableInfo.payable,
          paidAmount: paySum,
          changeAmount,
          openedAt: order.openedAt,
          closedAt: new Date(),
          note: 'Seçili ürün ödemesi',
          createdById: user.id,
          items: { create: saleItemsData }
        }
      })

      for (const p of data.payments!) {
        await tx.payment.create({
          data: {
            saleId: sale.id,
            method: p.method,
            amount: p.amount,
            receivedAmount: p.receivedAmount,
            changeAmount:
              p.method === 'CASH' && p.receivedAmount != null
                ? calcChange(p.receivedAmount, p.amount)
                : null,
            customerId: p.method === 'CREDIT' ? data.customerId : null,
            createdById: user.id
          }
        })
        if (p.method === 'CASH' || p.method === 'CARD') {
          await createCashMovement(tx, {
            type: 'SALE_RECEIPT',
            amount: p.amount,
            saleId: sale.id,
            description: `Seçili ürün tahsilat — ${saleNumber}`,
            userId: user.id,
            category: p.method
          })
        }
        if (p.method === 'CREDIT' && data.customerId) {
          const customer = await tx.customer.findUniqueOrThrow({ where: { id: data.customerId } })
          const newBalance = customer.balance + p.amount
          await tx.customer.update({ where: { id: customer.id }, data: { balance: newBalance } })
          await tx.customerLedgerEntry.create({
            data: {
              customerId: customer.id,
              type: 'SALE_DEBIT',
              debit: p.amount,
              credit: 0,
              balanceAfter: newBalance,
              description: `Seçili cari satış ${saleNumber}`,
              referenceNo: saleNumber,
              saleId: sale.id,
              createdById: user.id
            }
          })
        }
      }

      const newPaid = order.paidAmount + paySum
      await tx.order.update({ where: { id: order.id }, data: { paidAmount: newPaid } })

      const refreshed = await tx.orderItem.findMany({
        where: { orderId: order.id, isCancelled: false }
      })
      const allPaid =
        refreshed.length > 0 &&
        refreshed.every((i) => i.paidQuantity >= i.quantity) &&
        newPaid >= order.total

      const settle = await settleOrderAfterPayment(tx, {
        orderId: order.id,
        userId: user.id,
        forceClose: allPaid || newPaid >= order.total
      })

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'PAYMENT',
          entityType: 'Sale',
          entityId: sale.id,
          summary: `Seçili ürün ödemesi: ${saleNumber}`,
          afterJson: JSON.stringify({
            selections: data.selections,
            closed: settle.closed || settle.cancelled,
            tableEmptied: settle.tableEmptied
          })
        }
      })

      const full = await tx.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: { items: true, payments: true, customer: true, createdBy: true, table: true }
      })
      return ok({
        sale: full,
        closed: settle.closed || settle.cancelled || allPaid,
        tableEmptied: settle.tableEmptied,
        printReceipt: data.printReceipt !== false
      })
    })
  ).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'Seçili ödeme başarısız.'
    return fail(message)
  })
}
