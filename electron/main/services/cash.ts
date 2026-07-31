import type { PrismaClient } from '@prisma/client'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { requireSession } from './auth'

/** @deprecated Vardiya sistemi kaldırıldı — yeni oturum açılmaz. */
export async function openCashSession(
  _prisma: PrismaClient,
  _raw: unknown
): Promise<IpcResult<unknown>> {
  return fail('Vardiya / kasa açma özelliği kaldırıldı. Satışlar doğrudan yapılabilir.')
}

/** @deprecated Vardiya sistemi kaldırıldı. */
export async function closeCashSession(
  _prisma: PrismaClient,
  _raw: unknown
): Promise<IpcResult<unknown>> {
  return fail('Vardiya / kasa kapatma özelliği kaldırıldı. Gün Sonu ekranını kullanın.')
}

export async function addCashMovement(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    type?: 'CASH_IN' | 'CASH_OUT' | 'EXPENSE'
    amount?: number
    category?: string
    description?: string
    referenceNo?: string
  }
  if (!data.type || !data.amount || data.amount <= 0) return fail('Hareket bilgileri eksik.')

  const movement = await prisma.cashMovement.create({
    data: {
      cashSessionId: null,
      type: data.type,
      amount: data.type === 'CASH_IN' ? data.amount : -Math.abs(data.amount),
      category: data.category,
      description: data.description,
      referenceNo: data.referenceNo,
      createdById: user.id
    }
  })
  return ok(movement)
}

export async function collectCustomerPayment(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<unknown>> {
  const user = requireSession()
  const data = raw as {
    customerId?: string
    amount?: number
    method?: 'CASH' | 'CARD'
    description?: string
  }
  if (!data.customerId || !data.amount || data.amount <= 0) return fail('Tahsilat bilgileri eksik.')
  if (!data.method) return fail('Ödeme türü seçin.')

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: data.customerId } })
    if (!customer || !customer.isActive) return fail('Müşteri bulunamadı.')
    if (data.amount! > customer.balance) return fail('Tahsilat tutarı bakiyeden fazla olamaz.')

    const newBalance = customer.balance - data.amount!
    await tx.customer.update({ where: { id: customer.id }, data: { balance: newBalance } })
    const entry = await tx.customerLedgerEntry.create({
      data: {
        customerId: customer.id,
        type: 'PAYMENT_CREDIT',
        debit: 0,
        credit: data.amount!,
        balanceAfter: newBalance,
        description: data.description || 'Cari tahsilat',
        createdById: user.id
      }
    })

    await tx.cashMovement.create({
      data: {
        cashSessionId: null,
        type: 'CUSTOMER_RECEIPT',
        amount: data.amount!,
        category: data.method,
        description: `Cari tahsilat (${data.method === 'CASH' ? 'Nakit' : 'Kart'}): ${customer.name}`,
        createdById: user.id
      }
    })

    return ok({ entry, balance: newBalance })
  })
}
