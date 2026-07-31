import * as React from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { formatDateTime } from '@shared/datetime'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/toaster'
import { useAppStore } from '@/stores/app-store'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'
import type { ThemeMode } from '@/lib/theme'

type PrintStatus = {
  lastJob: {
    status: string
    printerName?: string | null
    saleNumber?: string | null
    errorMessage?: string | null
  } | null
}

export function SettingsPage() {
  const { toast } = useToast()
  const refreshStatus = useAppStore((s) => s.refreshStatus)
  const { mode, setMode, resolved } = useTheme()
  const [business, setBusiness] = React.useState({
    name: '',
    phone: '',
    address: '',
    receiptHeader: '',
    receiptFooter: '',
    paperWidth: 80
  })
  const [settings, setSettings] = React.useState<Record<string, string>>({})
  const [printers, setPrinters] = React.useState<string[]>([])
  const [printStatus, setPrintStatus] = React.useState<PrintStatus | null>(null)
  const [dbPath, setDbPath] = React.useState('')
  const [version, setVersion] = React.useState('')
  const [newPin, setNewPin] = React.useState('')
  const [currentPin, setCurrentPin] = React.useState('')

  const loadPrintStatus = React.useCallback(async () => {
    const res = await window.api.print.status()
    if (res.ok) setPrintStatus(res.data as PrintStatus)
  }, [])

  React.useEffect(() => {
    void (async () => {
      const res = await window.api.settings.get()
      if (res.ok) {
        const data = res.data as {
          business: {
            name?: string
            phone?: string
            address?: string
            receiptHeader?: string
            receiptFooter?: string
            paperWidth?: number
          }
          settings: Record<string, string>
          dbPath: string
        }
        if (data.business) {
          setBusiness({
            name: data.business.name ?? '',
            phone: data.business.phone ?? '',
            address: data.business.address ?? '',
            receiptHeader: data.business.receiptHeader ?? '',
            receiptFooter: data.business.receiptFooter ?? '',
            paperWidth: data.business.paperWidth ?? 80
          })
        }
        const nextSettings = data.settings ?? {}
        setSettings(nextSettings)
        setDbPath(data.dbPath)
      }
      const v = await window.api.app.getVersion()
      if (v.ok) setVersion((v.data as { version: string }).version)
      const pr = await window.api.print.listPrinters()
      if (pr.ok) setPrinters(pr.data as string[])
      await loadPrintStatus()
    })()
  }, [loadPrintStatus])

  const save = async () => {
    const payload = { ...settings, 'ui.theme': mode }
    const res = await window.api.settings.update({
      business: {
        name: business.name,
        phone: business.phone,
        address: business.address,
        receiptHeader: business.receiptHeader,
        receiptFooter: business.receiptFooter,
        paperWidth: business.paperWidth
      },
      settings: payload
    })
    if (!res.ok) {
      toast({ title: 'Hata', description: res.error, variant: 'destructive' })
      return
    }
    await refreshStatus()
    toast({ title: 'Ayarlar kaydedildi', variant: 'success' })
  }

  const setSetting = (key: string, value: string) =>
    setSettings((prev) => ({ ...prev, [key]: value }))

  const changePin = async () => {
    if (newPin.trim().length < 4) {
      toast({ title: 'Yeni PIN en az 4 karakter olmalı', variant: 'destructive' })
      return
    }
    const pinWasOn = settings['auth.pinEnabled'] === 'true'
    const res = await window.api.auth.changePassword({
      currentPassword: pinWasOn ? currentPin : undefined,
      newPassword: newPin.trim(),
      allowWithoutCurrent: !pinWasOn
    })
    if (!res.ok) {
      toast({ title: 'PIN değiştirilemedi', description: res.error, variant: 'destructive' })
      return
    }
    setNewPin('')
    setCurrentPin('')
    toast({ title: 'Uygulama şifresi güncellendi', variant: 'success' })
  }

  const themeOptions: Array<{
    id: ThemeMode
    label: string
    hint: string
    icon: typeof Sun
  }> = [
    { id: 'light', label: 'Açık', hint: 'Gündüz / parlak ortam', icon: Sun },
    { id: 'dark', label: 'Koyu', hint: 'Akşam / loş ortam', icon: Moon },
    { id: 'system', label: 'Sistem', hint: 'Windows temasına uy', icon: Monitor }
  ]

  return (
    <div className="mx-auto max-w-4xl space-y-4 overflow-auto pb-8">
      <Card>
        <CardHeader>
          <CardTitle>Görünüm</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Aktif: {resolved === 'dark' ? 'Koyu tema' : 'Açık tema'}
            {mode === 'system' ? ' (sistem)' : ''}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {themeOptions.map((opt) => {
              const active = mode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setMode(opt.id)
                    setSetting('ui.theme', opt.id)
                  }}
                  className={cn(
                    'flex items-start gap-3 rounded-[14px] border p-4 text-left transition-all duration-150',
                    'hover:-translate-y-0.5 hover:shadow-soft active:scale-[0.99]',
                    active
                      ? 'border-primary bg-accent-soft/40 ring-2 ring-primary/30'
                      : 'border-border bg-secondary/40'
                  )}
                  aria-pressed={active}
                >
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      active ? 'bg-primary text-white' : 'bg-card text-navy'
                    )}
                  >
                    <opt.icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold text-navy">{opt.label}</div>
                    <div className="text-xs text-muted-foreground">{opt.hint}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>İşletme Bilgileri</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          {(
            [
              ['name', 'İşletme adı'],
              ['phone', 'Telefon'],
              ['address', 'Adres'],
              ['receiptHeader', 'Fiş başlığı'],
              ['receiptFooter', 'Fiş alt notu']
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="space-y-2">
              <Label>{label}</Label>
              <Input
                value={String(business[key] ?? '')}
                onChange={(e) => setBusiness({ ...business, [key]: e.target.value })}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Uygulama Güvenliği</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Açılışta PIN iste</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings['auth.pinEnabled'] ?? 'false'}
              onChange={(e) => setSetting('auth.pinEnabled', e.target.value)}
            >
              <option value="false">Kapalı (doğrudan Masalar)</option>
              <option value="true">Açık</option>
            </select>
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-4 rounded-xl border border-dashed p-4">
            <div className="space-y-2">
              <Label>Mevcut PIN (açıksa)</Label>
              <Input type="password" value={currentPin} onChange={(e) => setCurrentPin(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Yeni uygulama şifresi</Label>
              <Input type="password" value={newPin} onChange={(e) => setNewPin(e.target.value)} />
            </div>
            <Button className="col-span-2 w-fit" variant="outline" onClick={() => void changePin()}>
              Uygulama Şifresini Değiştir
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Yazıcı</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Windows yazıcısı</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.defaultPrinter ?? ''}
              onChange={(e) => setSetting('defaultPrinter', e.target.value)}
            >
              <option value="">Sistem varsayılanı</option>
              {printers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                const pr = await window.api.print.listPrinters()
                if (pr.ok) {
                  setPrinters(pr.data as string[])
                  toast({ title: 'Yazıcı listesi güncellendi', variant: 'success' })
                }
              }}
            >
              Listeyi Yenile
            </Button>
          </div>
          <div className="space-y-2">
            <Label>Kâğıt genişliği</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={business.paperWidth}
              onChange={(e) => setBusiness({ ...business, paperWidth: Number(e.target.value) })}
            >
              <option value={80}>80 mm</option>
              <option value={58}>58 mm</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label>Ödeme sonrası otomatik fiş</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.autoPrintReceipt ?? 'true'}
              onChange={(e) => setSetting('autoPrintReceipt', e.target.value)}
            >
              <option value="true">Açık</option>
              <option value="false">Kapalı</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label>Sessiz yazdırma</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.silentPrint ?? 'true'}
              onChange={(e) => setSetting('silentPrint', e.target.value)}
            >
              <option value="true">Açık (pencere yok)</option>
              <option value="false">Kapalı</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label>Fiş kopya sayısı</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.receiptCopies ?? '1'}
              onChange={(e) => setSetting('receiptCopies', e.target.value)}
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </div>
          <div className="flex flex-col justify-end gap-2">
            <Button
              variant="outline"
              onClick={async () => {
                const res = await window.api.print.test()
                if (!res.ok)
                  toast({ title: 'Yazdırılamadı', description: res.error, variant: 'destructive' })
                else toast({ title: 'Test fişi gönderildi', variant: 'success' })
                void loadPrintStatus()
              }}
            >
              Test Fişi Yazdır
            </Button>
          </div>
          {printStatus ? (
            <div className="col-span-2 space-y-1 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
              <div>
                Son durum:{' '}
                <strong className="text-foreground">
                  {printStatus.lastJob
                    ? printStatus.lastJob.status === 'SUCCESS'
                      ? 'Başarılı'
                      : printStatus.lastJob.status === 'FAILED'
                        ? 'Başarısız'
                        : 'Bekliyor'
                    : 'Henüz yok'}
                </strong>
                {printStatus.lastJob?.saleNumber
                  ? ` · ${printStatus.lastJob.saleNumber}`
                  : ''}
              </div>
              {settings.lastPrintOkAt ? (
                <div>Son başarılı: {formatDateTime(settings.lastPrintOkAt)}</div>
              ) : null}
              {settings.lastPrintError ? (
                <div className="text-destructive">Son hata: {settings.lastPrintError}</div>
              ) : null}
              {printStatus.lastJob?.printerName ? (
                <div>Yazıcı: {printStatus.lastJob.printerName}</div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Otomatik Yedekleme</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Otomatik yedek</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.autoBackup ?? 'true'}
              onChange={(e) => setSetting('autoBackup', e.target.value)}
            >
              <option value="true">Açık</option>
              <option value="false">Kapalı</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label>Yedekleme saati (HH:mm)</Label>
            <Input
              value={settings.autoBackupHour ?? '03:00'}
              onChange={(e) => setSetting('autoBackupHour', e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              onClick={async () => {
                const res = await window.api.backup.create({})
                if (!res.ok) toast({ title: 'Yedek alınamadı', description: res.error, variant: 'destructive' })
                else toast({ title: 'Yedek alındı', variant: 'success' })
              }}
            >
              Şimdi Yedekle
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>İade ve İptal Güvenliği</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>İade ve iptalde uygulama PIN&apos;i sor</Label>
            <select
              className="h-11 w-full rounded-xl border bg-card px-3"
              value={settings.refundRequirePin ?? 'false'}
              onChange={(e) => setSetting('refundRequirePin', e.target.value)}
            >
              <option value="false">Kapalı</option>
              <option value="true">Açık</option>
            </select>
            <p className="text-xs text-muted-foreground">
              Açıksa ürün iadesi ve satış iptali onayından önce operatör PIN&apos;i sorulur.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sistem</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div>
            <span className="text-muted-foreground">Sürüm: </span>
            <span className="font-mono font-medium">{version || '1.0.5'}</span>
          </div>
          <div>
            <span className="text-muted-foreground">Veritabanı: </span>
            <span className="break-all font-mono text-xs">{dbPath}</span>
          </div>
          <div className="flex gap-2">
            <Button onClick={() => void save()}>Kaydet</Button>
            <Button variant="outline" onClick={() => void window.api.app.openPath('logs')}>
              Log klasörünü aç
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
