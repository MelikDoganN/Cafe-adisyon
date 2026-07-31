import { ipcMain } from 'electron'
import type { PrismaClient } from '@prisma/client'
import { IPC } from '../../../shared/ipc-channels'
import { ok, fail, type IpcResult, type AppStatus } from '../../../shared/types'
import { toLocalImgUrl } from '../../../shared/product-image'
import { getDatabasePath, getDataDir, getLogsDir, getImagesDir } from '../db'
import {
  completeSetup,
  login,
  logout,
  getCurrentUser,
  getSession,
  requireSession,
  hashPassword,
  verifyPassword,
  toPublicUser,
  ensureOperatorSession,
  isPinEnabled
} from '../services/auth'
import { logError } from '../logger'
import { app, shell } from 'electron'
import {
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
import { listRefunds } from '../services/refunds'
import {
  collectCustomerPayment,
  openCashSession,
  closeCashSession,
  addCashMovement
} from '../services/cash'
import {
  previewDayEnd,
  finalizeDayEnd,
  listDayEndClosures,
  getDayEndClosure
} from '../services/dayend'
import {
  isMeaningfulOpenOrder,
  repairEmptyOpenOrders,
  syncTableOccupancy
} from '../services/order-close'
import {
  createBackup,
  listBackups,
  chooseBackupDir,
  openBackupDir
} from '../services/backup'
import { rescheduleBackupScheduler } from '../services/backup-scheduler'
import { exportReportPdf } from '../services/pdf'
import {
  listPrinters,
  printSaleReceipt,
  printRefundReceipt,
  printTestReceipt,
  buildReceiptHtml,
  getPrintStatus
} from '../services/print'


function toUserFacingError(err: unknown): string {
  const message = err instanceof Error ? err.message : 'Beklenmeyen bir hata oluştu.'
  // Prisma şema / tablo eksik — paketleme değil, DB şema sorunu
  if (
    /does not exist in the current database|P2021|P2022|baseline\.sql|Business tablosu/i.test(
      message
    )
  ) {
    return 'Veritabanı şeması eksik veya güncel değil. Uygulamayı yeniden başlatın. Sorun sürerse destek alın.'
  }
  // Yalnızca gerçek chunk/modül yükleme hataları (stack yolundaki out\main eşlenmez)
  if (
    /Cannot find module['"]?[^'"\n]*chunks[/\\]/i.test(message) ||
    /ENOENT[^]*chunks[/\\]/i.test(message)
  ) {
    return 'Uygulama dosyaları eksik veya güncel değil. Lütfen uygulamayı yeniden başlatın.'
  }
  if (/Cannot find module|MODULE_NOT_FOUND/i.test(message)) {
    return 'Ödeme servisi yüklenemedi. Uygulamayı tamamen kapatıp yeniden başlatın. Sorun sürerse uygulamayı yeniden yükleyin.'
  }
  if (/[A-Za-z]:\\/.test(message) && /Require stack/i.test(message)) {
    return 'İşlem tamamlanamadı. Ayrıntılar log dosyasına yazıldı.'
  }
  // Stack trace'leri kullanıcıya gösterme
  const firstLine = message.split('\n')[0]?.trim() || message
  if (firstLine.length > 280) return `${firstLine.slice(0, 280)}…`
  return firstLine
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

let emptyOrderRepairDone = false

export function registerIpcHandlers(prisma: PrismaClient): void {
  handle(IPC.APP_GET_STATUS, async () => {
    const business = await prisma.business.findFirst()
    const pinEnabled = business?.setupCompleted ? await isPinEnabled(prisma) : false
    const status: AppStatus = {
      setupCompleted: business?.setupCompleted ?? false,
      dbPath: getDatabasePath(),
      version: app.getVersion(),
      businessName: business?.name ?? null,
      pinEnabled
    }
    return ok(status)
  })

  handle(IPC.AUTH_ENSURE_SESSION, async () => {
    const business = await prisma.business.findFirst()
    if (!business?.setupCompleted) return fail('Kurulum tamamlanmamış.')
    if (await isPinEnabled(prisma)) {
      return fail('PIN koruması açık. Lütfen şifre ile giriş yapın.', 'PIN_REQUIRED')
    }
    return ensureOperatorSession(prisma)
  })

  handle(IPC.APP_GET_VERSION, async () => ok({ version: app.getVersion() }))

  handle(IPC.APP_OPEN_PATH, async (target) => {
    const t = String(target ?? '')
    if (t === 'logs') {
      await shell.openPath(getLogsDir())
      return ok({ success: true })
    }
    if (t === 'data') {
      await shell.openPath(getDataDir())
      return ok({ success: true })
    }
    if (t === 'backups') {
            return openBackupDir(prisma)
    }
    return fail('Bilinmeyen klasör.')
  })

  handle(IPC.SETUP_GET, async () => {
    const business = await prisma.business.findFirst()
    return ok({
      setupCompleted: business?.setupCompleted ?? false,
      business
    })
  })

  handle(IPC.SETUP_PICK_LOGO, async () => {
    const { dialog } = await import('electron')
    const fs = await import('fs')
    const path = await import('path')
    const { getDataDir } = await import('../db')
    const result = await dialog.showOpenDialog({
      title: 'İşletme logosu seç',
      properties: ['openFile'],
      filters: [{ name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    if (result.canceled || !result.filePaths[0]) return fail('Logo seçilmedi.')
    const src = result.filePaths[0]
    const ext = path.extname(src).toLowerCase() || '.png'
    const dest = path.join(getDataDir(), `business-logo${ext}`)
    fs.copyFileSync(src, dest)
    return ok({ logoPath: dest })
  })

  handle(IPC.SETUP_COMPLETE, async (payload) => completeSetup(prisma, payload))

  handle(IPC.AUTH_LOGIN, async (payload) => login(prisma, payload))
  handle(IPC.AUTH_LOGOUT, async () => logout(prisma))
  handle(IPC.AUTH_CURRENT_USER, async () => getCurrentUser())

  handle(IPC.AUTH_CHANGE_PASSWORD, async (payload) => {
    const user = requireSession()
    const data = payload as {
      currentPassword?: string
      newPassword?: string
      allowWithoutCurrent?: boolean
    }
    if (!data.newPassword || data.newPassword.length < 4) {
      return fail('Geçerli bir şifre girin (en az 4 karakter).')
    }
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    if (!data.allowWithoutCurrent) {
      if (!data.currentPassword) return fail('Mevcut şifre gerekli.')
      const valid = await verifyPassword(data.currentPassword, dbUser.passwordHash)
      if (!valid) return fail('Mevcut şifre hatalı.')
    }
    const passwordHash = await hashPassword(data.newPassword)
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } })
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: user.id,
        summary: 'Uygulama şifresi değiştirildi'
      }
    })
    return ok({ success: true })
  })

  handle(IPC.AUTH_RESET_PASSWORD, async (payload) => {
    const admin = requireSession()
    const data = payload as { userId?: string; newPassword?: string }
    if (!data.userId || !data.newPassword || data.newPassword.length < 4) {
      return fail('Geçersiz şifre sıfırlama isteği.')
    }
    const passwordHash = await hashPassword(data.newPassword)
    await prisma.user.update({ where: { id: data.userId }, data: { passwordHash } })
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: data.userId,
        summary: 'Yönetici personel şifresini sıfırladı'
      }
    })
    return ok({ success: true })
  })

  handle(IPC.USERS_LIST, async () => {
    requireSession()
    const users = await prisma.user.findMany({ orderBy: { displayName: 'asc' } })
    return ok(users.map(toPublicUser))
  })

  handle(IPC.USERS_CREATE, async (payload) => {
    const admin = requireSession()
    const data = payload as {
      username?: string
      displayName?: string
      password?: string
      role?: 'ADMIN' | 'CASHIER'
      canDiscount?: boolean
      maxDiscountPct?: number
    }
    if (!data.username || !data.displayName || !data.password) {
      return fail('Kullanıcı bilgileri eksik.')
    }
    const exists = await prisma.user.findUnique({
      where: { username: data.username.toLowerCase() }
    })
    if (exists) return fail('Bu kullanıcı adı zaten kullanılıyor.')
    const passwordHash = await hashPassword(data.password)
    const user = await prisma.user.create({
      data: {
        username: data.username.toLowerCase(),
        displayName: data.displayName,
        passwordHash,
        role: data.role ?? 'CASHIER',
        canDiscount: data.canDiscount ?? false,
        maxDiscountPct: data.maxDiscountPct ?? 0
      }
    })
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'CREATE',
        entityType: 'User',
        entityId: user.id,
        summary: `Kullanıcı oluşturuldu: ${user.displayName}`
      }
    })
    return ok(toPublicUser(user))
  })

  handle(IPC.USERS_UPDATE, async (payload) => {
    const admin = requireSession()
    const data = payload as {
      id?: string
      displayName?: string
      role?: 'ADMIN' | 'CASHIER'
      canDiscount?: boolean
      maxDiscountPct?: number
    }
    if (!data.id) return fail('Kullanıcı seçilmedi.')
    const user = await prisma.user.update({
      where: { id: data.id },
      data: {
        displayName: data.displayName,
        role: data.role,
        canDiscount: data.canDiscount,
        maxDiscountPct: data.maxDiscountPct
      }
    })
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: user.id,
        summary: `Kullanıcı güncellendi: ${user.displayName}`
      }
    })
    return ok(toPublicUser(user))
  })

  handle(IPC.USERS_SET_ACTIVE, async (payload) => {
    const admin = requireSession()
    const data = payload as { id?: string; isActive?: boolean }
    if (!data.id || typeof data.isActive !== 'boolean') return fail('Geçersiz istek.')
    if (data.id === getSession()?.user.id && !data.isActive) {
      return fail('Kendi hesabınızı pasifleştiremezsiniz.')
    }
    const user = await prisma.user.update({
      where: { id: data.id },
      data: {
        isActive: data.isActive,
        deactivatedAt: data.isActive ? null : new Date()
      }
    })
    await prisma.auditLog.create({
      data: {
        userId: admin.id,
        action: 'UPDATE',
        entityType: 'User',
        entityId: user.id,
        summary: `Kullanıcı ${data.isActive ? 'aktifleştirildi' : 'pasifleştirildi'}: ${user.displayName}`
      }
    })
    return ok(toPublicUser(user))
  })

  // Placeholder handlers for later stages — return empty/safe data so UI can wire up
  registerCatalogHandlers(prisma)
  registerOrderSaleHandlers(prisma)
  registerFinanceHandlers(prisma)
  registerReportHandlers(prisma)
  registerSystemHandlers(prisma)
}

