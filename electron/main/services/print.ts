import type { PrismaClient } from '@prisma/client'
import { BrowserWindow } from 'electron'
import { formatTry } from '../../../shared/money'
import { formatDateTime } from '../../../shared/datetime'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { requireSession } from './auth'
import { logError, logInfo } from '../logger'

type SaleForPrint = {
  saleNumber: string
  tableName: string | null
  source: string
  subtotal: number
  discountAmount: number
  total: number
  changeAmount: number
  soldAt: Date
  items: Array<{
    productName: string
    quantity: number
    unitPrice: number
    lineTotal: number
  }>
  payments: Array<{
    method: string
    amount: number
    receivedAmount: number | null
  }>
  customer: { name: string; balance: number } | null
  createdBy: { displayName: string }
}

function methodLabel(m: string): string {
  switch (m) {
    case 'CASH':
      return 'Nakit'
    case 'CARD':
      return 'Kart'
    case 'CREDIT':
      return 'Cari'
    case 'COMP':
      return 'İkram'
    default:
      return m
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function loadSettingMap(prisma: PrismaClient): Promise<Record<string, string>> {
  const settings = await prisma.appSetting.findMany()
  return Object.fromEntries(settings.map((s) => [s.key, s.value]))
}

export function buildReceiptHtml(
  business: {
    name: string
    address: string | null
    phone: string | null
    receiptHeader: string | null
    receiptFooter: string | null
    paperWidth: number
  },
  sale: SaleForPrint,
  opts?: { isCopy?: boolean }
): string {
  const widthMm = business.paperWidth === 58 ? 58 : 80
  const width = `${widthMm}mm`
  const fontSize = widthMm === 58 ? '11px' : '12px'
  const rows = sale.items
    .map(
      (i) => `
      <tr>
        <td class="name">${escapeHtml(i.productName)}</td>
        <td class="r">${i.quantity}</td>
        <td class="r">${formatTry(i.unitPrice)}</td>
        <td class="r">${formatTry(i.lineTotal)}</td>
      </tr>`
    )
    .join('')

  const pays = sale.payments
    .map((p) => {
      const received =
        p.method === 'CASH' && p.receivedAmount != null && p.receivedAmount > p.amount
          ? `<div class="row"><span>Nakit Alınan</span><span>${formatTry(p.receivedAmount)}</span></div>`
          : ''
      return `<div class="row"><span>${methodLabel(p.method)}</span><span>${formatTry(p.amount)}</span></div>${received}`
    })
    .join('')

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { margin: 3mm; size: ${width} auto; }
  body { font-family: "Courier New", "Segoe UI", monospace; font-size: ${fontSize}; width: ${width}; max-width: ${width}; margin: 0; color: #000; background: #fff; }
  h1 { font-size: ${widthMm === 58 ? '13px' : '14px'}; margin: 0 0 4px; text-align: center; }
  .center { text-align: center; }
  .muted { font-size: 10px; }
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; table-layout: fixed; }
  td { padding: 2px 0; vertical-align: top; word-wrap: break-word; overflow-wrap: anywhere; }
  td.name { width: 46%; }
  .r { text-align: right; white-space: nowrap; }
  hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  .total { font-size: ${widthMm === 58 ? '13px' : '14px'}; font-weight: bold; }
  .note { font-size: 10px; text-align: center; margin-top: 8px; }
  .copy { text-align: center; font-weight: bold; margin: 4px 0; }
</style></head><body>
  <h1>${escapeHtml(business.receiptHeader || business.name)}</h1>
  <div class="center muted">${escapeHtml(business.address || '')}</div>
  <div class="center muted">${escapeHtml(business.phone || '')}</div>
  ${opts?.isCopy ? '<div class="copy">FİŞ KOPYASI</div>' : ''}
  <div class="center"><strong>SATIŞ BİLGİ FİŞİ</strong></div>
  <hr />
  <div class="row"><span>Fiş No</span><span>${escapeHtml(sale.saleNumber)}</span></div>
  <div class="row"><span>Tarih</span><span>${formatDateTime(sale.soldAt)}</span></div>
  <div class="row"><span>Kasiyer</span><span>${escapeHtml(sale.createdBy.displayName)}</span></div>
  <div class="row"><span>${sale.source === 'QUICK' ? 'Hızlı Satış' : 'Masa'}</span><span>${escapeHtml(sale.tableName || '-')}</span></div>
  <hr />
  <table>
    <thead><tr><td>Ürün</td><td class="r">Adet</td><td class="r">Fiyat</td><td class="r">Tutar</td></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <hr />
  <div class="row"><span>Ara Toplam</span><span>${formatTry(sale.subtotal)}</span></div>
  <div class="row"><span>İndirim</span><span>-${formatTry(sale.discountAmount)}</span></div>
  <div class="row total"><span>GENEL TOPLAM</span><span>${formatTry(sale.total)}</span></div>
  <hr />
  ${pays}
  ${sale.changeAmount > 0 ? `<div class="row"><span>Para Üstü</span><span>${formatTry(sale.changeAmount)}</span></div>` : ''}
  ${
    sale.customer
      ? `<hr /><div class="row"><span>Cari</span><span>${escapeHtml(sale.customer.name)}</span></div>
         <div class="row"><span>Kalan Borç</span><span>${formatTry(sale.customer.balance)}</span></div>`
      : ''
  }
  <div class="note">${escapeHtml(business.receiptFooter || '')}</div>
  <div class="note muted">Bu belge satış bilgi fişidir.<br/>Mali değeri olan resmi ÖKC fişi değildir.</div>
</body></html>`
}

async function sendHtmlToPrinter(
  html: string,
  opts: { silent: boolean; printerName?: string }
): Promise<void> {
  const printWin = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    await new Promise<void>((resolve, reject) => {
      printWin.webContents.print(
        {
          silent: opts.silent,
          deviceName: opts.printerName || undefined,
          printBackground: false,
          margins: { marginType: 'none' }
        },
        (success, failureReason) => {
          if (!success) reject(new Error(failureReason || 'Yazdırma başarısız'))
          else resolve()
        }
      )
    })
  } finally {
    if (!printWin.isDestroyed()) printWin.destroy()
  }
}

export async function listPrinters(): Promise<IpcResult<string[]>> {
  // Kurulum sihirbazında oturum yok — yazıcı adları yalnızca OS listesi
  const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
  if (!win) return ok([])
  const printers = await win.webContents.getPrintersAsync()
  return ok(printers.map((p) => p.name))
}

export async function getPrintStatus(prisma: PrismaClient): Promise<IpcResult<unknown>> {
  requireSession()
  const last = await prisma.printJob.findFirst({
    orderBy: { createdAt: 'desc' },
    include: { sale: { select: { saleNumber: true } } }
  })
  const map = await loadSettingMap(prisma)
  return ok({
    autoPrintReceipt: map.autoPrintReceipt !== 'false',
    silentPrint: map.silentPrint !== 'false',
    defaultPrinter: map.defaultPrinter || '',
    receiptCopies: Math.min(2, Math.max(1, Number(map.receiptCopies || '1') || 1)),
    lastJob: last
      ? {
          id: last.id,
          status: last.status,
          printerName: last.printerName,
          errorMessage: last.errorMessage,
          createdAt: last.createdAt.toISOString(),
          completedAt: last.completedAt?.toISOString() ?? null,
          saleNumber: last.sale?.saleNumber ?? null,
          attemptCount: (last as { attemptCount?: number }).attemptCount ?? 1,
          isCopy: (last as { isCopy?: boolean }).isCopy ?? false
        }
      : null
  })
}

export type PrintSaleOpts = {
  silent?: boolean
  printerName?: string
  /** Yeniden yazdırma / manuel — FİŞ KOPYASI işareti */
  isCopy?: boolean
  /** Ayarlardaki kopya sayısını yok say (manuel tek kopya) */
  copies?: number
}

/**
 * Satış fişi yazdır. Satış transaction'ından bağımsız çağrılmalı.
 * Hata satışı geri almaz.
 */
export async function printSaleReceipt(
  prisma: PrismaClient,
  saleId: string,
  opts?: PrintSaleOpts
): Promise<IpcResult<{ success: boolean; printed: number; jobIds: string[] }>> {
  const user = requireSession()
  const business = await prisma.business.findFirst()
  if (!business) return fail('İşletme bilgisi bulunamadı.')

  const sale = await prisma.sale.findUnique({
    where: { id: saleId },
    include: { items: true, payments: true, customer: true, createdBy: true }
  })
  if (!sale) return fail('Satış bulunamadı.')

  const map = await loadSettingMap(prisma)
  const printerName = opts?.printerName || map.defaultPrinter || undefined
  const silent = opts?.silent ?? map.silentPrint !== 'false'
  const copiesSetting = Math.min(2, Math.max(1, Number(map.receiptCopies || '1') || 1))
  const copies = opts?.copies ?? (opts?.isCopy ? 1 : copiesSetting)
  const isCopy = !!opts?.isCopy

  const html = buildReceiptHtml(business, sale, { isCopy })
  const jobIds: string[] = []
  let lastError = ''

  for (let i = 0; i < copies; i++) {
    const copyMark = isCopy || i > 0
    const pageHtml = copyMark ? buildReceiptHtml(business, sale, { isCopy: true }) : html

    const job = await prisma.printJob.create({
      data: {
        saleId: sale.id,
        printerName: printerName || null,
        paperWidth: business.paperWidth,
        content: pageHtml,
        status: 'PENDING',
        createdById: user.id,
        attemptCount: 1,
        isCopy: copyMark,
        jobKind: 'SALE'
      }
    })
    jobIds.push(job.id)

    try {
      await sendHtmlToPrinter(pageHtml, { silent, printerName })
      await prisma.printJob.update({
        where: { id: job.id },
        data: { status: 'SUCCESS', completedAt: new Date() }
      })
      await prisma.appSetting.upsert({
        where: { key: 'lastPrintOkAt' },
        create: { key: 'lastPrintOkAt', value: new Date().toISOString() },
        update: { value: new Date().toISOString() }
      })
      await prisma.appSetting.upsert({
        where: { key: 'lastPrintError' },
        create: { key: 'lastPrintError', value: '' },
        update: { value: '' }
      })
      logInfo('print', `Fiş yazdırıldı ${sale.saleNumber} → ${printerName || 'default'}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Yazdırma hatası'
      lastError = message
      logError('print', err)
      await prisma.printJob.update({
        where: { id: job.id },
        data: { status: 'FAILED', errorMessage: message, completedAt: new Date() }
      })
      await prisma.appSetting.upsert({
        where: { key: 'lastPrintError' },
        create: { key: 'lastPrintError', value: message },
        update: { value: message }
      })
      await prisma.appSetting.upsert({
        where: { key: 'lastPrintFailAt' },
        create: { key: 'lastPrintFailAt', value: new Date().toISOString() },
        update: { value: new Date().toISOString() }
      })
    }
  }

  if (lastError && jobIds.length > 0) {
    const anyOk = await prisma.printJob.count({
      where: { id: { in: jobIds }, status: 'SUCCESS' }
    })
    if (anyOk === 0) {
      return fail('Fiş yazdırılamadı, tekrar deneyebilirsiniz.')
    }
  }

  return ok({ success: true, printed: copies, jobIds })
}

