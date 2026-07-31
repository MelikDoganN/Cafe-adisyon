import fs from 'fs'

const path = 'electron/main/ipc/index.ts'
let s = fs.readFileSync(path, 'utf8').replace(/\r\n/g, '\n')

// Fix duplicated/broken handle remnant from prior patch
s = s.replace(
  /function handle\([\s\S]*?\n\}\n  channel: string,[\s\S]*?\n\}\n\nexport function registerIpcHandlers/,
  `function toUserFacingError(err: unknown): string {
  const message = err instanceof Error ? err.message : 'Beklenmeyen bir hata oluştu.'
  if (/Cannot find module|MODULE_NOT_FOUND|Require stack/i.test(message)) {
    return 'Ödeme servisi yüklenemedi. Uygulamayı tamamen kapatıp yeniden başlatın. Sorun sürerse uygulamayı yeniden yükleyin.'
  }
  if (/chunks[/\\\\]|out[/\\\\]main/i.test(message)) {
    return 'Uygulama dosyaları eksik veya güncel değil. Lütfen uygulamayı yeniden başlatın.'
  }
  if (/[A-Za-z]:\\\\/.test(message) || /Require stack/i.test(message)) {
    return 'İşlem tamamlanamadı. Ayrıntılar log dosyasına yazıldı.'
  }
  return message
}

function handle(
  channel: string,
  fn: (...args: unknown[]) => Promise<IpcResult<unknown>> | IpcResult<unknown>
): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      return await fn(...args)
    } catch (err) {
      logError(channel, err)
      return fail(toUserFacingError(err))
    }
  })
}

export function registerIpcHandlers`
)

// Deduplicate toUserFacingError if doubled
while ((s.match(/function toUserFacingError/g) || []).length > 1) {
  s = s.replace(/function toUserFacingError[\s\S]*?^}\n\n(?=function toUserFacingError)/m, '')
}

const staticImports = `import {
  enrichProductImages,
  enrichOrderImages,
  orderItemProductInclude,
  attachProductImage,
  removeProductImage,
  discardPendingImage,
  pickAndSaveProductImage,
  bulkUpdatePrices
} from '../services/products'
import {
  openOrder,
  addOrderItem,
  updateOrderItem,
  cancelOrderItem,
  applyOrderDiscount,
  setOrderNote,
  transferOrder,
  mergeOrders,
  splitOrder,
  cancelSplit,
  cancelOrder
} from '../services/orders'
import {
  quickSale,
  payOrder,
  paySelectedItems,
  cancelSale,
  refundSale
} from '../services/sales'
import {
  collectCustomerPayment,
  openCashSession,
  closeCashSession,
  addCashMovement
} from '../services/cash'
import { previewDayEnd, finalizeDayEnd } from '../services/dayend'
import {
  createBackup,
  listBackups,
  restoreBackup,
  chooseBackupDir,
  openBackupDir
} from '../services/backup'
import { rescheduleBackupScheduler } from '../services/backup-scheduler'
import { exportReportPdf } from '../services/pdf'
import {
  listPrinters,
  printSaleReceipt,
  printTestReceipt,
  buildReceiptHtml
} from '../services/print'
`

if (!s.includes("from '../services/sales'")) {
  s = s.replace(
    "import { app, shell } from 'electron'\n",
    "import { app, shell } from 'electron'\n" + staticImports + '\n'
  )
}

// Generic: const { foo } = await import('...')\n return foo( -> return foo(
s = s.replace(
  /const \{ ([A-Za-z0-9_]+) \} = await import\('\.\.\/services\/[^']+'\)\n(\s*)return \1/g,
  '$2return $1'
)

// Multi-binding destructure then use later — strip the import line only
s = s.replace(
  /const \{ [^}]+ \} = await import\('\.\.\/services\/(?:products|orders|sales|cash|dayend|backup|backup-scheduler|pdf|print)'\)\n/g,
  ''
)

// Specific multi-line import of products
s = s.replace(
  /const \{ [^}]+ \} = await import\(\n\s*'\.\.\/services\/products'\n\s*\)\n/g,
  ''
)

const remaining = [...s.matchAll(/await import\('\.\.\/services\/[^']+'\)/g)].map((m) => m[0])
console.log('remaining:', remaining)

fs.writeFileSync(path, s.replace(/\n/g, '\r\n'))
console.log('ok')
