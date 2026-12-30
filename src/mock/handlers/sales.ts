/**
 * Orders, the dashboard, customers, the shop counter and the sales report, ported from backend/app/routers/admin.py
 * (dashboard, orders, shipping labels, customers), routers/counter.py, routers/reports.py and xlsx.py.
 */
import { db, nextId, nowIso, randomCode } from '../db'
import { requireAdmin, requireStaff } from '../auth'
import { fail, file, Reply } from '../http'
import { route, type Ctx } from '../router'
import {
  addDays, dayBounds, expireStale, invoicePayload, itemsOf, localDay, orderItemsFor, OutOfStock, productOf, quote, release,
  reserve, settings, SOLD, unitPrice,
} from '../services'
import type { Order, Owner, ReturnRequest, Variant } from '../tables'

const LOW_STOCK = 3
const RETURN_WINDOW_HOURS = 24   // config.return_window_hours
const DAY_MS = 86_400_000

// ------------------------------------------------------------------ request checks (FastAPI-shaped 422s)
function invalid(loc: (string | number)[], msg: string, input: unknown = undefined): never {
  return fail(422, [{ type: 'value_error', loc, msg, input }])
}
function bodyOf(ctx: Ctx): Record<string, unknown> {
  const b = ctx.body
  return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {}
}
function str(b: Record<string, unknown>, key: string, { min = 0, max = Infinity, dflt }: { min?: number; max?: number; dflt?: string } = {}): string {
  const v = b[key]
  if (v === undefined || v === null) {
    if (dflt !== undefined) return dflt
    return invalid(['body', key], 'Field required')
  }
  if (typeof v !== 'string') return invalid(['body', key], 'Input should be a valid string', v)
  if (v.length < min) return invalid(['body', key], `String should have at least ${min} character${min === 1 ? '' : 's'}`, v)
  if (v.length > max) return invalid(['body', key], `String should have at most ${max} characters`, v)
  return v
}
function int(v: unknown, loc: (string | number)[], min: number, max: number, dflt?: number): number {
  if (v === undefined || v === null) return dflt !== undefined ? dflt : invalid(loc, 'Field required')
  const n = typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v) : v
  if (typeof n !== 'number' || !Number.isInteger(n)) return invalid(loc, 'Input should be a valid integer', v)
  if (n < min) return invalid(loc, `Input should be greater than or equal to ${min}`, v)
  if (n > max) return invalid(loc, `Input should be less than or equal to ${max}`, v)
  return n
}
const boolParam = (v: string | null): boolean => ['1', 'true', 'yes', 'on', 't', 'y'].includes((v || '').toLowerCase())
const pageParam = (q: URLSearchParams): number => Math.max(int(q.get('page') ?? undefined, ['query', 'page'], -1e9, 1e9, 1), 1)
function dateParam(q: URLSearchParams, key: string): string {
  const v = q.get(key)
  if (v === null) return invalid(['query', key], 'Field required')
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
  if (!ok) return invalid(['query', key], 'Input should be a valid date or datetime, invalid date separator', v)
  return v
}
function cleanPhone(v: string): string {
  let p = v.replace(/[\s-]/g, '')
  if (p.startsWith('+91')) p = p.slice(3)
  if (p.length === 11 && p.startsWith('0')) p = p.slice(1)
  if (!/^[6-9]\d{9}$/.test(p)) return invalid(['body', 'customer_phone'], 'Value error, Enter a 10-digit Indian mobile number', v)
  return p
}
const displayName = (o: Owner): string => o.name || o.email
const contains = (hay: string, needle: string): boolean => hay.toLowerCase().includes(needle.toLowerCase())

// ------------------------------------------------------------------ shapes
interface ReturnItem { order_item_id: number; name: string; size: string; qty: number }
const returnOf = (orderId: number): ReturnRequest | undefined => db().return_requests.find((r) => r.order_id === orderId)

export function stockRow(v: Variant) {
  const p = productOf(v)!
  return { variant_id: v.id, product_id: p.id, product_name: p.name, department: p.department, category: p.category,
    image: p.images[0] || '', size: v.size, barcode: v.barcode, price: unitPrice(v, p), cost_price: v.cost_price,
    stock_qty: v.stock_qty, is_active: v.is_active && p.is_active }
}

function orderRow(o: Order) {
  return { id: o.id, number: o.number, status: o.status, name: o.name, phone: o.phone, city: o.city, total: o.total,
    item_count: itemsOf(o.id).reduce((s, i) => s + i.qty, 0), created_at: o.created_at, channel: o.channel,
    return_status: returnOf(o.id)?.status ?? '' }
}

