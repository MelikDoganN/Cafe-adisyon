/** Adisyon bölme ve eşit bölme — kuruş (integer) hesapları */

export type SplitSelection = {
  orderItemId: string
  quantity: number
}

export type SplitLineInput = {
  id: string
  quantity: number
  paidQuantity: number
  unitPrice: number
  discountAmount: number
  lineTotal: number
  isCancelled: boolean
  isComplimentary: boolean
}

export type SplitLineResult = {
  orderItemId: string
  moveQty: number
  remainQty: number
  moveDiscount: number
  remainDiscount: number
  moveLineTotal: number
  remainLineTotal: number
}

/** Kalem indirimini miktara orantılı böler; kalan kuruş farkı source tarafında kalır. */
export function splitLineDiscount(
  totalDiscount: number,
  totalQty: number,
  moveQty: number
): { moveDiscount: number; remainDiscount: number } {
  if (totalQty <= 0 || moveQty <= 0) return { moveDiscount: 0, remainDiscount: totalDiscount }
  if (moveQty >= totalQty) return { moveDiscount: totalDiscount, remainDiscount: 0 }
  const moveDiscount = Math.floor((totalDiscount * moveQty) / totalQty)
  return { moveDiscount, remainDiscount: totalDiscount - moveDiscount }
}

export function splitLineTotals(item: SplitLineInput, moveQty: number): SplitLineResult {
  const unpaidQty = Math.max(0, item.quantity - item.paidQuantity)
  if (item.isCancelled) {
    throw new Error('İptal edilmiş kalem bölünemez.')
  }
  if (moveQty < 1) throw new Error('Bölünecek miktar en az 1 olmalı.')
  if (moveQty > unpaidQty) {
    throw new Error('Bölünecek miktar ödenmemiş adetten fazla olamaz.')
  }

  const remainQty = item.quantity - moveQty
  const { moveDiscount, remainDiscount } = splitLineDiscount(
    item.discountAmount,
    item.quantity,
    moveQty
  )

  let moveLineTotal = 0
  let remainLineTotal = 0
  if (item.isComplimentary) {
    moveLineTotal = 0
    remainLineTotal = 0
  } else {
    moveLineTotal = Math.max(0, item.unitPrice * moveQty - moveDiscount)
    remainLineTotal = Math.max(0, item.unitPrice * remainQty - remainDiscount)
    // Yuvarlama: orijinal lineTotal ile farkı remain tarafına uygula
    const sum = moveLineTotal + remainLineTotal
    if (sum !== item.lineTotal && remainQty > 0) {
      remainLineTotal += item.lineTotal - sum
    } else if (sum !== item.lineTotal) {
      moveLineTotal = item.lineTotal
    }
  }

  return {
    orderItemId: item.id,
    moveQty,
    remainQty,
    moveDiscount,
    remainDiscount,
    moveLineTotal,
    remainLineTotal
  }
}

/** Kişi sayısına göre eşit bölme; son kişiye kuruş farkı. */
export function equalSplitAmounts(totalKurus: number, personCount: number): number[] {
  if (personCount < 2 || personCount > 20) {
    throw new Error('Kişi sayısı 2–20 arasında olmalı.')
  }
  if (totalKurus < 0) throw new Error('Tutar negatif olamaz.')
  if (totalKurus === 0) return Array.from({ length: personCount }, () => 0)

  const base = Math.floor(totalKurus / personCount)
  const parts = Array.from({ length: personCount }, () => base)
  let remainder = totalKurus - base * personCount
  // Kuruş farkını sondan başa dağıt
  for (let i = personCount - 1; i >= 0 && remainder > 0; i--) {
    parts[i] += 1
    remainder -= 1
  }
  const sum = parts.reduce((a, b) => a + b, 0)
  if (sum !== totalKurus) {
    parts[personCount - 1] += totalKurus - sum
  }
  return parts
}

/** Seçili kalemlerin ödenecek net tutarı (adisyon geneli indirim payı dahil). */
export function selectedItemsPayable(params: {
  items: Array<{
    id: string
    quantity: number
    paidQuantity: number
    lineTotal: number
    isCancelled: boolean
    isComplimentary: boolean
  }>
  selections: SplitSelection[]
  orderSubtotal: number
  orderDiscountAmount: number
}): { subtotal: number; discountShare: number; payable: number } {
  let subtotal = 0
  for (const sel of params.selections) {
    const item = params.items.find((i) => i.id === sel.orderItemId)
    if (!item || item.isCancelled) throw new Error('Geçersiz kalem seçimi.')
    const unpaid = item.quantity - item.paidQuantity
    if (sel.quantity < 1 || sel.quantity > unpaid) {
      throw new Error('Seçilen miktar ödenmemiş adetten fazla.')
    }
    if (item.isComplimentary) continue
    const unitNet = item.quantity > 0 ? Math.floor(item.lineTotal / item.quantity) : 0
    let line = unitNet * sel.quantity
    // Son parçadaysa kalan kuruş farkını ekle
    if (item.paidQuantity + sel.quantity === item.quantity) {
      const alreadyAccounted = unitNet * item.paidQuantity
      line = item.lineTotal - alreadyAccounted
    }
    subtotal += Math.max(0, line)
  }

  let discountShare = 0
  if (params.orderSubtotal > 0 && params.orderDiscountAmount > 0) {
    discountShare = Math.round((subtotal * params.orderDiscountAmount) / params.orderSubtotal)
    discountShare = Math.min(discountShare, subtotal, params.orderDiscountAmount)
  }
  const payable = Math.max(0, subtotal - discountShare)
  return { subtotal, discountShare, payable }
}

export function assertSplitTotalsConserved(
  beforeTotal: number,
  afterParentTotal: number,
  afterChildTotal: number
): boolean {
  return beforeTotal === afterParentTotal + afterChildTotal
}