function registerCatalogHandlers(prisma: PrismaClient): void {
  handle(IPC.AREAS_LIST, async () => {
    requireSession()
    const areas = await prisma.area.findMany({
      orderBy: { sortOrder: 'asc' },
      include: { tables: { orderBy: { sortOrder: 'asc' } } }
    })
    return ok(areas)
  })

  handle(IPC.AREAS_CREATE, async (payload) => {
    requireSession()
    const data = payload as { name?: string; color?: string }
    if (!data.name?.trim()) return fail('Alan adı gerekli.')
    const name = data.name.trim()
    const dup = await prisma.area.findFirst({
      where: { name, isActive: true }
    })
    if (dup) return fail('Aynı isimde aktif bir alan zaten var.')
    const max = await prisma.area.aggregate({ _max: { sortOrder: true } })
    const area = await prisma.area.create({
      data: {
        name,
        color: data.color?.trim() || null,
        sortOrder: (max._max.sortOrder ?? 0) + 1
      }
    })
    return ok(area)
  })

  handle(IPC.AREAS_UPDATE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; name?: string; color?: string | null }
    if (!data.id) return fail('Alan bilgileri eksik.')
    if (data.name !== undefined && !data.name.trim()) return fail('Alan adı gerekli.')
    if (data.name?.trim()) {
      const dup = await prisma.area.findFirst({
        where: { name: data.name.trim(), isActive: true, NOT: { id: data.id } }
      })
      if (dup) return fail('Aynı isimde aktif bir alan zaten var.')
    }
    const area = await prisma.area.update({
      where: { id: data.id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.color !== undefined ? { color: data.color } : {})
      }
    })
    return ok(area)
  })

  handle(IPC.AREAS_REORDER, async (payload) => {
    requireSession()
    const ids = (payload as { ids?: string[] }).ids ?? []
    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.area.update({ where: { id }, data: { sortOrder: index + 1 } })
      )
    )
    return ok({ success: true })
  })

  handle(IPC.AREAS_SET_ACTIVE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; isActive?: boolean }
    if (!data.id || typeof data.isActive !== 'boolean') return fail('Geçersiz istek.')
    if (!data.isActive) {
      const occupied = await prisma.table.findFirst({
        where: {
          areaId: data.id,
          isActive: true,
          status: { in: ['OCCUPIED', 'BILL_REQUESTED'] }
        }
      })
      if (occupied) return fail('İçinde dolu masa bulunan alan pasifleştirilemez.')
    }
    const area = await prisma.area.update({
      where: { id: data.id },
      data: { isActive: data.isActive }
    })
    return ok(area)
  })

  handle(IPC.TABLES_LIST, async () => {
    requireSession()
    // Tek seferlik idempotent onarım (boş 0 TL açık adisyonlar)
    if (!emptyOrderRepairDone) {
      emptyOrderRepairDone = true
      try {
        const result = await repairEmptyOpenOrders(prisma)
        if (result.closedOrders > 0 || result.emptiedTables > 0) {
          const { logInfo } = await import('../logger')
          logInfo(
            'repair',
            `empty-open-orders closed=${result.closedOrders} tables=${result.emptiedTables}`
          )
        }
      } catch (err) {
        logError('repair-empty-orders', err)
      }
    }

    const tables = await prisma.table.findMany({
      orderBy: [{ area: { sortOrder: 'asc' } }, { sortOrder: 'asc' }],
      include: {
        area: true,
        orders: {
          where: { status: 'OPEN' },
          include: {
            items: { where: { isCancelled: false } },
            openedBy: true
          },
          orderBy: { openedAt: 'asc' }
        }
      }
    })

    // Tek doğruluk kaynağı: anlamlı açık adisyon (kalan tutar veya ödenmemiş ürün)
    const shaped = []
    for (const table of tables) {
      const meaningful = table.orders.filter((o) => isMeaningfulOpenOrder(o))
      const derivedStatus =
        table.status === 'INACTIVE'
          ? 'INACTIVE'
          : meaningful.length > 0
            ? 'OCCUPIED'
            : 'EMPTY'
      if (
        table.isActive &&
        table.status !== 'INACTIVE' &&
        table.status !== derivedStatus
      ) {
        try {
          await syncTableOccupancy(prisma, table.id)
        } catch {
          /* listeyi engelleme */
        }
      }
      shaped.push({
        ...table,
        status: derivedStatus,
        orders: meaningful.map((o) => ({
          ...o,
          remainingAmount: Math.max(0, o.total - o.paidAmount),
          itemCount: o.items.reduce((s, i) => s + Math.max(0, i.quantity - i.paidQuantity), 0)
        }))
      })
    }
    return ok(shaped)
  })

  handle(IPC.TABLES_CREATE, async (payload) => {
    requireSession()
    const data = payload as { areaId?: string; name?: string; capacity?: number }
    if (!data.areaId || !data.name?.trim()) return fail('Masa bilgileri eksik.')
    const name = data.name.trim()
    const area = await prisma.area.findUnique({ where: { id: data.areaId } })
    if (!area || !area.isActive) return fail('Seçilen alan bulunamadı veya pasif.')
    const dup = await prisma.table.findFirst({
      where: { areaId: data.areaId, name }
    })
    if (dup) return fail('Bu alanda aynı isimde masa var.')
    const max = await prisma.table.aggregate({
      where: { areaId: data.areaId },
      _max: { sortOrder: true }
    })
    try {
      const table = await prisma.table.create({
        data: {
          areaId: data.areaId,
          name,
          capacity: data.capacity && data.capacity > 0 ? data.capacity : 4,
          sortOrder: (max._max.sortOrder ?? 0) + 1,
          status: 'EMPTY',
          isActive: true
        }
      })
      return ok(table)
    } catch (err) {
      if (String(err).includes('Unique constraint') || (err as { code?: string })?.code === 'P2002') {
        return fail('Bu alanda aynı isimde masa var.')
      }
      throw err
    }
  })

  handle(IPC.TABLES_CREATE_BULK, async (payload) => {
    requireSession()
    const data = payload as {
      areaId?: string
      prefix?: string
      startNumber?: number
      endNumber?: number
      count?: number
      capacity?: number
    }
    if (!data.areaId || !data.prefix?.trim()) {
      return fail('Toplu masa bilgileri eksik.')
    }
    const prefix = data.prefix.trim()
    let start = data.startNumber
    let end = data.endNumber
    if (start == null || end == null) {
      if (!data.count || data.count < 1) return fail('Başlangıç ve bitiş numarası gerekli.')
      const max = await prisma.table.aggregate({
        where: { areaId: data.areaId },
        _max: { sortOrder: true }
      })
      start = (max._max.sortOrder ?? 0) + 1
      end = start + data.count - 1
    }
    if (start < 1 || end < start || end - start > 199) {
      return fail('Geçersiz numara aralığı.')
    }
    const area = await prisma.area.findUnique({ where: { id: data.areaId } })
    if (!area || !area.isActive) return fail('Seçilen alan bulunamadı veya pasif.')

    const names = Array.from({ length: end - start + 1 }, (_, i) => `${prefix} ${start! + i}`)
    const existing = await prisma.table.findMany({
      where: { areaId: data.areaId, name: { in: names } },
      select: { name: true }
    })
    if (existing.length > 0) {
      return fail(`Bu alanda zaten var: ${existing.map((e) => e.name).join(', ')}`)
    }

    const max = await prisma.table.aggregate({
      where: { areaId: data.areaId },
      _max: { sortOrder: true }
    })
    let sortOrder = (max._max.sortOrder ?? 0) + 1
    const rows = names.map((name) => ({
      areaId: data.areaId!,
      name,
      capacity: data.capacity && data.capacity > 0 ? data.capacity : 4,
      sortOrder: sortOrder++,
      status: 'EMPTY' as const,
      isActive: true
    }))

    try {
      await prisma.$transaction(async (tx) => {
        await tx.table.createMany({ data: rows })
      })
      return ok({ created: rows.length, names })
    } catch (err) {
      if (String(err).includes('Unique constraint') || (err as { code?: string })?.code === 'P2002') {
        return fail('Bu alanda aynı isimde masa var.')
      }
      throw err
    }
  })

  handle(IPC.TABLES_UPDATE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; name?: string; capacity?: number; areaId?: string }
    if (!data.id) return fail('Masa seçilmedi.')
    if (data.name !== undefined && !data.name.trim()) return fail('Masa adı gerekli.')
    const current = await prisma.table.findUnique({ where: { id: data.id } })
    if (!current) return fail('Masa bulunamadı.')
    const nextAreaId = data.areaId ?? current.areaId
    const nextName = data.name !== undefined ? data.name.trim() : current.name
    const dup = await prisma.table.findFirst({
      where: { areaId: nextAreaId, name: nextName, NOT: { id: data.id } }
    })
    if (dup) return fail('Bu alanda aynı isimde masa var.')
    try {
      const table = await prisma.table.update({
        where: { id: data.id },
        data: {
          name: nextName,
          capacity: data.capacity ?? current.capacity,
          areaId: nextAreaId
        }
      })
      return ok(table)
    } catch (err) {
      if (String(err).includes('Unique constraint') || (err as { code?: string })?.code === 'P2002') {
        return fail('Bu alanda aynı isimde masa var.')
      }
      throw err
    }
  })

  handle(IPC.TABLES_REORDER, async (payload) => {
    requireSession()
    const items = (payload as { items?: Array<{ id: string; sortOrder: number }> }).items ?? []
    await prisma.$transaction(
      items.map((item) =>
        prisma.table.update({ where: { id: item.id }, data: { sortOrder: item.sortOrder } })
      )
    )
    return ok({ success: true })
  })

  handle(IPC.TABLES_SET_ACTIVE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; isActive?: boolean }
    if (!data.id || typeof data.isActive !== 'boolean') return fail('Geçersiz istek.')
    const open = await prisma.order.findFirst({
      where: { tableId: data.id, status: 'OPEN' }
    })
    if (open && !data.isActive) {
      return fail('Açık adisyonu olan masa pasifleştirilemez.')
    }
    const table = await prisma.table.update({
      where: { id: data.id },
      data: {
        isActive: data.isActive,
        status: data.isActive ? undefined : 'INACTIVE'
      }
    })
    return ok(table)
  })

  handle(IPC.TABLES_DELETE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; reason?: string }
    if (!data.id) return fail('Masa seçilmedi.')
    const table = await prisma.table.findUnique({ where: { id: data.id } })
    if (!table) return fail('Masa bulunamadı.')

    const open = await prisma.order.findFirst({
      where: { tableId: data.id, status: 'OPEN' }
    })
    if (open) return fail('Açık adisyonu olan masa silinemez.')

    const [orderCount, saleCount] = await Promise.all([
      prisma.order.count({ where: { tableId: data.id } }),
      prisma.sale.count({ where: { tableId: data.id } })
    ])

    if (orderCount > 0 || saleCount > 0) {
      const deactivated = await prisma.table.update({
        where: { id: data.id },
        data: { isActive: false, status: 'INACTIVE' }
      })
      return ok({ mode: 'deactivated' as const, table: deactivated, reason: data.reason ?? null })
    }

    await prisma.table.delete({ where: { id: data.id } })
    return ok({ mode: 'deleted' as const, id: data.id, reason: data.reason ?? null })
  })

  handle(IPC.TABLES_SET_STATUS, async (payload) => {
    requireSession()
    const data = payload as { id?: string; status?: string }
    if (!data.id || !data.status) return fail('Geçersiz istek.')
    const table = await prisma.table.update({
      where: { id: data.id },
      data: { status: data.status as 'EMPTY' | 'OCCUPIED' | 'BILL_REQUESTED' | 'RESERVED' | 'INACTIVE' }
    })
    return ok(table)
  })

  handle(IPC.CATEGORIES_LIST, async () => {
    requireSession()
    const categories = await prisma.category.findMany({
      orderBy: { sortOrder: 'asc' },
      include: { _count: { select: { products: true } } }
    })
    return ok(categories)
  })

  handle(IPC.CATEGORIES_CREATE, async (payload) => {
    requireSession()
    const data = payload as { name?: string; description?: string; color?: string; icon?: string }
    if (!data.name?.trim()) return fail('Kategori adı gerekli.')
    const max = await prisma.category.aggregate({ _max: { sortOrder: true } })
    const category = await prisma.category.create({
      data: {
        name: data.name.trim(),
        description: data.description,
        color: data.color ?? '#1F4E79',
        icon: data.icon,
        sortOrder: (max._max.sortOrder ?? 0) + 1
      }
    })
    return ok(category)
  })

  handle(IPC.CATEGORIES_UPDATE, async (payload) => {
    requireSession()
    const data = payload as {
      id?: string
      name?: string
      description?: string
      color?: string
      icon?: string
    }
    if (!data.id) return fail('Kategori seçilmedi.')
    const category = await prisma.category.update({
      where: { id: data.id },
      data: {
        name: data.name,
        description: data.description,
        color: data.color,
        icon: data.icon
      }
    })
    return ok(category)
  })

  handle(IPC.CATEGORIES_REORDER, async (payload) => {
    requireSession()
    const ids = (payload as { ids?: string[] }).ids ?? []
    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.category.update({ where: { id }, data: { sortOrder: index + 1 } })
      )
    )
    return ok({ success: true })
  })

  handle(IPC.CATEGORIES_SET_ACTIVE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; isActive?: boolean }
    if (!data.id || typeof data.isActive !== 'boolean') return fail('Geçersiz istek.')
    const category = await prisma.category.update({
      where: { id: data.id },
      data: { isActive: data.isActive }
    })
    return ok(category)
  })

  handle(IPC.PRODUCTS_LIST, async (payload) => {
    requireSession()
    const data =
      (payload as {
        search?: string
        categoryId?: string
        page?: number
        pageSize?: number
        isActive?: boolean | 'all'
        sort?: 'name' | 'price' | 'newest' | 'category'
      }) ?? {}
    const page = Math.max(1, data.page ?? 1)
    const pageSize = [10, 20, 50, 100].includes(data.pageSize ?? 0) ? (data.pageSize as number) : 20
    const search = data.search?.trim()
    const where = {
      AND: [
        data.categoryId ? { categoryId: data.categoryId } : {},
        data.isActive === true || data.isActive === false ? { isActive: data.isActive } : {},
        search
          ? {
              OR: [
                { name: { contains: search } },
                { shortName: { contains: search } },
                { productCode: { contains: search } },
                { barcode: { contains: search } }
              ]
            }
          : {}
      ]
    }
    const orderBy =
      data.sort === 'price'
        ? [{ salePrice: 'asc' as const }, { name: 'asc' as const }]
        : data.sort === 'newest'
          ? [{ createdAt: 'desc' as const }]
          : data.sort === 'category'
            ? [{ category: { name: 'asc' as const } }, { name: 'asc' as const }]
            : [{ name: 'asc' as const }]

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: { category: true, images: true },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.product.count({ where })
    ])
        return ok({ items: items.map((p) => enrichProductImages(p)), total, page, pageSize })
  })

  handle(IPC.PRODUCTS_GET, async (payload) => {
    requireSession()
    const id = (payload as { id?: string }).id
    if (!id) return fail('Ürün seçilmedi.')
    const product = await prisma.product.findUnique({
      where: { id },
      include: { category: true, images: true, priceHistory: { orderBy: { createdAt: 'desc' }, take: 20 } }
    })
    if (!product) return fail('Ürün bulunamadı.')
        return ok(enrichProductImages(product))
  })

  handle(IPC.PRODUCTS_CREATE, async (payload) => {
    requireSession()
    const data = payload as {
      categoryId?: string
      name?: string
      shortName?: string
      salePrice?: number
      costPrice?: number
      description?: string
      productCode?: string
      barcode?: string
      isFavorite?: boolean
      imageFileName?: string
    }
    if (!data.categoryId || !data.name?.trim() || data.salePrice == null) {
      return fail('Ürün bilgileri eksik.')
    }
    if (data.salePrice < 0) return fail('Fiyat negatif olamaz.')
    const max = await prisma.product.aggregate({ _max: { sortOrder: true } })
    const product = await prisma.product.create({
      data: {
        categoryId: data.categoryId,
        name: data.name.trim(),
        shortName: data.shortName,
        salePrice: data.salePrice,
        costPrice: data.costPrice,
        vatRate: 0,
        description: data.description,
        productCode: data.productCode,
        barcode: data.barcode,
        isFavorite: data.isFavorite ?? false,
        sortOrder: (max._max.sortOrder ?? 0) + 1
      },
      include: { category: true, images: true }
    })
    if (data.imageFileName) {
      const attached = await attachProductImage(prisma, product.id, data.imageFileName)
      if (!attached.ok) {
        return fail(attached.error)
      }
      const refreshed = await prisma.product.findUnique({
        where: { id: product.id },
        include: { category: true, images: true }
      })
      return ok(enrichProductImages(refreshed!))
    }
        return ok(enrichProductImages(product))
  })

  handle(IPC.PRODUCTS_UPDATE, async (payload) => {
    requireSession()
    const data = payload as {
      id?: string
      categoryId?: string
      name?: string
      shortName?: string
      salePrice?: number
      costPrice?: number
      description?: string
      productCode?: string
      barcode?: string
      isFavorite?: boolean
      isAvailable?: boolean
      imageFileName?: string | null
      removeImage?: boolean
    }
    if (!data.id) return fail('Ürün seçilmedi.')
    const existing = await prisma.product.findUnique({ where: { id: data.id } })
    if (!existing) return fail('Ürün bulunamadı.')

    if (data.salePrice != null && data.salePrice !== existing.salePrice) {
      const user = requireSession()
      await prisma.priceHistory.create({
        data: {
          productId: data.id,
          oldPrice: existing.salePrice,
          newPrice: data.salePrice,
          reason: 'Manuel güncelleme',
          changedById: user.id
        }
      })
    }

    const product = await prisma.product.update({
      where: { id: data.id },
      data: {
        categoryId: data.categoryId,
        name: data.name,
        shortName: data.shortName,
        salePrice: data.salePrice,
        costPrice: data.costPrice,
        description: data.description,
        productCode: data.productCode,
        barcode: data.barcode,
        isFavorite: data.isFavorite,
        isAvailable: data.isAvailable
      },
      include: { category: true, images: true }
    })

    if (data.removeImage) {
      await removeProductImage(prisma, data.id)
    } else if (data.imageFileName) {
      const attached = await attachProductImage(prisma, data.id, data.imageFileName)
      if (!attached.ok) return fail(attached.error)
    }

    const refreshed = await prisma.product.findUnique({
      where: { id: data.id },
      include: { category: true, images: true }
    })
    return ok(enrichProductImages(refreshed ?? product))
  })

  handle(IPC.PRODUCTS_SET_ACTIVE, async (payload) => {
    requireSession()
    const data = payload as { id?: string; isActive?: boolean }
    if (!data.id || typeof data.isActive !== 'boolean') return fail('Geçersiz istek.')
    const product = await prisma.product.update({
      where: { id: data.id },
      data: { isActive: data.isActive }
    })
    return ok(product)
  })

  handle(IPC.PRODUCTS_BULK_PRICE, async (payload) => {
        return bulkUpdatePrices(prisma, payload)
  })

  handle(IPC.PRODUCTS_PICK_IMAGE, async (payload) => {
        const id = (payload as { productId?: string } | undefined)?.productId
    return pickAndSaveProductImage(prisma, id)
  })

  handle(IPC.PRODUCTS_REMOVE_IMAGE, async (payload) => {
        const id = (payload as { productId?: string }).productId
    if (!id) return fail('Ürün seçilmedi.')
    return removeProductImage(prisma, id)
  })

  handle(IPC.PRODUCTS_DISCARD_PENDING_IMAGE, async (payload) => {
        const fileName = (payload as { fileName?: string }).fileName
    if (!fileName) return fail('Görsel seçilmedi.')
    return discardPendingImage(fileName)
  })
}

