import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import { PrismaClient } from '@prisma/client'
import { spawnSync } from 'child_process'
import { logError, logInfo } from './logger'

let prisma: PrismaClient | null = null
let dbPathCached: string | null = null

export function getDataDir(): string {
  const dir = path.join(app.getPath('userData'), 'data')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function getImagesDir(): string {
  const dir = path.join(getDataDir(), 'product-images')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })

  const legacy = path.join(getDataDir(), 'images', 'products')
  if (fs.existsSync(legacy)) {
    try {
      for (const name of fs.readdirSync(legacy)) {
        const src = path.join(legacy, name)
        const dest = path.join(dir, name)
        if (fs.statSync(src).isFile() && !fs.existsSync(dest)) {
          fs.copyFileSync(src, dest)
        }
      }
    } catch {
      /* ignore */
    }
  }
  return dir
}

export function getBackupsDir(): string {
  const dir = path.join(getDataDir(), 'backups')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function getLogsDir(): string {
  const dir = path.join(app.getPath('userData'), 'logs')
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function getDatabasePath(): string {
  if (dbPathCached) return dbPathCached
  dbPathCached = path.join(getDataDir(), 'kafe-sanatt.db')
  return dbPathCached
}

/** Başlangıç logları için paket yolları */
export function getDbPathDiagnostics(): {
  schemaPath: string
  migrationsDir: string | null
  baselinePath: string | null
  databasePath: string
} {
  return {
    schemaPath: getSchemaPath(),
    migrationsDir: getMigrationsDir(),
    baselinePath: getBaselineSqlPath(),
    databasePath: getDatabasePath()
  }
}

function isUsableFsPath(p: string): boolean {
  if (!p || p.includes('app.asar')) return false
  try {
    return fs.existsSync(p)
  } catch {
    return false
  }
}

function getSchemaPath(): string {
  const candidates = [
    path.join(process.resourcesPath, 'prisma', 'schema.prisma'),
    path.join(__dirname, '../../prisma/schema.prisma'),
    path.join(process.cwd(), 'prisma', 'schema.prisma')
  ]
  for (const p of candidates) {
    if (isUsableFsPath(p)) return p
  }
  return candidates[0]
}

function getMigrationsDir(): string | null {
  const candidates = [
    path.join(process.resourcesPath, 'prisma', 'migrations'),
    path.join(path.dirname(getSchemaPath()), 'migrations'),
    path.join(process.cwd(), 'prisma', 'migrations')
  ]
  for (const p of candidates) {
    if (isUsableFsPath(p)) return p
  }
  return null
}

/** Tam şema (temiz kurulum). Prisma CLI olmadan boş DB oluşturur. */
function getBaselineSqlPath(): string | null {
  const candidates = [
    path.join(process.resourcesPath, 'prisma', 'baseline.sql'),
    path.join(path.dirname(getSchemaPath()), 'baseline.sql'),
    path.join(process.cwd(), 'prisma', 'baseline.sql')
  ]
  for (const p of candidates) {
    if (isUsableFsPath(p)) return p
  }
  return null
}

function getPrismaCliPath(): string | null {
  if (app.isPackaged) return null // Pakette CLI kullanma — SQL migration
  const candidates = [
    path.join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js'),
    path.join(app.getAppPath(), 'node_modules', 'prisma', 'build', 'index.js')
  ]
  for (const p of candidates) {
    if (isUsableFsPath(p)) return p
  }
  return null
}

function splitSqlStatements(sql: string): string[] {
  return sql
    .replace(/^\uFEFF/, '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

async function listUserTables(client: PrismaClient): Promise<string[]> {
  const rows = await client.$queryRawUnsafe<Array<{ name: string }>>(
    `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_kafe_%'`
  )
  return rows.map((r) => r.name)
}

async function ensureMigrationsTable(client: PrismaClient): Promise<void> {
  await client.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "_kafe_migrations" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)
}

async function markMigrationApplied(client: PrismaClient, name: string): Promise<void> {
  if (!/^[0-9A-Za-z_]+$/.test(name)) {
    throw new Error(`Geçersiz migration adı: ${name}`)
  }
  await client.$executeRawUnsafe(
    `INSERT OR IGNORE INTO "_kafe_migrations" (id) VALUES ('${name}')`
  )
}

async function executeSqlScript(client: PrismaClient, sql: string, label: string): Promise<void> {
  const statements = splitSqlStatements(sql)
  logInfo('db', `${label}: ${statements.length} SQL ifade`)
  for (const stmt of statements) {
    try {
      await client.$executeRawUnsafe(stmt)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/duplicate column|already exists|unique constraint/i.test(msg)) {
        logInfo('db', `${label} ifade atlandı: ${msg.slice(0, 120)}`)
        continue
      }
      throw err
    }
  }
}

/**
 * Boş DB: baseline.sql ile tam şema.
 * Dolu DB: yalnızca bekleyen additive migration'lar.
 */
async function applySqlMigrations(client: PrismaClient): Promise<void> {
  await ensureMigrationsTable(client)
  const tables = await listUserTables(client)
  const empty = tables.length === 0
  const hasBusiness = tables.includes('Business')

  logInfo('db', `Şema durumu: tables=${tables.length}, empty=${empty}, Business=${hasBusiness}`)

  if (empty) {
    const baselinePath = getBaselineSqlPath()
    if (!baselinePath) {
      throw new Error(
        'baseline.sql bulunamadı. Temiz kurulumda veritabanı şeması oluşturulamaz.'
      )
    }
    logInfo('db', `Baseline şema uygulanıyor: ${baselinePath}`)
    const sql = fs.readFileSync(baselinePath, 'utf8')
    await executeSqlScript(client, sql, 'baseline')
    await markMigrationApplied(client, 'baseline_full_schema')

    const migrationsDir = getMigrationsDir()
    if (migrationsDir) {
      const dirs = fs
        .readdirSync(migrationsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
      for (const name of dirs) {
        await markMigrationApplied(client, name)
      }
      logInfo('db', `Baseline sonrası ${dirs.length} migration applied olarak işaretlendi`)
    }
  } else if (!hasBusiness) {
    throw new Error(
      'Veritabanı bozuk görünüyor (Business tablosu yok). Yedekten geri yükleme gerekebilir.'
    )
  }

  const migrationsDir = getMigrationsDir()
  if (!migrationsDir) {
    logInfo('db', 'Migration klasörü yok — additive sync atlandı')
    return
  }

  const appliedRows = await client.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT id FROM "_kafe_migrations"`
  )
  const applied = new Set(appliedRows.map((r) => r.id))

  const dirs = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()

  for (const name of dirs) {
    if (applied.has(name)) continue
    const sqlPath = path.join(migrationsDir, name, 'migration.sql')
    if (!fs.existsSync(sqlPath)) continue
    const sql = fs.readFileSync(sqlPath, 'utf8')
    logInfo('db', `SQL migration uygulanıyor: ${name}`)
    await executeSqlScript(client, sql, name)
    await markMigrationApplied(client, name)
    logInfo('db', `SQL migration tamam: ${name}`)
  }

  const after = await listUserTables(client)
  if (!after.includes('Business')) {
    throw new Error('Veritabanı şeması oluşturulamadı (Business tablosu yok).')
  }
}

function runPrismaCli(args: string[], databaseUrl: string): { status: number | null; output: string } {
  const schemaPath = getSchemaPath()
  const prismaCli = getPrismaCliPath()
  const fullArgs = [...args, `--schema=${schemaPath}`]

  const result = prismaCli
    ? spawnSync(process.execPath, [prismaCli, ...fullArgs], {
        env: { ...process.env, DATABASE_URL: databaseUrl, ELECTRON_RUN_AS_NODE: '1' },
        encoding: 'utf8'
      })
    : spawnSync('npx', ['prisma', ...fullArgs], {
        env: { ...process.env, DATABASE_URL: databaseUrl },
        encoding: 'utf8',
        shell: true,
        cwd: process.cwd()
      })

  return {
    status: result.status,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  }
}

function syncSchemaDev(databaseUrl: string): void {
  const schemaPath = getSchemaPath()
  if (!isUsableFsPath(schemaPath)) {
    throw new Error(`Prisma şeması bulunamadı: ${schemaPath}`)
  }
  const migrationsDir = getMigrationsDir()
  if (migrationsDir) {
    const result = runPrismaCli(['migrate', 'deploy'], databaseUrl)
    if (result.status === 0) {
      logInfo('db', 'migrate deploy tamamlandı')
      return
    }
    logInfo('db', `migrate deploy başarısız, db push deneniyor...\n${result.output}`)
    if (result.output.includes('P3005')) {
      logInfo('db', 'P3005: mevcut üretim DB baseline — yalnızca additive push')
    }
  }
  const push = runPrismaCli(['db', 'push', '--skip-generate', '--accept-data-loss=false'], databaseUrl)
  if (push.status !== 0) {
    throw new Error(`Veritabanı şeması uygulanamadı.\n${push.output}`)
  }
}

export async function initDatabase(): Promise<PrismaClient> {
  const databasePath = getDatabasePath()
  const url = `file:${databasePath.replace(/\\/g, '/')}`
  process.env.DATABASE_URL = url

  logInfo('db', `Veritabanı yolu: ${databasePath}`)
  logInfo(
    'db',
    `Prisma şema: ${getSchemaPath()} (packaged=${app.isPackaged}, migrations=${getMigrationsDir() ?? 'yok'})`
  )

  const restoreFlag = path.join(getDataDir(), '.restore-pending')
  const afterRestore = fs.existsSync(restoreFlag)
  if (afterRestore) {
    logInfo('db', 'Geri yükleme sonrası ilk açılış — şema hizalanacak')
  }

  try {
    const backups = getBackupsDir()
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const dest = path.join(backups, `pre-migrate-${stamp}.db`)
    if (fs.existsSync(databasePath)) {
      fs.copyFileSync(databasePath, dest)
      logInfo('db', `Ön-migrate yedeği: ${dest}`)
    }
  } catch (err) {
    logError('db-pre-migrate-backup', err)
  }

  // Geliştirmede Prisma CLI; pakette SQL migration (asar/CLI bağımlılık sorunlarını önler)
  if (!app.isPackaged) {
    logInfo('db', 'Şema senkronizasyonu (dev CLI)...')
    try {
      syncSchemaDev(url)
    } catch (err) {
      logError('db-sync', err)
      logInfo('db', 'Dev sync başarısız — mevcut DB ile devam')
    }
  }

  prisma = new PrismaClient({
    datasources: { db: { url } },
    log: app.isPackaged ? ['error'] : ['error', 'warn']
  })

  try {
    await prisma.$queryRawUnsafe('SELECT 1')
  } catch (err) {
    logError('db-query', err)
    await prisma.$disconnect()
    throw err instanceof Error ? err : new Error('Veritabanı açılamadı')
  }

  if (app.isPackaged) {
    logInfo('db', 'Şema senkronizasyonu (baseline + SQL migrations)...')
    try {
      await applySqlMigrations(prisma)
    } catch (err) {
      logError('db-sql-migrate', err)
      // Temiz kurulumda şema olmadan devam etmek yanlış "dosya eksik" hatasına yol açar
      throw err instanceof Error
        ? err
        : new Error('Veritabanı şeması uygulanamadı')
    }
  } else {
    // Dev'de de SQL ile eksikleri tamamla (CLI P3005 sonrası)
    try {
      await applySqlMigrations(prisma)
    } catch (err) {
      logError('db-sql-migrate-dev', err)
    }
  }

  await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON')
  await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL')
  await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000')

  try {
    const { healMissingProductImageFiles } = await import('./services/products')
    const healed = await healMissingProductImageFiles(prisma)
    if (healed > 0) logInfo('db', `Ürün görselleri yedekten onarıldı: ${healed}`)
  } catch (err) {
    logError('db-heal-images', err)
  }

  if (afterRestore) {
    try {
      fs.unlinkSync(restoreFlag)
    } catch {
      /* ignore */
    }
    logInfo('db', 'Geri yükleme sonrası şema doğrulandı')
  }

  return prisma
}

export function getPrisma(): PrismaClient {
  if (!prisma) throw new Error('Veritabanı henüz başlatılmadı')
  return prisma
}

export async function disconnectDatabase(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect()
    prisma = null
  }
}
