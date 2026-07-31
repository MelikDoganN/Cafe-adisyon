import fs from 'fs'
import path from 'path'
import { app } from 'electron'

function logsDir(): string {
  try {
    const dir = path.join(app.getPath('userData'), 'logs')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    return dir
  } catch {
    return process.cwd()
  }
}

function logFile(name: string): string {
  return path.join(logsDir(), name)
}

function append(file: string, line: string): void {
  try {
    fs.appendFileSync(file, line, 'utf8')
  } catch {
    /* ignore */
  }
}

export function logError(scope: string, error: unknown): void {
  const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  const line = `[${new Date().toISOString()}] [${scope}] ${message}\n`
  append(logFile('error.log'), line)
  append(logFile('main.log'), line)
  console.error(scope, error)
}

export function logInfo(scope: string, message: string): void {
  const line = `[${new Date().toISOString()}] [${scope}] ${message}\n`
  append(logFile('app.log'), line)
  append(logFile('main.log'), line)
  console.log(scope, message)
}

/** Paket yolu / preload / renderer tanı teşhisi — main.log */
export function logStartupDiagnostics(extra: {
  preloadPath: string
  rendererPath: string
  migrationsDir: string | null
  baselinePath: string | null
  databasePath: string
}): void {
  const lines = [
    `version=${app.getVersion()}`,
    `isPackaged=${app.isPackaged}`,
    `appPath=${app.getAppPath()}`,
    `resourcesPath=${process.resourcesPath}`,
    `userData=${app.getPath('userData')}`,
    `execPath=${process.execPath}`,
    `cwd=${process.cwd()}`,
    `preload=${extra.preloadPath} exists=${fs.existsSync(extra.preloadPath)}`,
    `renderer=${extra.rendererPath} exists=${fs.existsSync(extra.rendererPath)}`,
    `migrations=${extra.migrationsDir ?? 'yok'} exists=${extra.migrationsDir ? fs.existsSync(extra.migrationsDir) : false}`,
    `baseline=${extra.baselinePath ?? 'yok'} exists=${extra.baselinePath ? fs.existsSync(extra.baselinePath) : false}`,
    `database=${extra.databasePath}`
  ]
  for (const l of lines) logInfo('startup-diag', l)
}
