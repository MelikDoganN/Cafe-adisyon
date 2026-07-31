export function detectImageMime(bytes: ArrayBuffer | Uint8Array): string | null {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (b.length >= 12) {
    const head = String.fromCharCode(...b.subarray(0, 4))
    const webp = String.fromCharCode(...b.subarray(8, 12))
    if (head === 'RIFF' && webp === 'WEBP') return 'image/webp'
  }
  return null
}

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const PRODUCT_IMAGE_ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp'])
export const PRODUCT_IMAGE_ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp'])

export function validateProductImageFile(params: {
  size: number
  ext: string
  buffer: ArrayBuffer | Uint8Array
}): { ok: true; mime: string } | { ok: false; error: string } {
  const ext = params.ext.toLowerCase()
  if (!PRODUCT_IMAGE_ALLOWED_EXT.has(ext)) {
    return { ok: false, error: 'Yalnızca JPG, PNG veya WebP dosyaları kabul edilir.' }
  }
  if (params.size > PRODUCT_IMAGE_MAX_BYTES) {
    return { ok: false, error: 'Görsel dosyası 5 MB’dan büyük olamaz.' }
  }
  const mime = detectImageMime(params.buffer)
  if (!mime || !PRODUCT_IMAGE_ALLOWED_MIME.has(mime)) {
    return { ok: false, error: 'Yalnızca JPG, PNG veya WebP dosyaları kabul edilir.' }
  }
  if (mime === 'image/jpeg' && !['.jpg', '.jpeg'].includes(ext)) {
    return { ok: false, error: 'Dosya içeriği uzantıyla uyuşmuyor.' }
  }
  if (mime === 'image/png' && ext !== '.png') {
    return { ok: false, error: 'Dosya içeriği uzantıyla uyuşmuyor.' }
  }
  if (mime === 'image/webp' && ext !== '.webp') {
    return { ok: false, error: 'Dosya içeriği uzantıyla uyuşmuyor.' }
  }
  return { ok: true, mime }
}
