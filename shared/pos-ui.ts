/** Pure helpers for POS UI overhaul — unit-tested without Electron. */

export const DEFAULT_ROUTE = '/masalar'

export const REMOVED_ROUTES = ['/', '/kullanicilar'] as const

export const NAV_LABELS = [
  'Masalar',
  'Hızlı Satış',
  'Ürünler',
  'Kategoriler',
  'Cari Hesaplar',
  'Kasa Hareketleri',
  'Gün Sonu',
  'Geçmiş Raporlar',
  'Ayarlar',
  'Yedekleme'
] as const

export const FORBIDDEN_NAV_LABELS = ['Ana Sayfa', 'Kullanıcılar', 'Çıkış Yap'] as const

export const NAV_GROUPS = ['Ana İşlemler', 'Yönetim', 'Finans', 'Sistem'] as const

export function resolveHomeRedirect(path: string): string {
  if (path === '/' || path === '/kullanicilar' || path === '') return DEFAULT_ROUTE
  return path
}

export function buildBulkTableNames(
  prefix: string,
  startNumber: number,
  endNumber: number
): string[] {
  const p = prefix.trim()
  if (!p) throw new Error('Ön ek gerekli')
  if (startNumber < 1 || endNumber < startNumber) throw new Error('Geçersiz aralık')
  if (endNumber - startNumber > 199) throw new Error('Aralık çok büyük')
  return Array.from({ length: endNumber - startNumber + 1 }, (_, i) => `${p} ${startNumber + i}`)
}

export function paginationSkip(page: number, pageSize: number): number {
  const p = Math.max(1, page)
  const size = [10, 20, 50, 100].includes(pageSize) ? pageSize : 20
  return (p - 1) * size
}

export function clampPageAfterDelete(page: number, total: number, pageSize: number): number {
  const maxPage = Math.max(1, Math.ceil(total / pageSize) || 1)
  return Math.min(page, maxPage)
}

export function sanitizeTableName(name: string): string | null {
  const trimmed = name.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function setupAreasValid(
  areas: Array<{ name: string; tableCount: number }>
): boolean {
  return areas.some((a) => a.name.trim().length > 0)
}

/** Mirrors completeSetup table seed naming: Masa 1..N per area. */
export function seedTableNamesForArea(tableCount: number): string[] {
  const n = Math.max(0, Math.floor(tableCount))
  return Array.from({ length: n }, (_, i) => `Masa ${i + 1}`)
}

export function totalSeedTables(
  areas: Array<{ name: string; tableCount: number }>
): number {
  return areas
    .filter((a) => a.name.trim().length > 0)
    .reduce((sum, a) => sum + Math.max(0, Math.floor(a.tableCount) || 0), 0)
}

export type PinSettingsShape = {
  'auth.pinEnabled': 'true' | 'false'
}

export function pinSettingsShape(pinEnabled: boolean): PinSettingsShape {
  return { 'auth.pinEnabled': pinEnabled ? 'true' : 'false' }
}

export function isPinEnabledValue(value: string | undefined | null): boolean {
  return value === 'true'
}
