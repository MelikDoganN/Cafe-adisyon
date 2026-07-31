import * as React from 'react'
import { cn } from '@/lib/utils'

type Props = {
  children: React.ReactNode
  /** POS tam genişlik (masalar / hızlı satış) */
  fullBleed?: boolean
  className?: string
}

/** Yönetim ekranları: max 1560px ortalı; POS: fullBleed */
export function PageShell({ children, fullBleed, className }: Props) {
  return (
    <div
      className={cn(
        fullBleed ? 'h-full w-full' : 'mx-auto w-full max-w-[1560px] space-y-4 px-0',
        className
      )}
    >
      {children}
    </div>
  )
}

type HeaderProps = {
  title: string
  description?: string
  actions?: React.ReactNode
  meta?: React.ReactNode
  className?: string
}

export function PageHeader({ title, description, actions, meta, className }: HeaderProps) {
  return (
    <div
      className={cn(
        'flex min-h-[72px] flex-wrap items-center justify-between gap-3',
        className
      )}
    >
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-navy">{title}</h1>
        {description ? (
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        ) : null}
        {meta ? <div className="mt-1 text-xs text-muted-foreground">{meta}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
