import type { PrismaClient } from '@prisma/client'
import { createBackup } from './backup'
import { getBackupsDir } from '../db'
import { logError, logInfo } from '../logger'

let timer: NodeJS.Timeout | null = null
let prismaRef: PrismaClient | null = null

async function getSetting(prisma: PrismaClient, key: string, fallback: string): Promise<string> {
  const row = await prisma.appSetting.findUnique({ where: { key } })
  return row?.value ?? fallback
}

function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

async function hasSuccessfulAutoBackupToday(prisma: PrismaClient): Promise<boolean> {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  const found = await prisma.backupRecord.findFirst({
    where: {
      isAutomatic: true,
      status: 'SUCCESS',
      createdAt: { gte: start, lte: end }
    }
  })
  return Boolean(found)
}

export async function runScheduledBackupIfNeeded(prisma: PrismaClient): Promise<void> {
  try {
    const enabled = (await getSetting(prisma, 'autoBackup', 'true')) === 'true'
    if (!enabled) return

    if (await hasSuccessfulAutoBackupToday(prisma)) {
      logInfo('backup-scheduler', 'Bugün otomatik yedek zaten alınmış')
      return
    }

    const hourStr = await getSetting(prisma, 'autoBackupHour', '03:00')
    const [h, m] = hourStr.split(':').map((x) => Number(x))
    const now = new Date()
    const scheduledPassed =
      now.getHours() > (h || 3) || (now.getHours() === (h || 3) && now.getMinutes() >= (m || 0))

    // Açılışta: planlanan saat geçtiyse veya gün içinde hiç yoksa al
    if (!scheduledPassed && now.getHours() < (h || 3)) {
      logInfo('backup-scheduler', 'Yedekleme saati henüz gelmedi')
      return
    }

    const targetDir = (await getSetting(prisma, 'backupDir', '')) || getBackupsDir()
    logInfo('backup-scheduler', `Otomatik yedek başlıyor (${todayKey()})`)
    const res = await createBackup(prisma, { targetDir, isAutomatic: true })
    if (!res.ok) {
      await prisma.appSetting.upsert({
        where: { key: 'lastBackupError' },
        create: { key: 'lastBackupError', value: res.error },
        update: { value: res.error }
      })
      logError('backup-scheduler', res.error)
      return
    }
    await prisma.appSetting.upsert({
      where: { key: 'lastBackupSuccess' },
      create: { key: 'lastBackupSuccess', value: new Date().toISOString() },
      update: { value: new Date().toISOString() }
    })
    await prisma.appSetting.upsert({
      where: { key: 'lastBackupError' },
      create: { key: 'lastBackupError', value: '' },
      update: { value: '' }
    })
    logInfo('backup-scheduler', 'Otomatik yedek tamamlandı')
  } catch (err) {
    logError('backup-scheduler', err)
  }
}

export function startBackupScheduler(prisma: PrismaClient): void {
  prismaRef = prisma
  stopBackupScheduler()

  // Açılışta kaçırılmış yedek kontrolü
  void runScheduledBackupIfNeeded(prisma)

  // Her dakika kontrol (hafif)
  timer = setInterval(() => {
    if (!prismaRef) return
    void (async () => {
      try {
        const enabled = (await getSetting(prismaRef!, 'autoBackup', 'true')) === 'true'
        if (!enabled) return
        const hourStr = await getSetting(prismaRef!, 'autoBackupHour', '03:00')
        const [h, m] = hourStr.split(':').map((x) => Number(x))
        const now = new Date()
        if (now.getHours() === (h || 3) && now.getMinutes() === (m || 0)) {
          if (!(await hasSuccessfulAutoBackupToday(prismaRef!))) {
            await runScheduledBackupIfNeeded(prismaRef!)
          }
        }
      } catch (err) {
        logError('backup-scheduler-tick', err)
      }
    })()
  }, 60_000)
}

export function stopBackupScheduler(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

export function rescheduleBackupScheduler(prisma: PrismaClient): void {
  startBackupScheduler(prisma)
}
