/**
 * Store rules ported from backend/app/services.py and gst.py: sizes, prices, shipping, GST invoices and every
 * change to stock (always through adjustStock / reserve / release, which log a StockMovement).
 */
import { db, nextId, nowIso } from './db'
import type { Order, OrderItem, Product, StockMovement, StoreSettings, Variant } from './tables'

// ------------------------------------------------------------------ time (the store's day is UTC+5:30)
export const STORE_OFFSET_MIN = 330
/** The store's calendar day (YYYY-MM-DD) for a UTC instant */
export function localDay(iso: string | Date): string {
  const t = (typeof iso === 'string' ? Date.parse(iso) : iso.getTime()) + STORE_OFFSET_MIN * 60_000
  return new Date(t).toISOString().slice(0, 10)
}
export const today = (): string => localDay(new Date())
/** UTC instants [lo, hi) for the store's whole days start..end */
export function dayBounds(start: string, end: string): [string, string] {
  const lo = Date.parse(`${start}T00:00:00Z`) - STORE_OFFSET_MIN * 60_000
  const hi = Date.parse(`${end}T00:00:00Z`) + 86_400_000 - STORE_OFFSET_MIN * 60_000
  return [new Date(lo).toISOString(), new Date(hi).toISOString()]
}
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
export const SOLD = ['paid', 'shipped', 'delivered']
export const RESERVE_MINUTES = 30
export const holdUntil = (): string => new Date(Date.now() + RESERVE_MINUTES * 60_000).toISOString()

// ------------------------------------------------------------------ sizes and names
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL', 'FREE SIZE']
export function sizeKey(size: string): [number, number, string] {
  const s = size.trim().toUpperCase()
  if (SIZE_ORDER.includes(s)) return [0, SIZE_ORDER.indexOf(s), '']
  if (/^\d+(\.\d+)?$/.test(s)) return [1, Number(s), '']
  const m = /^(\d+)\s*(?:-\s*\d+\s*)?(Y|YRS?|YEARS?|M|MONTHS?)$/.exec(s)
  if (m) return [2, Number(m[1]) * (m[2].startsWith('M') ? 1 : 12), s]
  return [3, 0, s]
}
export function compareSizes(a: string, b: string): number {
  const x = sizeKey(a), y = sizeKey(b)
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2])
}
export function cleanSize(size: string): string {
  const s = size.split(/\s+/).filter(Boolean).join(' ')
  return SIZE_ORDER.includes(s.toUpperCase()) ? s.toUpperCase() : s
}
export function slugify(text: string): string {
  return text.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150) || 'item'
}
export function uniqueSlug(name: string, excludeId?: number): string {
  const base = slugify(name)
  let slug = base, n = 2
  while (db().products.some((p) => p.slug === slug && p.id !== excludeId)) slug = `${base}-${n++}`
  return slug
}

// ------------------------------------------------------------------ lookups
export const settings = (): StoreSettings => db().store_settings[0]
export const productOf = (v: Variant): Product | undefined => db().products.find((p) => p.id === v.product_id)
export const variantsOf = (productId: number): Variant[] =>
  db().variants.filter((v) => v.product_id === productId).sort((a, b) => a.position - b.position || compareSizes(a.size, b.size))
export const itemsOf = (orderId: number): OrderItem[] => db().order_items.filter((i) => i.order_id === orderId)
/** A size's price: its own, else the product's */
export const unitPrice = (v: Variant, p: Product | undefined = productOf(v)): number => v.price ?? p?.price ?? 0
export const shippingFee = (subtotal: number, fee: number): number => (subtotal > 0 ? Math.max(fee, 0) : 0)
export const barcodeFor = (variantId: number): string => `2${String(variantId).padStart(7, '0')}`

export function assignBarcodes(): number {
  const taken = new Set(db().variants.map((v) => v.barcode).filter(Boolean))
  let n = 0
  for (const v of db().variants) {
    if (v.barcode) continue
    let code = barcodeFor(v.id), k = 0
    while (taken.has(code)) code = `${barcodeFor(v.id)}${++k}`
    v.barcode = code
    taken.add(code)
    n++
  }
  return n
}

// ------------------------------------------------------------------ cart pricing
export interface QuoteLine {
  variant_id: number; product_id: number | null; slug: string; name: string; size: string; image: string
  unit_price: number; qty: number; available: number; problem: string; line_total: number
}
export interface Quote { lines: QuoteLine[]; subtotal: number; shipping: number; total: number; problems: string[] }

export function mergeLines(items: [number, number][]): [number, number][] {
  const out = new Map<number, number>()
  for (const [vid, qty] of items) out.set(vid, (out.get(vid) || 0) + qty)
  return [...out.entries()]
}

