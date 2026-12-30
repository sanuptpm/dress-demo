/**
 * The shop's API, ported from backend/app/routers/public.py, orders.py and account.py: store details, products,
 * cart prices, the contact form, checkout (Razorpay in test mode, as the real store runs without keys), the
 * customer's order page and tracking, and customer accounts with their wishlist. The demo sends no email, so it
 * answers as the real store does without SMTP: new accounts are ready at once, reset links aren't available.
 */
import { db, nextId, nowIso, save } from '../db'
import { fail, notFound, Reply } from '../http'
import { route, type Ctx } from '../router'
import {
  customerFromSession, customerToken, decode, endSession, optionalCustomer, requireCustomer, stamp, startCustomerSession,
} from '../auth'
import {
  compareSizes, expireStale, holdUntil, invoicePayload, itemsOf, markPaid, orderItemsFor, OutOfStock, quote, release,
  reserve, settings, SOLD, unitPrice,
} from '../services'
import type { Customer, Order, Product, ReturnRequest, Variant } from '../tables'

const LOW_STOCK = 3
const CURRENCY = 'INR'
const RETURN_WINDOW_HOURS = 24
const DEPARTMENTS = ['men', 'women', 'kids'] as const
// The demo is the real store with no Razorpay keys and no SMTP
const TEST_MODE = true
const EMAIL_ENABLED = false

// ------------------------------------------------------------------ request checks (FastAPI + pydantic answers)
/** A field error: answered as the real API's 422 ({ detail: first message, errors: { field: message } }) */
class Invalid extends Error {
  loc: string
  constructor(loc: string, msg: string) { super(msg); this.loc = loc }
}

type Handler = (ctx: Ctx) => unknown
/** Register a route whose field errors become the API's 422 answer */
function on(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, fn: Handler): void {
  route(method, path, (ctx) => {
    try { return fn(ctx) } catch (e) {
      if (e instanceof Invalid) return new Reply({ detail: e.message, errors: { [e.loc]: e.message } }, 422)
      throw e
    }
  })
}

type Obj = Record<string, unknown>
const obj = (v: unknown, loc = 'body'): Obj => {
  if (v && typeof v === 'object' && !Array.isArray(v)) return v as Obj
  throw new Invalid(loc, v == null ? 'Field required' : 'Input should be a valid dictionary or object to extract fields from')
}
const at = (base: string, key: string) => (base ? `${base}.${key}` : key)
const squash = (s: string) => s.split(/\s+/).filter(Boolean).join(' ')

function str(o: Obj, key: string, opts: { min?: number; max?: number; def?: string; base?: string } = {}): string {
  const loc = at(opts.base ?? '', key)
  const v = o[key]
  if (v === undefined || v === null) {
    if (opts.def !== undefined && v === undefined) return opts.def
    throw new Invalid(loc, v === null ? 'Input should be a valid string' : 'Field required')
  }
  if (typeof v !== 'string') throw new Invalid(loc, 'Input should be a valid string')
  if (opts.min !== undefined && v.length < opts.min) throw new Invalid(loc, `String should have at least ${opts.min} character${opts.min === 1 ? '' : 's'}`)
  if (opts.max !== undefined && v.length > opts.max) throw new Invalid(loc, `String should have at most ${opts.max} characters`)
  return v
}

function int(o: Obj, key: string, base: string, min?: number, max?: number): number {
  const loc = at(base, key)
  const raw = o[key]
  if (raw === undefined) throw new Invalid(loc, 'Field required')
  const v = typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new Invalid(loc, 'Input should be a valid integer')
  if (min !== undefined && v < min) throw new Invalid(loc, `Input should be greater than or equal to ${min}`)
  if (max !== undefined && v > max) throw new Invalid(loc, `Input should be less than or equal to ${max}`)
  return v
}

function bool(o: Obj, key: string, def?: boolean): boolean {
  const v = o[key]
  if (v === undefined && def !== undefined) return def
  if (v === undefined) throw new Invalid(key, 'Field required')
  if (typeof v === 'boolean') return v
  if (v === 1 || v === 0) return v === 1
  if (typeof v === 'string' && /^(true|false|1|0|yes|no|on|off|t|f|y|n)$/i.test(v)) return /^(true|1|yes|on|t|y)$/i.test(v)
  throw new Invalid(key, 'Input should be a valid boolean')
}

