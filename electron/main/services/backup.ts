import fs from 'fs'
import path from 'path'
import { spawnSync } from 'child_process'
import { app, dialog, shell } from 'electron'
import type { PrismaClient } from '@prisma/client'
import {
  disconnectDatabase,
  getBackupsDir,
  getDatabasePath,
  getDataDir,
  getImagesDir
} from '../db'
import { ok, fail, type IpcResult } from '../../../shared/types'
import { getSession, requireAdmin } from './auth'
import { logError, logInfo } from '../logger'

const BACKUP_VERSION = 1

async function sqliteBackup(prisma: PrismaClient, destPath: string): Promise<void> {
  const dest = destPath.replace(/\\/g, '/')
  await prisma.$executeRawUnsafe(`VACUUM INTO '${dest.replace(/'/g, "''")}'`)
}

function walkFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return []
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkFiles(full, base))
    else out.push(path.relative(base, full))
  }
  return out
}

/** ZIP/klasör içinde kafe-sanatt.db bul (iç içe klasör desteği). */
function findBackupDatabase(root: string): string | null {
  const direct = path.join(root, 'kafe-sanatt.db')
  if (fs.existsSync(direct) && fs.statSync(direct).size > 0) return direct
  for (const rel of walkFiles(root)) {
    if (path.basename(rel).toLowerCase() === 'kafe-sanatt.db') {
      const full = path.join(root, rel)
      if (fs.statSync(full).size > 0) return full
    }
  }
  return null
}