function returnDeadline(o: Order): string | null {
  if (o.status !== 'delivered' || !o.delivered_at) return null
  return new Date(Date.parse(o.delivered_at) + RETURN_WINDOW_HOURS * 3_600_000).toISOString()
}

function adminOrder(o: Order) {
  const rr = returnOf(o.id)
  const deadline = returnDeadline(o)
  return {
    id: o.id, token: o.token, number: o.number, status: o.status, channel: o.channel, payment_method: o.payment_method,
    payment_ref: o.payment_ref, sold_by: o.sold_by, name: o.name, email: o.email, phone: o.phone, address1: o.address1,
    address2: o.address2, city: o.city, state: o.state, pincode: o.pincode, subtotal: o.subtotal, discount: o.discount,
    shipping_fee: o.shipping_fee, total: o.total, courier: o.courier, tracking_number: o.tracking_number,
    created_at: o.created_at, reserved_until: o.reserved_until, paid_at: o.paid_at, shipped_at: o.shipped_at,
    delivered_at: o.delivered_at, cancelled_at: o.cancelled_at, note: o.note, admin_note: o.admin_note,
    razorpay_order_id: o.razorpay_order_id, razorpay_payment_id: o.razorpay_payment_id, refund_id: o.refund_id,
    items: itemsOf(o.id).map((i) => ({ id: i.id, product_id: i.product_id, variant_id: i.variant_id, name: i.name, size: i.size,
      image: i.image, unit_price: i.unit_price, qty: i.qty })),
    return_status: rr?.status ?? '',
    return_deadline: deadline,
    can_request_return: o.channel === 'online' && deadline !== null && !rr && Date.now() <= Date.parse(deadline),
    return_request: rr ? { reason: rr.reason, description: rr.description, items: rr.items as unknown as ReturnItem[], status: rr.status,
      admin_note: rr.admin_note, created_at: rr.created_at, decided_at: rr.decided_at } : null,
  }
}

function loadOrder(ctx: Ctx): Order {
  const id = int(ctx.params.id, ['path', 'order_id'], -1e12, 1e12)
  return db().orders.find((o) => o.id === id) ?? fail(404, 'Order not found')
}

// ------------------------------------------------------------------ dashboard
route('GET', '/api/admin/dashboard', (ctx) => {
  requireAdmin(ctx)
  expireStale()
  const since = new Date(Date.now() - 30 * DAY_MS).toISOString()
  const paid30 = db().orders.filter((o) => SOLD.includes(o.status) && o.paid_at && o.paid_at >= since)
  const low = db().variants
    .map((v) => ({ v, p: productOf(v) }))
    .filter(({ v, p }) => p && v.is_active && p.is_active && v.stock_qty <= LOW_STOCK)
    .sort((a, b) => a.v.stock_qty - b.v.stock_qty || a.p!.name.localeCompare(b.p!.name))
    .slice(0, 12)
  const recent = db().orders.filter((o) => o.status !== 'expired').sort((a, b) => b.id - a.id).slice(0, 8)
  return {
    to_ship: db().orders.filter((o) => o.status === 'paid').length,
    awaiting_payment: db().orders.filter((o) => o.status === 'pending').length,
    orders_30d: paid30.length,
    revenue_30d: paid30.reduce((s, o) => s + o.total, 0),
    unread_messages: db().contact_messages.filter((m) => !m.is_read).length,
    open_returns: db().return_requests.filter((r) => r.status === 'open').length,
    low_stock: low.map(({ v }) => stockRow(v)),
    recent_orders: recent.map(orderRow),
    test_mode: true,
  }
})

