import * as React from 'react'
import { Coffee, ChevronRight, ChevronLeft, Check, ImagePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/components/ui/toaster'
import { useAppStore } from '@/stores/app-store'

type AreaDraft = { name: string; tableCount: number }

export function SetupWizard() {
  const { toast } = useToast()
  const bootstrap = useAppStore((s) => s.bootstrap)
  const setUser = useAppStore((s) => s.setUser)
  const setStatus = useAppStore((s) => s.setStatus)
  const [step, setStep] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [businessName, setBusinessName] = React.useState('')
  const [phone, setPhone] = React.useState('')
  const [address, setAddress] = React.useState('')
  const [logoPath, setLogoPath] = React.useState<string | null>(null)
  const [receiptHeader, setReceiptHeader] = React.useState('')
  const [receiptFooter, setReceiptFooter] = React.useState('Afiyet olsun!')
  const [paperWidth, setPaperWidth] = React.useState<58 | 80>(80)
  const [printers, setPrinters] = React.useState<string[]>([])
  const [defaultPrinter, setDefaultPrinter] = React.useState('')
  const [areas, setAreas] = React.useState<AreaDraft[]>([
    { name: 'Salon', tableCount: 10 },
    { name: 'Bahçe', tableCount: 5 }
  ])
  const [pinEnabled, setPinEnabled] = React.useState(false)
  const [pin, setPin] = React.useState('')
  const [installDemoData, setInstallDemoData] = React.useState(true)

  React.useEffect(() => {
    void (async () => {
      const pr = await window.api.print.listPrinters()
      if (pr.ok) setPrinters(pr.data as string[])
    })()
  }, [])

  const next = () => {
    if (step === 0 && businessName.trim().length < 2) {
      toast({ title: 'İşletme adı gerekli', variant: 'destructive' })
      return
    }
    if (step === 2) {
      const validAreas = areas.filter((a) => a.name.trim())
      if (validAreas.length === 0) {
        toast({ title: 'En az bir alan gerekli', variant: 'destructive' })
        return
      }
      if (pinEnabled && pin.trim().length < 4) {
        toast({ title: 'PIN en az 4 karakter olmalı', variant: 'destructive' })
        return
      }
    }
    setStep((s) => Math.min(2, s + 1))
  }

  const pickLogo = async () => {
    const res = await window.api.setup.pickLogo()
    if (!res.ok) {
      if (res.error !== 'Logo seçilmedi.') {
        toast({ title: 'Logo seçilemedi', description: res.error, variant: 'destructive' })
      }
      return
    }
    setLogoPath((res.data as { logoPath: string }).logoPath)
    toast({ title: 'Logo seçildi', variant: 'success' })
  }

  const onSubmit = async () => {
    const validAreas = areas
      .filter((a) => a.name.trim())
      .map((a) => ({ name: a.name.trim(), tableCount: Math.max(0, Number(a.tableCount) || 0) }))
    if (businessName.trim().length < 2) {
      toast({ title: 'İşletme adı gerekli', variant: 'destructive' })
      return
    }
    if (validAreas.length === 0) {
      toast({ title: 'En az bir alan gerekli', variant: 'destructive' })
      return
    }
    if (pinEnabled && pin.trim().length < 4) {
      toast({ title: 'PIN en az 4 karakter olmalı', variant: 'destructive' })
      return
    }

    setBusy(true)
    try {
      const res = await window.api.setup.complete({
        businessName: businessName.trim(),
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        currency: 'TRY',
        receiptHeader: receiptHeader.trim() || businessName.trim(),
        receiptFooter: receiptFooter.trim() || 'Afiyet olsun!',
        paperWidth,
        defaultPrinter: defaultPrinter || undefined,
        logoPath: logoPath || undefined,
        pinEnabled,
        pin: pinEnabled ? pin.trim() : undefined,
        areas: validAreas,
        installDemoData
      })
      if (!res.ok) {
        toast({ title: 'Kurulum başarısız', description: res.error, variant: 'destructive' })
        return
      }
      setUser(res.data.user)
      const status = await window.api.app.getStatus()
      if (status.ok) setStatus(status.data)
      toast({ title: 'Kurulum tamamlandı', description: 'Masalar ekranına yönlendiriliyorsunuz.', variant: 'success' })
      await bootstrap()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-main-surface flex h-full items-center justify-center p-6">
      <Card className="w-full max-w-3xl shadow-lift">
        <CardHeader className="rounded-t-lg border-b bg-primary text-primary-foreground">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/15">
              <Coffee className="h-7 w-7" />
            </div>
            <div>
              <CardTitle className="text-2xl text-white">Kafe Sanatt Kurulum</CardTitle>
              <CardDescription className="text-white/75">
                Tek panel adisyon sisteminizi birkaç adımda hazırlayın
              </CardDescription>
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            {['İşletme', 'Fiş & Yazıcı', 'Alanlar & PIN'].map((label, i) => (
              <div
                key={label}
                className={`flex-1 rounded-md px-3 py-2 text-center text-xs font-semibold ${
                  i === step ? 'bg-white text-primary' : i < step ? 'bg-white/25' : 'bg-white/10'
                }`}
              >
                {i < step ? <Check className="mx-auto mb-1 h-3.5 w-3.5" /> : null}
                {label}
              </div>
            ))}
          </div>
        </CardHeader>
        <CardContent className="p-6">
          <div className="space-y-5">
            {step === 0 && (
              <div className="grid grid-cols-2 gap-4">
                <Field label="İşletme adı *">
                  <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Örn. Sanatt Kafe" />
                </Field>
                <Field label="Telefon">
                  <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xx xxx xx xx" />
                </Field>
                <div className="col-span-2">
                  <Field label="Adres">
                    <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Mahalle, ilçe, il" />
                  </Field>
                </div>
                <div className="col-span-2">
                  <Field label="Logo (isteğe bağlı)">
                    <div className="flex items-center gap-3">
                      <Button type="button" variant="outline" onClick={() => void pickLogo()}>
                        <ImagePlus className="h-4 w-4" /> Logo Seç
                      </Button>
                      <span className="truncate text-sm text-muted-foreground">
                        {logoPath ? logoPath.split(/[/\\]/).pop() : 'Seçilmedi'}
                      </span>
                    </div>
                  </Field>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="grid grid-cols-2 gap-4">
                <Field label="Para birimi">
                  <Input value="TRY — Türk Lirası" disabled />
                </Field>
                <Field label="Fiş başlığı">
                  <Input
                    value={receiptHeader}
                    onChange={(e) => setReceiptHeader(e.target.value)}
                    placeholder="Boş bırakılırsa işletme adı kullanılır"
                  />
                </Field>
                <Field label="Fiş alt notu">
                  <Input value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} />
                </Field>
                <Field label="Varsayılan yazıcı">
                  <select
                    className="h-11 w-full rounded-xl border bg-card px-3"
                    value={defaultPrinter}
                    onChange={(e) => setDefaultPrinter(e.target.value)}
                  >
                    <option value="">Sistem varsayılanı</option>
                    {printers.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="col-span-2">
                  <Label className="mb-2 block">Termal yazıcı kâğıt genişliği</Label>
                  <div className="flex gap-3">
                    {[58, 80].map((w) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setPaperWidth(w as 58 | 80)}
                        className={`flex-1 rounded-xl border-2 px-4 py-4 text-center font-semibold transition ${
                          paperWidth === w ? 'border-primary bg-primary/5 text-primary' : 'border-border bg-card'
                        }`}
                      >
                        {w} mm
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Başlangıç alanları ve masa sayıları</Label>
                  {areas.map((a, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_120px_auto] gap-2">
                      <Input
                        value={a.name}
                        onChange={(e) => {
                          const next = [...areas]
                          next[idx] = { ...next[idx], name: e.target.value }
                          setAreas(next)
                        }}
                        placeholder="Alan adı"
                      />
                      <Input
                        type="number"
                        min={0}
                        value={a.tableCount}
                        onChange={(e) => {
                          const next = [...areas]
                          next[idx] = { ...next[idx], tableCount: Number(e.target.value) }
                          setAreas(next)
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={areas.length <= 1}
                        onClick={() => setAreas(areas.filter((_, i) => i !== idx))}
                      >
                        Sil
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAreas([...areas, { name: '', tableCount: 5 }])}
                  >
                    Alan Ekle
                  </Button>
                </div>

                <label className="flex items-center gap-3 rounded-xl border bg-secondary/50 px-4 py-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={pinEnabled}
                    onChange={(e) => setPinEnabled(e.target.checked)}
                  />
                  <span className="text-sm font-medium">Uygulama açılışında PIN iste</span>
                </label>
                {pinEnabled ? (
                  <Field label="Uygulama PIN’i *">
                    <Input
                      type="password"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      autoComplete="new-password"
                    />
                  </Field>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    PIN kapalıysa uygulama doğrudan Masalar ekranına açılır.
                  </p>
                )}

                <label className="flex items-center gap-3 rounded-xl border bg-secondary/50 px-4 py-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={installDemoData}
                    onChange={(e) => setInstallDemoData(e.target.checked)}
                  />
                  <span className="text-sm font-medium">Örnek ürün kategorilerini yükle</span>
                </label>
              </div>
            )}

            <div className="flex justify-between border-t pt-5">
              <Button type="button" variant="outline" disabled={step === 0 || busy} onClick={() => setStep((s) => s - 1)}>
                <ChevronLeft className="h-4 w-4" />
                Geri
              </Button>
              {step < 2 ? (
                <Button type="button" onClick={next}>
                  İleri
                  <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="button" size="lg" disabled={busy} onClick={() => void onSubmit()}>
                  {busy ? 'Kuruluyor...' : 'Kurulumu Tamamla'}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  )
}
