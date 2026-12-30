/**
 * The owner's side that isn't products or sales, ported from backend/app: staff sign-in and sessions
 * (routers/admin.py), first-time setup, your own account, clearing data, starting fresh, backups and restore
 * (routers/setup.py, owner.py), staff accounts (routers/staff.py), messages and settings (routers/admin.py).
 * The demo behaves like the real store without SMTP: nobody needs to confirm an email, nothing is ever sent.
 */
import { db, nextId, nowIso, randomCode, replaceTables, resetDemo, tablesOf } from '../db'
import { decode, endSession, requireAdmin, requireStaff, staffFromSession, staffToken, startStaffSession, stamp } from '../auth'
import { fail, file, Reply } from '../http'
import { route, type Ctx } from '../router'
import { assignBarcodes } from '../services'
import type { Owner, StoreSettings, Tables } from '../tables'

// ------------------------------------------------------------------ small helpers (FastAPI/pydantic behaviour)
type Body = Record<string, unknown>
const bodyOf = (ctx: Ctx): Body => (ctx.body && typeof ctx.body === 'object' ? ctx.body as Body : {})

/** A 422 like FastAPI's field errors (the site shows detail[0].msg) */
const invalid = (field: string, msg: string): never =>
  fail(422, [{ type: 'value_error', loc: ['body', field], msg, input: null }])

const WEAK_PASSWORDS = new Set(['', 'admin', 'admin123', 'password', 'changeme', 'admin12345'])
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const squash = (v: string): string => v.split(/\s+/).filter(Boolean).join(' ')

function str(b: Body, field: string, opts: { max: number; min?: number; dflt?: string }): string {
  const v = b[field] ?? opts.dflt
  if (typeof v !== 'string') return invalid(field, v === undefined ? 'Field required' : 'Input should be a valid string')
  if (v.length > opts.max) return invalid(field, `String should have at most ${opts.max} characters`)
  if (opts.min && v.length < opts.min) return invalid(field, `String should have at least ${opts.min} character${opts.min > 1 ? 's' : ''}`)
  return v
}
const optStr = (b: Body, field: string, max: number): string | null => (b[field] === undefined || b[field] === null ? null : str(b, field, { max }))
function email(b: Body, field = 'email'): string {
  const v = str(b, field, { max: 200 })
  if (!EMAIL.test(v)) invalid(field, `String should match pattern '${EMAIL.source}'`)
  return v
}
function strong(v: string, field: string): string {
  if (v.length < 10 || WEAK_PASSWORDS.has(v.toLowerCase())) invalid(field, 'Value error, Use a password of at least 10 characters')
  return v
}
function bool(b: Body, field: string): boolean {
  const v = b[field]
  if (typeof v === 'boolean') return v
  return invalid(field, v === undefined ? 'Field required' : 'Input should be a valid boolean')
}
function role(b: Body, field: string, dflt?: string): string {
  const v = b[field] ?? dflt
  if (v !== 'admin' && v !== 'billing') return invalid(field, v === undefined ? 'Field required' : "Input should be 'admin' or 'billing'")
  return v
}
function queryBool(v: string | null, dflt: boolean): boolean {
  if (v === null) return dflt
  if (['1', 'true', 'yes', 'on', 't', 'y'].includes(v.toLowerCase())) return true
  if (['0', 'false', 'no', 'off', 'f', 'n'].includes(v.toLowerCase())) return false
  return fail(422, [{ type: 'bool_parsing', loc: ['query', 'read'], msg: 'Input should be a valid boolean, unable to interpret input', input: v }])
}

const ownerByEmail = (e: string): Owner | undefined => db().owners.find((o) => o.email === e)
const me = (o: Owner) => ({ email: o.email, name: o.name, role: o.role })
const signedIn = (o: Owner) => ({ token: startStaffSession(o), ...me(o) })

/** setup._owner_ok: the signed-in admin's password, again */
function ownerOk(em: string, password: string): Owner {
  const o = ownerByEmail(em)
  if (!o || o.password !== password) return fail(403, "That password isn't right")
  return o
}

// ------------------------------------------------------------------ store settings (public.store / StoreOut)
const STORE_FIELDS = ['store_name', 'tagline', 'announcement', 'email', 'phone', 'whatsapp', 'instagram', 'address', 'hours',
  'shipping_fee', 'legal_name', 'gstin', 'state', 'upi_id', 'shipping_policy', 'return_policy', 'privacy_policy', 'terms'] as const