export function quote(items: [number, number][]): Quote {
  const lines: QuoteLine[] = []
  for (const [vid, qty] of mergeLines(items)) {
    const v = db().variants.find((x) => x.id === vid)
    const p = v && productOf(v)
    if (!v || !p) {
      lines.push({ variant_id: vid, product_id: null, slug: '', name: 'Removed item', size: '', image: '', unit_price: 0, qty, available: 0, problem: 'no longer available', line_total: 0 })
      continue
    }
    const price = unitPrice(v, p)
    const line: QuoteLine = { variant_id: v.id, product_id: p.id, slug: p.slug, name: p.name, size: v.size, image: p.images[0] || '', unit_price: price, qty, available: Math.max(v.stock_qty, 0), problem: '', line_total: price * qty }
    if (!(p.is_active && v.is_active)) { line.available = 0; line.problem = 'no longer available' }
    else if (v.stock_qty <= 0) line.problem = 'sold out'
    else if (qty > v.stock_qty) line.problem = `only ${v.stock_qty} left`
    lines.push(line)
  }
  const subtotal = lines.filter((l) => !l.problem).reduce((s, l) => s + l.line_total, 0)
  const shipping = shippingFee(subtotal, settings().shipping_fee)
  return { lines, subtotal, shipping, total: subtotal + shipping, problems: lines.filter((l) => l.problem).map((l) => `${l.name} (${l.size}): ${l.problem}`) }
}

/** Order lines as sold: price, HSN, GST rate and cost are kept, so later edits never change old bills */
export function orderItemsFor(orderId: number, lines: QuoteLine[]): OrderItem[] {
  let id = nextId('order_items')
  return lines.map((ln) => {
    const v = db().variants.find((x) => x.id === ln.variant_id)!
    const p = productOf(v)!
    return { id: id++, order_id: orderId, product_id: ln.product_id, variant_id: ln.variant_id, name: ln.name, size: ln.size,
      image: ln.image, unit_price: ln.unit_price, qty: ln.qty, hsn: p.hsn, gst_rate: rateFor(p.gst_rate, ln.unit_price), unit_cost: v.cost_price } as OrderItem
  })
}

// ------------------------------------------------------------------ stock
function log(variantId: number, change: number, reason: string, note = '', orderId: number | null = null): void {
  const v = db().variants.find((x) => x.id === variantId)!
  db().stock_movements.push({ id: nextId('stock_movements'), variant_id: variantId, change, stock_after: v.stock_qty, reason, note, order_id: orderId, created_at: nowIso() } satisfies StockMovement)
}

export class OutOfStock extends Error {}

/** Add or take away stock by hand (or a purchase). Never below zero. */
export function adjustStock(v: Variant, change: number, reason = 'adjust', note = ''): number {
  if (change === 0) return v.stock_qty
  if (v.stock_qty + change < 0) throw new OutOfStock(`Size ${v.size} has only ${v.stock_qty} in stock`)
  v.stock_qty += change
  log(v.id, change, reason, note)
  return v.stock_qty
}

/** Take an order's items out of stock; all or nothing (no overselling) */
export function reserve(order: Order): void {
  const items = itemsOf(order.id)
  for (const it of items) {
    const v = db().variants.find((x) => x.id === it.variant_id)
    if (!v || v.stock_qty < it.qty) throw new OutOfStock(`${it.name} (${it.size}) just sold out`)
  }
  for (const it of items) {
    const v = db().variants.find((x) => x.id === it.variant_id)!
    v.stock_qty -= it.qty
    log(v.id, -it.qty, 'order', `Order ${order.number}`, order.id)
  }
}

/** Put an order's items back (unpaid order expired, or cancelled) */
export function release(order: Order, reason: string): void {
  for (const it of itemsOf(order.id)) {
    const v = it.variant_id == null ? undefined : db().variants.find((x) => x.id === it.variant_id)
    if (!v) continue
    v.stock_qty += it.qty
    log(v.id, it.qty, reason, `Order ${order.number}`, order.id)
  }
}

/** Unpaid orders past their hold give their stock back (run at checkout, order reads and admin lists) */
export function expireStale(): number {
  const now = nowIso()
  const stale = db().orders.filter((o) => o.status === 'pending' && o.reserved_until && o.reserved_until < now)
  for (const o of stale) { o.status = 'expired'; release(o, 'released') }
  return stale.length
}

/** Record a payment; false if it was already recorded */
export function markPaid(order: Order, paymentId: string): boolean {
  if (SOLD.includes(order.status)) return false
  if (order.status === 'expired' || order.status === 'cancelled') {
    for (const it of itemsOf(order.id)) {
      const v = it.variant_id == null ? undefined : db().variants.find((x) => x.id === it.variant_id)
      if (!v) continue
      v.stock_qty -= it.qty
      log(v.id, -it.qty, 'late_payment', `Order ${order.number}`, order.id)
    }
    order.admin_note = (order.admin_note ? order.admin_note + '\n' : '') + `Paid after the order had ${order.status}: check stock before shipping.`
  }
  order.status = 'paid'
  order.razorpay_payment_id = paymentId
  order.paid_at = nowIso()
  order.reserved_until = null
  return true
}

// ------------------------------------------------------------------ GST (prices include tax)
export const GST_AUTO = -1
const SLAB_LIMIT = 250000
export const GST_RATES = [GST_AUTO, 0, 5, 18, 40]
export const rateFor = (productRate: number | null | undefined, unit: number): number =>
  productRate == null || productRate === GST_AUTO ? (unit <= SLAB_LIMIT ? 5 : 18) : productRate

