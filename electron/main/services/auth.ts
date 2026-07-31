import bcrypt from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import type { PrismaClient, User, UserRole } from '@prisma/client'
import { setupInputSchema, type SetupInput, type PublicUser, ok, fail, type IpcResult } from '../../../shared/types'
import { toKurus } from '../../../shared/money'

export type SessionState = {
  user: PublicUser
  sessionId: string
} | null

let currentSession: SessionState = null

export function getSession(): SessionState {
  return currentSession
}

export function requireSession(): PublicUser {
  if (!currentSession) throw new Error('Oturum bulunamadı. Lütfen tekrar giriş yapın.')
  return currentSession.user
}

/** Single-panel mode: any active session is enough. */
export function requireAdmin(): PublicUser {
  return requireSession()
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isActive: user.isActive,
    canDiscount: user.canDiscount,
    maxDiscountPct: user.maxDiscountPct
  }
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

async function nextSequence(
  prisma: { sequenceCounter: PrismaClient['sequenceCounter'] },
  key: string,
  prefix: string
): Promise<string> {
  const counter = await prisma.sequenceCounter.upsert({
    where: { id: key },
    create: { id: key, value: 1, prefix },
    update: { value: { increment: 1 } }
  })
  const num = String(counter.value).padStart(6, '0')
  return `${prefix}${num}`
}

export async function nextOrderNumber(
  prisma: { sequenceCounter: PrismaClient['sequenceCounter'] }
): Promise<string> {
  return nextSequence(prisma, 'order', 'AD')
}

export async function nextSaleNumber(
  prisma: { sequenceCounter: PrismaClient['sequenceCounter'] }
): Promise<string> {
  return nextSequence(prisma, 'sale', 'SF')
}

async function findOperator(prisma: PrismaClient): Promise<User | null> {
  return prisma.user.findFirst({
    where: { isActive: true, role: 'ADMIN' },
    orderBy: { createdAt: 'asc' }
  })
}

export async function ensureOperatorSession(
  prisma: PrismaClient
): Promise<IpcResult<{ user: PublicUser }>> {
  if (currentSession) return ok({ user: currentSession.user })
  const operator = await findOperator(prisma)
  if (!operator) return fail('İşletme operatörü bulunamadı.', 'NO_OPERATOR')
  const session = await prisma.userSession.create({ data: { userId: operator.id } })
  currentSession = { user: toPublicUser(operator), sessionId: session.id }
  return ok({ user: currentSession.user })
}

export async function isPinEnabled(prisma: PrismaClient): Promise<boolean> {
  const row = await prisma.appSetting.findUnique({ where: { key: 'auth.pinEnabled' } })
  return row?.value === 'true'
}

function resolveSetupAreas(input: SetupInput): Array<{ name: string; tableCount: number; color?: string }> {
  if (input.areas && input.areas.length > 0) {
    return input.areas.filter((a) => a.name.trim().length > 0)
  }
  return [
    {
      name: input.firstAreaName || 'Salon',
      tableCount: input.initialTableCount ?? 10
    }
  ]
}