function registerOrderSaleHandlers(prisma: PrismaClient): void {
  handle(IPC.ORDERS_GET_OPEN_BY_TABLE, async (payload) => {
    requireSession()
    const tableId = (payload as { tableId?: string }).tableId
    if (!tableId) return fail('Masa seçilmedi.')
    const openInclude = {
      items: {
        include: { ...orderItemProductInclude, cancellations: true },
        orderBy: { addedAt: 'asc' as const }
      },
      openedBy: true,
      table: { include: { area: true } },
      childOrders: {
        where: { status: 'OPEN' as const },
        include: {
          items: {
            include: orderItemProductInclude,
            orderBy: { addedAt: 'asc' as const }
          },
          openedBy: true
        }
      }
    }
    // Ana adisyon: parent'ı olmayan veya kendisi parent olan açık kayıt
    const order = await prisma.order.findFirst({
      where: { tableId, status: 'OPEN', parentOrderId: null },
      include: openInclude
    })
    if (order) return ok(enrichOrderImages(order))
    // Bölünmüş alt hesap tek başına kaldıysa
    const childOnly = await prisma.order.findFirst({
      where: { tableId, status: 'OPEN' },
      include: openInclude
    })
    return ok(enrichOrderImages(childOnly))
  })

  handle(IPC.ORDERS_GET, async (payload) => {
    requireSession()
    const id = (payload as { id?: string }).id
    if (!id) return fail('Adisyon seçilmedi.')
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: orderItemProductInclude,
          orderBy: { addedAt: 'asc' as const }
        },
        openedBy: true,
        table: { include: { area: true } },
        childOrders: {
          where: { status: 'OPEN' },
          include: {
            items: {
              include: orderItemProductInclude,
              orderBy: { addedAt: 'asc' as const }
            }
          }
        },
        parentOrder: true
      }
    })
    if (!order) return fail('Adisyon bulunamadı.')
    return ok(enrichOrderImages(order))
  })

  handle(IPC.ORDERS_OPEN, async (payload) => {
        return openOrder(prisma, payload)
  })
  handle(IPC.ORDERS_ADD_ITEM, async (payload) => {
        return addOrderItem(prisma, payload)
  })
  handle(IPC.ORDERS_UPDATE_ITEM, async (payload) => {
        return updateOrderItem(prisma, payload)
  })
  handle(IPC.ORDERS_CANCEL_ITEM, async (payload) => {
        return cancelOrderItem(prisma, payload)
  })
  handle(IPC.ORDERS_APPLY_DISCOUNT, async (payload) => {
        return applyOrderDiscount(prisma, payload)
  })
  handle(IPC.ORDERS_SET_NOTE, async (payload) => {
        return setOrderNote(prisma, payload)
  })
  handle(IPC.ORDERS_TRANSFER, async (payload) => {
        return transferOrder(prisma, payload)
  })
  handle(IPC.ORDERS_MERGE, async (payload) => {
        return mergeOrders(prisma, payload)
  })
  handle(IPC.ORDERS_SPLIT, async (payload) => {
        return splitOrder(prisma, payload)
  })
  handle(IPC.ORDERS_CANCEL_SPLIT, async (payload) => {
        return cancelSplit(prisma, payload)
  })
  handle(IPC.ORDERS_CANCEL, async (payload) => {
        return cancelOrder(prisma, payload)
  })

  handle(IPC.SALES_QUICK, async (payload) => {
        return quickSale(prisma, payload)
  })
  handle(IPC.SALES_PAY_ORDER, async (payload) => {
        return payOrder(prisma, payload)
  })
  handle(IPC.SALES_PAY_SELECTED, async (payload) => {
        return paySelectedItems(prisma, payload)
  })
  handle(IPC.SALES_CANCEL, async (payload) => {
        return cancelSale(prisma, payload)
  })
  handle(IPC.SALES_REFUND, async (payload) => {
        return refundSale(prisma, payload)
  })
  handle(IPC.REFUNDS_LIST, async (payload) => {
    return listRefunds(prisma, payload)
  })

  handle(IPC.SALES_GET, async (payload) => {
    requireSession()
    const id = (payload as { id?: string }).id
    if (!id) return fail('Satış seçilmedi.')
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        items: true,
        payments: true,
        customer: true,
        createdBy: true,
        refunds: { include: { items: true }, orderBy: { createdAt: 'asc' } },
        order: true,
        table: true
      }
    })
    if (!sale) return fail('Satış bulunamadı.')

    const lastClosure = await prisma.dayEndClosure.findFirst({
      where: { isFinalized: true },
      orderBy: { periodEnd: 'desc' },
      select: { periodEnd: true, id: true }
    })
    const salePeriodClosed =
      !!lastClosure && sale.soldAt.getTime() < lastClosure.periodEnd.getTime()

    const refundedTotal = sale.refunds.reduce((s, r) => s + r.amount, 0)
    const remainingRefundable = Math.max(0, sale.total - refundedTotal)
    const canRefund =
      sale.status !== 'CANCELLED' &&
      sale.status !== 'REFUNDED' &&
      remainingRefundable > 0

    return ok({
      ...sale,
      remainingRefundable,
      canRefund,
      salePeriodClosed,
      items: sale.items.map((item) => ({
        ...item,
        refundableQty: Math.max(0, item.quantity - (item.returnedQuantity ?? 0)),
        imageUrl: item.imageFileName ? toLocalImgUrl(item.imageFileName) : null
      })),
      refunds: sale.refunds.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString()
      }))
    })
  })

  handle(IPC.SALES_LIST, async (payload) => {
    requireSession()
    const data = (payload as { page?: number; pageSize?: number }) ?? {}
    const page = data.page ?? 1
    const pageSize = Math.min(data.pageSize ?? 50, 100)
    const [items, total] = await Promise.all([
      prisma.sale.findMany({
        orderBy: { soldAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { createdBy: true, payments: true, table: true }
      }),
      prisma.sale.count()
    ])
    return ok({ items, total, page, pageSize })
  })
}

