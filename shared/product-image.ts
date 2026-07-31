/** Ürün görseli yolları — yalnızca dosya adı saklanır; URL local-img protokolü ile üretilir. */

export function productImageFileName(stored: string): string {
  if (!stored) return ''
  const normalized = stored.replace(/\\/g, '/')
  const parts = normalized.split('/')
  return parts[parts.length - 1] || ''
}

export function toLocalImgUrl(stored: string, cacheBust?: string | number): string {
  const fileName = productImageFileName(stored)
  if (!fileName) return ''
  const q = cacheBust != null && cacheBust !== '' ? `?v=${encodeURIComponent(String(cacheBust))}` : ''
  return `local-img://product/${encodeURIComponent(fileName)}${q}`
}