/** content.DEFAULTS */
const DEFAULTS = {
  store_name: 'Studio Loom', tagline: 'Thoughtfully made clothing, crafted in small batches.',
  announcement: 'Shipping across India with tracked delivery', email: 'hello@example.com', phone: '+91 98765 43210',
  whatsapp: '919876543210', instagram: '', address: 'Studio address, City, State 000000', hours: 'Mon–Sat, 10 am – 6 pm',
  shipping_fee: 7900,
}

/** services.store_settings: the one settings row, made when missing (policies: kept from before when known) */
function storeSettings(policies?: Pick<StoreSettings, 'shipping_policy' | 'return_policy' | 'privacy_policy' | 'terms'>): StoreSettings {
  let s = db().store_settings.find((x) => x.id === 1)
  if (!s) {
    s = { id: 1, ...DEFAULTS, free_shipping_over: 0, legal_name: '', gstin: '', state: '', upi_id: '',
      shipping_policy: '', return_policy: '', privacy_policy: '', terms: '', ...policies }
    db().store_settings.push(s)
  }
  return s
}

function storeOut() {
  const s = storeSettings()
  const out: Record<string, unknown> = {}
  for (const k of STORE_FIELDS) out[k] = s[k]
  return { ...out, email_enabled: false, currency: 'INR', test_mode: true, razorpay_key_id: '' }
}

/** schemas.StoreIn, with its validators (fields left out get their defaults; None ones stay as they are) */
function storeIn(b: Body): Partial<StoreSettings> {
  const clean = (f: string, max: number) => squash(str(b, f, { max, dflt: '' }))
  const out: Partial<StoreSettings> = {
    store_name: squash(str(b, 'store_name', { max: 80, min: 1 })),
    tagline: clean('tagline', 200), announcement: clean('announcement', 160), email: clean('email', 200),
    phone: clean('phone', 30), address: str(b, 'address', { max: 400, dflt: '' }), hours: clean('hours', 120),
    legal_name: clean('legal_name', 160), state: clean('state', 80),
    shipping_policy: str(b, 'shipping_policy', { max: 20000, dflt: '' }), return_policy: str(b, 'return_policy', { max: 20000, dflt: '' }),
  }
  const fee = b.shipping_fee ?? 0
  if (typeof fee !== 'number' || !Number.isInteger(fee)) return invalid('shipping_fee', 'Input should be a valid integer')
  if (fee < 0) invalid('shipping_fee', 'Input should be greater than or equal to 0')
  if (fee > 1e9) invalid('shipping_fee', 'Input should be less than or equal to 1000000000')
  out.shipping_fee = fee
  const gstin = str(b, 'gstin', { max: 15, dflt: '' }).trim().toUpperCase()
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) invalid('gstin', 'Value error, GSTIN: 15 characters, e.g. 32ABCDE1234F1Z5')
  out.gstin = gstin
  const wa = str(b, 'whatsapp', { max: 30, dflt: '' }).replace(/\D/g, '')
  if (wa && !(wa.length >= 10 && wa.length <= 15)) invalid('whatsapp', 'Value error, WhatsApp number: country code and number, e.g. 919876543210')
  out.whatsapp = wa
  let ig = squash(str(b, 'instagram', { max: 80, dflt: '' }))
  for (const p of ['https://', 'www.', 'instagram.com/']) if (ig.startsWith(p)) ig = ig.slice(p.length)
  ig = ig.replace(/^[/@ ]+|[/@ ]+$/g, '')
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) invalid('instagram', 'Value error, Instagram: just the username, e.g. studioloom')
  out.instagram = ig
  const privacy = optStr(b, 'privacy_policy', 20000)
  if (privacy !== null) out.privacy_policy = privacy
  const terms = optStr(b, 'terms', 20000)
  if (terms !== null) out.terms = terms
  let upi = optStr(b, 'upi_id', 80)
  if (upi !== null) {
    upi = upi.trim().replace(/ /g, '')
    if (upi && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(upi)) invalid('upi_id', 'Value error, UPI ID: like yourshop@okaxis or 9876543210@ybl')
    out.upi_id = upi
  }
  return out
}

