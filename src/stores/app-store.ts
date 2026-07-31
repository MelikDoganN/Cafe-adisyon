import { create } from 'zustand'
import type { AppStatus, PublicUser } from '@shared/types'

type AppState = {
  ready: boolean
  status: AppStatus | null
  user: PublicUser | null
  bootError: string | null
  setReady: (v: boolean) => void
  setStatus: (s: AppStatus | null) => void
  setUser: (u: PublicUser | null) => void
  setBootError: (e: string | null) => void
  bootstrap: () => Promise<void>
  refreshStatus: () => Promise<void>
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  status: null,
  user: null,
  bootError: null,
  setReady: (ready) => set({ ready }),
  setStatus: (status) => set({ status }),
  setUser: (user) => set({ user }),
  setBootError: (bootError) => set({ bootError }),
  refreshStatus: async () => {
    const statusRes = await window.api.app.getStatus()
    if (statusRes.ok) set({ status: statusRes.data })
  },
  bootstrap: async () => {
    try {
      const statusRes = await window.api.app.getStatus()
      if (!statusRes.ok) {
        set({ bootError: statusRes.error, ready: true })
        return
      }
      set({ status: statusRes.data })

      if (statusRes.data.setupCompleted) {
        const userRes = await window.api.auth.currentUser()
        if (userRes.ok && userRes.data) {
          set({ user: userRes.data })
        } else if (!statusRes.data.pinEnabled) {
          const ensured = await window.api.auth.ensureSession()
          if (ensured.ok) set({ user: (ensured.data as { user: PublicUser }).user })
        }
      }

      // Re-read user after ensure
      if (get().status?.setupCompleted && !get().user && !get().status?.pinEnabled) {
        const again = await window.api.auth.ensureSession()
        if (again.ok) set({ user: (again.data as { user: PublicUser }).user })
      }

      set({ ready: true, bootError: null })
    } catch {
      set({
        bootError: 'Uygulama başlatılırken bir hata oluştu.',
        ready: true
      })
    }
  }
}))