// ------------------------------------------------------------------ orders
route('GET', '/api/admin/orders', (ctx) => {
  requireAdmin(ctx)
  expireStale()
  const status = ctx.query.get('status') ?? 'active'
  const q = ctx.query.get('q')
  let rows = db().orders
  if (status === 'store') rows = rows.filter((o) => o.channel === 'store')
  else if (status === 'returns') rows = rows.filter((o) => returnOf(o.id)?.status === 'open')
  else if (status === 'active') rows = rows.filter((o) => ['paid', 'shipped', 'delivered', 'cancelled'].includes(o.status))
  else if (status !== 'all') rows = rows.filter((o) => o.status === status)
  if (q && q.trim()) {
    const t = q.trim().replace(/^#+/, '')
    rows = rows.filter((o) => o.number === t || contains(o.name, t) || o.phone.includes(t) || contains(o.email, t))
  }
  rows = [...rows].sort((a, b) => b.id - a.id)
  const page = pageParam(ctx.query)
  const size = 30
  return { items: rows.slice((page - 1) * size, page * size).map(orderRow), total: rows.length, page, page_size: size }
})

route('GET', '/api/admin/shipping-labels', (ctx) => {
  requireAdmin(ctx)
  let rows = db().orders.filter((o) => o.channel === 'online' && ['paid', 'shipped', 'delivered'].includes(o.status))
  if ((ctx.query.get('status') ?? '') === 'paid') rows = rows.filter((o) => o.status === 'paid')
  else {
    const wanted = (ctx.query.get('ids') ?? '').split(',').filter((x) => /^\d+$/.test(x.trim())).map((x) => Number(x.trim())).slice(0, 200)
    if (!wanted.length) fail(422, 'Choose the orders to print labels for')
    rows = rows.filter((o) => wanted.includes(o.id))
  }
  rows = [...rows].sort((a, b) => a.id - b.id).slice(0, 200)
  const s = settings()
  return {
    store: { name: s.store_name, legal_name: s.legal_name, address: s.address, phone: s.phone, state: s.state },
    labels: rows.map((o) => ({ id: o.id, number: o.number, status: o.status, paid_at: o.paid_at, name: o.name, phone: o.phone,
      address1: o.address1, address2: o.address2, city: o.city, state: o.state, pincode: o.pincode, courier: o.courier,
      tracking_number: o.tracking_number, total: o.total, items: itemsOf(o.id).map((i) => ({ name: i.name, size: i.size, qty: i.qty })) })),
  }
})

route('GET', '/api/admin/customers', (ctx) => {
  requireAdmin(ctx)
  const q = (ctx.query.get('q') ?? '').trim()
  let rows = db().customers
  if (q) rows = rows.filter((c) => contains(c.name, q) || contains(c.email, q) || c.phone.includes(q))
  rows = [...rows].sort((a, b) => b.id - a.id)
  const page = pageParam(ctx.query)
  const size = 50
  const paidBy = (id: number) => db().orders.filter((o) => o.customer_id === id && SOLD.includes(o.status)).length
  return {
    items: rows.slice((page - 1) * size, page * size).map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone, city: c.city,
      state: c.state, email_verified: c.email_verified, created_at: c.created_at, orders: paidBy(c.id) })),
    total: rows.length, page, page_size: size,
  }
})

route('GET', '/api/admin/orders/:id', (ctx) => {
  requireAdmin(ctx)
  return adminOrder(loadOrder(ctx))
})

route('POST', '/api/admin/orders/:id/ship', (ctx) => {
  requireAdmin(ctx)
  const b = bodyOf(ctx)
  const courier = str(b, 'courier', { min: 2, max: 80 })
  const tracking = str(b, 'tracking_number', { min: 3, max: 80 })
  const o = loadOrder(ctx)
  if (!['paid', 'shipped'].includes(o.status)) fail(409, 'Only paid orders can be shipped')
  o.courier = courier.trim()
  o.tracking_number = tracking.trim()
  if (o.status === 'paid') { o.status = 'shipped'; o.shipped_at = nowIso() }   // the "shipped" email isn't sent in the demo
  return adminOrder(o)
})

route('POST', '/api/admin/orders/:id/deliver', (ctx) => {
  requireAdmin(ctx)
  const o = loadOrder(ctx)
  if (o.status !== 'shipped') fail(409, 'Only shipped orders can be marked delivered')
  o.status = 'delivered'
  o.delivered_at = nowIso()
  return adminOrder(o)
})

route('POST', '/api/admin/orders/:id/cancel', (ctx) => {
  requireAdmin(ctx)
  const b = bodyOf(ctx)
  const refund = b.refund === true || b.refund === 'true'
  const reason = str(b, 'reason', { max: 300, dflt: '' })
  const o = loadOrder(ctx)
  if (!['pending', 'paid'].includes(o.status)) fail(409, 'Only unpaid or paid (not yet shipped) orders can be cancelled')
  // test mode: Razorpay's refund is mocked, as razorpay.refund does with no keys
  if (refund && o.status === 'paid' && o.razorpay_payment_id && !o.refund_id) o.refund_id = `rfnd_mock_${randomCode(12).toLowerCase()}`
  release(o, 'cancelled')
  o.status = 'cancelled'
  o.cancelled_at = nowIso()
  if (reason.trim()) o.admin_note = (o.admin_note ? o.admin_note + '\n' : '') + `Cancelled: ${reason.trim()}`
  return adminOrder(o)
})