export function splitInclusive(amount: number, rate: number): [number, number] {
  const tax = Math.round((amount * rate) / (100 + rate))
  return [amount - tax, tax]
}

export interface InvoiceLine { description: string; hsn: string; qty: number; unit_price: number; amount: number; rate: number; taxable: number; cgst: number; sgst: number; igst: number }

export function isInterState(storeState: string, customerState: string, channel: string): boolean {
  if (channel === 'store' || !storeState.trim() || !customerState.trim()) return false
  return storeState.trim().toLowerCase() !== customerState.trim().toLowerCase()
}

export function buildInvoice(items: [string, string, number, number, number][], discount: number, shipping: number, inter: boolean): InvoiceLine[] {
  const gross = items.map(([, , qty, unit]) => unit * qty)
  const totalGross = gross.reduce((a, b) => a + b, 0)
  const disc = Math.max(0, Math.min(discount, totalGross))
  let left = disc
  const shares = gross.map((g, i) => {
    const share = i === gross.length - 1 ? left : totalGross ? Math.floor((disc * g) / totalGross) : 0
    left -= share
    return share
  })
  const rows: [string, string, number, number, number, number][] = items.map(([d, h, q, u, r], i) => [d, h, q, u, r, gross[i] - shares[i]])
  if (shipping) rows.push(['Shipping', '9965', 1, shipping, items.length ? Math.max(...items.map((x) => x[4])) : 18, shipping])
  return rows.map(([description, hsn, qty, unit_price, rate, amount]) => {
    const [taxable, tax] = splitInclusive(amount, rate)
    const cgst = inter ? 0 : Math.floor(tax / 2)
    return { description, hsn, qty, unit_price, amount, rate, taxable, cgst, sgst: inter ? 0 : tax - cgst, igst: inter ? tax : 0 }
  })
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
function below1000(n: number): string {
  const w: string[] = []
  if (n >= 100) { w.push(ONES[Math.floor(n / 100)], 'Hundred'); n %= 100 }
  if (n >= 20) w.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''))
  else if (n) w.push(ONES[n])
  return w.join(' ')
}
/** 125050 -> "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only" */
export function amountInWords(paise: number): string {
  let rupees = Math.floor(Math.max(paise, 0) / 100)
  const p = Math.max(paise, 0) % 100
  const parts: string[] = []
  for (const [size, name] of [[1e7, 'Crore'], [1e5, 'Lakh'], [1000, 'Thousand']] as const) {
    if (rupees >= size) { parts.push(`${below1000(Math.floor(rupees / size))} ${name}`); rupees %= size }
  }
  if (rupees) parts.push(below1000(rupees))
  return `Rupees ${parts.length ? parts.join(' ') : 'Zero'}${p ? ` and ${below1000(p)} Paise` : ''} Only`
}

/** Everything a printed tax invoice shows (services.invoice_payload) */
export function invoicePayload(order: Order) {
  const s = settings()
  const inter = isInterState(s.state, order.state, order.channel)
  const lines = buildInvoice(itemsOf(order.id).map((i) => [`${i.name} (${i.size})`, i.hsn, i.qty, i.unit_price, rateFor(i.gst_rate, i.unit_price)]), order.discount, order.shipping_fee, inter)
  const byRate = new Map<number, { rate: number; taxable: number; cgst: number; sgst: number; igst: number }>()
  for (const ln of lines) {
    const r = byRate.get(ln.rate) || { rate: ln.rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 }
    r.taxable += ln.taxable; r.cgst += ln.cgst; r.sgst += ln.sgst; r.igst += ln.igst
    byRate.set(ln.rate, r)
  }
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst') => lines.reduce((a, l) => a + l[k], 0)
  return {
    store: { name: s.legal_name || s.store_name, store_name: s.store_name, gstin: s.gstin, address: s.address, state: s.state, phone: s.phone, email: s.email },
    order: { number: order.number, channel: order.channel, payment_method: order.payment_method, payment_ref: order.payment_ref, sold_by: order.sold_by,
      date: order.paid_at || order.created_at, name: order.name, phone: order.phone, email: order.email,
      address: [order.address1, order.address2].filter(Boolean).join(', '), city: order.city, state: order.state, pincode: order.pincode, status: order.status },
    lines, by_rate: [...byRate.values()].sort((a, b) => a.rate - b.rate), inter_state: inter,
    subtotal: order.subtotal, discount: order.discount, shipping: order.shipping_fee,
    taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), igst: sum('igst'), total: order.total, total_in_words: amountInWords(order.total),
  }
}

/** Paging like the API's Page answers */
export function paginate<T>(rows: T[], q: URLSearchParams, defaultSize = 20) {
  const page = Math.max(1, Number(q.get('page') || 1))
  const page_size = Math.min(200, Math.max(1, Number(q.get('page_size') || defaultSize)))
  return { items: rows.slice((page - 1) * page_size, page * page_size), total: rows.length, page, page_size }
}
