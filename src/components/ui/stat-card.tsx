import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

type Tone = 'violet' | 'teal' | 'blue' | 'gold' | 'rose' | 'coral' | 'navy'

type Props = {
  label: string
  value: string
  hint?: string
  tone?: Tone
  icon?: React.ReactNode
  className?: string
  onClick?: () => void
  'aria-label'?: string
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'navy',
  icon,
  className,
  onClick,
  'aria-label': ariaLabel
}: Props) {
  const body = (
    <div className="flex items-start gap-3">
      {icon ? (
        <div className="stat-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <div className="text-xs font-medium text-muted-foreground">{label}</div>
          {onClick ? <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" /> : null}
        </div>
        <div className="stat-amount mt-1 font-mono text-xl font-bold tabular-nums">{value}</div>
        {hint ? <div className="mt-0.5 text-[11px] text-faint">{hint}</div> : null}
      </div>
    </div>
  )

  const classes = cn(
    `stat-${tone}`,
    'rounded-[14px] border p-4 shadow-soft text-left',
    onClick
      ? 'cursor-pointer transition-all duration-150 cafe-ease hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      : 'card-lift',
    className
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? `${label} detayını aç`}
        className={classes}
      >
        {body}
      </button>
    )
  }

  return <div className={classes}>{body}</div>
}