route('POST', '/api/admin/orders/:id/return-request', (ctx) => {
  requireAdmin(ctx)
  const b = bodyOf(ctx)
  const status = b.status
  if (status !== 'approved' && status !== 'rejected') return invalid(['body', 'status'], "Input should be 'approved' or 'rejected'", status)
  const note = str(b, 'admin_note', { max: 1000, dflt: '' })
  const o = loadOrder(ctx)
  const rr = returnOf(o.id) ?? fail(404, 'This order has no return request')
  rr.status = status
  rr.admin_note = note.trim()
  rr.decided_at = nowIso()
  return adminOrder(o)
})

route('PUT', '/api/admin/orders/:id/note', (ctx) => {
  requireAdmin(ctx)
  const note = str(bodyOf(ctx), 'admin_note', { max: 5000 })
  const o = loadOrder(ctx)
  o.admin_note = note.trim()
  return adminOrder(o)
})

// ------------------------------------------------------------------ the shop counter (routers/counter.py)
route('GET', '/api/admin/scan/:code', (ctx) => {
  requireStaff(ctx)
  const code = ctx.params.code.trim()
  const v = db().variants.find((x) => x.barcode === code)
  if (!v || !productOf(v)) return fail(404, `No size has the barcode ${code}`)
  return stockRow(v)
})

route('POST', '/api/admin/sales', (ctx) => {
  const user = requireStaff(ctx)
  const b = bodyOf(ctx)
  if (!Array.isArray(b.items)) return invalid(['body', 'items'], b.items === undefined ? 'Field required' : 'Input should be a valid list', b.items)
  const rawItems: unknown[] = b.items
  if (rawItems.length < 1) invalid(['body', 'items'], 'List should have at least 1 item after validation, not 0', rawItems)
  if (rawItems.length > 200) invalid(['body', 'items'], 'List should have at most 200 items after validation', rawItems)
  const items: [number, number][] = rawItems.map((it, i) => {
    const r = it && typeof it === 'object' ? (it as Record<string, unknown>) : {}
    return [int(r.variant_id, ['body', 'items', i, 'variant_id'], -1e12, 1e12), int(r.qty, ['body', 'items', i, 'qty'], 1, 999)]
  })
  const discount = int(b.discount, ['body', 'discount'], 0, 1e9, 0)
  const method = b.payment_method
  if (method !== 'cash' && method !== 'upi' && method !== 'card') return invalid(['body', 'payment_method'], "Input should be 'cash', 'upi' or 'card'", method)
  const received = int(b.amount_received, ['body', 'amount_received'], 0, 1e9, 0)
  const ref = str(b, 'payment_ref', { max: 40, dflt: '' }).trim()
  const customerName = str(b, 'customer_name', { max: 120, dflt: '' }).trim()
  const phoneIn = str(b, 'customer_phone', { dflt: '' })
  const phone = phoneIn.trim() ? cleanPhone(phoneIn) : ''

  const q = quote(items)
  if (q.problems.length) fail(409, { message: "Some items can't be sold", problems: q.problems })
  if (discount > q.subtotal) fail(422, "The discount can't be more than the bill")
  const s = settings()
  const now = nowIso()
  const id = nextId('orders')
  const o: Order = {
    id, customer_id: null, number: String(1000 + id), token: randomCode(24), status: 'delivered', channel: 'store',
    payment_method: method, payment_ref: method !== 'cash' ? ref : '', sold_by_id: user.id, sold_by: displayName(user),
    discount, name: customerName || 'Walk-in customer', email: '', phone, address1: '', address2: '', city: '', state: s.state,
    pincode: '', note: '', subtotal: q.subtotal, shipping_fee: 0, total: q.subtotal - discount, razorpay_order_id: null,
    razorpay_payment_id: null, refund_id: null, courier: '', tracking_number: '', admin_note: '', created_at: now,
    reserved_until: null, paid_at: now, shipped_at: null, delivered_at: now, cancelled_at: null,
  }
  db().orders.push(o)
  db().order_items.push(...orderItemsFor(id, q.lines))
  try {
    reserve(o)
  } catch (e) {
    // roll back: reserve checks every line before taking any stock
    db().orders.splice(db().orders.indexOf(o), 1)
    db().order_items = db().order_items.filter((i) => i.order_id !== id)
    if (e instanceof OutOfStock) fail(409, { message: e.message, problems: [e.message] })
    throw e
  }
  return new Reply({ id: o.id, number: o.number, total: o.total, change: method === 'cash' ? Math.max(received - o.total, 0) : 0 }, 201)
})

