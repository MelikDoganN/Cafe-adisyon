import { dialog, nativeImage } from 'electron'
import fs from 'fs'
import path from 'path'
import { randomUUID } from 'crypto'
import type { PrismaClient } from '@prisma/client'
import { getImagesDir } from '../db'
import { requireSession } from './auth'
import { applyFixedChange, applyPercentChange } from '../../../shared/money'
import { productImageFileName, toLocalImgUrl } from '../../../shared/product-image'
import { ok, fail, type IpcResult } from '../../../shared/types'
import {
  PRODUCT_IMAGE_ALLOWED_EXT,
  validateProductImageFile
} from '../../../shared/image-mime'

export { enrichOrderImages } from '../../../shared/order-images'

const MAX_EDGE = 1200

export type ImagePickResult =
  | { canceled: true }
  | { canceled: false; fileName: string; imageUrl: string; filePath: string }

function safeUnlink(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath)
  } catch {
    /* ignore */
  }
}

export function resolveProductImageAbsolute(stored: string): string | null {
  const fileName = productImageFileName(stored)
  if (!fileName || fileName.includes('..')) return null
  const primary = path.join(getImagesDir(), fileName)
  if (fs.existsSync(primary)) return primary
  if (path.isAbsolute(stored) && fs.existsSync(stored)) return stored
  return null
}

/**
 * Eksik ürün görsellerini yedek klasörlerinden geri getirir.
 * DB kaydı varken dosya yoksa kopyalar; dosya varken DB kaydı yoksa (yedek DB'den) bağlamaz —
 * yalnızca canlı ProductImage satırlarını dosya ile hizalar.
 */
export async function healMissingProductImageFiles(prisma: PrismaClient): Promise<number> {
  const images = await prisma.productImage.findMany()
  if (images.length === 0) return 0

  const destDir = getImagesDir()
  const backupsRoot = path.join(path.dirname(destDir), 'backups')
  if (!fs.existsSync(backupsRoot)) return 0

  const backupImageDirs: string[] = []
  try {
    for (const name of fs.readdirSync(backupsRoot)) {
      const imgDir = path.join(backupsRoot, name, 'images')
      if (fs.existsSync(imgDir) && fs.statSync(imgDir).isDirectory()) {
        backupImageDirs.push(imgDir)
      }
    }
  } catch {
    return 0
  }

  // En yeni yedek önce
  backupImageDirs.sort((a, b) => {
    try {
      return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs
    } catch {
      return 0
    }
  })

  let healed = 0
  for (const img of images) {
    const fileName = productImageFileName(img.filePath)
    if (!fileName) continue
    const dest = path.join(destDir, fileName)
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) continue

    for (const dir of backupImageDirs) {
      const src = path.join(dir, fileName)
      if (fs.existsSync(src) && fs.statSync(src).size > 0) {
        try {
          fs.copyFileSync(src, dest)
          healed++
          break
        } catch {
          /* try next backup */
        }
      }
    }
  }
  return healed
}

function processAndSaveImage(sourcePath: string): { fileName: string; absolutePath: string } {
  const buf = fs.readFileSync(sourcePath)
  const ext = path.extname(sourcePath).toLowerCase()
  const validated = validateProductImageFile({ size: buf.length, ext, buffer: buf })
  if (!validated.ok) {
    throw new Error(validated.error)
  }
  const mime = validated.mime

  let img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) {
    img = nativeImage.createFromPath(sourcePath)
  }

  if (img.isEmpty()) {
    // WebP bazı sürümlerde nativeImage ile açılamayabilir — boyut doğrulandıysa kopyala
    if (mime === 'image/webp') {
      const fileName = `${randomUUID()}.webp`
      const absolutePath = path.join(getImagesDir(), fileName)
      fs.copyFileSync(sourcePath, absolutePath)
      return { fileName, absolutePath }
    }
    throw new Error('Görsel dosyası bozuk veya okunamadı.')
  }

  const size = img.getSize()
  const longest = Math.max(size.width, size.height)
  if (longest > MAX_EDGE) {
    const scale = MAX_EDGE / longest
    img = img.resize({
      width: Math.max(1, Math.round(size.width * scale)),
      height: Math.max(1, Math.round(size.height * scale)),
      quality: 'best'
    })
  }

  const keepPng = mime === 'image/png' || mime === 'image/webp'
  const fileName = `${randomUUID()}${keepPng ? '.png' : '.jpg'}`
  const absolutePath = path.join(getImagesDir(), fileName)
  const out = keepPng ? img.toPNG() : img.toJPEG(82)
  fs.writeFileSync(absolutePath, out)
  return { fileName, absolutePath }
}

async function replaceProductImageRecord(
  prisma: PrismaClient,
  productId: string,
  fileName: string
): Promise<void> {
  const existing = await prisma.productImage.findMany({ where: { productId } })
  await prisma.productImage.deleteMany({ where: { productId } })
  await prisma.productImage.create({
    data: { productId, filePath: fileName, isPrimary: true }
  })
  // Eski dosyaları yalnızca yeni kayıt başarılı olduktan sonra sil
  for (const img of existing) {
    const oldName = productImageFileName(img.filePath)
    if (oldName && oldName !== fileName) {
      const abs = resolveProductImageAbsolute(img.filePath)
      if (abs) safeUnlink(abs)
    }
  }
}