function list(o: Obj, key: string, min: number, max: number): unknown[] {
  const v = o[key]
  if (v === undefined) throw new Invalid(key, 'Field required')
  if (!Array.isArray(v)) throw new Invalid(key, 'Input should be a valid list')
  if (v.length < min) throw new Invalid(key, `List should have at least ${min} item${min === 1 ? '' : 's'} after validation, not ${v.length}`)
  if (v.length > max) throw new Invalid(key, `List should have at most ${max} items after validation, not ${v.length}`)
  return v
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
function cleanEmail(v: string, loc: string): string {
  const e = v.trim().toLowerCase()
  if (!EMAIL.test(e)) throw new Invalid(loc, 'Enter a valid email address')
  return e
}
function cleanPhone(v: string, loc: string): string {
  let p = v.replace(/[\s-]/g, '')
  if (p.startsWith('+91')) p = p.slice(3)
  if (p.length === 11 && p.startsWith('0')) p = p.slice(1)
  if (!/^[6-9]\d{9}$/.test(p)) throw new Invalid(loc, 'Enter a 10-digit Indian mobile number')
  return p
}
function cleanPincode(v: string, loc: string): string {
  const p = v.trim().replace(/ /g, '')
  if (!/^[1-9]\d{5}$/.test(p)) throw new Invalid(loc, 'Enter a 6-digit PIN code')
  return p
}
function newPassword(v: string, loc: string): string {
  if (v.length < 8) throw new Invalid(loc, 'Use at least 8 characters for your password')
  return v
}

/** CartIn: [variant_id, qty] pairs */
function cartItems(b: Obj): [number, number][] {
  return list(b, 'items', 1, 50).map((raw, i) => {
    const base = `items.${i}`
    const it = obj(raw, base)
    return [int(it, 'variant_id', base), int(it, 'qty', base, 1, 20)]
  })
}

interface CustomerIn { name: string; email: string; phone: string; address1: string; address2: string; city: string; state: string; pincode: string }
function customerIn(raw: unknown): CustomerIn {
  const base = 'customer'
  const c = obj(raw, base)
  return {
    name: squash(str(c, 'name', { min: 2, max: 120, base })),
    email: cleanEmail(str(c, 'email', { max: 200, base }), 'customer.email'),
    phone: cleanPhone(str(c, 'phone', { base }), 'customer.phone'),
    address1: squash(str(c, 'address1', { min: 3, max: 200, base })),
    address2: squash(str(c, 'address2', { max: 200, def: '', base })),
    city: squash(str(c, 'city', { min: 2, max: 80, base })),
    state: squash(str(c, 'state', { min: 2, max: 80, base })),
    pincode: cleanPincode(str(c, 'pincode', { base }), 'customer.pincode'),
  }
}

const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
/** secrets.token_urlsafe(18): 24 url-safe characters */
function urlToken(): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => abc[b % 64]).join('')
}

/** GET handlers don't save by themselves: keep what expire_stale changed */
function expireAndKeep(): void { if (expireStale()) save() }

// ------------------------------------------------------------------ public: store, products, cart, contact
on('GET', '/api/health', () => ({ ok: true }))

on('GET', '/api/store', () => {
  const s = settings()
  return {
    store_name: s.store_name, tagline: s.tagline, announcement: s.announcement, email: s.email, phone: s.phone,
    whatsapp: s.whatsapp, instagram: s.instagram, address: s.address, hours: s.hours, shipping_fee: s.shipping_fee,
    legal_name: s.legal_name, gstin: s.gstin, state: s.state, upi_id: s.upi_id ?? '',
    shipping_policy: s.shipping_policy, return_policy: s.return_policy, privacy_policy: s.privacy_policy ?? '', terms: s.terms ?? '',
    email_enabled: EMAIL_ENABLED, currency: CURRENCY, test_mode: TEST_MODE, razorpay_key_id: '',
  }
})

function liveSizes(p: Product): Variant[] {
  return db().variants.filter((v) => v.product_id === p.id && v.is_active).sort((a, b) => compareSizes(a.size, b.size))
}