// ------------------------------------------------------------------ owner.py: setup, backups, clearing
/** Set up: there is an active admin (billing staff alone can't run the store) */
const hasOwner = (): boolean => db().owners.some((o) => o.role === 'admin' && o.is_active)

/** The demo has no server log: the setup code goes to the browser console instead */
function announceSetup(): void {
  console.info(`[demo] No owner account yet. Open /admin/setup and enter this setup code: ${db().setup_code}`)
}

const checkSetupCode = (code: string): boolean =>
  code.replace(/[\s-]/g, '').toUpperCase() === db().setup_code.replace(/-/g, '').toUpperCase()

function createOwner(em: string, password: string): Owner {
  const o: Owner = { id: nextId('owners'), email: em.trim().toLowerCase(), password, name: '', role: 'admin', is_active: true,
    email_verified: true, created_at: nowIso() }
  db().owners.push(o)
  db().setup_code = randomCode()          // the old code is used up
  return o
}

/** Backups kept in the browser: a few only, since localStorage holds about 5 MB in all */
const KEEP_BACKUPS = 5
const MAX_BACKUP_CHARS = 2_400_000
const BACKUP_FORMAT = 'studio-loom-demo-backup'

const pad = (n: number) => String(n).padStart(2, '0')
function backupName(kind: string): string {
  const d = new Date()
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(2)), (x) => x.toString(16).padStart(2, '0')).join('')
  return `backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${hex}-${kind}.json`
}

function makeBackup(kind = 'manual'): { name: string; size: number } {
  const created_at = nowIso()
  const data = JSON.stringify({ format: BACKUP_FORMAT, created_at, tables: tablesOf() })
  const b = { name: backupName(kind), created_at, size: new Blob([data]).size, data }
  // newest first: drop the oldest past the count or the storage budget (the new one always stays)
  let total = 0
  db().backups = [b, ...db().backups].filter((x, i) => { total += x.data.length; return i === 0 || (i < KEEP_BACKUPS && total <= MAX_BACKUP_CHARS) })
  return { name: b.name, size: b.size }
}

const SAFE_NAME = /^[A-Za-z0-9._-]{1,120}$/
const findBackup = (name: string) => (SAFE_NAME.test(name) && name.endsWith('.json') ? db().backups.find((b) => b.name === name) : undefined)

const TABLES: (keyof Tables)[] = ['banners', 'contact_messages', 'customers', 'owners', 'products', 'purchases', 'store_settings',
  'orders', 'variants', 'wishlist_items', 'order_items', 'purchase_items', 'return_requests', 'stock_movements']

function emptyTables(): Tables {
  const t: Partial<Record<keyof Tables, unknown[]>> = {}
  for (const k of TABLES) t[k] = []
  return t as Tables
}

class BadBackup extends Error {}

/** A backup file's tables, checked like owner.restore checks the .zip */
function readBackup(text: string): Tables {
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { throw new BadBackup("That isn't a backup file (.json made by this demo store)") }
  const p = parsed as { format?: unknown; tables?: unknown } | null
  if (!p || typeof p !== 'object' || p.format !== BACKUP_FORMAT || !p.tables || typeof p.tables !== 'object') {
    throw new BadBackup("That file isn't a store backup (.json made by this demo store)")
  }
  const src = p.tables as Record<string, unknown>
  if (!['products', 'store_settings', 'orders'].every((k) => Array.isArray(src[k]))) {
    throw new BadBackup("The database in that backup is damaged or isn't from this store")
  }
  const t = emptyTables() as unknown as Record<string, unknown[]>
  for (const k of TABLES) if (Array.isArray(src[k])) t[k] = src[k] as unknown[]
  return t as unknown as Tables
}

// what seed.py made: the sample catalogue, banners and sign-ins (the demo catalogue itself is demo.py's)
const SAMPLE_PRODUCTS = ['Everyday Cotton Tee', 'Linen Relaxed Shirt', 'Wrap Midi Dress', 'Block Print Kurta', 'Straight Fit Chinos',
  'Oversized Graphic Tee', 'Everyday Cotton Tee — Olive', 'Pleated Wide Trousers', 'Twirl Cotton Frock', 'Kids Striped Tee', 'Kids Festive Kurta']
const SAMPLE_BANNERS = ['The festive edit', 'Linen for every day', 'Made to twirl']
const SAMPLE_EMAILS = ['cashier@example.com', 'customer@example.com']
const PARTS = ['sample_products', 'products', 'orders', 'customers', 'purchases', 'banners', 'messages']

