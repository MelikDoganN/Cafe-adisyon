import { BrowserWindow, dialog } from 'electron'
import fs from 'fs'
import type { PrismaClient } from '@prisma/client'
import { formatTry } from '../../../shared/money'
import { formatDateTime } from '../../../shared/datetime'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { requireSession, requireAdmin } from './auth'
import { previewDayEnd } from './dayend'

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

async function htmlToPdfFile(html: string, defaultName: string): Promise<IpcResult<{ path: string }>> {
  const result = await dialog.showSaveDialog({
    title: 'PDF olarak kaydet',
    defaultPath: defaultName,
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  })
  if (result.canceled || !result.filePath) {
    return fail('Kayıt iptal edildi.', 'CANCELLED')
  }

  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 }
    })
    fs.writeFileSync(result.filePath, pdf)
    return ok({ path: result.filePath })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'PDF oluşturulamadı.'
    return fail(message)
  } finally {
    win.destroy()
  }
}

function reportShell(params: {
  businessName: string
  title: string
  periodLabel: string
  filters?: string
  bodyHtml: string
}): string {
  const created = formatDateTime(new Date())
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"/>
<style>
  body { font-family: "Segoe UI", Arial, sans-serif; color: #111; font-size: 11px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 16px 0 8px; }
  .meta { color: #555; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; }
  th { background: #f0f3f7; }
  td.r, th.r { text-align: right; }
  .totals { margin-top: 12px; font-weight: 600; }
  .footer { margin-top: 24px; font-size: 10px; color: #777; }
  tr { page-break-inside: avoid; }
</style></head><body>
  <h1>${escapeHtml(params.businessName)}</h1>
  <h2>${escapeHtml(params.title)}</h2>
  <div class="meta">
    <div>Dönem: ${escapeHtml(params.periodLabel)}</div>
    ${params.filters ? `<div>Filtre: ${escapeHtml(params.filters)}</div>` : ''}
    <div>Oluşturulma: ${created}</div>
  </div>
  ${params.bodyHtml}
  <div class="footer">Kafe Sanatt — Rapor çıktısı</div>
</body></html>`
}

export async function exportReportPdf(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<{ path: string }>> {
  requireAdmin()
  const data = raw as {
    type?:
      | 'dayend'
      | 'sales'
      | 'products'
      | 'categories'
      | 'customer'
      | 'cash'
      | 'cancel_refund'
    start?: string
    end?: string
    customerId?: string
    dayEndId?: string
  }
  const type = data.type ?? 'sales'
  const business = await prisma.business.findFirst()
  const businessName = business?.name ?? 'Kafe Sanatt'

  const start = data.start ? new Date(data.start) : new Date()
  start.setHours(0, 0, 0, 0)
  const end = data.end ? new Date(data.end) : new Date()
  end.setHours(23, 59, 59, 999)
  const periodLabel = `${formatDateTime(start)} — ${formatDateTime(end)}`

  if (type === 'dayend') {
    let summary: Record<string, unknown>
    if (data.dayEndId) {
      const closure = await prisma.dayEndClosure.findUnique({
        where: { id: data.dayEndId },
        include: { snapshot: true }
      })
      if (!closure) return fail('Gün sonu bulunamadı.')
      summary = JSON.parse(closure.snapshot?.payloadJson ?? closure.summaryJson) as Record<
        string,
        unknown
      >
    } else {
      const preview = await previewDayEnd(prisma)
      if (!preview.ok) return preview
      summary = preview.data as Record<string, unknown>
    }
    const periodStart = summary.periodStart ? new Date(String(summary.periodStart)) : start
    const periodEnd = summary.periodEnd ? new Date(String(summary.periodEnd)) : end
    const periodLabel = `${formatDateTime(periodStart)} — ${formatDateTime(periodEnd)}`
    const rows = [
      ['Net Satış', formatTry(Number(summary.net) || 0)],
      ['Brüt', formatTry(Number(summary.gross) || 0)],
      ['İndirim', formatTry(Number(summary.discount) || 0)],
      ['Nakit', formatTry(Number(summary.cash) || 0)],
      ['Kart', formatTry(Number(summary.card) || 0)],
      ['Cari Satış', formatTry(Number(summary.credit) || 0)],
      ['Cari Tahsilat', formatTry(Number(summary.customerReceipts) || 0)],
      ['İade', formatTry(Number(summary.refundTotal) || 0)],
      ['Masraf', formatTry(Number(summary.expenseTotal) || 0)],
      ['Beklenen Nakit', formatTry(Number(summary.expectedCash) || 0)],
      ['Hesap Sayısı', String(summary.saleCount ?? 0)],
      ['Ödeme İşlemi', String(summary.paymentOpCount ?? 0)]
    ]
    const body = `<table><thead><tr><th>Kalem</th><th class="r">Değer</th></tr></thead><tbody>
      ${rows.map(([a, b]) => `<tr><td>${a}</td><td class="r">${b}</td></tr>`).join('')}
    </tbody></table>`
    const html = reportShell({
      businessName,
      title: 'Gün Sonu Raporu',
      periodLabel,
      bodyHtml: body
    })
    return htmlToPdfFile(html, `gun-sonu-${Date.now()}.pdf`)
  }

  if (type === 'sales') {
    const sales = await prisma.sale.findMany({
      where: {
        soldAt: { gte: start, lte: end },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] }
      },
      include: { payments: true, createdBy: true },
      orderBy: { soldAt: 'asc' }
    })
    const total = sales.reduce((s, x) => s + x.total, 0)
    const body = `<table><thead><tr><th>Fiş</th><th>Tarih</th><th>Kasiyer</th><th class="r">Tutar</th></tr></thead><tbody>
      ${sales
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.saleNumber)}</td><td>${formatDateTime(s.soldAt)}</td><td>${escapeHtml(s.createdBy.displayName)}</td><td class="r">${formatTry(s.total)}</td></tr>`
        )
        .join('')}
    </tbody></table>
    <div class="totals">Genel Toplam: ${formatTry(total)} · ${sales.length} satış</div>`
    return htmlToPdfFile(
      reportShell({ businessName, title: 'Satış Raporu', periodLabel, bodyHtml: body }),
      `satis-raporu-${Date.now()}.pdf`
    )
  }

  if (type === 'products') {
    const sales = await prisma.sale.findMany({
      where: {
        soldAt: { gte: start, lte: end },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] }
      },
      include: { items: true }
    })
    const map = new Map<string, { qty: number; total: number }>()
    for (const s of sales) {
      for (const i of s.items) {
        const prev = map.get(i.productName) ?? { qty: 0, total: 0 }
        prev.qty += i.quantity
        prev.total += i.lineTotal
        map.set(i.productName, prev)
      }
    }
    const rows = Array.from(map.entries()).sort((a, b) => b[1].qty - a[1].qty)
    const body = `<table><thead><tr><th>Ürün</th><th class="r">Adet</th><th class="r">Tutar</th></tr></thead><tbody>
      ${rows
        .map(
          ([name, v]) =>
            `<tr><td>${escapeHtml(name)}</td><td class="r">${v.qty}</td><td class="r">${formatTry(v.total)}</td></tr>`
        )
        .join('')}
    </tbody></table>`
    return htmlToPdfFile(
      reportShell({ businessName, title: 'Ürün Satış Raporu', periodLabel, bodyHtml: body }),
      `urun-satis-${Date.now()}.pdf`
    )
  }

  if (type === 'categories') {
    const sales = await prisma.sale.findMany({
      where: {
        soldAt: { gte: start, lte: end },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] }
      },
      include: { items: true }
    })
    const map = new Map<string, number>()
    for (const s of sales) {
      for (const i of s.items) {
        let cat = 'Diğer'
        if (i.productId) {
          const p = await prisma.product.findUnique({
            where: { id: i.productId },
            include: { category: true }
          })
          cat = p?.category.name ?? 'Diğer'
        }
        map.set(cat, (map.get(cat) ?? 0) + i.lineTotal)
      }
    }
    const body = `<table><thead><tr><th>Kategori</th><th class="r">Tutar</th></tr></thead><tbody>
      ${Array.from(map.entries())
        .map(([n, t]) => `<tr><td>${escapeHtml(n)}</td><td class="r">${formatTry(t)}</td></tr>`)
        .join('')}
    </tbody></table>`
    return htmlToPdfFile(
      reportShell({ businessName, title: 'Kategori Satış Raporu', periodLabel, bodyHtml: body }),
      `kategori-satis-${Date.now()}.pdf`
    )
  }

  if (type === 'customer') {
    if (!data.customerId) return fail('Müşteri seçilmedi.')
    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } })
    if (!customer) return fail('Müşteri bulunamadı.')
    const entries = await prisma.customerLedgerEntry.findMany({
      where: {
        customerId: data.customerId,
        createdAt: { gte: start, lte: end }
      },
      orderBy: { createdAt: 'asc' }
    })
    const body = `<div class="meta">Müşteri: ${escapeHtml(customer.name)} · Güncel bakiye: ${formatTry(customer.balance)}</div>
    <table><thead><tr><th>Tarih</th><th>Açıklama</th><th class="r">Borç</th><th class="r">Alacak</th><th class="r">Bakiye</th></tr></thead><tbody>
      ${entries
        .map(
          (e) =>
            `<tr><td>${formatDateTime(e.createdAt)}</td><td>${escapeHtml(e.description ?? '')}</td><td class="r">${formatTry(e.debit)}</td><td class="r">${formatTry(e.credit)}</td><td class="r">${formatTry(e.balanceAfter)}</td></tr>`
        )
        .join('')}
    </tbody></table>`
    return htmlToPdfFile(
      reportShell({
        businessName,
        title: 'Cari Ekstre',
        periodLabel,
        filters: customer.name,
        bodyHtml: body
      }),
      `cari-ekstre-${Date.now()}.pdf`
    )
  }

  if (type === 'cash') {
    const movements = await prisma.cashMovement.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: { createdBy: true },
      orderBy: { createdAt: 'asc' }
    })
    const body = `<table><thead><tr><th>Tarih</th><th>Tür</th><th>Açıklama</th><th class="r">Tutar</th></tr></thead><tbody>
      ${movements
        .map(
          (m) =>
            `<tr><td>${formatDateTime(m.createdAt)}</td><td>${escapeHtml(m.type)}</td><td>${escapeHtml(m.description ?? '')}</td><td class="r">${formatTry(m.amount)}</td></tr>`
        )
        .join('')}
    </tbody></table>`
    return htmlToPdfFile(
      reportShell({ businessName, title: 'Kasa Hareket Raporu', periodLabel, bodyHtml: body }),
      `kasa-hareket-${Date.now()}.pdf`
    )
  }

  if (type === 'cancel_refund') {
    const cancelled = await prisma.sale.findMany({
      where: { soldAt: { gte: start, lte: end }, status: 'CANCELLED' }
    })
    const refunds = await prisma.refund.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: { sale: true }
    })
    const body = `<h2>İptal Edilen Satışlar</h2>
    <table><thead><tr><th>Fiş</th><th>Tutar</th><th>Sebep</th></tr></thead><tbody>
      ${cancelled
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.saleNumber)}</td><td class="r">${formatTry(s.total)}</td><td>${escapeHtml(s.cancelReason ?? '')}</td></tr>`
        )
        .join('')}
    </tbody></table>
    <h2>İadeler</h2>
    <table><thead><tr><th>Fiş</th><th>Tutar</th><th>Sebep</th></tr></thead><tbody>
      ${refunds
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r.sale.saleNumber)}</td><td class="r">${formatTry(r.amount)}</td><td>${escapeHtml(r.reason)}</td></tr>`
        )
        .join('')}
    </tbody></table>`
    return htmlToPdfFile(
      reportShell({ businessName, title: 'İptal / İade Raporu', periodLabel, bodyHtml: body }),
      `iptal-iade-${Date.now()}.pdf`
    )
  }

  return fail('Bilinmeyen rapor türü.')
}

void requireSession
