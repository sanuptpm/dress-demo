/** The counter-sale cart: lines of { row (a stock row), qty }. Pure helpers, so they're easy to test. */
import type { StockRow } from '../types'

/** What the counter needs from a stock row */
export type CounterRow = Pick<StockRow, 'variant_id' | 'price' | 'stock_qty'> & Partial<StockRow>
export interface CounterLine<R extends CounterRow = CounterRow> { row: R; qty: number }
export interface BillTotals { subtotal: number; discount: number; total: number; pieces: number; change: number }
export interface LabelCount { variant_id: number; qty: number }

/** Add one of this size, or one more if it's already in the cart. Never more than what's in stock. */
export function addLine<R extends CounterRow>(lines: CounterLine<R>[], row: R, max: number = row.stock_qty): CounterLine<R>[] {
  const i = lines.findIndex((l) => l.row.variant_id === row.variant_id)
  if (i < 0) return max > 0 ? [...lines, { row, qty: 1 }] : lines
  return lines.map((l, j) => (j === i ? { ...l, row, qty: Math.min(l.qty + 1, Math.max(max, l.qty)) } : l))
}

export function setQty<R extends CounterRow>(lines: CounterLine<R>[], variantId: number, qty: number | string): CounterLine<R>[] {
  const n = Math.max(0, Math.floor(Number(qty) || 0))
  return n === 0 ? lines.filter((l) => l.row.variant_id !== variantId) : lines.map((l) => (l.row.variant_id === variantId ? { ...l, qty: n } : l))
}

/** Bill totals in paise. A discount is capped at the bill; cash shows the change (or what's still owed). */
export function billTotals(lines: CounterLine[], discount: number | null = 0, received = 0): BillTotals {
  const subtotal = lines.reduce((s, l) => s + l.row.price * l.qty, 0)
  const off = Math.min(Math.max(discount || 0, 0), subtotal)
  const total = subtotal - off
  return { subtotal, discount: off, total, pieces: lines.reduce((s, l) => s + l.qty, 0), change: received - total }
}

/** Lines over the stock on hand (the shop shouldn't sell what it hasn't got) */
export const overStock = <R extends CounterRow>(lines: CounterLine<R>[]): CounterLine<R>[] => lines.filter((l) => l.qty > l.row.stock_qty)

/** "Labels" links: /admin/labels?v=12:3,15:1 lists sizes and how many labels for each */
export function labelsQuery(items: LabelCount[]): string {
  return items.filter((i) => i.qty > 0).map((i) => `${i.variant_id}:${i.qty}`).join(',')
}
export function parseLabels(text: string | null | undefined): LabelCount[] {
  const out: LabelCount[] = []
  for (const part of String(text || '').split(',')) {
    const [id, n] = part.split(':').map((x) => parseInt(x, 10))
    if (id > 0) out.push({ variant_id: id, qty: Math.min(Math.max(n > 0 ? n : 1, 1), 500) })
  }
  return out
}