/** Uploaded pictures nothing uses any more (owner._delete_pictures) */
function dropUnusedUploads(): void {
  const t = db()
  const used = new Set<string>([...t.products.flatMap((p) => p.images), ...t.banners.map((b) => b.image), ...t.order_items.map((i) => i.image)])
  for (const url of Object.keys(t.uploads)) if (!used.has(url)) delete t.uploads[url]
}

function removeProducts(ids: number[]): number {
  if (!ids.length) return 0
  const t = db()
  const set = new Set(ids)
  const vids = new Set(t.variants.filter((v) => set.has(v.product_id)).map((v) => v.id))
  for (const i of t.order_items) if (i.product_id !== null && set.has(i.product_id)) { i.product_id = null; i.variant_id = null }
  for (const i of t.purchase_items) if (i.variant_id !== null && vids.has(i.variant_id)) i.variant_id = null
  t.stock_movements = t.stock_movements.filter((m) => !vids.has(m.variant_id))
  t.wishlist_items = t.wishlist_items.filter((w) => !set.has(w.product_id))
  t.variants = t.variants.filter((v) => !set.has(v.product_id))
  t.products = t.products.filter((p) => !set.has(p.id))
  dropUnusedUploads()
  return ids.length
}

/** The sample cashier and customer (their bills and orders stay). Admins are never removed here. */
function removeSampleUsers(): number {
  const t = db()
  const before = t.owners.length
  t.owners = t.owners.filter((o) => !(SAMPLE_EMAILS.includes(o.email) && o.role !== 'admin'))
  let n = before - t.owners.length
  const ids = new Set(t.customers.filter((c) => SAMPLE_EMAILS.includes(c.email)).map((c) => c.id))
  if (ids.size) {
    for (const o of t.orders) if (o.customer_id !== null && ids.has(o.customer_id)) o.customer_id = null
    t.wishlist_items = t.wishlist_items.filter((w) => !ids.has(w.customer_id))
    t.customers = t.customers.filter((c) => !ids.has(c.id))
    n += ids.size
  }
  return n
}

/** owner.clear: delete the chosen kinds of data; settings and staff stay. How many of each went. */
function clear(parts: string[]): Record<string, number> {
  const t = db()
  const out: Record<string, number> = {}
  if (parts.includes('orders')) {
    out.orders = t.orders.length
    for (const m of t.stock_movements) m.order_id = null
    t.return_requests = []
    t.order_items = []
    t.orders = []
  }
  if (parts.includes('customers')) {
    out.customers = t.customers.length
    for (const o of t.orders) o.customer_id = null
    t.wishlist_items = []
    t.customers = []
  }
  if (parts.includes('purchases')) {
    out.purchases = t.purchases.length
    t.purchase_items = []
    t.purchases = []
  }
  if (parts.includes('products')) {
    out.products = removeProducts(t.products.map((p) => p.id))
  } else if (parts.includes('sample_products')) {
    out.sample_users = removeSampleUsers()
    out.sample_products = removeProducts(t.products.filter((p) => SAMPLE_PRODUCTS.includes(p.name)).map((p) => p.id))
  }
  if (parts.includes('banners') || parts.includes('sample_products')) {
    const gone = t.banners.filter((b) => parts.includes('banners') || SAMPLE_BANNERS.includes(b.title))
    out.banners = gone.length
    t.banners = t.banners.filter((b) => !gone.includes(b))
    dropUnusedUploads()
  }
  if (parts.includes('messages')) {
    out.messages = t.contact_messages.length
    t.contact_messages = []
  }
  return out
}

/** owner.start_fresh: everything goes (staff and settings too); a new settings row and setup code. A backup first. */
function startFresh(): void {
  makeBackup('before-start-fresh')
  const old = db().store_settings.find((x) => x.id === 1)
  replaceTables(emptyTables())
  const s = db()
  s.uploads = {}
  s.sessions = { staff: null, customer: null }
  s.setup_code = randomCode()
  storeSettings(old && { shipping_policy: old.shipping_policy, return_policy: old.return_policy, privacy_policy: old.privacy_policy, terms: old.terms })
  announceSetup()
}