route('GET', '/api/admin/sales', (ctx) => {
  const user = requireStaff(ctx)
  const everyone = boolParam(ctx.query.get('everyone'))
  const day = localDay(new Date())
  const [lo, hi] = dayBounds(day, day)
  let rows = db().orders.filter((o) => o.channel === 'store' && o.paid_at && o.paid_at >= lo && o.paid_at < hi)
  if (!(everyone && user.role === 'admin')) rows = rows.filter((o) => o.sold_by_id === user.id)
  rows = [...rows].sort((a, b) => b.id - a.id)
  const byMethod: Record<string, number> = {}
  for (const o of rows) byMethod[o.payment_method] = (byMethod[o.payment_method] || 0) + o.total
  return {
    date: day, count: rows.length, total: rows.reduce((s, o) => s + o.total, 0), by_method: byMethod,
    sales: rows.map((o) => ({ id: o.id, number: o.number, paid_at: o.paid_at, total: o.total, name: o.name,
      payment_method: o.payment_method, sold_by: o.sold_by, pieces: itemsOf(o.id).reduce((s, i) => s + i.qty, 0) })),
  }
})

route('GET', '/api/admin/orders/:id/invoice', (ctx) => {
  const user = requireStaff(ctx)
  const id = int(ctx.params.id, ['path', 'order_id'], -1e12, 1e12)
  const o = db().orders.find((x) => x.id === id)
  if (!o || (user.role !== 'admin' && o.channel !== 'store')) return fail(404, 'Order not found')   // billing staff: counter bills only
  return invoicePayload(o)
})

// ------------------------------------------------------------------ the sales report (routers/reports.py)
type Counts = Record<string, number>
const bump = (m: Counts, k: string, n: number) => { m[k] = (m[k] || 0) + n }
function counts<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  let v = map.get(key)
  if (v === undefined) { v = make(); map.set(key, v) }
  return v
}
const byKey = <T,>(entries: [string, T][]): [string, T][] => entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))

export interface ReportInvoice {
  date: string; number: string; channel: string; payment: string; payment_ref: string; sold_by: string; name: string; state: string
  pieces: number; discount: number; shipping: number; taxable: number; cgst: number; sgst: number; igst: number; total: number
}
interface Totals {
  orders: number; pieces: number; gross: number; discount: number; shipping: number; net_sales: number; taxable: number
  cgst: number; sgst: number; igst: number; cost: number; pieces_without_cost: number; gst: number; gross_profit: number
}

