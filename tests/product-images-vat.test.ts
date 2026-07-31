import { describe, expect, it } from 'vitest'
import { productImageFileName, toLocalImgUrl } from '../shared/product-image'
import { enrichOrderImages, enrichOrderItemImages } from '../shared/order-images'
import {
  detectImageMime,
  PRODUCT_IMAGE_MAX_BYTES,
  validateProductImageFile
} from '../shared/image-mime'
import { calcOrderTotals, calcLineTotal } from '../shared/money'
import fs from 'fs'
import path from 'path'

describe('product image validation', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
  const webp = Buffer.from([
    0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50
  ])

  it('accepts JPG by MIME', () => {
    expect(detectImageMime(jpeg)).toBe('image/jpeg')
    expect(validateProductImageFile({ size: jpeg.length, ext: '.jpg', buffer: jpeg }).ok).toBe(true)
  })

  it('accepts PNG by MIME', () => {
    expect(detectImageMime(png)).toBe('image/png')
    expect(validateProductImageFile({ size: png.length, ext: '.png', buffer: png }).ok).toBe(true)
  })

  it('accepts WebP by MIME', () => {
    expect(detectImageMime(webp)).toBe('image/webp')
    expect(validateProductImageFile({ size: webp.length, ext: '.webp', buffer: webp }).ok).toBe(true)
  })

  it('rejects unsupported files', () => {
    const gif = Buffer.from([0x47, 0x49, 0x46, 0x38])
    expect(validateProductImageFile({ size: 10, ext: '.gif', buffer: gif }).ok).toBe(false)
    expect(validateProductImageFile({ size: 10, ext: '.png', buffer: gif }).ok).toBe(false)
  })

  it('rejects files over 5 MB', () => {
    const res = validateProductImageFile({
      size: PRODUCT_IMAGE_MAX_BYTES + 1,
      ext: '.jpg',
      buffer: jpeg
    })
    expect(res.ok).toBe(false)
  })

  it('uses UUID-style relative names in local-img URLs', () => {
    expect(productImageFileName('C:\\Users\\x\\product-images\\uuid-1.jpg')).toBe('uuid-1.jpg')
    expect(productImageFileName('uuid-1.jpg')).toBe('uuid-1.jpg')
    const a = toLocalImgUrl('uuid-1.jpg', 1)
    const b = toLocalImgUrl('uuid-1.jpg', 2)
    expect(a).toBe('local-img://product/uuid-1.jpg?v=1')
    expect(b).toBe('local-img://product/uuid-1.jpg?v=2')
    expect(a).not.toEqual(b)
  })
})

describe('order item image enrichment', () => {
  it('maps product image + category onto order items', () => {
    const order = enrichOrderImages({
      id: 'o1',
      items: [
        {
          id: 'i1',
          productName: 'Ayran',
          product: {
            images: [{ filePath: 'ayran.webp', createdAt: new Date(1000) }],
            category: { name: 'Soğuk İçecek', color: '#20A486' }
          }
        },
        {
          id: 'i2',
          productName: 'Eski satış',
          product: null
        }
      ],
      childOrders: [
        {
          id: 'c1',
          items: [
            {
              id: 'i3',
              productName: 'Kahve',
              product: {
                images: [{ filePath: 'kahve.jpg', createdAt: '2024-01-01T00:00:00.000Z' }],
                category: { name: 'Sıcak İçecek', color: '#FF6B4A' }
              }
            }
          ]
        }
      ]
    })

    expect(order.items[0].imageUrl).toBe('local-img://product/ayran.webp?v=1000')
    expect(order.items[0].categoryName).toBe('Soğuk İçecek')
    expect(order.items[0].categoryColor).toBe('#20A486')
    expect(order.items[0]).not.toHaveProperty('product')
    expect(order.items[1].imageUrl).toBeNull()
    expect(order.items[1].categoryName).toBeNull()
    expect(order.childOrders[0].items[0].imageUrl).toContain('local-img://product/kahve.jpg')
    expect(order.childOrders[0].items[0].categoryName).toBe('Sıcak İçecek')
  })

  it('keeps layout safe when product relation is missing (legacy sales)', () => {
    const item = enrichOrderItemImages({
      id: 'legacy',
      productName: 'Silinmiş ürün',
      productId: null
    })
    expect(item.imageUrl).toBeNull()
    expect(item.categoryName).toBeNull()
    expect(item.categoryColor).toBeNull()
  })
})