// ================================================================== sign in (routers/admin.py)
route('POST', '/api/admin/login', (ctx) => {
  const b = bodyOf(ctx)
  const em = str(b, 'email', { max: 200 })
  const pw = str(b, 'password', { max: 200 })
  const o = ownerByEmail(em.trim().toLowerCase())
  if (!o || o.password !== pw) return fail(401, 'Wrong email or password')
  if (!o.is_active) return fail(403, 'This account is switched off. Ask the store admin.')
  if (!o.email_verified) {
    return fail(403, { message: 'Confirm your email first: open the link in the email we sent you.', unconfirmed: true })
  }
  return signedIn(o)
})

/** A new access token from the "session cookie" */
route('POST', '/api/admin/session', () => {
  const o = staffFromSession()
  return { token: staffToken(o), ...me(o) }
})

route('DELETE', '/api/admin/session', () => { endSession('staff') })

route('GET', '/api/admin/me', (ctx) => me(requireStaff(ctx)))

// ================================================================== setup and your own account (routers/setup.py)
route('GET', '/api/setup', () => {
  const needed = !hasOwner()
  if (needed) announceSetup()
  return { needed }
})

route('POST', '/api/setup', (ctx) => {
  const b = bodyOf(ctx)
  const code = str(b, 'code', { max: 20 })
  const storeName = str(b, 'store_name', { max: 80, min: 1 })
  const em = email(b)
  const pw = strong(str(b, 'password', { max: 200 }), 'password')
  const samples = b.samples === undefined ? false : bool(b, 'samples')
  if (hasOwner()) return fail(409, 'This store is already set up. Sign in instead.')
  if (!checkSetupCode(code)) {
    announceSetup()
    return fail(403, "That setup code isn't right. It's in the server log, or in the setup_code file.")
  }
  storeSettings().store_name = storeName.trim()
  // The sample catalogue (seed.add_samples) isn't in the demo: asking for it on an empty store adds nothing
  if (!samples && db().products.length && !db().orders.length) clear(['sample_products'])
  const o = createOwner(em, pw)
  return { token: startStaffSession(o), email: o.email }
})

route('GET', '/api/admin/owner', (ctx) => me(requireStaff(ctx)))

route('PUT', '/api/admin/owner', (ctx) => {
  const user = requireStaff(ctx)
  const b = bodyOf(ctx)
  const current = str(b, 'current_password', { max: 200 })
  const em = email(b)
  const name = optStr(b, 'name', 120)
  const newPw = str(b, 'new_password', { max: 200, dflt: '' })
  if (newPw) strong(newPw, 'new_password')
  if (user.role !== 'admin') return fail(403, 'Ask the store admin to change your details or password')
  const o = ownerOk(user.email, current)
  if (name !== null && name.trim()) o.name = squash(name)
  const newEmail = em.trim().toLowerCase()
  if (newEmail !== o.email && ownerByEmail(newEmail)) return fail(409, 'That email is already used')
  o.email = newEmail
  if (newPw) o.password = newPw
  // a new password ends other sessions; this one gets a fresh cookie
  return { token: startStaffSession(o), ...me(o) }
})

// ------------------------------------------------------------------ clearing data, starting fresh
route('POST', '/api/admin/clear', (ctx) => {
  const admin = requireAdmin(ctx)
  const b = bodyOf(ctx)
  const pw = str(b, 'password', { max: 200 })
  const parts = b.parts
  if (!Array.isArray(parts)) return invalid('parts', parts === undefined ? 'Field required' : 'Input should be a valid list')
  if (!parts.length) return invalid('parts', 'List should have at least 1 item after validation, not 0')
  for (const p of parts) if (typeof p !== 'string' || !PARTS.includes(p)) invalid('parts', `Input should be ${PARTS.map((x) => `'${x}'`).join(', ')}`)
  ownerOk(admin.email, pw)
  const backup = makeBackup('before-clear')
  const removed = clear([...new Set(parts as string[])])
  return { removed, backup: backup.name }
})

route('POST', '/api/admin/start-fresh', (ctx) => {
  const admin = requireAdmin(ctx)
  const b = bodyOf(ctx)
  const pw = str(b, 'password', { max: 200 })
  const confirm = str(b, 'confirm', { max: 1_000_000 })
  ownerOk(admin.email, pw)
  if (confirm.trim().toUpperCase() !== 'START FRESH') return fail(422, 'Type START FRESH to confirm')
  startFresh()
  return { setup: true }
})