export function buildReport(start: string, end: string) {
  const span = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS
  if (span < 0 || span > 366) fail(422, 'Choose a period of up to a year, with the end after the start')
  const [lo, hi] = dayBounds(start, end)
  const s = settings()
  const orders = db().orders.filter((o) => SOLD.includes(o.status) && o.paid_at && o.paid_at >= lo && o.paid_at < hi)
    .sort((a, b) => (a.paid_at! < b.paid_at! ? -1 : a.paid_at! > b.paid_at! ? 1 : 0))

  const t: Counts = {}
  const days = new Map<string, Counts>()
  for (let d = 0; d <= span; d++) days.set(addDays(start, d), {})
  const channels = new Map<string, Counts>(), payments = new Map<string, Counts>(), staff = new Map<string, Counts>()
  const products = new Map<string, { product_id: number | null; name: string; v: Counts }>()
  const categories = new Map<string, { department: string; category: string; v: Counts }>()
  const rates = new Map<number, Counts>()
  const fresh = (): Counts => ({})
  const invoices: ReportInvoice[] = []

  for (const o of orders) {
    const items = itemsOf(o.id)
    const inv = invoicePayload(o)
    const day = localDay(o.paid_at!)
    const pieces = items.reduce((a, i) => a + i.qty, 0)
    invoices.push({ date: day, number: o.number, channel: o.channel, payment: o.payment_method || 'online',
      payment_ref: o.payment_ref || o.razorpay_payment_id || '', sold_by: o.sold_by, name: o.name, state: o.state || s.state,
      pieces, discount: o.discount, shipping: o.shipping_fee, taxable: inv.taxable, cgst: inv.cgst, sgst: inv.sgst, igst: inv.igst, total: o.total })
    const itemLines = inv.lines.slice(0, items.length)   // the shipping line, if any, comes last
    bump(t, 'orders', 1); bump(t, 'pieces', pieces); bump(t, 'gross', o.subtotal); bump(t, 'discount', o.discount)
    bump(t, 'shipping', o.shipping_fee); bump(t, 'net_sales', o.total); bump(t, 'taxable', inv.taxable)
    bump(t, 'cgst', inv.cgst); bump(t, 'sgst', inv.sgst); bump(t, 'igst', inv.igst)
    bump(t, 'cost', items.reduce((a, i) => a + i.unit_cost * i.qty, 0))
    bump(t, 'pieces_without_cost', items.filter((i) => !i.unit_cost).reduce((a, i) => a + i.qty, 0))
    bump(t, 'goods_value', itemLines.reduce((a, l) => a + l.taxable, 0))
    const d = counts(days, day, fresh)
    bump(d, 'orders', 1); bump(d, 'pieces', pieces); bump(d, 'net_sales', o.total)
    const rows = [counts(channels, o.channel, fresh), counts(payments, o.payment_method || 'online', fresh)]
    if (o.channel === 'store') rows.push(counts(staff, o.sold_by || 'Not recorded', fresh))
    for (const r of rows) { bump(r, 'orders', 1); bump(r, 'net_sales', o.total) }
    items.forEach((it, i) => {
      const ln = itemLines[i]
      if (!ln) return
      const pr = counts(products, `${it.product_id}|${it.name}`, () => ({ product_id: it.product_id, name: it.name, v: {} })).v
      bump(pr, 'pieces', it.qty); bump(pr, 'net_sales', ln.amount); bump(pr, 'taxable', ln.taxable); bump(pr, 'cost', it.unit_cost * it.qty)
      const p = it.product_id == null ? undefined : db().products.find((x) => x.id === it.product_id)
      const dep = p?.department ?? '', cat = p?.category ?? ''
      const c = counts(categories, `${dep}|${cat}`, () => ({ department: dep, category: cat, v: {} })).v
      bump(c, 'pieces', it.qty); bump(c, 'net_sales', ln.amount)
    })
    for (const r of inv.by_rate) {
      const g = counts(rates, r.rate, fresh)
      bump(g, 'taxable', r.taxable); bump(g, 'cgst', r.cgst); bump(g, 'sgst', r.sgst); bump(g, 'igst', r.igst)
    }
  }

  const bills = db().purchases.filter((p) => p.bill_date >= start && p.bill_date <= end)
  const z = (k: string) => t[k] ?? 0
  const totals: Totals = {
    orders: z('orders'), pieces: z('pieces'), gross: z('gross'), discount: z('discount'), shipping: z('shipping'), net_sales: z('net_sales'),
    taxable: z('taxable'), cgst: z('cgst'), sgst: z('sgst'), igst: z('igst'), cost: z('cost'), pieces_without_cost: z('pieces_without_cost'),
    gst: z('cgst') + z('sgst') + z('igst'), gross_profit: z('goods_value') - z('cost'),
  }
  const desc = <T extends { net_sales: number }>(rows: T[]): T[] => rows.sort((a, b) => b.net_sales - a.net_sales)
  const n = (v: Counts, k: string) => v[k] ?? 0
  return {
    start, end, totals,
    purchases: { count: bills.length, total: bills.reduce((a, p) => a + p.total, 0) },
    days: byKey([...days.entries()]).map(([date, v]) => ({ date, orders: n(v, 'orders'), pieces: n(v, 'pieces'), net_sales: n(v, 'net_sales') })),
    channels: byKey([...channels.entries()]).map(([channel, v]) => ({ channel, orders: n(v, 'orders'), net_sales: n(v, 'net_sales') })),
    payments: byKey([...payments.entries()]).map(([method, v]) => ({ method, orders: n(v, 'orders'), net_sales: n(v, 'net_sales') })),
    staff: desc([...staff.entries()].map(([name, v]) => ({ name, orders: n(v, 'orders'), net_sales: n(v, 'net_sales') }))),
    products: desc([...products.values()].map(({ product_id, name, v }) => ({ product_id, name, pieces: n(v, 'pieces'), net_sales: n(v, 'net_sales'),
      taxable: n(v, 'taxable'), cost: n(v, 'cost') }))).slice(0, 50),
    categories: desc([...categories.values()].map(({ department, category, v }) => ({ department, category, pieces: n(v, 'pieces'), net_sales: n(v, 'net_sales') }))),
    gst_rates: [...rates.entries()].sort((a, b) => a[0] - b[0]).map(([rate, v]) => ({ rate, taxable: n(v, 'taxable'), cgst: n(v, 'cgst'), sgst: n(v, 'sgst'), igst: n(v, 'igst') })),
    invoices,
  }
}

route('GET', '/api/admin/reports/sales', (ctx) => {
  requireAdmin(ctx)
  const { invoices: _invoices, ...r } = buildReport(dateParam(ctx.query, 'start'), dateParam(ctx.query, 'end'))
  return r
})

