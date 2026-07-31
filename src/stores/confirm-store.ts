import { create } from 'zustand'

export type ConfirmRequest = {
  title: string
  description?: string
  /** Display amount e.g. "150,00 ₺" */
  amountLabel?: string
  entityLabel?: string
  paymentMethodLabel?: string
  /** Require non-empty reason before confirm */
  requireReason?: boolean
  reasonLabel?: string
  reasonPlaceholder?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'destructive'
}

type ConfirmState = {
  open: boolean
  request: ConfirmRequest | null
  reason: string
  loading: boolean
  resolve: ((value: { confirmed: boolean; reason?: string }) => void) | null
  openConfirm: (req: ConfirmRequest) => Promise<{ confirmed: boolean; reason?: string }>
  setReason: (reason: string) => void
  cancel: () => void
  confirm: () => Promise<void>
  setLoading: (loading: boolean) => void
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  open: false,
  request: null,
  reason: '',
  loading: false,
  resolve: null,
  openConfirm: (req) =>
    new Promise((resolve) => {
      set({
        open: true,
        request: req,
        reason: '',
        loading: false,
        resolve
      })
    }),
  setReason: (reason) => set({ reason }),
  cancel: () => {
    const { resolve, loading } = get()
    if (loading) return
    resolve?.({ confirmed: false })
    set({ open: false, request: null, reason: '', resolve: null, loading: false })
  },
  confirm: async () => {
    const { request, reason, resolve, loading } = get()
    if (!request || loading) return
    if (request.requireReason && !reason.trim()) return
    set({ loading: true })
    resolve?.({ confirmed: true, reason: reason.trim() || undefined })
    set({ open: false, request: null, reason: '', resolve: null, loading: false })
  },
  setLoading: (loading) => set({ loading })
}))

/** Imperative confirm helper for pages. */
export function confirmAction(req: ConfirmRequest): Promise<{ confirmed: boolean; reason?: string }> {
  return useConfirmStore.getState().openConfirm(req)
}
