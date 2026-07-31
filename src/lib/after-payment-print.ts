import { confirmAction } from '@/stores/confirm-store'

type ToastFn = (item: {
  title: string
  description?: string
  variant?: 'default' | 'destructive' | 'success'
}) => void

/**
 * Başarılı ödeme sonrası otomatik fiş.
 * Yazıcı hatası satışı bozmaz; kullanıcıya tekrar yazdır seçeneği sunulur.
 * @returns 'printed' | 'failed' | 'skipped'
 */
export async function afterPaymentPrint(opts: {
  saleId?: string | null
  saleNumber?: string | null
  toast: ToastFn
  forcePrint?: boolean
}): Promise<'printed' | 'failed' | 'skipped'> {
  const saleId = opts.saleId
  if (!saleId) return 'skipped'

  const settingsRes = await window.api.settings.get()
  const settings =
    settingsRes.ok && settingsRes.data
      ? ((settingsRes.data as { settings?: Record<string, string> }).settings ?? {})
      : {}
  const autoOn = settings.autoPrintReceipt !== 'false'
  if (!autoOn && !opts.forcePrint) {
    opts.toast({
      title: 'Ödeme başarıyla alındı',
      description: opts.saleNumber ? `Satış ${opts.saleNumber}` : undefined,
      variant: 'success'
    })
    return 'skipped'
  }

  const printRes = await window.api.print.receipt({ saleId })
  if (printRes.ok) {
    opts.toast({
      title: 'Ödeme alındı ve fiş yazdırıldı',
      description: opts.saleNumber ? `Satış ${opts.saleNumber}` : undefined,
      variant: 'success'
    })
    return 'printed'
  }

  opts.toast({
    title: 'Ödeme alındı ancak fiş yazdırılamadı',
    description: opts.saleNumber
      ? `Satış ${opts.saleNumber}. ${printRes.error ?? ''}`
      : printRes.error,
    variant: 'destructive'
  })

  const conf = await confirmAction({
    title: 'Fiş yazdırılamadı',
    description: opts.saleNumber
      ? `Satış ${opts.saleNumber} kaydedildi. Tekrar yazdırılsın mı?`
      : 'Satış kaydedildi. Tekrar yazdırılsın mı?',
    confirmLabel: 'Tekrar Yazdır',
    variant: 'default'
  })
  if (!conf.confirmed) return 'failed'

  const retry = await window.api.print.receipt({ saleId, isCopy: true })
  if (retry.ok) {
    opts.toast({ title: 'Fiş kopyası yazdırıldı', variant: 'success' })
    return 'printed'
  }
  opts.toast({
    title: 'Tekrar yazdırılamadı',
    description: retry.error,
    variant: 'destructive'
  })
  return 'failed'
}