// ------------------------------------------------------------------ the Excel file (xlsx.py, report_workbook)
class Money { readonly paise: number; constructor(paise: number) { this.paise = paise } }
class Bold { readonly value: Cell; constructor(value: Cell) { this.value = value } }
type Cell = string | number | boolean | null | Money | Bold
type Row = Cell[]

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;₹&quot;#,##0.00"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
</cellXfs>
</styleSheet>`

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** 0 -> A, 25 -> Z, 26 -> AA */
export function colName(i: number): string {
  let name = ''
  i += 1
  while (i) { const r = (i - 1) % 26; i = Math.floor((i - 1) / 26); name = String.fromCharCode(65 + r) + name }
  return name
}
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f]/g

function cellXml(ref: string, cell: Cell, boldRow: boolean): string {
  let bold = boldRow, v = cell
  if (v instanceof Bold) { bold = true; v = v.value }
  if (v === null || v === '') return ''
  if (v instanceof Money) return `<c r="${ref}" s="${bold ? 3 : 2}"><v>${(v.paise / 100).toFixed(2)}</v></c>`
  if (v instanceof Bold) v = String(v.value)
  const style = bold ? ' s="1"' : ''
  if (typeof v === 'boolean') v = v ? 'Yes' : 'No'
  if (typeof v === 'number') return `<c r="${ref}"${style}><v>${v}</v></c>`
  // inline text is never read as a formula, so names like "=SUM(...)" stay plain text
  return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEscape(v.replace(BAD_CHARS, ''))}</t></is></c>`
}
const sheetName = (name: string) => name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31)
function cellWidth(cell: Cell): number {
  const v = cell instanceof Bold ? cell.value : cell
  if (v instanceof Money) return (v.paise / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).length + 3
  return v === null ? 0 : String(v).length
}
function sheetXml(rows: Row[], headerRows: Set<number>): string {
  const widths = new Map<number, number>()
  const out = rows.map((row, r0) => {
    const r = r0 + 1
    row.forEach((v, c) => widths.set(c, Math.max(widths.get(c) ?? 0, Math.min(cellWidth(v), 60))))
    return `<row r="${r}">${row.map((v, c) => cellXml(`${colName(c)}${r}`, v, headerRows.has(r))).join('')}</row>`
  })
  const cols = [...widths.entries()].sort((a, b) => a[0] - b[0])
    .map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${Math.max(w, 8) + 2}" customWidth="1"/>`).join('')
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
    `${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${out.join('')}</sheetData></worksheet>`
}

// A ZIP of stored (uncompressed) files: Excel reads it, and it needs no library
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0 }
  return t
})()
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (const b of data) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
export function zipStore(files: [string, string][]): ArrayBuffer {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = [], central: Uint8Array[] = []
  let offset = 0
  const d = new Date()
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  for (const [name, text] of files) {
    const nameBytes = enc.encode(name), data = enc.encode(text), crc = crc32(data)
    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true)   // UTF-8 names, stored
    lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    const cen = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cen.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true)
    cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    cen.set(nameBytes, 46)
    parts.push(local, data)
    central.push(cen)
    offset += local.length + data.length
  }
  const endRec = new Uint8Array(22)
  const ev = new DataView(endRec.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true)
  ev.setUint32(12, central.reduce((a, c) => a + c.length, 0), true); ev.setUint32(16, offset, true)
  const all = [...parts, ...central, endRec]
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0))
  let at = 0
  for (const p of all) { out.set(p, at); at += p.length }
  return out.buffer
}