export async function completeSetup(prisma: PrismaClient, raw: unknown): Promise<IpcResult<{ user: PublicUser }>> {
  const existing = await prisma.business.findFirst()
  if (existing?.setupCompleted) {
    return fail('Kurulum zaten tamamlanmış.', 'SETUP_DONE')
  }

  const parsed = setupInputSchema.safeParse(raw)
  if (!parsed.success) {
    return fail(parsed.error.errors[0]?.message ?? 'Geçersiz kurulum bilgileri')
  }
  const input: SetupInput = parsed.data
  const areas = resolveSetupAreas(input)
  if (areas.length === 0) return fail('En az bir alan gerekli.')

  if (input.pinEnabled && (!input.pin || input.pin.length < 4)) {
    return fail('PIN en az 4 karakter olmalı.')
  }

  const pinOrPassword = input.pin || input.adminPassword || randomBytes(16).toString('hex')
  const passwordHash = await hashPassword(pinOrPassword)
  const ownerName = input.ownerName?.trim() || input.businessName

  const result = await prisma.$transaction(async (tx) => {
    const business = await tx.business.create({
      data: {
        name: input.businessName,
        ownerName,
        phone: input.phone || null,
        address: input.address || null,
        taxNumber: null,
        taxOffice: null,
        currency: 'TRY',
        defaultVatRate: input.defaultVatRate ?? 0,
        receiptHeader: input.receiptHeader || input.businessName,
        receiptFooter: input.receiptFooter || 'Afiyet olsun!',
        paperWidth: input.paperWidth,
        logoPath: input.logoPath?.trim() || null,
        setupCompleted: true,
        demoDataInstalled: input.installDemoData
      }
    })

    const admin = await tx.user.create({
      data: {
        username: 'admin',
        displayName: ownerName,
        passwordHash,
        role: 'ADMIN' as UserRole,
        canDiscount: true,
        maxDiscountPct: 100,
        isActive: true
      }
    })

    let areaOrder = 1
    for (const areaDef of areas) {
      const area = await tx.area.create({
        data: {
          name: areaDef.name.trim(),
          color: areaDef.color || null,
          sortOrder: areaOrder++,
          isActive: true
        }
      })
      const count = Math.max(0, areaDef.tableCount)
      if (count > 0) {
        await tx.table.createMany({
          data: Array.from({ length: count }, (_, i) => ({
            areaId: area.id,
            name: `Masa ${i + 1}`,
            capacity: 4,
            sortOrder: i + 1,
            status: 'EMPTY' as const,
            isActive: true
          }))
        })
      }
    }

    const settings: Array<{ key: string; value: string }> = [
      { key: 'autoPrintReceipt', value: 'true' },
      { key: 'silentPrint', value: 'true' },
      { key: 'defaultPrinter', value: input.defaultPrinter?.trim() || '' },
      { key: 'productCardSize', value: 'medium' },
      { key: 'theme', value: 'light' },
      { key: 'backupDir', value: '' },
      { key: 'autoBackup', value: 'true' },
      { key: 'allowZeroPrice', value: 'false' },
      { key: 'requireAdminForCancel', value: 'false' },
      { key: 'orderNumberPrefix', value: 'AD' },
      { key: 'auth.pinEnabled', value: input.pinEnabled ? 'true' : 'false' }
    ]
    for (const s of settings) {
      await tx.appSetting.create({ data: s })
    }

    if (input.installDemoData) {
      await seedDemoCatalog(tx, input.defaultVatRate ?? 0)
    }

    await tx.auditLog.create({
      data: {
        userId: admin.id,
        action: 'CREATE',
        entityType: 'Business',
        entityId: business.id,
        summary: `Kurulum tamamlandı: ${business.name}`
      }
    })

    return { admin, business }
  })

  const session = await prisma.userSession.create({
    data: { userId: result.admin.id }
  })
  currentSession = { user: toPublicUser(result.admin), sessionId: session.id }

  return ok({ user: currentSession.user })
}

