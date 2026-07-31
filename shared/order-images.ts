import { productImageFileName, toLocalImgUrl } from './product-image'

type Img = { filePath: string; createdAt?: Date | string }
type ProductRel = {
  images?: Img[]
  category?: { name?: string; color?: string } | null
} | null

type OrderItemLike = {
  product?: ProductRel
  imageUrl?: string | null
  categoryName?: string | null
  categoryColor?: string | null
  [key: string]: unknown
}

function imageUrlFromProduct(product: NonNullable<ProductRel>): string | null {
  const img = product.images?.[0]
  if (!img?.filePath) return null
  const fileName = productImageFileName(img.filePath)
  if (!fileName) return null
  const bust =
    img.createdAt instanceof Date
      ? img.createdAt.getTime()
      : typeof img.createdAt === 'string'
        ? Date.parse(img.createdAt) || Date.now()
        : Date.now()
  return toLocalImgUrl(fileName, bust)
}

export function enrichOrderItemImages<T extends OrderItemLike>(
  item: T
): Omit<T, 'product'> & {
  imageUrl: string | null
  categoryName: string | null
  categoryColor: string | null
} {
  const product = item.product
  let imageUrl: string | null = null
  let categoryName: string | null = item.categoryName ?? null
  let categoryColor: string | null = item.categoryColor ?? null

  if (product) {
    imageUrl = imageUrlFromProduct(product)
    categoryName = product.category?.name ?? categoryName
    categoryColor = product.category?.color ?? categoryColor
  }

  const { product: _drop, ...rest } = item
  return {
    ...(rest as Omit<T, 'product'>),
    imageUrl,
    categoryName,
    categoryColor
  }
}

/** Order / childOrders kalemlerine imageUrl + kategori alanları ekler. */
export function enrichOrderImages<T>(order: T): T {
  if (!order || typeof order !== 'object') return order
  const o = order as {
    items?: OrderItemLike[]
    childOrders?: Array<{ items?: OrderItemLike[]; [key: string]: unknown }>
    [key: string]: unknown
  }
  return {
    ...o,
    items: (o.items ?? []).map((item) => enrichOrderItemImages(item)),
    ...(o.childOrders
      ? {
          childOrders: o.childOrders.map((child) => ({
            ...child,
            items: (child.items ?? []).map((item) => enrichOrderItemImages(item))
          }))
        }
      : {})
  } as T
}