function findManifestDir(root: string): string | null {
  const direct = path.join(root, 'manifest.json')
  if (fs.existsSync(direct)) return root
  for (const rel of walkFiles(root)) {
    if (path.basename(rel).toLowerCase() === 'manifest.json') {
      return path.dirname(path.join(root, rel))
    }
  }
  return null
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

async function tryUnlink(filePath: string): Promise<void> {
  if (!fs.existsSync(filePath)) return
  let lastErr: unknown
  for (let i = 0; i < 8; i++) {
    try {
      fs.unlinkSync(filePath)
      return
    } catch (err) {
      lastErr = err
      await sleep(120 + i * 80)
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Dosya silinemedi: ${filePath}`)
}

function createZip(folder: string, zipPath: string): boolean {
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)
  const result = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path "${folder}\\*" -DestinationPath "${zipPath}" -Force`
    ],
    { encoding: 'utf8' }
  )
  return result.status === 0 && fs.existsSync(zipPath) && fs.statSync(zipPath).size > 0
}

export async function chooseBackupDir(): Promise<IpcResult<string>> {
  requireAdmin()
  const result = await dialog.showOpenDialog({
    title: 'Yedek klasörü seç',
    properties: ['openDirectory', 'createDirectory']
  })
  if (result.canceled || !result.filePaths[0]) return fail('Klasör seçilmedi.')
  return ok(result.filePaths[0])
}

export async function openBackupDir(prisma: PrismaClient): Promise<IpcResult<{ path: string }>> {
  requireAdmin()
  const setting = await prisma.appSetting.findUnique({ where: { key: 'backupDir' } })
  const dir = setting?.value || getBackupsDir()
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  await shell.openPath(dir)
  return ok({ path: dir })
}

export async function createBackup(
  prisma: PrismaClient,
  raw?: unknown
): Promise<IpcResult<unknown>> {
  const data = (raw as { targetDir?: string; isAutomatic?: boolean }) ?? {}
  const isAutomatic = data.isAutomatic ?? false
  const session = getSession()
  if (!isAutomatic) {
    requireAdmin()
  }

  const dirSetting = await prisma.appSetting.findUnique({ where: { key: 'backupDir' } })
  const dir = data.targetDir || dirSetting?.value || getBackupsDir()
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const folder = path.join(dir, `backup-${stamp}`)
  fs.mkdirSync(folder, { recursive: true })

  const dbCopy = path.join(folder, 'kafe-sanatt.db')
  try {
    await sqliteBackup(prisma, dbCopy)
  } catch (err) {
    logError('backup-vacuum', err)
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(FULL)')
    fs.copyFileSync(getDatabasePath(), dbCopy)
  }

  if (!fs.existsSync(dbCopy) || fs.statSync(dbCopy).size === 0) {
    return fail('Veritabanı yedeği oluşturulamadı.')
  }

  const imagesSrc = getImagesDir()
  const imagesDest = path.join(folder, 'images')
  if (fs.existsSync(imagesSrc)) {
    fs.cpSync(imagesSrc, imagesDest, { recursive: true })
  }

  const meta = {
    version: BACKUP_VERSION,
    appVersion: app.getVersion(),
    createdAt: new Date().toISOString(),
    isAutomatic,
    dbPath: getDatabasePath(),
    dataDir: getDataDir()
  }
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(meta, null, 2), 'utf8')

  const zipPath = `${folder}.zip`
  const zipped = createZip(folder, zipPath)
  if (!zipped) {
    await prisma.backupRecord.create({
      data: {
        filePath: folder,
        fileSize: 0,
        status: 'FAILED',
        isAutomatic,
        createdById: session?.user.id,
        note: 'ZIP oluşturulamadı'
      }
    })
    return fail('Yedek ZIP paketi oluşturulamadı.')
  }

  const zipSize = fs.statSync(zipPath).size
  if (zipSize <= 0) return fail('Yedek ZIP boş.')

  const folderSize = walkFiles(folder).reduce((sum, rel) => {
    try {
      return sum + fs.statSync(path.join(folder, rel)).size
    } catch {
      return sum
    }
  }, 0)

  const record = await prisma.backupRecord.create({
    data: {
      filePath: zipPath,
      fileSize: zipSize,
      status: 'SUCCESS',
      isAutomatic,
      createdById: session?.user.id,
      note: JSON.stringify({ folder, folderSize, manifest: meta })
    }
  })

  const maxSetting = await prisma.appSetting.findUnique({ where: { key: 'backupRetainCount' } })
  const maxKeep = Math.max(1, Number(maxSetting?.value ?? 30) || 30)
  if (isAutomatic) {
    const autos = await prisma.backupRecord.findMany({
      where: { isAutomatic: true, status: 'SUCCESS' },
      orderBy: { createdAt: 'desc' }
    })
    for (const old of autos.slice(maxKeep)) {
      try {
        if (fs.existsSync(old.filePath)) fs.rmSync(old.filePath, { recursive: true, force: true })
        const note = old.note ? (JSON.parse(old.note) as { folder?: string }) : null
        if (note?.folder && fs.existsSync(note.folder)) {
          fs.rmSync(note.folder, { recursive: true, force: true })
        }
      } catch {
        /* ignore */
      }
      await prisma.backupRecord.delete({ where: { id: old.id } })
    }
  }

  return ok(record)
}

export async function listBackups(prisma: PrismaClient): Promise<IpcResult<unknown>> {
  requireAdmin()
  const items = await prisma.backupRecord.findMany({ orderBy: { createdAt: 'desc' } })
  return ok(items)
}

