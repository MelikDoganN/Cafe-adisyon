export type DetailReferenceType =
  | 'SALE'
  | 'CUSTOMER_PAYMENT'
  | 'REFUND'
  | 'EXPENSE'
  | 'MANUAL_CASH_MOVEMENT'
  | 'FINANCIAL'

export type DetailReference =
  | { type: 'SALE'; id: string }
  | { type: 'CUSTOMER_PAYMENT'; movementId: string }
  | { type: 'REFUND'; id: string; saleId?: string | null }
  | { type: 'EXPENSE'; movementId: string }
  | { type: 'MANUAL_CASH_MOVEMENT'; movementId: string }
  | {
      type: 'FINANCIAL'
      kind: 'net' | 'cash' | 'card' | 'credit' | 'receipts' | 'refund' | 'expense' | 'expected'
    }

export type SnapshotSale = {
  saleId: string
  saleNumber: string
  source: string
  tableName?: string | null
  orderNumber?: string | null
  openedAt?: string | null
  closedAt?: string | null
  soldAt: string
  durationLabel?: string
  itemCount: number
  subtotal: number
  discountAmount: number
  total: number
  paymentMethods: string[]
  paymentParts?: Array<{ method: string; amount: number }>
  customerName?: string | null
  customerId?: string | null
  items?: Array<{
    productName: string
    categoryName?: string | null
    imageUrl?: string | null
    quantity: number
    unitPrice: number
    lineTotal: number
    note?: string | null
    returnedQuantity?: number
    discountAmount?: number
  }>
}

export type SnapshotMovement = {
  id: string
  type: string
  amount: number
  category?: string | null
  description?: string | null
  createdAt: string
  saleId?: string | null
  refundId?: string | null
  referenceNo?: string | null
}

export type SnapshotRefund = {
  id: string
  saleId: string
  saleNumber: string
  tableName?: string | null
  source?: string
  amount: number
  reason: string
  type: string
  createdAt: string
  paymentMethods?: string[]
  items?: Array<{ saleItemId: string; quantity: number; amount: number }>
}

export function saleHasMethod(sale: SnapshotSale, method: string): boolean {
  if (sale.paymentParts?.length) {
    return sale.paymentParts.some((p) => p.method === method && p.amount > 0)
  }
  return sale.paymentMethods.includes(method)
}

export function methodAmount(sale: SnapshotSale, method: string): number {
  if (sale.paymentParts?.length) {
    return sale.paymentParts
      .filter((p) => p.method === method)
      .reduce((s, p) => s + p.amount, 0)
  }
  return sale.paymentMethods.includes(method) ? sale.total : 0
}