describe('POS product image UI contracts', () => {
  it('ProductImage card fills box with cover; cart/list use contain', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/ProductImage.tsx'), 'utf8')
    expect(src).toContain("variant?: ProductImageVariant")
    expect(src).toContain("'card'")
    expect(src).toContain("'cart'")
    expect(src).toContain("'list'")
    expect(src).toContain("'detail'")
    expect(src).toContain('object-cover')
    expect(src).toContain('object-contain')
    expect(src).toContain('h-[148px]')
    expect(src).toContain('rounded-[14px]')
    expect(src).toContain('var(--image-placeholder)')
    expect(src).toContain('CupSoda')
    expect(src).toContain('Coffee')
    expect(src).toContain("onError={() => setPhase('missing')}")
    expect(src).toContain('img.complete')
    expect(src).toContain("loading={isCard || variant === 'cart' ? 'eager' : 'lazy'}")
  })

  it('OrderScreen and QuickSale share ProductImage and cart thumbs', () => {
    const order = fs.readFileSync(path.join(process.cwd(), 'src/pages/OrderScreen.tsx'), 'utf8')
    const quick = fs.readFileSync(path.join(process.cwd(), 'src/pages/QuickSalePage.tsx'), 'utf8')
    expect(order).toContain('variant="card"')
    expect(order).toContain('variant="cart"')
    expect(order).toContain('item.imageUrl')
    expect(quick).toContain('variant="card"')
    expect(quick).toContain('variant="cart"')
    expect(quick).toContain('imageUrl')
    expect(order).toContain('line-clamp-2')
    expect(quick).toContain('line-clamp-2')
  })
  it('CSP allows local-img product thumbnails', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8')
    expect(html).toMatch(/img-src[^"]*local-img:/)
  })
})

describe('VAT removed from pricing', () => {
  it('uses unit price × qty as line total without tax', () => {
    expect(calcLineTotal(2500, 3)).toBe(7500)
  })

  it('computes totals as subtotal − discount', () => {
    const t = calcOrderTotals({
      items: [
        { lineTotal: 10000 },
        { lineTotal: 5000 }
      ],
      discountAmount: 1500
    })
    expect(t.subtotal).toBe(15000)
    expect(t.total).toBe(13500)
  })

  it('receipt/PDF/UI sources have no KDV/vergi/VAT fields', () => {
    const files = [
      'electron/main/services/print.ts',
      'electron/main/services/pdf.ts',
      'src/pages/ProductsPage.tsx',
      'src/pages/SettingsPage.tsx',
      'src/pages/SetupWizard.tsx'
    ]
    for (const rel of files) {
      const text = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
      const lower = text.toLowerCase()
      expect(lower).not.toMatch(/\bkdv\b/)
      expect(lower).not.toMatch(/\bvergi\b/)
      expect(text).not.toMatch(/vatRate/)
      expect(text).not.toMatch(/defaultVatRate/)
    }
    const print = fs.readFileSync(path.join(process.cwd(), 'electron/main/services/print.ts'), 'utf8')
    expect(print).toContain('Ara Toplam')
    expect(print).toContain('GENEL TOPLAM')
    const csvBlock = fs.readFileSync(path.join(process.cwd(), 'electron/main/ipc/index.ts'), 'utf8')
    expect(csvBlock).toContain('Net Satis')
    expect(csvBlock.toLowerCase()).not.toMatch(/\bkdv\b/)
  })
})