// ------------------------------------------------------------------ backups (a JSON file of the tables in the demo)
route('GET', '/api/admin/backups', (ctx) => {
  requireAdmin(ctx)
  return [...db().backups]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((b) => ({ name: b.name, size: b.size, created: Date.parse(b.created_at) / 1000 }))
})

route('POST', '/api/admin/backups', (ctx) => {
  requireAdmin(ctx)
  return new Reply(makeBackup('manual'), 201)
})

route('GET', '/api/admin/backups/:name', (ctx) => {
  requireAdmin(ctx)
  const b = findBackup(ctx.params.name)
  if (!b) return fail(404, 'Backup not found')
  return file(b.data, b.name, 'application/json')
})

route('DELETE', '/api/admin/backups/:name', (ctx) => {
  requireAdmin(ctx)
  const b = findBackup(ctx.params.name)
  if (!b) return fail(404, 'Backup not found')
  db().backups = db().backups.filter((x) => x !== b)
  return new Reply('', 204)
})

async function textOf(f: Blob): Promise<string> {
  if (typeof f.text === 'function') return f.text()
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsText(f)
  })
}

const missing = (field: string): never => fail(422, [{ type: 'missing', loc: ['body', field], msg: 'Field required', input: null }])

route('POST', '/api/admin/restore', async (ctx) => {
  const admin = requireAdmin(ctx)
  const pw = ctx.form?.get('password')
  if (typeof pw !== 'string') return missing('password')
  if (pw.length > 200) return invalid('password', 'String should have at most 200 characters')
  const upload = ctx.form?.get('file')
  if (!upload || typeof upload === 'string') return missing('file')
  ownerOk(admin.email, pw)
  let tables: Tables
  try {
    tables = readBackup(await textOf(upload))
  } catch (e) {
    if (e instanceof BadBackup) return fail(422, e.message)
    throw e
  }
  makeBackup('before-restore')
  replaceTables(tables)
  // a backup from an older version: bring it up to date
  storeSettings()
  assignBarcodes()
  const needsSetup = !hasOwner()
  if (needsSetup) announceSetup()
  return { restored: true, setup: needsSetup }
})

// ================================================================== staff (routers/staff.py)
interface StaffOut { id: number; name: string; email: string; role: string; is_active: boolean; email_verified: boolean; created_at: string; is_me: boolean }
const staffOut = (o: Owner, meEmail: string): StaffOut => ({
  id: o.id, name: o.name, email: o.email, role: o.role, is_active: o.is_active, email_verified: o.email_verified,
  created_at: o.created_at, is_me: o.email === meEmail,
})

function person(id: string): Owner {
  const o = db().owners.find((x) => String(x.id) === id)
  if (!o) return fail(404, 'Not found')
  return o
}

const adminsLeft = (without: number): number => db().owners.filter((o) => o.role === 'admin' && o.is_active && o.id !== without).length
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

route('GET', '/api/admin/staff', (ctx) => {
  const admin = requireAdmin(ctx)
  return [...db().owners]
    .sort((a, b) => cmp(a.role, b.role) || cmp(a.name, b.name) || cmp(a.email, b.email))
    .map((o) => staffOut(o, admin.email))
})

route('POST', '/api/admin/staff', (ctx) => {
  const admin = requireAdmin(ctx)
  const b = bodyOf(ctx)
  const name = squash(str(b, 'name', { max: 120, min: 2 }))
  const em = squash(email(b)).toLowerCase()
  const r = role(b, 'role', 'billing')
  const pw = strong(str(b, 'password', { max: 200 }), 'password')
  if (ownerByEmail(em)) return fail(409, 'Someone already signs in with that email')
  // no email in the demo: confirmed at once, as the real store does without SMTP
  const o: Owner = { id: nextId('owners'), name, email: em, role: r, is_active: true, password: pw, email_verified: true, created_at: nowIso() }
  db().owners.push(o)
  return new Reply(staffOut(o, admin.email), 201)
})

route('POST', '/api/admin/staff/:id/invite', (ctx) => {
  requireAdmin(ctx)
  const o = person(ctx.params.id)
  if (o.email_verified) return fail(409, 'Their email is already confirmed')
  return fail(409, "Email isn't set up (SMTP in .env), so nothing can be sent")
})