function registerFinanceHandlers(prisma: PrismaClient): void {
  handle(IPC.CUSTOMERS_LIST, async () => {
    requireSession()
    const customers = await prisma.customer.findMany({ orderBy: { name: 'asc' } })
    return ok(customers)
  })

  handle(IPC.CUSTOMERS_CREATE, async (payload) => {
    requireSession()
    const data = payload as {
      name?: string
      phone?: string
      address?: string
      note?: string
      creditLimit?: number
      openingBalance?: number
    }
    if (!data.name?.trim()) return fail('Müşteri adı gerekli.')
    const opening = data.openingBalance ?? 0
    const user = requireSession()
    const customer = await prisma.$transaction(async (tx) => {
      const c = await tx.customer.create({
        data: {
          name: data.name!.trim(),
          phone: data.phone,
          address: data.address,
          note: data.note,
          creditLimit: data.creditLimit,
          openingBalance: opening,
          balance: opening
        }
      })
      if (opening !== 0) {
        await tx.customerLedgerEntry.create({
          data: {
            customerId: c.id,
            type: 'OPENING_BALANCE',
            debit: opening > 0 ? opening : 0,
            credit: opening < 0 ? Math.abs(opening) : 0,
            balanceAfter: opening,
            description: 'Açılış bakiyesi',
            createdById: user.id
          }
        })
      }
      return c
    })
    return ok(customer)
  })

  handle(IPC.CUSTOMERS_UPDATE, async (payload) => {
    requireSession()
    const data = payload as {
      id?: string
      name?: string
      phone?: string
      address?: string
      note?: string
      creditLimit?: number
      isActive?: boolean
    }
    if (!data.id) return fail('Müşteri seçilmedi.')
    const customer = await prisma.customer.update({
      where: { id: data.id },
      data: {
        name: data.name,
        phone: data.phone,
        address: data.address,
        note: data.note,
        creditLimit: data.creditLimit,
        isActive: data.isActive
      }
    })
    return ok(customer)
  })

  handle(IPC.CUSTOMERS_GET, async (payload) => {
    requireSession()
    const id = (payload as { id?: string }).id
    if (!id) return fail('Müşteri seçilmedi.')
    const customer = await prisma.customer.findUnique({ where: { id } })
    if (!customer) return fail('Müşteri bulunamadı.')
    return ok(customer)
  })

  handle(IPC.CUSTOMERS_LEDGER, async (payload) => {
    requireSession()
    const data = payload as { customerId?: string; page?: number; pageSize?: number }
    if (!data.customerId) return fail('Müşteri seçilmedi.')
    const page = data.page ?? 1
    const pageSize = data.pageSize ?? 50
    const [items, total] = await Promise.all([
      prisma.customerLedgerEntry.findMany({
        where: { customerId: data.customerId },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          createdBy: true,
          sale: {
            include: {
              items: true,
              payments: true,
              order: true,
              table: true,
              refunds: true
            }
          }
        }
      }),
      prisma.customerLedgerEntry.count({ where: { customerId: data.customerId } })
    ])
    return ok({
      items: items.map((entry) => ({
        ...entry,
        sale: entry.sale
          ? {
              ...entry.sale,
              items: entry.sale.items.map((item) => ({
                ...item,
                imageUrl: item.imageFileName ? toLocalImgUrl(item.imageFileName) : null
              }))
            }
          : null
      })),
      total,
      page,
      pageSize
    })
  })

  handle(IPC.CUSTOMERS_ADJUST, async (payload) => {
    requireSession()
    const user = requireSession()
    const data = payload as {
      customerId?: string
      amount?: number
      type?: 'DEBIT' | 'CREDIT'
      description?: string
    }
    if (!data.customerId || !data.amount || data.amount <= 0) {
      return fail('Ayarlama bilgileri eksik.')
    }
    const type = data.type ?? 'DEBIT'
    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } })
    if (!customer) return fail('Müşteri bulunamadı.')
    const delta = type === 'DEBIT' ? data.amount : -data.amount
    const newBalance = customer.balance + delta
    const entry = await prisma.$transaction(async (tx) => {
      await tx.customer.update({
        where: { id: customer.id },
        data: { balance: newBalance }
      })
      return tx.customerLedgerEntry.create({
        data: {
          customerId: customer.id,
          type: type === 'DEBIT' ? 'ADJUSTMENT_DEBIT' : 'ADJUSTMENT_CREDIT',
          debit: type === 'DEBIT' ? data.amount! : 0,
          credit: type === 'CREDIT' ? data.amount! : 0,
          balanceAfter: newBalance,
          description: data.description?.trim() || 'Manuel düzeltme',
          createdById: user.id
        }
      })
    })
    return ok(entry)
  })

  handle(IPC.CUSTOMERS_REVERSE_ENTRY, async (payload) => {
    requireSession()
    const user = requireSession()
    const data = payload as { entryId?: string; reason?: string }
    if (!data.entryId || !data.reason?.trim()) return fail('Ters kayıt için sebep gerekli.')
    const entry = await prisma.customerLedgerEntry.findUnique({ where: { id: data.entryId } })
    if (!entry || entry.reversedAt) return fail('Hareket bulunamadı veya zaten iptal.')
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: entry.customerId } })
    const delta = entry.credit - entry.debit
    const newBalance = customer.balance + delta
    await prisma.$transaction(async (tx) => {
      await tx.customer.update({ where: { id: customer.id }, data: { balance: newBalance } })
      await tx.customerLedgerEntry.update({
        where: { id: entry.id },
        data: { reversedAt: new Date() }
      })
      await tx.customerLedgerEntry.create({
        data: {
          customerId: customer.id,
          type: 'REVERSAL',
          debit: entry.credit,
          credit: entry.debit,
          balanceAfter: newBalance,
          description: `İptal: ${data.reason!.trim()}`,
          saleId: entry.saleId,
          reversesId: entry.id,
          createdById: user.id
        }
      })
    })
    return ok({ success: true })
  })

  handle(IPC.CUSTOMERS_COLLECT, async (payload) => {
        return collectCustomerPayment(prisma, payload)
  })

  handle(IPC.CASH_GET_OPEN, async () => {
    requireSession()
    // Vardiya sistemi kaldırıldı — açık oturum dönülmez
    return ok(null)
  })

  handle(IPC.CASH_OPEN, async (payload) => {
        return openCashSession(prisma, payload)
  })

  handle(IPC.CASH_CLOSE, async (payload) => {
        return closeCashSession(prisma, payload)
  })

  handle(IPC.CASH_ADD_MOVEMENT, async (payload) => {
        return addCashMovement(prisma, payload)
  })

  handle(IPC.CASH_MOVEMENTS, async (payload) => {
    requireSession()
    const data =
      (payload as {
        page?: number
        pageSize?: number
        type?: string
        start?: string
        end?: string
        /** Varsayılan true: yalnızca arşivlenmemiş (aktif dönem) hareketler */
        activePeriodOnly?: boolean
        dayEndClosureId?: string
        /** CASH | CARD — category alanında saklanır */
        paymentMethod?: string
        q?: string
      }) ?? {}
    const page = data.page ?? 1
    const pageSize = data.pageSize ?? 50
    const activePeriodOnly = data.activePeriodOnly !== false && !data.dayEndClosureId
    const where: {
      type?:
        | 'SALE_RECEIPT'
        | 'CUSTOMER_RECEIPT'
        | 'CASH_IN'
        | 'CASH_OUT'
        | 'EXPENSE'
        | 'REFUND'
        | 'CANCEL_REVERSAL'
        | 'OPENING'
        | 'CLOSING_ADJUSTMENT'
      dayEndClosureId?: string | null
      category?: string
      createdAt?: { gte?: Date; lte?: Date }
      OR?: Array<{ description?: { contains: string }; id?: { contains: string } }>
    } = {}
    const allowed = new Set([
      'SALE_RECEIPT',
      'CUSTOMER_RECEIPT',
      'CASH_IN',
      'CASH_OUT',
      'EXPENSE',
      'REFUND',
      'CANCEL_REVERSAL',
      'OPENING',
      'CLOSING_ADJUSTMENT'
    ])
    if (activePeriodOnly) {
      where.dayEndClosureId = null
    } else if (data.dayEndClosureId) {
      where.dayEndClosureId = data.dayEndClosureId
    }
    if (data.type && data.type !== 'all' && allowed.has(data.type)) {
      where.type = data.type as typeof where.type
    }
    if (data.paymentMethod && data.paymentMethod !== 'all') {
      where.category = data.paymentMethod
    }
    if (data.start || data.end) {
      where.createdAt = {}
      if (data.start) where.createdAt.gte = new Date(data.start)
      if (data.end) where.createdAt.lte = new Date(data.end)
    }
    if (data.q?.trim()) {
      const q = data.q.trim()
      where.OR = [{ description: { contains: q } }, { id: { contains: q } }]
    }
    const [items, total, periodStartRow, lastClosure] = await Promise.all([
      prisma.cashMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { createdBy: true }
      }),
      prisma.cashMovement.count({ where }),
      prisma.cashMovement.findFirst({
        where: { dayEndClosureId: null },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true }
      }),
      prisma.dayEndClosure.findFirst({
        where: { isFinalized: true },
        orderBy: { periodEnd: 'desc' },
        select: { periodEnd: true }
      })
    ])

    // KPI: yalnızca aktif dönem — kart/cari kategori bakiyeye dahil edilmez
    const activeAll = await prisma.cashMovement.findMany({
      where: { dayEndClosureId: null },
      select: { type: true, amount: true, category: true }
    })
    let cashIn = 0
    let cashOut = 0
    let expense = 0
    for (const m of activeAll) {
      const amt = Math.abs(Number(m.amount))
      const cat = (m.category || '').toUpperCase()
      if (m.type === 'EXPENSE') {
        expense += amt
        continue
      }
      if (cat === 'CARD' || cat === 'CREDIT') continue
      if (
        m.type === 'CASH_OUT' ||
        m.type === 'REFUND' ||
        m.type === 'CANCEL_REVERSAL' ||
        m.amount < 0
      ) {
        cashOut += amt
      } else {
        cashIn += amt
      }
    }

    const periodStart =
      lastClosure?.periodEnd?.toISOString() ??
      periodStartRow?.createdAt?.toISOString() ??
      null

    return ok({
      items,
      total,
      page,
      pageSize,
      periodStart,
      kpis: {
        cashIn,
        cashOut,
        expense,
        netCash: cashIn - cashOut - expense
      }
    })
  })
}

