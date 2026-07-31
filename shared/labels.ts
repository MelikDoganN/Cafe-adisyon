/** Kullanıcıya gösterilen Türkçe etiketler — ham enum kodu gösterme. */

export function paymentMethodLabel(method: string): string {
  const map: Record<string, string> = {
    CASH: 'Nakit',
    CARD: 'Kart',
    CREDIT: 'Cari',
    COMP: 'İkram',
    MIXED: 'Karma'
  }
  return map[method] ?? method
}

export function saleStatusLabel(status: string): string {
  const map: Record<string, string> = {
    COMPLETED: 'Tamamlandı',
    CANCELLED: 'İptal Edildi',
    PARTIALLY_REFUNDED: 'Kısmi İade',
    REFUNDED: 'Tam İade',
    PARTIAL: 'Kısmi Ödeme'
  }
  return map[status] ?? status
}

export function refundTypeLabel(type: string): string {
  const map: Record<string, string> = {
    ITEM: 'Ürün İadesi',
    PARTIAL: 'Kısmi İade',
    FULL: 'Tam İade',
    FULL_CANCELLATION: 'Tam Satış İptali'
  }
  return map[type] ?? type
}

export function refundMethodLabel(method: string): string {
  const map: Record<string, string> = {
    CASH: 'Nakit',
    CARD: 'Kart',
    CREDIT: 'Cari',
    COMP: 'İkram',
    MIXED: 'Karma'
  }
  return map[method] ?? method
}

export function cashMovementTypeLabel(type: string): string {
  const map: Record<string, string> = {
    CASH_IN: 'Para girişi',
    CASH_OUT: 'Para çıkışı',
    EXPENSE: 'Masraf',
    SALE_RECEIPT: 'Satış tahsilatı',
    CUSTOMER_RECEIPT: 'Cari tahsilat',
    REFUND: 'İade',
    CANCEL_REVERSAL: 'Ters kayıt',
    OPENING: 'Açılış',
    CLOSING_ADJUSTMENT: 'Kapanış düzeltmesi'
  }
  return map[type] ?? type
}

export function saleSourceLabel(source: string, tableName?: string | null): string {
  if (tableName) return tableName
  if (source === 'QUICK') return 'Hızlı Satış'
  if (source === 'TABLE') return 'Masa'
  return source
}
