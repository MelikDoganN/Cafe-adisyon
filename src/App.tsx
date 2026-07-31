import * as React from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAppStore } from '@/stores/app-store'
import { Toaster } from '@/components/ui/toaster'
import { ConfirmDialogHost } from '@/components/ui/confirm-dialog'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { AppLayout } from '@/components/layout/AppLayout'
import { SetupWizard } from '@/pages/SetupWizard'
import { LoginPage } from '@/pages/LoginPage'
import { TablesPage } from '@/pages/TablesPage'
import { ProductsPage } from '@/pages/ProductsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import {
  BackupPage,
  CashPage,
  CustomersPage,
  DayEndPage,
  ReportsPage
} from '@/pages/OtherPages'
import { QuickSalePage } from '@/pages/QuickSalePage'

function BootScreen({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center bg-background text-muted-foreground">
      {message}
    </div>
  )
}

function AppRoutes() {
  const ready = useAppStore((s) => s.ready)
  const status = useAppStore((s) => s.status)
  const user = useAppStore((s) => s.user)
  const bootError = useAppStore((s) => s.bootError)
  const bootstrap = useAppStore((s) => s.bootstrap)

  React.useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  if (!ready) return <BootScreen message="Sistem hazırlanıyor..." />
  if (bootError) return <BootScreen message={bootError} />
  if (!status?.setupCompleted) return <SetupWizard />
  if (!user) return <LoginPage />

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/masalar" replace />} />
        <Route path="masalar" element={<TablesPage />} />
        <Route path="hizli-satis" element={<QuickSalePage />} />
        <Route path="urunler" element={<ProductsPage />} />
        <Route path="kategoriler" element={<Navigate to="/urunler" replace />} />
        <Route path="cariler" element={<CustomersPage />} />
        <Route path="kasa" element={<CashPage />} />
        <Route path="gun-sonu" element={<DayEndPage />} />
        <Route path="raporlar" element={<ReportsPage />} />
        <Route path="kullanicilar" element={<Navigate to="/masalar" replace />} />
        <Route path="ayarlar" element={<SettingsPage />} />
        <Route path="yedekleme" element={<BackupPage />} />
        <Route path="*" element={<Navigate to="/masalar" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <Toaster>
        <HashRouter>
          <ConfirmDialogHost />
          <AppRoutes />
        </HashRouter>
      </Toaster>
    </ErrorBoundary>
  )
}