function registerReportHandlers(prisma: PrismaClient): void {
  handle(IPC.DASHBOARD_TODAY, async () => {
    requireSession()
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const end = new Date()
    end.setHours(23, 59, 59, 999)

    const sales = await prisma.sale.findMany({
      where: {
        soldAt: { gte: start, lte: end },
        status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED'] }
      },
      include: { payments: true, items: true }
    })

    const cancelled = await prisma.sale.findMany({
      where: { soldAt: { gte: start, lte: end }, status: 'CANCELLED' }
    })

    const refunds = await prisma.refund.findMany({
      where: { createdAt: { gte: start, lte: end } }
    })

    const openOrders = await prisma.order.findMany({
      where: { status: 'OPEN' }
    })

    let cash = 0
    let card = 0
    let credit = 0
    let gross = 0
    let discount = 0

    for (const sale of sales) {
      gross += sale.subtotal
      discount += sale.discountAmount
      for (const p of sale.payments) {
        if (p.status !== 'COMPLETED') continue
        if (p.method === 'CASH') cash += p.amount
        else if (p.method === 'CARD') card += p.amount
        else if (p.method === 'CREDIT') credit += p.amount
      }
    }

    const refundTotal = refunds.reduce((s, r) => s + r.amount, 0)
    const cancelTotal = cancelled.reduce((s, s2) => s + s2.total, 0)
    const net = Math.max(0, sales.reduce((s, x) => s + x.total, 0) - refundTotal)
    const openTotal = openOrders.reduce((s, o) => s + o.total - o.paidAmount, 0)
    const saleCount = sales.length
    const avg = saleCount > 0 ? Math.round(net / saleCount) : 0

    // Top products
    const productMap = new Map<string, { name: string; qty: number; total: number }>()
    for (const sale of sales) {
      for (const item of sale.items) {
        const key = item.productName
        const prev = productMap.get(key) ?? { name: key, qty: 0, total: 0 }
        prev.qty += item.quantity
        prev.total += item.lineTotal
        productMap.set(key, prev)
      }
    }
    const topProducts = Array.from(productMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5)

    const recentSales = await prisma.sale.findMany({
      where: { soldAt: { gte: start, lte: end } },
      orderBy: { soldAt: 'desc' },
      take: 10,
      include: { createdBy: true, payments: true }
    })

    // Hourly
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, total: 0 }))
    for (const sale of sales) {
      const h = sale.soldAt.getHours()
      hourly[h].total += sale.total
    }

    // Category sales — approximate via product join
    const categoryMap = new Map<string, number>()
    for (const sale of sales) {
      for (const item of sale.items) {
        if (!item.productId) {
          categoryMap.set('Diğer', (categoryMap.get('Diğer') ?? 0) + item.lineTotal)
          continue
        }
        const product = await prisma.product.findUnique({
          where: { id: item.productId },
          include: { category: true }
        })
        const catName = product?.category.name ?? 'Diğer'
        categoryMap.set(catName, (categoryMap.get(catName) ?? 0) + item.lineTotal)
      }
    }
    const categorySales = Array.from(categoryMap.entries()).map(([name, total]) => ({ name, total }))

    return ok({
      gross,
      discount,
      net,
      cash,
      card,
      credit,
      collection: cash + card,
      openTableCount: openOrders.length,
      openOrderTotal: openTotal,
      saleCount,
      averageTicket: avg,
      cancelTotal,
      refundTotal,
      topProducts,
      recentSales,
      hourly,
      categorySales
    })
  })

  handle(IPC.DAYEND_PREVIEW, async (payload) => {
    return previewDayEnd(prisma, payload)
  })
  handle(IPC.DAYEND_FINALIZE, async (payload) => {
    return finalizeDayEnd(prisma, payload)
  })
  handle(IPC.DAYEND_LIST, async () => listDayEndClosures(prisma))
  handle(IPC.DAYEND_GET, async (payload) => getDayEndClosure(prisma, payload))

  handle(IPC.REPORTS_SUMMARY, async (payload) => {
    requireSession()
    return previewDayEnd(prisma, payload)
  })

  handle(IPC.REPORTS_EXPORT_CSV, async (payload) => {
    requireSession()
    const preview = await previewDayEnd(prisma, payload)
    if (!preview.ok) return preview
    const summary = preview.data as {
      periodStart: string
      periodEnd: string
      net: number
      cash: number
      card: number
      credit: number
      customerReceipts: number
      expenseTotal: number
      refundTotal: number
      expectedCash: number
      saleCount: number
      paymentOpCount: number
    }
    const csv = [
      'Alan,Deger',
      `Donem Baslangic,${summary.periodStart}`,
      `Donem Bitis,${summary.periodEnd}`,
      `Net Satis,${summary.net}`,
      `Nakit,${summary.cash}`,
      `Kart,${summary.card}`,
      `Cari Satis,${summary.credit}`,
      `Cari Tahsilat,${summary.customerReceipts}`,
      `Iade,${summary.refundTotal}`,
      `Masraf,${summary.expenseTotal}`,
      `Beklenen Nakit,${summary.expectedCash}`,
      `Hesap Sayisi,${summary.saleCount}`,
      `Odeme Islemi,${summary.paymentOpCount}`
    ].join('\n')
    const { dialog } = await import('electron')
    const result = await dialog.showSaveDialog({
      title: 'CSV dışa aktar',
      defaultPath: `rapor-${Date.now()}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    })
    if (result.canceled || !result.filePath) return fail('Kayıt iptal edildi.')
    const fs = await import('fs')
    fs.writeFileSync(result.filePath, csv, 'utf8')
    return ok({ path: result.filePath })
  })

  handle(IPC.REPORTS_EXPORT_PDF, async (payload) => {
        const res = await exportReportPdf(prisma, payload)
    if (!res.ok && res.code === 'CANCELLED') {
      return fail('Kayıt iptal edildi.', 'CANCELLED')
    }
    return res
  })
}

function registerSystemHandlers(prisma: PrismaClient): void {
  handle(IPC.SETTINGS_GET, async () => {
    requireSession()
    const business = await prisma.business.findFirst()
    const settings = await prisma.appSetting.findMany()
    const map = Object.fromEntries(settings.map((s) => [s.key, s.value]))
    return ok({ business, settings: map, dbPath: getDatabasePath() })
  })

  handle(IPC.SETTINGS_UPDATE, async (payload) => {
    const user = requireSession()
    const data = payload as {
      business?: Record<string, unknown>
      settings?: Record<string, string>
    }
    if (data.business) {
      const business = await prisma.business.findFirst()
      if (business) {
        await prisma.business.update({
          where: { id: business.id },
          data: {
            name: data.business.name as string | undefined,
            ownerName: data.business.ownerName as string | undefined,
            phone: data.business.phone as string | undefined,
            address: data.business.address as string | undefined,
            defaultVatRate: 0,
            receiptHeader: data.business.receiptHeader as string | undefined,
            receiptFooter: data.business.receiptFooter as string | undefined,
            paperWidth: data.business.paperWidth as number | undefined,
            logoPath: data.business.logoPath as string | null | undefined
          }
        })
      }
    }
    if (data.settings) {
      for (const [key, value] of Object.entries(data.settings)) {
        await prisma.appSetting.upsert({
          where: { key },
          create: { key, value },
          update: { value }
        })
      }
      rescheduleBackupScheduler(prisma)
    }
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'SETTINGS',
        entityType: 'AppSetting',
        summary: 'Ayarlar güncellendi'
      }
    })
    return ok({ success: true })
  })

  handle(IPC.SETTINGS_FACTORY_RESET, async (payload) => {
    const user = requireSession()
    const data = payload as { password?: string; businessNameConfirm?: string }
    const business = await prisma.business.findFirst()
    if (!business) return fail('İşletme bulunamadı.')
    if (data.businessNameConfirm !== business.name) {
      return fail('İşletme adı doğrulaması hatalı.')
    }
    const dbUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } })
    const valid = await verifyPassword(data.password ?? '', dbUser.passwordHash)
    if (!valid) return fail('Şifre hatalı.')

    // Safety backup
    await createBackup(prisma, { isAutomatic: true })

    await prisma.$disconnect()
    const fs = await import('fs')
    const db = getDatabasePath()
    for (const suffix of ['', '-wal', '-shm']) {
      const p = `${db}${suffix}`
      if (fs.existsSync(p)) fs.unlinkSync(p)
    }
    const images = getImagesDir()
    if (fs.existsSync(images)) fs.rmSync(images, { recursive: true, force: true })

    const { app } = await import('electron')
    setTimeout(() => {
      app.relaunch()
      app.exit(0)
    }, 500)
    return ok({ success: true })
  })

  handle(IPC.BACKUP_CREATE, async (payload) => {
    return createBackup(prisma, payload)
  })
  handle(IPC.BACKUP_LIST, async () => {
        return listBackups(prisma)
  })
  // Geri yükleme arayüz/IPC'den kaldırıldı — restoreBackup yalnızca teknik kurtarma için kodda kalır
  handle(IPC.BACKUP_RESTORE, async () => {
    return fail('Geri yükleme arayüzden kaldırıldı. Sistem kurtarma için destek ile iletişime geçin.')
  })
  handle(IPC.BACKUP_CHOOSE_DIR, async () => {
        return chooseBackupDir()
  })

  handle(IPC.PRINT_LIST_PRINTERS, async () => {
        return listPrinters()
  })

  handle(IPC.PRINT_RECEIPT, async (payload) => {
    const data = payload as {
      saleId?: string
      silent?: boolean
      printerName?: string
      isCopy?: boolean
      copies?: number
    }
    if (!data.saleId) return fail('Satış seçilmedi.')
    return printSaleReceipt(prisma, data.saleId, data)
  })

  handle(IPC.PRINT_REFUND, async (payload) => {
    const data = payload as { refundId?: string; silent?: boolean; printerName?: string }
    if (!data.refundId) return fail('İade seçilmedi.')
    return printRefundReceipt(prisma, data.refundId, data)
  })

  handle(IPC.PRINT_STATUS, async () => {
    return getPrintStatus(prisma)
  })

  handle(IPC.PRINT_TEST, async () => {
    return printTestReceipt(prisma)
  })

  handle(IPC.PRINT_LAST, async () => {
    requireSession()
    const last = await prisma.sale.findFirst({ orderBy: { soldAt: 'desc' } })
    if (!last) return fail('Yazdırılacak fiş bulunamadı.')
    return printSaleReceipt(prisma, last.id)
  })

  handle(IPC.PRINT_PREVIEW, async (payload) => {
    requireSession()
    const saleId = (payload as { saleId?: string }).saleId
    if (!saleId) return fail('Satış seçilmedi.')
    const business = await prisma.business.findFirst()
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: { items: true, payments: true, customer: true, createdBy: true }
    })
    if (!business || !sale) return fail('Önizleme oluşturulamadı.')
    return ok({ html: buildReceiptHtml(business, sale) })
  })

  handle(IPC.AUDIT_LIST, async (payload) => {
    requireSession()
    const data = (payload as { page?: number; pageSize?: number }) ?? {}
    const page = data.page ?? 1
    const pageSize = data.pageSize ?? 50
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { user: true }
      }),
      prisma.auditLog.count()
    ])
    return ok({ items, total, page, pageSize })
  })
}
