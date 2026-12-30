/** Date ranges and CSV for the sales report. Dates are YYYY-MM-DD in the shop's own calendar. */
/** The parts of GET /api/admin/reports/sales that the CSV uses (amounts in paise) */
export interface SalesTotals {
  orders: number; pieces: number; gross: number; discount: number; shipping: number; net_sales: number
  taxable: number; cgst: number; sgst: number; igst: number; cost: number; gross_profit: number
}
export interface SalesReport {
  start: string
  end: string
  totals: SalesTotals
  purchases: { total: number; count?: number }
  days: { date: string; orders: number; pieces: number; net_sales: number }[]
  products: { name: string; pieces: number; net_sales: number; cost: number }[]
  categories: { department: string; category: string; pieces: number; net_sales: number }[]
  gst_rates: { rate: number; taxable: number; cgst: number; sgst: number; igst: number }[]
}

export type PresetKey = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'lastmonth' | 'fy'

const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const PRESETS: [PresetKey, string][] = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'],
  ['month', 'This month'], ['lastmonth', 'Last month'], ['fy', 'This financial year'],
]

/** [start, end] of a preset, both days included. The financial year runs April to March. */
export function presetRange(key: string, now: Date = new Date()): [string, string] | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
  const day = (yy: number, mm: number, dd: number) => iso(new Date(yy, mm, dd))
  switch (key) {
    case 'today': return [day(y, m, d), day(y, m, d)]
    case 'yesterday': return [day(y, m, d - 1), day(y, m, d - 1)]
    case '7d': return [day(y, m, d - 6), day(y, m, d)]
    case '30d': return [day(y, m, d - 29), day(y, m, d)]
    case 'month': return [day(y, m, 1), day(y, m, d)]
    case 'lastmonth': return [day(y, m - 1, 1), day(y, m, 0)]
    case 'fy': { const fy = m >= 3 ? y : y - 1; return [day(fy, 3, 1), day(y, m, d)] }
    default: return null
  }
}

const rupees = (p: number | null | undefined): string => ((p || 0) / 100).toFixed(2)
const cell = (v: unknown): string => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }

/** The report as CSV for a spreadsheet: totals, then days, products, categories and GST rates (amounts in ₹) */
export function reportCsv(r: SalesReport): string {
  const t = r.totals
  const rows: (string | number)[][] = [
    ['Sales report', `${r.start} to ${r.end}`], [],
    ['Orders', t.orders], ['Pieces', t.pieces], ['Gross sales', rupees(t.gross)], ['Discounts', rupees(t.discount)],
    ['Shipping', rupees(t.shipping)], ['Net sales', rupees(t.net_sales)], ['Taxable value', rupees(t.taxable)],
    ['CGST', rupees(t.cgst)], ['SGST', rupees(t.sgst)], ['IGST', rupees(t.igst)], ['Cost of goods', rupees(t.cost)],
    ['Gross profit', rupees(t.gross_profit)], ['Purchases', rupees(r.purchases.total)], [],
    ['Date', 'Orders', 'Pieces', 'Net sales'], ...r.days.map((d) => [d.date, d.orders, d.pieces, rupees(d.net_sales)]), [],
    ['Product', 'Pieces', 'Net sales', 'Cost'], ...r.products.map((p) => [p.name, p.pieces, rupees(p.net_sales), rupees(p.cost)]), [],
    ['Department', 'Category', 'Pieces', 'Net sales'], ...r.categories.map((c) => [c.department, c.category, c.pieces, rupees(c.net_sales)]), [],
    ['GST rate %', 'Taxable', 'CGST', 'SGST', 'IGST'], ...r.gst_rates.map((g) => [g.rate, rupees(g.taxable), rupees(g.cgst), rupees(g.sgst), rupees(g.igst)]),
  ]
  return rows.map((row) => row.map(cell).join(',')).join('\n')
}