route('PUT', '/api/admin/staff/:id', (ctx) => {
  const admin = requireAdmin(ctx)
  const b = bodyOf(ctx)
  const name = str(b, 'name', { max: 120, min: 2 })
  const r = role(b, 'role')
  const active = bool(b, 'is_active')
  const pw = str(b, 'password', { max: 200, dflt: '' })
  if (pw) strong(pw, 'password')
  const o = person(ctx.params.id)
  if (o.email === admin.email && (r !== o.role || !active)) return fail(409, "You can't change your own role or switch yourself off")
  if (o.role === 'admin' && o.is_active && (r !== 'admin' || !active) && !adminsLeft(o.id)) return fail(409, 'The store needs at least one admin')
  o.name = squash(name)
  o.role = r
  o.is_active = active
  if (pw) o.password = pw          // their other sessions end
  return staffOut(o, admin.email)
})

route('DELETE', '/api/admin/staff/:id', (ctx) => {
  const admin = requireAdmin(ctx)
  const o = person(ctx.params.id)
  if (o.email === admin.email) return fail(409, "You can't remove yourself")
  if (o.role === 'admin' && o.is_active && !adminsLeft(o.id)) return fail(409, 'The store needs at least one admin')
  db().owners = db().owners.filter((x) => x !== o)      // their counter sales stay, with their name on them
  return new Reply('', 204)
})

// ------------------------------------------------------------------ signed out: confirm, forgot, reset (no email in the demo)
route('POST', '/api/admin/confirm', (ctx) => {
  const token = str(bodyOf(ctx), 'token', { max: 2000 })
  const data = decode(token, 'staff-confirm')
  const o = data ? db().owners.find((x) => x.id === Number(data.sub)) : undefined
  if (!data || !o || data.em !== o.email || !o.is_active) {
    return fail(400, "This link has expired or isn't right. Ask the store admin to send a new one.")
  }
  if (o.email_verified) return fail(409, 'Your email is already confirmed. Please sign in.')
  o.email_verified = true
  return signedIn(o)
})

route('POST', '/api/admin/resend-confirmation', (ctx) => {
  str(bodyOf(ctx), 'email', { max: 200 })
  return fail(409, "Email isn't set up for this store. Ask the store admin.")
})

route('POST', '/api/admin/forgot', (ctx) => {
  str(bodyOf(ctx), 'email', { max: 200 })
  return fail(409, "Password reset by email isn't set up. Staff: ask the store admin. Admin: on the server run ./start.sh password")
})

route('POST', '/api/admin/reset', (ctx) => {
  const b = bodyOf(ctx)
  const token = str(b, 'token', { max: 2000 })
  const pw = strong(str(b, 'new_password', { max: 200 }), 'new_password')
  const data = decode(token, 'staff-reset')
  const o = data ? db().owners.find((x) => x.id === Number(data.sub)) : undefined
  if (!data || !o || !o.is_active || o.role !== 'admin' || data.pw !== stamp(o.password)) {
    return fail(400, 'This link has expired or was already used. Ask for a new one.')
  }
  o.password = pw
  o.email_verified = true          // the link reached their inbox
  return signedIn(o)
})

// ================================================================== messages and settings (routers/admin.py)
route('GET', '/api/admin/messages', (ctx) => {
  requireAdmin(ctx)
  return [...db().contact_messages].sort((a, b) => b.id - a.id).slice(0, 200)
})

route('POST', '/api/admin/messages/:id/read', (ctx) => {
  requireAdmin(ctx)
  const read = queryBool(ctx.query.get('read'), true)
  const m = db().contact_messages.find((x) => String(x.id) === ctx.params.id)
  if (!m) return fail(404, 'Message not found')
  m.is_read = read
  return m
})

route('DELETE', '/api/admin/messages/:id', (ctx) => {
  requireAdmin(ctx)
  db().contact_messages = db().contact_messages.filter((x) => String(x.id) !== ctx.params.id)
  return { ok: true }
})

route('GET', '/api/admin/settings', (ctx) => {
  requireAdmin(ctx)
  return storeOut()
})

route('PUT', '/api/admin/settings', (ctx) => {
  requireAdmin(ctx)
  Object.assign(storeSettings(), storeIn(bodyOf(ctx)))
  return storeOut()
})

// ================================================================== demo only: back to the original demo data
route('POST', '/api/demo/reset', () => {
  resetDemo()
  return { ok: true }
})