export async function pickAndSaveProductImage(
  prisma: PrismaClient,
  _productId?: string
): Promise<IpcResult<ImagePickResult>> {
  requireSession()
  // productId varsa bile DB'ye yazma — form kaydına kadar pending dosya olarak kalsın
  void prisma
  void _productId

  const result = await dialog.showOpenDialog({
    title: 'Ürün görseli seç',
    filters: [{ name: 'Görseller', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
    properties: ['openFile']
  })
  if (result.canceled || !result.filePaths[0]) {
    return ok({ canceled: true })
  }

  const source = result.filePaths[0]
  const ext = path.extname(source).toLowerCase()
  if (!PRODUCT_IMAGE_ALLOWED_EXT.has(ext)) {
    return fail('Yalnızca JPG, PNG veya WebP dosyaları kabul edilir.')
  }

  let processed: { fileName: string; absolutePath: string }
  try {
    processed = processAndSaveImage(source)
  } catch (err) {
    return fail(err instanceof Error ? err.message : 'Görsel işlenemedi.')
  }

  const bust = Date.now()
  return ok({
    canceled: false,
    fileName: processed.fileName,
    filePath: processed.fileName,
    imageUrl: toLocalImgUrl(processed.fileName, bust)
  })
}

export async function attachProductImage(
  prisma: PrismaClient,
  productId: string,
  fileName: string
): Promise<IpcResult<{ fileName: string; imageUrl: string }>> {
  requireSession()
  const safe = productImageFileName(fileName)
  if (!safe) return fail('Geçersiz görsel.')
  const abs = path.join(getImagesDir(), safe)
  if (!fs.existsSync(abs)) return fail('Görsel dosyası bulunamadı.')

  const product = await prisma.product.findUnique({ where: { id: productId } })
  if (!product) return fail('Ürün bulunamadı.')

  await replaceProductImageRecord(prisma, productId, safe)
  return ok({ fileName: safe, imageUrl: toLocalImgUrl(safe, Date.now()) })
}

export async function removeProductImage(
  prisma: PrismaClient,
  productId: string
): Promise<IpcResult<{ success: true }>> {
  requireSession()
  const images = await prisma.productImage.findMany({ where: { productId } })
  await prisma.productImage.deleteMany({ where: { productId } })
  for (const img of images) {
    const abs = resolveProductImageAbsolute(img.filePath)
    if (abs) safeUnlink(abs)
  }
  return ok({ success: true })
}

/** Kaydedilmemiş form önizlemesi için diskteki dosyayı siler (DB kaydı yok). */
export function discardPendingImage(fileName: string): IpcResult<{ success: true }> {
  requireSession()
  const safe = productImageFileName(fileName)
  if (safe) {
    safeUnlink(path.join(getImagesDir(), safe))
  }
  return ok({ success: true })
}

export function enrichProductImages<T extends { images?: Array<{ filePath: string; createdAt?: Date | string }> }>(
  product: T
): T & {
  images: Array<{ filePath: string; imageUrl: string; createdAt?: Date | string }>
} {
  const images = (product.images ?? []).map((img) => {
    const fileName = productImageFileName(img.filePath)
    const bust =
      img.createdAt instanceof Date
        ? img.createdAt.getTime()
        : typeof img.createdAt === 'string'
          ? Date.parse(img.createdAt) || Date.now()
          : Date.now()
    return {
      ...img,
      filePath: fileName || img.filePath,
      imageUrl: fileName ? toLocalImgUrl(fileName, bust) : ''
    }
  })
  return { ...product, images }
}

/** Açık adisyon sorgularında ürün görseli + kategori ilişkisi */
export const orderItemProductInclude = {
  addedBy: true,
  product: {
    include: {
      images: true,
      category: true
    }
  }
} as const

export async function bulkUpdatePrices(
  prisma: PrismaClient,
  raw: unknown
): Promise<
  IpcResult<{
    updated: number
    preview?: Array<{ id: string; name: string; oldPrice: number; newPrice: number }>
  }>
> {
  const user = requireSession()
  const data = raw as {
    productIds?: string[]
    categoryId?: string
    mode?: 'percent' | 'fixed'
    value?: number
    apply?: boolean
  }

  if (data.value == null || !data.mode) return fail('Fiyat değişikliği bilgileri eksik.')
  if (data.mode === 'percent' && (data.value < -100 || data.value > 500)) {
    return fail('Yüzde değeri geçersiz.')
  }

  const where = data.productIds?.length
    ? { id: { in: data.productIds } }
    : data.categoryId
      ? { categoryId: data.categoryId, isActive: true }
      : null

  if (!where) return fail('Ürün veya kategori seçilmedi.')

  const products = await prisma.product.findMany({ where })
  const preview = products.map((p) => ({
    id: p.id,
    name: p.name,
    oldPrice: p.salePrice,
    newPrice:
      data.mode === 'percent'
        ? applyPercentChange(p.salePrice, data.value!)
        : applyFixedChange(p.salePrice, Math.round(data.value!))
  }))

  if (!data.apply) {
    return ok({ updated: 0, preview })
  }

  await prisma.$transaction(async (tx) => {
    for (const row of preview) {
      if (row.oldPrice === row.newPrice) continue
      await tx.product.update({ where: { id: row.id }, data: { salePrice: row.newPrice } })
      await tx.priceHistory.create({
        data: {
          productId: row.id,
          oldPrice: row.oldPrice,
          newPrice: row.newPrice,
          reason: data.mode === 'percent' ? `Toplu %${data.value}` : `Toplu ${data.value} kuruş`,
          changedById: user.id
        }
      })
    }
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: 'PRICE_CHANGE',
        entityType: 'Product',
        summary: `Toplu fiyat güncelleme: ${preview.length} ürün`
      }
    })
  })

  return ok({ updated: preview.length, preview })
}

/** @deprecated test uyumluluğu */
export function toFileUrl(filePath: string): string {
  if (!filePath) return ''
  return toLocalImgUrl(filePath)
}
