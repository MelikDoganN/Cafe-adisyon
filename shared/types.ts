import { z } from 'zod'

export const userRoleSchema = z.enum(['ADMIN', 'CASHIER'])
export type UserRole = z.infer<typeof userRoleSchema>

export const publicUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  role: userRoleSchema,
  isActive: z.boolean(),
  canDiscount: z.boolean(),
  maxDiscountPct: z.number().int()
})
export type PublicUser = z.infer<typeof publicUserSchema>

export const setupAreaSchema = z.object({
  name: z.string().min(1, 'Alan adı gerekli'),
  tableCount: z.number().int().min(0).max(100),
  color: z.string().optional()
})

export const setupInputSchema = z.object({
  businessName: z.string().min(2, 'İşletme adı en az 2 karakter olmalı'),
  ownerName: z.string().min(2).optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  currency: z.literal('TRY').default('TRY'),
  /** @deprecated Legacy DB alanı — UI'da kullanılmaz, yeni kurulumlarda 0 yazılır */
  defaultVatRate: z.number().int().min(0).max(100).default(0).optional(),
  receiptHeader: z.string().optional(),
  receiptFooter: z.string().optional(),
  paperWidth: z.union([z.literal(58), z.literal(80)]).default(80),
  defaultPrinter: z.string().optional(),
  logoPath: z.string().optional(),
  pinEnabled: z.boolean().default(false),
  pin: z.string().min(4, 'PIN en az 4 karakter olmalı').optional(),
  areas: z
    .array(setupAreaSchema)
    .min(1, 'En az bir alan gerekli')
    .default([
      { name: 'Salon', tableCount: 10 },
      { name: 'Bahçe', tableCount: 5 }
    ]),
  installDemoData: z.boolean().default(false),
  /** @deprecated kept for backward compat during transition */
  firstAreaName: z.string().min(1).optional(),
  initialTableCount: z.number().int().min(1).max(100).optional(),
  adminPassword: z.string().min(4).optional()
})
export type SetupInput = z.infer<typeof setupInputSchema>

export const loginInputSchema = z.object({
  password: z.string().min(1, 'Şifre gerekli'),
  username: z.string().optional()
})
export type LoginInput = z.infer<typeof loginInputSchema>

export const appStatusSchema = z.object({
  setupCompleted: z.boolean(),
  dbPath: z.string(),
  version: z.string(),
  businessName: z.string().nullable(),
  pinEnabled: z.boolean().optional()
})
export type AppStatus = z.infer<typeof appStatusSchema>

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string }

export function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

export function fail(error: string, code?: string): IpcResult<never> {
  return { ok: false, error, code }
}
