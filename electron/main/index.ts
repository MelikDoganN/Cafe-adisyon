import { app, BrowserWindow, dialog, protocol, net } from 'electron'
import { join, normalize } from 'path'
import { pathToFileURL } from 'url'
import fs from 'fs'
import { initDatabase, disconnectDatabase, getImagesDir, getDbPathDiagnostics } from './db'
import { registerIpcHandlers } from './ipc'
import { logError, logInfo, logStartupDiagnostics } from './logger'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-img',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true }
  }
])

const isDev = !app.isPackaged
let mainWindow: BrowserWindow | null = null

function preloadScriptPath(): string {
  return join(__dirname, '../preload/index.js')
}

function rendererHtmlPath(): string {
  return join(__dirname, '../renderer/index.html')
}

async function createWindow(): Promise<void> {
  const preloadPath = preloadScriptPath()
  if (!fs.existsSync(preloadPath)) {
    logError('startup-preload', new Error(`Preload bulunamadı: ${preloadPath}`))
    throw new Error(`Preload dosyası bulunamadı: ${preloadPath}`)
  }

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1280,
    minHeight: 720,
    show: true,
    title: 'Kafe Sanatt — Adisyon & Kasa',
    backgroundColor: '#EDF3F8',
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    logError('startup-window', new Error(`did-fail-load ${code} ${desc} ${url}`))
  })

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    logError('startup-window', new Error(`render-process-gone ${details.reason}`))
  })

  mainWindow.webContents.on('preload-error', (_e, preloadPathErr, err) => {
    logError('startup-preload', new Error(`preload-error ${preloadPathErr}: ${err.message}`))
  })

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    await mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    const htmlPath = rendererHtmlPath()
    if (!fs.existsSync(htmlPath)) {
      throw new Error(`Renderer bulunamadı: ${htmlPath}`)
    }
    await mainWindow.loadFile(htmlPath)
  }
}

function createBootSplash(): BrowserWindow {
  const splash = new BrowserWindow({
    width: 480,
    height: 240,
    frame: false,
    resizable: false,
    show: true,
    backgroundColor: '#EDF3F8',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  })
  const html = encodeURIComponent(`<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;height:100vh;font-family:Segoe UI,sans-serif;background:#EDF3F8;color:#1e293b">
  <div style="text-align:center"><div style="font-size:18px;font-weight:600;margin-bottom:8px">Kafe Sanatt</div>
  <div style="font-size:13px;color:#64748b">Veritabanı hazırlanıyor…</div></div></body></html>`)
  void splash.loadURL(`data:text/html;charset=utf-8,${html}`)
  return splash
}

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    try {
      protocol.handle('local-img', (request) => {
        try {
          const url = new URL(request.url)
          const rawName = decodeURIComponent(url.pathname.replace(/^\//, ''))
          const fileName = rawName.split(/[/\\]/).pop() || ''
          if (!fileName || fileName.includes('..')) {
            return new Response('Forbidden', { status: 403 })
          }
          const imagesRoot = normalize(getImagesDir())
          const resolved = normalize(join(imagesRoot, fileName))
          const rootWithSep = imagesRoot.endsWith('\\') || imagesRoot.endsWith('/')
            ? imagesRoot
            : imagesRoot + (process.platform === 'win32' ? '\\' : '/')
          const rootCmp = imagesRoot.toLowerCase()
          const resolvedCmp = resolved.toLowerCase()
          if (resolvedCmp !== rootCmp && !resolvedCmp.startsWith(rootWithSep.toLowerCase())) {
            return new Response('Forbidden', { status: 403 })
          }
          if (!fs.existsSync(resolved)) {
            return new Response('Not Found', { status: 404 })
          }
          return net.fetch(pathToFileURL(resolved).toString())
        } catch {
          return new Response('Bad Request', { status: 400 })
        }
      })

      logInfo('app', 'Uygulama başlatılıyor')
      const dbDiag = getDbPathDiagnostics()
      logStartupDiagnostics({
        preloadPath: preloadScriptPath(),
        rendererPath: rendererHtmlPath(),
        migrationsDir: dbDiag.migrationsDir,
        baselinePath: dbDiag.baselinePath,
        databasePath: dbDiag.databasePath
      })
      const splash = createBootSplash()
      let prisma
      try {
        prisma = await initDatabase()
        logInfo('startup-diag', 'Prisma başlatma: ok')
      } catch (dbErr) {
        if (!splash.isDestroyed()) splash.close()
        logError('startup-db', dbErr)
        const detail =
          dbErr instanceof Error ? dbErr.message.slice(0, 400) : String(dbErr).slice(0, 400)
        dialog.showErrorBox(
          'Başlatma Hatası',
          `Veritabanı başlatılamadı.\n\n${detail}\n\nUygulamayı kapatıp yeniden açın. Sorun sürerse son yedekten geri yüklemeyi deneyin.`
        )
        app.quit()
        return
      }

      registerIpcHandlers(prisma)
      const { startBackupScheduler } = await import('./services/backup-scheduler')
      startBackupScheduler(prisma)

      try {
        await createWindow()
        if (!splash.isDestroyed()) splash.close()
      } catch (winErr) {
        if (!splash.isDestroyed()) splash.close()
        logError('startup-window', winErr)
        const detail =
          winErr instanceof Error ? winErr.message.slice(0, 400) : String(winErr).slice(0, 400)
        const isDevUrl =
          !app.isPackaged &&
          /ERR_CONNECTION_REFUSED|localhost:5173|ELECTRON_RENDERER_URL/i.test(detail)
        dialog.showErrorBox(
          'Başlatma Hatası',
          isDevUrl
            ? 'Arayüz yüklenemedi (geliştirme sunucusu kapalı).\n\nTerminalde `npm run dev` ile yeniden başlatın.\nVeritabanınız bozulmuş olmayabilir.'
            : `Arayüz yüklenemedi.\n\n${detail}`
        )
        app.quit()
        return
      }

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) void createWindow()
      })
    } catch (err) {
      logError('startup', err)
      const detail = err instanceof Error ? err.message.slice(0, 400) : String(err).slice(0, 400)
      dialog.showErrorBox('Başlatma Hatası', `Uygulama başlatılamadı.\n\n${detail}`)
      app.quit()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    void disconnectDatabase()
  })
}

process.on('uncaughtException', (err) => {
  logError('uncaughtException', err)
})

process.on('unhandledRejection', (err) => {
  logError('unhandledRejection', err)
})