export async function restoreBackup(
  prisma: PrismaClient,
  raw: unknown
): Promise<IpcResult<{ success: true; restartRequired: true; message?: string }>> {
  const user = requireAdmin()
  const data = raw as { backupId?: string; confirmText?: string }
  if (!data.backupId) return fail('Yedek seçilmedi.')
  if (data.confirmText !== 'GERI YUKLE') {
    return fail('Onay için GERI YUKLE yazmalısınız.')
  }

  const record = await prisma.backupRecord.findUnique({ where: { id: data.backupId } })
  if (!record || record.status !== 'SUCCESS') return fail('Yedek kaydı geçersiz.')

  let folder = record.filePath
  if (folder.endsWith('.zip')) {
    const note = record.note ? (JSON.parse(record.note) as { folder?: string }) : null
    if (note?.folder && fs.existsSync(note.folder) && findBackupDatabase(note.folder)) {
      folder = note.folder
    } else {
      if (!fs.existsSync(record.filePath)) return fail('Yedek ZIP dosyası bulunamadı.')
      const extractDir = path.join(getBackupsDir(), `restore-${Date.now()}`)
      fs.mkdirSync(extractDir, { recursive: true })
      const unzip = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `Expand-Archive -LiteralPath "${record.filePath}" -DestinationPath "${extractDir}" -Force`
        ],
        { encoding: 'utf8' }
      )
      if (unzip.status !== 0) {
        logError('backup-unzip', unzip.stderr || unzip.stdout)
        return fail('Yedek ZIP açılamadı.')
      }
      folder = findManifestDir(extractDir) || extractDir
    }
  }

  if (!fs.existsSync(folder)) return fail('Yedek klasörü bulunamadı.')

  const manifestDir = findManifestDir(folder)
  if (!manifestDir) return fail('Yedek bütünlüğü bozuk (manifest yok).')
  folder = manifestDir

  const manifest = JSON.parse(
    fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')
  ) as { version?: number }
  if (manifest.version !== BACKUP_VERSION) {
    return fail('Yedek sürümü bu uygulama ile uyumlu değil.')
  }

  const backupDb = findBackupDatabase(folder)
  if (!backupDb) return fail('Yedek veritabanı bulunamadı.')
  if (fs.statSync(backupDb).size < 1024) {
    return fail('Yedek veritabanı dosyası geçersiz veya boş.')
  }

  // Geri yüklemeden hemen önce otomatik güvenlik yedeği
  try {
    await createBackup(prisma, { isAutomatic: true })
  } catch (err) {
    logError('backup-pre-restore', err)
  }

  await prisma.auditLog.create({
    data: {
      userId: user.id,
      action: 'RESTORE',
      entityType: 'BackupRecord',
      entityId: record.id,
      summary: 'Yedekten geri yükleme başlatıldı'
    }
  })

  // WAL'ı diske yaz, bağlantıyı tamamen kapat (Windows kilitleri için kritik)
  try {
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)')
  } catch (err) {
    logError('backup-checkpoint', err)
  }
  await disconnectDatabase()
  await sleep(400)

  const liveDb = getDatabasePath()
  for (const suffix of ['', '-wal', '-shm']) {
    await tryUnlink(`${liveDb}${suffix}`)
  }

  fs.copyFileSync(backupDb, liveDb)
  if (!fs.existsSync(liveDb) || fs.statSync(liveDb).size < 1024) {
    return fail('Veritabanı kopyalanamadı. Lütfen uygulamayı kapatıp tekrar deneyin.')
  }

  // Restore sonrası şema senkronu için işaret
  try {
    fs.writeFileSync(
      path.join(getDataDir(), '.restore-pending'),
      JSON.stringify({ at: new Date().toISOString(), from: backupDb }),
      'utf8'
    )
  } catch {
    /* ignore */
  }

  const imagesBackup = path.join(folder, 'images')
  if (fs.existsSync(imagesBackup)) {
    const imagesDir = getImagesDir()
    try {
      if (fs.existsSync(imagesDir)) fs.rmSync(imagesDir, { recursive: true, force: true })
      fs.cpSync(imagesBackup, imagesDir, { recursive: true })
    } catch (err) {
      logError('backup-restore-images', err)
    }
  }

  logInfo('backup', `Geri yükleme tamamlandı → ${liveDb}`)

  const packaged = app.isPackaged
  setTimeout(() => {
    if (packaged) {
      app.relaunch()
    }
    // Dev modda vite URL kaybolur; kullanıcı npm run dev ile yeniden açmalı
    app.exit(0)
  }, 600)

  return ok({
    success: true,
    restartRequired: true,
    message: packaged
      ? 'Geri yükleme tamamlandı. Uygulama yeniden başlatılıyor…'
      : 'Geri yükleme tamamlandı. Geliştirme modunda uygulamayı yeniden başlatın (npm run dev).'
  })
}
