import type { ApprovalRelatedProduct } from '../api/types'
import { formatQuantity } from './quantity'

export type RelatedSalesField =
  | 'avg_sales'
  | 'avg_sales_warehouse'
  | 'avg_sales_all_warehouses'
  | 'available'

export function formatAvailable(value: number, unit: string): string {
  return new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: unit === 'т' ? 6 : 2,
  }).format(value)
}

export function relatedProductsTooltip(
  products: ApprovalRelatedProduct[] | undefined,
  field: RelatedSalesField,
  unit: string,
): string {
  if (!products || products.length === 0) {
    return 'Нет связанных артикулов'
  }
  const lines = products.map((item) => {
    const value = item[field] ?? 0
    const formatted =
      field === 'available' ? formatAvailable(value, unit) : formatQuantity(value, unit)
    return `• ${item.code} — ${item.name}: ${formatted}`
  })
  return ['Связанные артикулы:', ...lines].join('\n')
}