/** Ayar: otomatik fiş açıksa yazdır; kapalıysa no-op success. */
export async function printSaleReceiptIfEnabled(
  prisma: PrismaClient,
  saleId: string
): Promise<IpcResult<{ success: boolean; skipped?: boolean; printed?: number }>> {
  const map = await loadSettingMap(prisma)
  if (map.autoPrintReceipt === 'false') {
    return ok({ success: true, skipped: true })
  }
  const res = await printSaleReceipt(prisma, saleId)
  if (!res.ok) return res
  return ok({ success: true, printed: res.data.printed })
}

export async function printRefundReceipt(
  prisma: PrismaClient,
  refundId: string,
  opts?: { silent?: boolean; printerName?: string }
): Promise<IpcResult<{ success: boolean }>> {
  requireSession()
  const business = await prisma.business.findFirst()
  if (!business) return fail('İşletme bilgisi bulunamadı.')

  const refund = await prisma.refund.findUnique({
    where: { id: refundId },
    include: {
      items: true,
      sale: { include: { payments: true } }
    }
  })
  if (!refund) return fail('İade kaydı bulunamadı.')

  const width = business.paperWidth === 58 ? '58mm' : '80mm'
  const isCancel = refund.type === 'FULL_CANCELLATION'
  const rows = refund.items
    .map(
      (i) => `
      <tr>
        <td>${escapeHtml(i.productNameSnapshot || '')}</td>
        <td class="r">${i.quantity}</td>
        <td class="r">${formatTry(i.unitPrice)}</td>
        <td class="r">${formatTry(i.amount)}</td>
      </tr>`
    )
    .join('')

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<style>
  @page { margin: 3mm; size: ${width} auto; }
  body { font-family: "Courier New", monospace; font-size: 12px; width: ${width}; margin: 0; color: #000; background: #fff; }
  h1 { font-size: 14px; margin: 0 0 4px; text-align: center; }
  .center { text-align: center; }
  .muted { font-size: 10px; }
  .row { display: flex; justify-content: space-between; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; }
  td { padding: 2px 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; }
  hr { border: none; border-top: 1px dashed #000; margin: 6px 0; }
  .total { font-size: 14px; font-weight: bold; }
  .note { font-size: 10px; text-align: center; margin-top: 8px; }
</style></head><body>
  <h1>${escapeHtml(business.receiptHeader || business.name)}</h1>
  <div class="center"><strong>${isCancel ? 'SATIŞ İPTAL BİLGİ FİŞİ' : 'İADE BİLGİ FİŞİ'}</strong></div>
  <hr />
  <div class="row"><span>İşlem No</span><span>${escapeHtml(refund.refundNumber)}</span></div>
  <div class="row"><span>Satış No</span><span>${escapeHtml(refund.sale.saleNumber)}</span></div>
  <div class="row"><span>Satış Tarihi</span><span>${formatDateTime(refund.sale.soldAt)}</span></div>
  <div class="row"><span>İşlem Tarihi</span><span>${formatDateTime(refund.createdAt)}</span></div>
  <div class="row"><span>Yöntem</span><span>${methodLabel(refund.refundMethod)}</span></div>
  <div class="row"><span>Sebep</span><span>${escapeHtml(refund.reason)}</span></div>
  ${refund.note ? `<div class="row"><span>Not</span><span>${escapeHtml(refund.note)}</span></div>` : ''}
  <hr />
  <table>
    <thead><tr><td>Ürün</td><td class="r">Adet</td><td class="r">Fiyat</td><td class="r">Tutar</td></tr></thead>
    <tbody>${rows || `<tr><td colspan="4">${isCancel ? 'Tam satış iptali' : '—'}</td></tr>`}</tbody>
  </table>
  <hr />
  <div class="row total"><span>TOPLAM İADE</span><span>${formatTry(refund.amount)}</span></div>
  <div class="note muted">Bu belge iade/iptal bilgi fişidir.</div>
</body></html>`

  const map = await loadSettingMap(prisma)
  const printerName = opts?.printerName || map.defaultPrinter || undefined
  const silent = opts?.silent ?? map.silentPrint !== 'false'

  const user = requireSession()
  const job = await prisma.printJob.create({
    data: {
      saleId: refund.saleId,
      printerName: printerName || null,
      paperWidth: business.paperWidth,
      content: html,
      status: 'PENDING',
      createdById: user.id,
      attemptCount: 1,
      isCopy: false,
      jobKind: 'REFUND'
    }
  })

  try {
    await sendHtmlToPrinter(html, { silent, printerName })
    await prisma.printJob.update({
      where: { id: job.id },
      data: { status: 'SUCCESS', completedAt: new Date() }
    })
    return ok({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Yazdırma hatası'
    await prisma.printJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', errorMessage: message, completedAt: new Date() }
    })
    return fail('İade fişi yazdırılamadı (işlem kaydı etkilenmedi).')
  }
}

export async function printTestReceipt(prisma: PrismaClient): Promise<IpcResult<{ success: boolean }>> {
  const user = requireSession()
  const business = await prisma.business.findFirst()
  if (!business) return fail('İşletme bilgisi bulunamadı.')

  const map = await loadSettingMap(prisma)
  const printerName = map.defaultPrinter || undefined
  const silent = map.silentPrint !== 'false'

  const html = buildReceiptHtml(business, {
    saleNumber: 'TEST-000001',
    tableName: 'Test',
    source: 'QUICK',
    subtotal: 10000,
    discountAmount: 0,
    total: 10000,
    changeAmount: 0,
    soldAt: new Date(),
    items: [{ productName: 'Test Ürün (Türkçe çğıöşü)', quantity: 1, unitPrice: 10000, lineTotal: 10000 }],
    payments: [{ method: 'CASH', amount: 10000, receivedAmount: 10000 }],
    customer: null,
    createdBy: { displayName: user.displayName }
  })

  const job = await prisma.printJob.create({
    data: {
      saleId: null,
      printerName: printerName || null,
      paperWidth: business.paperWidth,
      content: html,
      status: 'PENDING',
      createdById: user.id,
      attemptCount: 1,
      isCopy: false,
      jobKind: 'TEST'
    }
  })

  try {
    await sendHtmlToPrinter(html, { silent, printerName })
    await prisma.printJob.update({
      where: { id: job.id },
      data: { status: 'SUCCESS', completedAt: new Date() }
    })
    await prisma.appSetting.upsert({
      where: { key: 'lastPrintOkAt' },
      create: { key: 'lastPrintOkAt', value: new Date().toISOString() },
      update: { value: new Date().toISOString() }
    })
    return ok({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Yazdırma hatası'
    await prisma.printJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', errorMessage: message, completedAt: new Date() }
    })
    return fail('Fiş yazdırılamadı, tekrar deneyebilirsiniz.')
  }
}