export function card(p: Product) {
  const sizes = liveSizes(p)
  const inStock = sizes.filter((v) => v.stock_qty > 0)
  const prices = inStock.length ? inStock.map((v) => unitPrice(v, p)) : sizes.length ? sizes.map((v) => unitPrice(v, p)) : [p.price]
  return {
    id: p.id, slug: p.slug, name: p.name, department: p.department, category: p.category,
    price: Math.min(...prices), price_max: Math.max(...prices), mrp: p.mrp,
    images: p.images || [], sizes: inStock.map((v) => v.size), sold_out: !inStock.length,
  }
}

function department(q: URLSearchParams): string | null {
  const d = q.get('department')
  if (d === null) return null
  if (!(DEPARTMENTS as readonly string[]).includes(d)) throw new Invalid('department', "Input should be 'men', 'women' or 'kids'")
  return d
}

on('GET', '/api/products', ({ query }) => {
  const dep = department(query)
  const category = query.get('category')
  const q = query.get('q')
  const featured = query.has('featured') ? bool({ featured: query.get('featured') }, 'featured') : false
  const sort = query.get('sort') ?? 'new'
  if (!['new', 'price_asc', 'price_desc'].includes(sort)) throw new Invalid('sort', "Input should be 'new', 'price_asc' or 'price_desc'")
  let rows = db().products.filter((p) => p.is_active)
  if (dep) rows = rows.filter((p) => p.department === dep)
  if (category) rows = rows.filter((p) => p.category.toLowerCase() === category.trim().toLowerCase())
  if (q && q.trim()) {
    const like = q.trim().toLowerCase()
    rows = rows.filter((p) => [p.name, p.category, p.fabric].some((f) => (f || '').toLowerCase().includes(like)))
  }
  if (featured) rows = rows.filter((p) => p.featured)
  const primary = (a: Product, b: Product): number =>
    sort === 'new' ? (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)
      : sort === 'price_asc' ? a.price - b.price : b.price - a.price
  const items = [...rows].sort((a, b) => primary(a, b) || b.id - a.id).map(card)
  // Sold-out pieces go to the end, but stay visible (a stable sort)
  return items.sort((a, b) => Number(a.sold_out) - Number(b.sold_out))
})

on('GET', '/api/banners', () =>
  db().banners.filter((b) => b.is_active).sort((a, b) => a.position - b.position || a.id - b.id)
    .map(({ id, image, title, subtitle, button_label, link, position, is_active }) => ({ id, image, title, subtitle, button_label, link, position, is_active })))

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

on('GET', '/api/categories', ({ query }) => {
  const dep = department(query)
  const counts = new Map<string, number>()
  for (const p of db().products) {
    if (!p.is_active || p.category === '' || (dep && p.department !== dep)) continue
    counts.set(p.category, (counts.get(p.category) || 0) + 1)
  }
  return [...counts.entries()].sort((a, b) => byName(a[0], b[0])).map(([name, count]) => ({ name, count }))
})

on('GET', '/api/departments', () => {
  const groups = new Map<string, { dep: string; cat: string; n: number }>()
  for (const p of db().products) {
    if (!p.is_active) continue
    const k = `${p.department}\u0000${p.category}`
    const g = groups.get(k) || { dep: p.department, cat: p.category, n: 0 }
    g.n++
    groups.set(k, g)
  }
  const out = DEPARTMENTS.map((key) => ({ key, count: 0, categories: [] as { name: string; count: number }[] }))
  for (const g of [...groups.values()].sort((a, b) => byName(a.cat, b.cat))) {
    const d = out.find((x) => x.key === g.dep)
    if (!d) continue
    d.count += g.n
    if (g.cat) d.categories.push({ name: g.cat, count: g.n })
  }
  return out
})

on('GET', '/api/products/:slug', ({ params }) => {
  const p = db().products.find((x) => x.slug === params.slug && x.is_active)
  if (!p) return notFound("This product isn't available")
  const variants = liveSizes(p).map((v) => ({
    id: v.id, size: v.size, price: unitPrice(v, p), in_stock: v.stock_qty > 0,
    left: v.stock_qty > 0 && v.stock_qty <= LOW_STOCK ? v.stock_qty : null,
  }))
  return { ...card(p), description: p.description, fabric: p.fabric, care: p.care, variants }
})

on('POST', '/api/cart/quote', ({ body }) => quote(cartItems(obj(body))))

