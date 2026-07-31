/** Masa taşıma — saf doğrulama ve kullanıcı mesajları (UI + servis). */

export const TABLE_TRANSFER_OCCUPIED_MSG =
  'Bu masada açık adisyon bulunuyor. Bunun için Masa Birleştir işlemini kullanın.'

export const TABLE_TRANSFER_SAME_MSG = 'Kaynak ve hedef masa aynı olamaz.'
export const TABLE_TRANSFER_INACTIVE_MSG = 'Pasif masaya taşıma yapılamaz.'
export const TABLE_TRANSFER_NO_SOURCE_MSG = 'Kaynak masada açık adisyon bulunamadı.'
export const TABLE_TRANSFER_BUSY_MSG = 'Taşıma zaten devam ediyor. Lütfen bekleyin.'

export type TransferTargetTable = {
  id: string
  name: string
  isActive: boolean
  status: string
  areaName?: string
  /** Hedefte açık Order var mı? */
  hasOpenOrder: boolean
}

export type TransferValidationOk = { ok: true }
export type TransferValidationErr = { ok: false; error: string }
export type TransferValidation = TransferValidationOk | TransferValidationErr

/**
 * Hedef masa seçilebilir mi? (UI kartı + sunucu ön doğrulama)
 */
export function validateTransferTarget(params: {
  sourceTableId: string
  target: TransferTargetTable
}): TransferValidation {
  if (!params.target.id) return { ok: false, error: 'Hedef masa seçilmedi.' }
  if (params.sourceTableId === params.target.id) {
    return { ok: false, error: TABLE_TRANSFER_SAME_MSG }
  }
  if (!params.target.isActive || params.target.status === 'INACTIVE') {
    return { ok: false, error: TABLE_TRANSFER_INACTIVE_MSG }
  }
  if (params.target.hasOpenOrder) {
    return { ok: false, error: TABLE_TRANSFER_OCCUPIED_MSG }
  }
  return { ok: true }
}

export function buildTransferConfirmCopy(params: {
  sourceName: string
  targetName: string
  itemCount: number
  totalLabel: string
}): { title: string; lines: string[]; message: string } {
  return {
    title: 'Masa Taşınacak',
    lines: [
      `Kaynak: ${params.sourceName}`,
      `Hedef: ${params.targetName}`,
      `Ürün: ${params.itemCount}`,
      `Toplam: ${params.totalLabel}`
    ],
    message: `${params.sourceName} adisyonu ${params.targetName} masasına taşınacaktır.`
  }
}

export function transferSuccessToast(targetName: string): string {
  return `Adisyon ${targetName} masasına taşındı`
}

/** Boş / dolu hedef listeleri (UI). */
export function partitionTransferTargets(
  sourceTableId: string,
  tables: TransferTargetTable[]
): { empty: TransferTargetTable[]; occupied: TransferTargetTable[] } {
  const empty: TransferTargetTable[] = []
  const occupied: TransferTargetTable[] = []
  for (const t of tables) {
    if (t.id === sourceTableId) continue
    if (!t.isActive || t.status === 'INACTIVE') continue
    if (t.hasOpenOrder) occupied.push(t)
    else empty.push(t)
  }
  return { empty, occupied }
}
