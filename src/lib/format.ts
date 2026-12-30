import type { OrderStatus } from '../types'

/** Money is in paise (₹1 = 100). Whole rupees show no decimals: ₹1,999 but ₹79.50. */
export function money(paise: number | null | undefined): string {
  const rupees = (paise || 0) / 100
  const whole = Number.isInteger(rupees)
  return '₹' + rupees.toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })
}

/** "% off" against the MRP, or 0 */
export function discountPct(price: number, mrp: number | null | undefined): number {
  if (!mrp || mrp <= price) return 0
  return Math.round(((mrp - price) / mrp) * 100)
}

/** Rupees typed in a form ("1,999.50") to paise; null when it isn't a number */
export function toPaise(text: string | number | null | undefined): number | null {
  const n = Number(String(text ?? '').replace(/[₹,\s]/g, ''))
  if (String(text ?? '').trim() === '' || !Number.isFinite(n) || n < 0) return null
  return Math.round(n * 100)
}

export function toRupeesText(paise: number | null | undefined): string {
  if (paise == null) return ''
  return Number.isInteger(paise / 100) ? String(paise / 100) : (paise / 100).toFixed(2)
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Awaiting payment', paid: 'Paid', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', expired: 'Not paid',
}