on('POST', '/api/contact', ({ body }) => {
  const b = obj(body)
  const name = squash(str(b, 'name', { min: 2, max: 120 }))
  const email = str(b, 'email', { max: 200 }).trim().toLowerCase()
  if (!EMAIL.test(email)) throw new Invalid('email', 'Enter a valid email address')
  const phone = squash(str(b, 'phone', { max: 20, def: '' }))
  const order_number = squash(str(b, 'order_number', { max: 20, def: '' }))
  const message = str(b, 'message', { min: 5, max: 3000 })
  const website = str(b, 'website', { def: '' })
  if (!website) {   // a bot filled the hidden field: pretend it worked
    db().contact_messages.push({ id: nextId('contact_messages'), name, email, phone, order_number, message, is_read: false, created_at: nowIso() })
  }
  return new Reply({ ok: true }, 201)
})

// ------------------------------------------------------------------ orders
const payment = (o: Order) => ({ key_id: '', order_id: o.razorpay_order_id || '', amount: o.total, currency: CURRENCY, test_mode: TEST_MODE })

interface ReturnItem { order_item_id: number; name: string; size: string; qty: number }
const returnOf = (o: Order): ReturnRequest | undefined => db().return_requests.find((r) => r.order_id === o.id)

function returnDeadline(o: Order): string | null {
  if (o.status !== 'delivered' || !o.delivered_at) return null
  return new Date(Date.parse(o.delivered_at) + RETURN_WINDOW_HOURS * 3_600_000).toISOString()
}
function canRequestReturn(o: Order): boolean {
  const deadline = returnDeadline(o)
  return o.channel === 'online' && deadline !== null && !returnOf(o) && Date.now() <= Date.parse(deadline)
}

/** OrderPublicOut */
function publicOrder(o: Order) {
  const rr = returnOf(o)
  return {
    token: o.token, number: o.number, status: o.status, name: o.name, email: o.email, phone: o.phone,
    address1: o.address1, address2: o.address2, city: o.city, state: o.state, pincode: o.pincode,
    subtotal: o.subtotal, discount: o.discount ?? 0, shipping_fee: o.shipping_fee, total: o.total,
    courier: o.courier, tracking_number: o.tracking_number, created_at: o.created_at, reserved_until: o.reserved_until,
    paid_at: o.paid_at, shipped_at: o.shipped_at, delivered_at: o.delivered_at,
    return_status: '',   // OrderPublicOut's default: the order page reads return_request
    cancelled_at: o.cancelled_at,
    items: itemsOf(o.id).sort((a, b) => a.id - b.id).map(({ id, product_id, variant_id, name, size, image, unit_price, qty }) => ({ id, product_id, variant_id, name, size, image, unit_price, qty })),
    return_deadline: returnDeadline(o), can_request_return: canRequestReturn(o),
    return_request: rr ? {
      reason: rr.reason, description: rr.description, items: rr.items as unknown as ReturnItem[], status: rr.status,
      admin_note: rr.admin_note, created_at: rr.created_at, decided_at: rr.decided_at,
    } : null,
  }
}

function orderByToken(token: string): Order {
  return db().orders.find((o) => o.token === token) ?? notFound('Order not found')
}

on('POST', '/api/orders', (ctx) => {
  const b = obj(ctx.body)
  const items = cartItems(b)
  const c = customerIn(b.customer)
  const note = str(b, 'note', { max: 500, def: '' })
  const saveDetails = bool(b, 'save_details', false)
  const account = optionalCustomer(ctx)
  expireStale()
  const q = quote(items)
  if (q.problems.length) return fail(409, { message: 'Some items in your bag changed', problems: q.problems })
  const id = nextId('orders')
  const o: Order = {
    id, customer_id: account ? account.id : null, number: String(1000 + id), token: urlToken(), status: 'pending',
    channel: 'online', payment_method: '', payment_ref: '', sold_by_id: null, sold_by: '', discount: 0,
    ...c, note: note.trim(), subtotal: q.subtotal, shipping_fee: q.shipping, total: q.total,
    razorpay_order_id: null, razorpay_payment_id: null, refund_id: null, courier: '', tracking_number: '', admin_note: '',
    created_at: nowIso(), reserved_until: holdUntil(), paid_at: null, shipped_at: null, delivered_at: null, cancelled_at: null,
  }
  const lines = orderItemsFor(o.id, q.lines)
  db().order_items.push(...lines)
  try {
    reserve(o)   // all or nothing
  } catch (e) {
    // roll back: the order and its lines were never made
    const ids = new Set(lines.map((l) => l.id))
    db().order_items = db().order_items.filter((l) => !ids.has(l.id))
    if (e instanceof OutOfStock) return fail(409, { message: e.message, problems: [e.message] })
    throw e
  }
  o.razorpay_order_id = `order_mock_${randomHex(8)}`   // razorpay.create_order in test mode
  db().orders.push(o)
  if (account && saveDetails) {   // the sign-in email stays as it is
    const { email: _email, ...details } = c
    Object.assign(account, details)
  }
  return new Reply({ token: o.token, number: o.number, total: o.total, payment: payment(o) }, 201)
})

