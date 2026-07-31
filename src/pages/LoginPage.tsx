import * as React from 'react'
import { Coffee, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useToast } from '@/components/ui/toaster'
import { useAppStore } from '@/stores/app-store'

export function LoginPage() {
  const { toast } = useToast()
  const setUser = useAppStore((s) => s.setUser)
  const status = useAppStore((s) => s.status)
  const [password, setPassword] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password.trim()) {
      toast({ title: 'PIN gerekli', variant: 'destructive' })
      return
    }
    setBusy(true)
    try {
      const res = await window.api.auth.login({ password: password.trim() })
      if (!res.ok) {
        toast({ title: 'Giriş başarısız', description: res.error, variant: 'destructive' })
        return
      }
      setUser(res.data.user)
      toast({ title: 'Hoş geldiniz', variant: 'success' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="app-main-surface flex h-full items-center justify-center p-6">
      <Card className="w-full max-w-md shadow-lift">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary text-white">
            <Coffee className="h-8 w-8" />
          </div>
          <CardTitle className="text-2xl">{status?.businessName ?? 'Kafe Sanatt'}</CardTitle>
          <CardDescription>Uygulama PIN’inizi girin</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="pin">Uygulama şifresi</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
                <Input
                  id="pin"
                  className="pl-10"
                  type="password"
                  autoFocus
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </div>
            <Button type="submit" className="w-full" size="xl" disabled={busy}>
              {busy ? 'Kontrol ediliyor...' : 'Devam Et'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
