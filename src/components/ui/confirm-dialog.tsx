import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useConfirmStore } from '@/stores/confirm-store'
import { cn } from '@/lib/utils'

export function ConfirmDialogHost() {
  const open = useConfirmStore((s) => s.open)
  const request = useConfirmStore((s) => s.request)
  const reason = useConfirmStore((s) => s.reason)
  const loading = useConfirmStore((s) => s.loading)
  const setReason = useConfirmStore((s) => s.setReason)
  const cancel = useConfirmStore((s) => s.cancel)
  const confirm = useConfirmStore((s) => s.confirm)

  if (!request) return null

  const reasonOk = !request.requireReason || reason.trim().length > 0
  const destructive = request.variant === 'destructive'

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) cancel()
      }}
    >
      <DialogContent className="max-w-md" onPointerDownOutside={(e) => loading && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{request.title}</DialogTitle>
          {request.description ? (
            <DialogDescription className="whitespace-pre-line">{request.description}</DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="space-y-2 rounded-xl border border-border bg-secondary/40 px-3 py-3 text-sm">
          {request.entityLabel ? (
            <Row label="İlgili" value={request.entityLabel} />
          ) : null}
          {request.amountLabel ? (
            <Row label="Tutar" value={request.amountLabel} mono />
          ) : null}
          {request.paymentMethodLabel ? (
            <Row label="Ödeme" value={request.paymentMethodLabel} />
          ) : null}
        </div>

        {request.requireReason ? (
          <div className="space-y-1.5">
            <Label>{request.reasonLabel ?? 'Sebep *'}</Label>
            <Input
              autoFocus
              value={reason}
              disabled={loading}
              placeholder={request.reasonPlaceholder ?? 'İşlem sebebini yazın'}
              onChange={(e) => setReason(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && reasonOk) void confirm()
              }}
            />
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={cancel} disabled={loading} className="pressable">
            {request.cancelLabel ?? 'Vazgeç'}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            disabled={loading || !reasonOk}
            className="pressable"
            onClick={() => void confirm()}
          >
            {loading ? 'İşleniyor...' : request.confirmLabel ?? 'İşlemi Onayla'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className={cn('text-right font-medium text-foreground', mono && 'font-mono')}>{value}</span>
    </div>
  )
}