/** sheets: (name, rows, the row numbers (from 1) to make bold). Returns the .xlsx file. */
export function workbook(sheets: [string, Row[], Set<number>][]): ArrayBuffer {
  const n = sheets.length
  const each = (f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i + 1)).join('')
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
  return zipStore([
    ['[Content_Types].xml', head +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      each((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`) +
      '</Types>'],
    ['_rels/.rels', head +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>'],
    ['xl/workbook.xml', head +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
      sheets.map(([name], i) => `<sheet name="${xmlEscape(sheetName(name))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', head +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      each((i) => `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`) +
      `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      '</Relationships>'],
    ['xl/styles.xml', STYLES],
    ...sheets.map(([, rows, bold], i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(rows, bold)]),
  ])
}

const CHANNEL: Record<string, string> = { online: 'Online store', store: 'Shop counter' }
const PAYMENT: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card (POS)', online: 'Online (Razorpay)' }
const DEPARTMENT: Record<string, string> = { men: 'Men', women: 'Women', kids: 'Kids' }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const longDate = (d: string) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
const dmy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`

/** The report as an Excel file: a summary, then one sheet per table */
export function reportWorkbook(r: ReturnType<typeof buildReport>, storeName: string): ArrayBuffer {
  const t = r.totals
  const M = (p: number) => new Money(p)
  const B = (v: Cell) => new Bold(v)
  const summary: Row[] = [
    [B(`${storeName}: sales report`)], [`${longDate(r.start)} to ${longDate(r.end)}`], [],
    [B('Sales'), null], ['Orders', t.orders], ['Pieces sold', t.pieces],
    ['Gross sales', M(t.gross)], ['Discounts', M(t.discount)], ['Shipping charged', M(t.shipping)],
    [B('Net sales'), B(M(t.net_sales))], [],
    [B('GST'), null], ['Taxable value', M(t.taxable)], ['CGST', M(t.cgst)], ['SGST', M(t.sgst)],
    ['IGST', M(t.igst)], [B('Total GST'), B(M(t.gst))], [],
    [B('Profit'), null], ['Cost of goods sold', M(t.cost)], [B('Gross profit'), B(M(t.gross_profit))],
    ['Pieces sold without a cost price', t.pieces_without_cost], [],
    [B('Purchases'), null], ['Supplier bills', r.purchases.count], ['Purchases total', M(r.purchases.total)], [],
    ['Prices include GST. Paid orders only; cancelled and unpaid orders are left out.'],
  ]
  const invoices: Row[] = [['Date', 'Invoice no.', 'Sold', 'Paid by', 'Payment ref', 'Billed by', 'Customer', 'Place of supply', 'Pieces', 'Discount',
    'Shipping', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total']]
  for (const i of r.invoices) {
    invoices.push([dmy(i.date), i.number, CHANNEL[i.channel] ?? i.channel, PAYMENT[i.payment] ?? i.payment, i.payment_ref, i.sold_by, i.name, i.state,
      i.pieces, M(i.discount), M(i.shipping), M(i.taxable), M(i.cgst), M(i.sgst), M(i.igst), M(i.total)])
  }
  if (r.invoices.length) {
    invoices.push([B('Total'), null, null, null, null, null, null, null, B(t.pieces),
      ...(['discount', 'shipping', 'taxable', 'cgst', 'sgst', 'igst', 'net_sales'] as const).map((k) => B(M(t[k])))])
  }
  const days: Row[] = [['Date', 'Orders', 'Pieces', 'Net sales'], ...r.days.map((d): Row => [dmy(d.date), d.orders, d.pieces, M(d.net_sales)])]
  const products: Row[] = [['Product', 'Pieces', 'Net sales', 'Value before GST', 'Cost', 'Gross profit'], ...r.products.map((p): Row =>
    [p.name, p.pieces, M(p.net_sales), M(p.taxable), M(p.cost), p.cost ? M(p.taxable - p.cost) : 'no cost price'])]
  const categories: Row[] = [['Department', 'Category', 'Pieces', 'Net sales'], ...r.categories.map((c): Row =>
    [DEPARTMENT[c.department] ?? 'None', c.category || 'Other', c.pieces, M(c.net_sales)])]
  const rates: Row[] = [['GST rate', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total GST'], ...r.gst_rates.map((g): Row =>
    [`${g.rate}%`, M(g.taxable), M(g.cgst), M(g.sgst), M(g.igst), M(g.cgst + g.sgst + g.igst)])]
  const channels: Row[] = [['Sold', 'Orders', 'Net sales'], ...r.channels.map((c): Row => [CHANNEL[c.channel] ?? c.channel, c.orders, M(c.net_sales)])]
  channels.push([], [B('Paid by'), B('Orders'), B('Net sales')], ...r.payments.map((p): Row => [PAYMENT[p.method] ?? p.method, p.orders, M(p.net_sales)]))
  if (r.staff.length) channels.push([], [B('Counter sales by'), B('Bills'), B('Net sales')], ...r.staff.map((p): Row => [p.name, p.orders, M(p.net_sales)]))
  const first = new Set([1])
  return workbook([['Summary', summary, new Set<number>()], ['Invoices', invoices, first], ['By day', days, first], ['Products', products, first],
    ['Categories', categories, first], ['GST by rate', rates, first], ['Channels and payments', channels, first]])
}

route('GET', '/api/admin/reports/sales.xlsx', (ctx) => {
  requireAdmin(ctx)
  const start = dateParam(ctx.query, 'start'), end = dateParam(ctx.query, 'end')
  const data = reportWorkbook(buildReport(start, end), settings().store_name)
  return file(data, `sales-${start}-to-${end}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
})