on('POST', '/api/orders/track', ({ body }) => {
  const b = obj(body)
  const number = str(b, 'number', { min: 1, max: 20 }).trim().replace(/^#+/, '')
  const contact = str(b, 'contact', { min: 3, max: 200 }).trim().toLowerCase()
  const digits = contact.replace(/\D/g, '').slice(-10)
  const o = db().orders.find((x) => x.number === number && ((x.email || '').toLowerCase() === contact || x.phone === (digits || '-')))
  if (!o) return notFound("We couldn't find that order. Check the order number and the phone or email you used at checkout.")
  return { token: o.token }
})

on('GET', '/api/orders/:token', ({ params }) => {
  expireAndKeep()
  return publicOrder(orderByToken(params.token))
})

on('GET', '/api/orders/:token/invoice', ({ params }) => {
  const o = orderByToken(params.token)
  if (!SOLD.includes(o.status)) return fail(409, 'The invoice is ready once the order is paid')
  return invoicePayload(o)
})

on('POST', '/api/orders/:token/pay', ({ params }) => {
  expireStale()
  const o = orderByToken(params.token)
  if (o.status !== 'pending') {
    return fail(409, ['expired', 'cancelled'].includes(o.status) ? "This order can't be paid any more. Please place a new order." : 'This order is already paid.')
  }
  return payment(o)
})

const MOCK_SIGNATURE = 'mock'

on('POST', '/api/orders/:token/verify', ({ params, body }) => {
  const b = obj(body)
  const orderId = str(b, 'razorpay_order_id', { min: 1, max: 60 })
  const paymentId = str(b, 'razorpay_payment_id', { min: 1, max: 60 })
  const signature = str(b, 'razorpay_signature', { min: 1, max: 200 })
  const o = orderByToken(params.token)
  if (orderId !== o.razorpay_order_id) return fail(400, 'This payment is for a different order')
  // Test mode: the test signature "mock" is the only one accepted
  if (signature !== MOCK_SIGNATURE) return fail(400, `We couldn't confirm this payment. If money was taken, contact us with order ${o.number}.`)
  markPaid(o, paymentId)
  return publicOrder(o)
})

on('POST', '/api/orders/:token/cancel', ({ params }) => {
  const o = orderByToken(params.token)
  if (o.status !== 'pending') return fail(409, 'Only unpaid orders can be cancelled here. Please contact us.')
  o.status = 'cancelled'
  o.cancelled_at = nowIso()
  release(o, 'released')
  return publicOrder(o)
})

on('POST', '/api/orders/:token/return-request', ({ params, body }) => {
  const b = obj(body)
  const ids = list(b, 'item_ids', 1, 50).map((_, i) => int(b.item_ids as Obj, String(i), 'item_ids'))
  const reason = str(b, 'reason')
  if (!['defect', 'damaged', 'wrong_item'].includes(reason)) throw new Invalid('reason', "Input should be 'defect', 'damaged' or 'wrong_item'")
  const description = str(b, 'description', { min: 10, max: 2000 })
  const video = bool(b, 'has_unboxing_video'), unused = bool(b, 'unused'), notSize = bool(b, 'not_size_or_mind')
  const o = orderByToken(params.token)
  if (returnOf(o)) return fail(409, "You have already reported a problem with this order. We'll get back to you on WhatsApp.")
  if (o.status !== 'delivered') return fail(409, 'You can report a problem once the order has been delivered.')
  if (!canRequestReturn(o)) {
    return fail(409, `Problems must be reported within ${RETURN_WINDOW_HOURS} hours of delivery, and that time has passed for this order. Please contact us if you need help.`)
  }
  if (!(video && unused && notSize)) {
    return fail(422, "This request doesn't meet the return policy: we need an unboxing video, the item unused with its tags, and a reason other than size or a change of mind.")
  }
  const byId = new Map(itemsOf(o.id).map((i) => [i.id, i]))
  if (ids.some((i) => !byId.has(i))) return fail(422, 'Choose items from this order')
  const picked = [...new Set(ids)].map((i) => byId.get(i)!)
  const items: ReturnItem[] = picked.map((i) => ({ order_item_id: i.id, name: i.name, size: i.size, qty: i.qty }))
  db().return_requests.push({
    id: nextId('return_requests'), order_id: o.id, items: items as unknown as ReturnRequest['items'], reason, description,
    status: 'open', admin_note: '', created_at: nowIso(), decided_at: null,
  })
  return new Reply(publicOrder(o), 201)
})

// ------------------------------------------------------------------ customer accounts
const accountOut = (c: Customer) => ({
  id: c.id, name: c.name, email: c.email, phone: c.phone, address1: c.address1, address2: c.address2,
  city: c.city, state: c.state, pincode: c.pincode, created_at: c.created_at,
})
/** Sets the session "cookie" and gives the first access token with the account */
const signedIn = (c: Customer) => ({ token: startCustomerSession(c), customer: accountOut(c) })
const byEmail = (email: string) => db().customers.find((c) => c.email === email)

on('POST', '/api/account/register', ({ body }) => {
  const b = obj(body)
  const name = squash(str(b, 'name', { min: 2, max: 120 }))
  const email = cleanEmail(str(b, 'email', { max: 200 }), 'email')
  const password = newPassword(str(b, 'password', { max: 200 }), 'password')
  let c = byEmail(email)
  if (c && c.email_verified) return fail(409, 'There is already an account with this email. Please sign in.')
  if (!c) {
    c = { id: nextId('customers'), email, password, name, phone: '', address1: '', address2: '', city: '', state: '', pincode: '',
      email_verified: !EMAIL_ENABLED, created_at: nowIso() }
    db().customers.push(c)
  } else {   // signed up before but never confirmed: start again with these details
    c.name = name
    c.password = password
    c.email_verified = !EMAIL_ENABLED   // no email to confirm with: ready at once
  }
  const s = signedIn(c)
  return new Reply({ token: s.token, customer: s.customer, confirm_sent: false, email: '' }, 201)
})

on('POST', '/api/account/confirm', ({ body }) => {
  const token = str(obj(body), 'token', { max: 2000 })
  const data = decode(token, 'confirm')
  const c = data ? db().customers.find((x) => x.id === Number(data.sub)) : undefined
  if (!c || !data || data.em !== c.email) return fail(400, "This link has expired or isn't right. Sign in to get a new one.")
  if (c.email_verified) return fail(409, 'Your email is already confirmed. Please sign in.')
  c.email_verified = true
  return signedIn(c)
})

on('POST', '/api/account/resend-confirmation', ({ body }) => {
  str(obj(body), 'email', { max: 200 })
  return fail(409, "Email isn't set up for this store. Contact the store for help.")
})

on('POST', '/api/account/login', ({ body }) => {
  const b = obj(body)
  const email = str(b, 'email', { max: 200 }).trim().toLowerCase()
  const password = str(b, 'password', { max: 200 })
  const c = byEmail(email)
  if (!c || c.password !== password) return fail(401, 'Wrong email or password')
  if (!c.email_verified) return fail(403, { message: 'Please confirm your email first: open the link we sent you.', unconfirmed: true })
  return signedIn(c)
})

on('POST', '/api/account/session', () => {
  const c = customerFromSession()
  return { token: customerToken(c), customer: accountOut(c) }
})

on('DELETE', '/api/account/session', () => { endSession('customer') })

on('GET', '/api/account/me', (ctx) => accountOut(requireCustomer(ctx)))

on('PUT', '/api/account/me', (ctx) => {
  const b = obj(ctx.body)
  const name = squash(str(b, 'name', { min: 2, max: 120 }))
  const phoneRaw = str(b, 'phone', { def: '' })
  const address1 = squash(str(b, 'address1', { max: 200, def: '' }))
  const address2 = squash(str(b, 'address2', { max: 200, def: '' }))
  const city = squash(str(b, 'city', { max: 80, def: '' }))
  const state = squash(str(b, 'state', { max: 80, def: '' }))
  const pinRaw = str(b, 'pincode', { def: '' })
  const phone = phoneRaw.trim() ? cleanPhone(phoneRaw, 'phone') : ''
  const pincode = pinRaw.trim() ? cleanPincode(pinRaw, 'pincode') : ''
  // An address is either left out or complete
  const parts: [string, number, string][] = [[address1, 3, 'Enter your house number and street'], [city, 2, 'Enter your city'],
    [state, 2, 'Choose your state'], [pincode, 6, 'Enter a 6-digit PIN code']]
  if (parts.some(([v]) => v) || address2) {
    for (const [v, least, msg] of parts) if (v.length < least) throw new Invalid('request', msg)
  }
  const c = requireCustomer(ctx)
  Object.assign(c, { name, phone, address1, address2, city, state, pincode })
  return accountOut(c)
})

on('POST', '/api/account/password', (ctx) => {
  const b = obj(ctx.body)
  const current = str(b, 'current_password', { max: 200 })
  const next = newPassword(str(b, 'new_password', { max: 200 }), 'new_password')
  const c = requireCustomer(ctx)
  if (c.password !== current) return fail(400, 'Your current password is wrong')
  c.password = next   // a new password stamp: other sessions end
  return signedIn(c)
})

on('POST', '/api/account/forgot', ({ body }) => {
  str(obj(body), 'email', { max: 200 })
  return fail(409, "Password reset by email isn't available. Contact the store for help.")
})

on('POST', '/api/account/reset', ({ body }) => {
  const b = obj(body)
  const token = str(b, 'token', { max: 2000 })
  const next = newPassword(str(b, 'new_password', { max: 200 }), 'new_password')
  const data = decode(token, 'reset')
  const c = data ? db().customers.find((x) => x.id === Number(data.sub)) : undefined
  if (!c || !data || data.pw !== stamp(c.password)) return fail(400, 'This link has expired or was already used. Ask for a new one.')
  c.password = next
  c.email_verified = true   // the reset link reached their inbox, so the email is theirs
  return signedIn(c)
})

on('GET', '/api/account/orders', (ctx) => {
  const c = requireCustomer(ctx)
  expireAndKeep()
  return db().orders.filter((o) => o.customer_id === c.id)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id))
    .slice(0, 200)
    .map((o) => {
      const items = itemsOf(o.id).sort((a, b) => a.id - b.id)
      const rr = returnOf(o)
      return {
        token: o.token, number: o.number, status: o.status, total: o.total, created_at: o.created_at,
        item_count: items.reduce((s, i) => s + i.qty, 0), image: items.find((i) => i.image)?.image ?? '',
        courier: o.courier, tracking_number: o.tracking_number, shipped_at: o.shipped_at, delivered_at: o.delivered_at,
        return_status: rr ? rr.status : '', can_request_return: canRequestReturn(o),
      }
    })
})