async function seedDemoCatalog(
  tx: Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>,
  _defaultVat?: number
): Promise<void> {
  const cats = [
    { name: 'Sıcak İçecekler', color: '#FF6B4A', sortOrder: 1 },
    { name: 'Soğuk İçecekler', color: '#20A486', sortOrder: 2 },
    { name: 'Kahvaltı', color: '#F4B740', sortOrder: 3 },
    { name: 'Ana Yemekler', color: '#17324D', sortOrder: 4 },
    { name: 'Tatlılar', color: '#8B5CF6', sortOrder: 5 }
  ]

  const createdCats: Record<string, string> = {}
  for (const c of cats) {
    const row = await tx.category.create({ data: { ...c, isActive: true } })
    createdCats[c.name] = row.id
  }

  const products: Array<{
    category: string
    name: string
    shortName: string
    price: number
    favorite?: boolean
  }> = [
    { category: 'Sıcak İçecekler', name: 'Çay', shortName: 'Çay', price: 25, favorite: true },
    { category: 'Sıcak İçecekler', name: 'Türk Kahvesi', shortName: 'T.Kahve', price: 60, favorite: true },
    { category: 'Sıcak İçecekler', name: 'Filtre Kahve', shortName: 'Filtre', price: 70 },
    { category: 'Soğuk İçecekler', name: 'Su', shortName: 'Su', price: 15 },
    { category: 'Soğuk İçecekler', name: 'Kola', shortName: 'Kola', price: 50 },
    { category: 'Soğuk İçecekler', name: 'Ayran', shortName: 'Ayran', price: 35 },
    { category: 'Kahvaltı', name: 'Tost', shortName: 'Tost', price: 90 },
    { category: 'Kahvaltı', name: 'Kahvaltı Tabağı', shortName: 'Kahvaltı', price: 250, favorite: true },
    { category: 'Ana Yemekler', name: 'Hamburger', shortName: 'Burger', price: 220 },
    { category: 'Ana Yemekler', name: 'Makarna', shortName: 'Makarna', price: 180 },
    { category: 'Tatlılar', name: 'Sufle', shortName: 'Sufle', price: 140 }
  ]

  let sort = 1
  for (const p of products) {
    await tx.product.create({
      data: {
        categoryId: createdCats[p.category],
        name: p.name,
        shortName: p.shortName,
        salePrice: toKurus(p.price),
        vatRate: 0,
        isFavorite: p.favorite ?? false,
        sortOrder: sort++,
        isActive: true,
        isAvailable: true
      }
    })
  }
}

export async function login(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<{ user: PublicUser }>> {
  const password = typeof (raw as { password?: string })?.password === 'string'
    ? (raw as { password: string }).password
    : ''
  const usernameRaw = typeof (raw as { username?: string })?.username === 'string'
    ? (raw as { username: string }).username.trim().toLowerCase()
    : ''

  if (!password) {
    return fail('Şifre gerekli.')
  }

  const user = usernameRaw
    ? await prisma.user.findUnique({ where: { username: usernameRaw } })
    : await findOperator(prisma)

  if (!user || !user.isActive) {
    await prisma.loginAttempt.create({
      data: { username: usernameRaw || 'admin', success: false, reason: 'Kullanıcı bulunamadı veya pasif' }
    })
    return fail('Şifre hatalı.')
  }

  const valid = await verifyPassword(password, user.passwordHash)
  if (!valid) {
    await prisma.loginAttempt.create({
      data: { username: user.username, success: false, reason: 'Hatalı şifre' }
    })
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        summary: `Başarısız giriş: ${user.username}`
      }
    })
    return fail('Şifre hatalı.')
  }

  const session = await prisma.userSession.create({ data: { userId: user.id } })
  currentSession = { user: toPublicUser(user), sessionId: session.id }

  await prisma.loginAttempt.create({ data: { username: user.username, success: true } })
  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      summary: `Giriş yapıldı: ${user.displayName}`
    }
  })

  return ok({ user: currentSession.user })
}

export async function logout(prisma: PrismaClient): Promise<IpcResult<{ success: true }>> {
  if (currentSession) {
    await prisma.userSession.update({
      where: { id: currentSession.sessionId },
      data: { endedAt: new Date() }
    })
    await prisma.auditLog.create({
      data: {
        userId: currentSession.user.id,
        action: 'LOGOUT',
        entityType: 'User',
        entityId: currentSession.user.id,
        summary: `Çıkış yapıldı: ${currentSession.user.displayName}`
      }
    })
  }
  currentSession = null
  return ok({ success: true })
}

export function getCurrentUser(): IpcResult<PublicUser | null> {
  return ok(currentSession?.user ?? null)
}
