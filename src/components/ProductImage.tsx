import * as React from 'react'
import {
  CakeSlice,
  Coffee,
  CookingPot,
  CupSoda,
  Package,
  Utensils,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { isDarkResolved, subscribeTheme } from '@/lib/theme'

export type ProductImageVariant = 'card' | 'cart' | 'list' | 'detail'

type Props = {
  imageUrl?: string | null
  categoryName?: string | null
  categoryColor?: string | null
  variant?: ProductImageVariant
  className?: string
  alt?: string
  showInitials?: boolean
}

function categoryIcon(name?: string | null): LucideIcon {
  const n = (name || '').toLowerCase()
  if (
    n.includes('sıcak') ||
    n.includes('sicak') ||
    n.includes('kahve') ||
    n.includes('çay') ||
    n.includes('cay')
  ) {
    return Coffee
  }
  if (
    n.includes('soğuk') ||
    n.includes('soguk') ||
    n.includes('içecek') ||
    n.includes('icecek') ||
    n.includes('ayran') ||
    n.includes('su')
  ) {
    return CupSoda
  }
  if (n.includes('kahvalt') || n.includes('breakfast')) {
    return CookingPot
  }
  if (n.includes('tatlı') || n.includes('tatli') || n.includes('dessert') || n.includes('pasta')) {
    return CakeSlice
  }
  if (
    n.includes('yemek') ||
    n.includes('ana') ||
    n.includes('yiyecek') ||
    n.includes('ızgara') ||
    n.includes('izgara')
  ) {
    return Utensils
  }
  return Package
}

function mixSoft(hex?: string | null, dark = false): string {
  if (!hex || !hex.startsWith('#') || hex.length < 7) {
    return dark ? 'var(--image-placeholder)' : '#E8F0F7'
  }
  try {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    const mix = dark
      ? (c: number) => Math.round(c * 0.28 + 28 * 0.72)
      : (c: number) => Math.round(c * 0.16 + 245 * 0.84)
    return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`
  } catch {
    return dark ? 'var(--image-placeholder)' : '#E8F0F7'
  }
}

const variantShell: Record<ProductImageVariant, string> = {
  card: 'h-[148px] w-full rounded-[14px]',
  cart: 'h-12 w-12 min-h-[42px] min-w-[42px] shrink-0 rounded-[10px] border',
  list: 'h-10 w-10 shrink-0 rounded-[10px] border',
  detail: 'h-28 w-28 shrink-0 rounded-[12px] border'
}

const iconSize: Record<ProductImageVariant, number> = {
  card: 30,
  cart: 22,
  list: 20,
  detail: 32
}

/**
 * Ortak ürün görseli.
 * card: cover, kenardan kenara; cart/list/detail: contain.
 * Cache'den gelen görsellerde onLoad kaçarsa complete kontrolü ile stuck loading engellenir.
 */
export function ProductImage({
  imageUrl,
  categoryName,
  categoryColor,
  variant = 'card',
  className,
  alt = '',
  showInitials
}: Props) {
  const [phase, setPhase] = React.useState<'empty' | 'loading' | 'ready' | 'missing'>(
    imageUrl ? 'loading' : 'empty'
  )
  const [dark, setDark] = React.useState(() => isDarkResolved())
  const imgRef = React.useRef<HTMLImageElement | null>(null)

  React.useEffect(() => {
    setPhase(imageUrl ? 'loading' : 'empty')
  }, [imageUrl])

  React.useEffect(() => subscribeTheme(() => setDark(isDarkResolved())), [])

  // Cache'den anında complete olan img'lerde onLoad kaçabiliyor — senkron kontrol.
  React.useLayoutEffect(() => {
    if (!imageUrl) return
    const img = imgRef.current
    if (!img) return
    if (img.complete) {
      if (img.naturalWidth > 0) setPhase('ready')
      else setPhase('missing')
    }
  }, [imageUrl])

  const Icon = categoryIcon(categoryName)
  const initials = (alt || categoryName || '?').slice(0, 2).toUpperCase()
  const showPlaceholder = phase === 'empty' || phase === 'missing'
  const placeholderBg = mixSoft(categoryColor, dark)
  const iconColor =
    categoryColor && categoryColor.startsWith('#')
      ? categoryColor
      : dark
        ? '#8FA6BC'
        : '#5A7A94'
  const initialsVisible = showInitials ?? variant === 'card'
  const isCard = variant === 'card'
  const shellBg = phase === 'ready' ? 'var(--image-placeholder)' : placeholderBg

  return (
    <div
      className={cn('relative overflow-hidden', variantShell[variant], className)}
      style={{
        backgroundColor: shellBg,
        borderColor: isCard ? undefined : 'var(--image-placeholder-border)'
      }}
      aria-label={alt || undefined}
    >
      {phase === 'loading' ? (
        <div
          className="absolute inset-0 animate-pulse rounded-[inherit]"
          style={{ backgroundColor: 'var(--image-placeholder)' }}
        />
      ) : null}

      {showPlaceholder ? (
        <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center gap-1 px-1">
          <Icon size={iconSize[variant]} strokeWidth={1.75} style={{ color: iconColor }} aria-hidden />
          {initialsVisible && variant !== 'cart' && variant !== 'list' ? (
            <span className="text-[10px] font-semibold tracking-wide" style={{ color: iconColor }}>
              {initials}
            </span>
          ) : null}
        </div>
      ) : null}

      {imageUrl && phase !== 'missing' ? (
        <img
          ref={imgRef}
          key={imageUrl}
          src={imageUrl}
          alt={alt}
          className={cn(
            'absolute inset-0 z-[2] block h-full w-full object-center',
            isCard ? 'object-cover' : 'object-contain p-0.5',
            phase === 'ready' ? 'opacity-100' : 'opacity-0'
          )}
          onLoad={() => setPhase('ready')}
          onError={() => setPhase('missing')}
          draggable={false}
          decoding="async"
          loading={isCard || variant === 'cart' ? 'eager' : 'lazy'}
        />
      ) : null}
    </div>
  )
}

export function ProductThumb(props: Omit<Props, 'variant'> & { variant?: ProductImageVariant }) {
  return <ProductImage {...props} variant={props.variant ?? 'list'} />
}