// ------------------------------------------------------------------ wishlist
on('GET', '/api/account/wishlist', (ctx) => {
  const c = requireCustomer(ctx)
  return db().wishlist_items.filter((w) => w.customer_id === c.id).sort((a, b) => b.id - a.id)
    .map((w) => db().products.find((p) => p.id === w.product_id))
    .filter((p): p is Product => Boolean(p && p.is_active))
    .map(card)
})

function productId(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new Invalid('product_id', 'Input should be a valid integer, unable to parse string as an integer')
  return Number(raw)
}

on('PUT', '/api/account/wishlist/:id', (ctx) => {
  const id = productId(ctx.params.id)
  const c = requireCustomer(ctx)
  const p = db().products.find((x) => x.id === id)
  if (!p || !p.is_active) return notFound("This product isn't available")
  if (!db().wishlist_items.some((w) => w.customer_id === c.id && w.product_id === id)) {
    db().wishlist_items.push({ id: nextId('wishlist_items'), customer_id: c.id, product_id: id, created_at: nowIso() })
  }
  return new Reply('', 204)
})

on('DELETE', '/api/account/wishlist/:id', (ctx) => {
  const id = productId(ctx.params.id)
  const c = requireCustomer(ctx)
  db().wishlist_items = db().wishlist_items.filter((w) => !(w.customer_id === c.id && w.product_id === id))
  return new Reply('', 204)
})
