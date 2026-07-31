import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type BadgeProps = HTMLAttributes<HTMLDivElement> & {
  variant?: 'default' | 'success' | 'warning' | 'info' | 'destructive' | 'secondary' | 'purple'
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold',
        variant === 'default' && 'bg-primary text-primary-foreground',
        variant === 'success' && 'bg-success/15 text-success',
        variant === 'warning' && 'bg-warning/15 text-warning',
        variant === 'info' && 'bg-info/15 text-info',
        variant === 'destructive' && 'bg-destructive/15 text-destructive',
        variant === 'secondary' && 'bg-secondary text-secondary-foreground',
        variant === 'purple' && 'bg-purple-100 text-purple-700',
        className
      )}
      {...props}
    />
  )
}
