/**
 * Products and sizes, stock, home page banners, picture uploads and supplier purchases: ported from
 * backend/app/routers/admin.py and routers/purchases.py (same paths, answers, statuses and messages).
 */
import { db, nextId, nowIso } from '../db'
import { requireAdmin, requireStaff } from '../auth'
import { fail, Reply } from '../http'
import { route, type Ctx } from '../router'
import { adjustStock, assignBarcodes, cleanSize, compareSizes, OutOfStock, uniqueSlug, unitPrice } from '../services'
import type { Banner, Product, Purchase, PurchaseItem, StockMovement, Variant } from '../tables'

const DEPARTMENTS = ['men', 'women', 'kids']
const LOW_STOCK = 3
const MAX_UPLOAD = 15 * 1024 * 1024
/** The demo keeps pictures in localStorage, so they are kept small */
const DEMO_MAX_PICTURE = 600 * 1024
const DEMO_MAX_SIDE = 1200

// ------------------------------------------------------------------ request checks (FastAPI's 422 answers)
type Body = Record<string, unknown>
type Loc = (string | number)[]

/** A field error shaped like pydantic's: { detail: [{ type, loc, msg }] } */
function invalid(loc: Loc, msg: string): never {
  return fail(422, [{ type: 'value_error', loc: ['body', ...loc], msg, input: null }])
}
function invalidQuery(name: string, msg: string): never {
  return fail(422, [{ type: 'value_error', loc: ['query', name], msg, input: null }])
}

const bodyOf = (ctx: Ctx): Body => (ctx.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body) ? ctx.body as Body : invalid([], 'Field required'))
const squash = (s: string): string => s.split(/\s+/).filter(Boolean).join(' ')

interface StrOpts { min?: number; max?: number; def?: string; strip?: boolean }
function str(b: Body, key: string, o: StrOpts = {}, loc: Loc = []): string {
  const raw = b[key]
  if (raw === undefined || raw === null) {
    if (o.def !== undefined) return o.def
    return invalid([...loc, key], 'Field required')
  }
  if (typeof raw !== 'string') return invalid([...loc, key], 'Input should be a valid string')
  const v = o.strip ? squash(raw) : raw
  if (o.min && v.length < o.min) invalid([...loc, key], `String should have at least ${o.min} character${o.min > 1 ? 's' : ''}`)
  if (o.max !== undefined && v.length > o.max) invalid([...loc, key], `String should have at most ${o.max} characters`)
  return v
}

interface IntOpts { ge?: number; gt?: number; le?: number; nullable?: boolean; def?: number | null }
function int(b: Body, key: string, o: IntOpts = {}, loc: Loc = []): number | null {
  const raw = b[key]
  if (raw === undefined || raw === null) {
    if (raw === null && o.nullable) return null
    if (o.def !== undefined) return o.def
    return invalid([...loc, key], 'Field required')
  }
  const n = typeof raw === 'string' && /^-?\d+$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isInteger(n)) return invalid([...loc, key], 'Input should be a valid integer')
  if (o.ge !== undefined && n < o.ge) invalid([...loc, key], `Input should be greater than or equal to ${o.ge}`)
  if (o.gt !== undefined && n <= o.gt) invalid([...loc, key], `Input should be greater than ${o.gt}`)
  if (o.le !== undefined && n > o.le) invalid([...loc, key], `Input should be less than or equal to ${o.le}`)
  return n
}
const reqInt = (b: Body, key: string, o: IntOpts = {}, loc: Loc = []): number => int(b, key, o, loc) as number

function bool(b: Body, key: string, def: boolean): boolean {
  const raw = b[key]
  if (raw === undefined || raw === null) return def
  if (typeof raw !== 'boolean') return invalid([key], 'Input should be a valid boolean')
  return raw
}

const UPLOAD_URL = /^\/?uploads\/[A-Za-z0-9_-]+\.(webp|jpg|jpeg|png)$/
/** A picture this store can show: uploaded here (in the demo: a data: URL) or an https:// link */
const pictureOk = (url: string): boolean => UPLOAD_URL.test(url) || url.startsWith('https://') || url.startsWith('data:image/')

/** Undo every change a handler made if it fails half-way (the real API rolls the transaction back) */
function atomic<T>(fn: () => T): T {
  const s = db()
  const saved = structuredClone({ products: s.products, variants: s.variants, stock_movements: s.stock_movements, purchases: s.purchases, purchase_items: s.purchase_items, wishlist_items: s.wishlist_items })
  try {
    return fn()
  } catch (e) {
    Object.assign(s, saved)
    throw e
  }
}

function logMovement(v: Variant, change: number, reason: string, note: string): void {
  db().stock_movements.push({ id: nextId('stock_movements'), variant_id: v.id, change, stock_after: v.stock_qty, reason, note, order_id: null, created_at: nowIso() } satisfies StockMovement)
}

/** Remove sizes as the database would: their movements go with them, bills keep their lines without the link */
function deleteVariants(ids: Set<number>): void {
  const s = db()
  s.variants = s.variants.filter((v) => !ids.has(v.id))
  s.stock_movements = s.stock_movements.filter((m) => !ids.has(m.variant_id))
  for (const i of s.purchase_items) if (i.variant_id != null && ids.has(i.variant_id)) i.variant_id = null
  for (const i of s.order_items) if (i.variant_id != null && ids.has(i.variant_id)) i.variant_id = null
}

// ------------------------------------------------------------------ answers
const sortedVariants = (productId: number): Variant[] =>
  db().variants.filter((v) => v.product_id === productId).sort((a, b) => compareSizes(a.size, b.size))

function productOut(p: Product) {
  return {
    id: p.id, slug: p.slug, name: p.name, department: p.department, hsn: p.hsn, gst_rate: p.gst_rate, supplier: p.supplier || '',
    category: p.category, description: p.description, fabric: p.fabric, care: p.care, price: p.price, mrp: p.mrp,
    images: p.images, is_active: p.is_active, featured: p.featured, created_at: p.created_at,
    variants: sortedVariants(p.id).map((v) => ({ id: v.id, size: v.size, barcode: v.barcode, cost_price: v.cost_price, price: v.price, stock_qty: v.stock_qty, is_active: v.is_active })),
  }
}

function stockRow(v: Variant) {
  const p = db().products.find((x) => x.id === v.product_id) as Product
  return {
    variant_id: v.id, product_id: p.id, product_name: p.name, department: p.department, category: p.category,
    image: p.images[0] || '', size: v.size, barcode: v.barcode, price: unitPrice(v, p), cost_price: v.cost_price,
    stock_qty: v.stock_qty, is_active: v.is_active && p.is_active,
  }
}

const bannerOut = (b: Banner) => ({ id: b.id, image: b.image, title: b.title, subtitle: b.subtitle, button_label: b.button_label, link: b.link, position: b.position, is_active: b.is_active })

function loadProduct(id: string): Product {
  const p = db().products.find((x) => x.id === Number(id))
  return p ?? fail(404, 'Product not found')
}

function departmentParam(ctx: Ctx): string | null {
  const d = ctx.query.get('department')
  if (!d) return null
  if (![...DEPARTMENTS, 'none'].includes(d)) invalidQuery('department', "Input should be 'men', 'women', 'kids' or 'none'")
  return d === 'none' ? '' : d
}

// ------------------------------------------------------------------ products
interface VariantIn { id: number | null; size: string; barcode: string; cost_price: number | null; price: number | null; stock_qty: number; stock_was: number | null }
interface ProductIn {
  name: string; department: string; hsn: string; gst_rate: number; supplier: string; category: string; description: string
  fabric: string; care: string; price: number; mrp: number | null; images: string[]; is_active: boolean; featured: boolean
  variants: VariantIn[]
}

function productIn(ctx: Ctx): ProductIn {
  const b = bodyOf(ctx)
  const name = str(b, 'name', { min: 2, max: 160, strip: true })
  const department = str(b, 'department')
  if (!DEPARTMENTS.includes(department)) invalid(['department'], "Input should be 'men', 'women' or 'kids'")
  const hsn = str(b, 'hsn', { max: 10, def: '' })
  if (!/^\d{0,8}$/.test(hsn)) invalid(['hsn'], "String should match pattern '^\\d{0,8}$'")
  const gst_rate = reqInt(b, 'gst_rate', { def: -1 })
  if (![-1, 0, 5, 18, 40].includes(gst_rate)) invalid(['gst_rate'], 'Input should be -1, 0, 5, 18 or 40')
  const rawImages = b.images ?? []
  if (!Array.isArray(rawImages) || rawImages.some((u) => typeof u !== 'string')) invalid(['images'], 'Input should be a valid list')
  const images = rawImages as string[]
  if (images.length > 8) invalid(['images'], `List should have at most 8 items after validation, not ${images.length}`)
  if (images.some((u) => !pictureOk(u))) invalid(['images'], 'Value error, Images must be uploaded here or be https:// links')
  const rawVariants = b.variants
  if (!Array.isArray(rawVariants)) return invalid(['variants'], 'Field required')
  if (rawVariants.length < 1) invalid(['variants'], 'List should have at least 1 item after validation, not 0')
  if (rawVariants.length > 20) invalid(['variants'], `List should have at most 20 items after validation, not ${rawVariants.length}`)
  const variants = rawVariants.map((r: unknown, i): VariantIn => {
    if (!r || typeof r !== 'object') return invalid(['variants', i], 'Input should be a valid dictionary')
    const row = r as Body, loc = ['variants', i]
    return {
      id: int(row, 'id', { nullable: true, def: null }, loc),
      size: str(row, 'size', { min: 1, max: 20 }, loc),
      barcode: str(row, 'barcode', { max: 40, def: '' }, loc),
      cost_price: int(row, 'cost_price', { ge: 0, le: 1e9, nullable: true, def: null }, loc),
      price: int(row, 'price', { gt: 0, le: 1e9, nullable: true, def: null }, loc),
      stock_qty: reqInt(row, 'stock_qty', { ge: 0, le: 100000 }, loc),
      stock_was: int(row, 'stock_was', { nullable: true, def: null }, loc),
    }
  })
  const seen = new Set<string>()
  for (const v of variants) {
    const k = v.size.trim().toUpperCase()
    if (seen.has(k)) invalid(['variants'], `Value error, Size ${v.size} is listed twice`)
    seen.add(k)
  }
  return {
    name, department, hsn, gst_rate,
    supplier: str(b, 'supplier', { max: 160, def: '', strip: true }),
    category: str(b, 'category', { max: 60, def: '', strip: true }),
    description: str(b, 'description', { max: 5000, def: '' }),
    fabric: str(b, 'fabric', { max: 200, def: '', strip: true }),
    care: str(b, 'care', { max: 300, def: '', strip: true }),
    price: reqInt(b, 'price', { gt: 0, le: 1e9 }),
    mrp: int(b, 'mrp', { gt: 0, le: 1e9, nullable: true, def: null }),
    images: [...new Set(images)],
    is_active: bool(b, 'is_active', true),
    featured: bool(b, 'featured', false),
    variants,
  }
}

function checkMrp(body: ProductIn): void {
  if (body.mrp !== null && body.mrp < body.price) fail(422, "MRP can't be lower than the price")
  const dearest = Math.max(0, ...body.variants.map((r) => r.price || 0))
  if (body.mrp !== null && body.mrp < dearest) fail(422, "MRP can't be lower than a size's own price")
}

function checkBarcodes(body: ProductIn): void {
  const typed = body.variants.filter((r) => r.barcode.trim()).map((r) => [r.id, r.barcode.trim()] as const)
  const codes = typed.map(([, c]) => c)
  if (codes.length !== new Set(codes).size) fail(409, 'Two sizes have the same barcode')
  for (const [vid, code] of typed) {
    const other = db().variants.find((v) => v.barcode === code)
    if (other && other.id !== vid) fail(409, `Barcode ${code} is already on another size. Leave it empty to get a new one.`)
  }
}

/** Apply the form's size list: stock changes as differences; sizes with orders are hidden, not deleted */
function saveVariants(p: Product, rows: VariantIn[]): void {
  const existing = new Map(db().variants.filter((v) => v.product_id === p.id).map((v) => [v.id, v]))
  const kept = new Set<number>()
  ;[...rows].sort((a, b) => compareSizes(a.size, b.size)).forEach((row, pos) => {
    const size = cleanSize(row.size)
    if (row.id !== null) {
      const v = existing.get(row.id)
      if (!v) return fail(422, `Size ${size} doesn't belong to this product`)
      kept.add(v.id)
      v.size = size; v.position = pos; v.is_active = true
      if (row.barcode.trim()) v.barcode = row.barcode.trim()
      if (row.cost_price !== null) v.cost_price = row.cost_price
      v.price = row.price
      const change = row.stock_qty - (row.stock_was !== null ? row.stock_was : v.stock_qty)
      if (change) {
        try { adjustStock(v, change, 'adjust', 'Edited on the product page') } catch (e) {
          if (e instanceof OutOfStock) fail(409, `${e.message}. Reload the page and try again.`)
          throw e
        }
      }
      return
    }
    const revived = [...existing.values()].find((v) => v.size.toUpperCase() === size.toUpperCase() && !kept.has(v.id))
    if (revived) {   // a hidden size added again
      kept.add(revived.id)
      revived.position = pos; revived.is_active = true
      if (row.cost_price !== null) revived.cost_price = row.cost_price
      revived.price = row.price
      adjustStock(revived, row.stock_qty - revived.stock_qty, 'adjust', 'Size added back')
      return
    }
    const v: Variant = { id: nextId('variants'), product_id: p.id, size, stock_qty: row.stock_qty, barcode: row.barcode.trim() || null,
      cost_price: row.cost_price || 0, price: row.price, position: pos, is_active: true }
    db().variants.push(v)
    if (row.stock_qty) logMovement(v, row.stock_qty, 'initial', 'New size')
  })
  const gone = new Set<number>()
  for (const v of existing.values()) {
    if (kept.has(v.id)) continue
    if (db().order_items.some((i) => i.variant_id === v.id)) v.is_active = false
    else gone.add(v.id)
  }
  if (gone.size) deleteVariants(gone)
}

const PRODUCT_FIELDS = ['name', 'department', 'hsn', 'gst_rate', 'supplier', 'category', 'description', 'fabric', 'care', 'price', 'mrp', 'images', 'is_active', 'featured'] as const

route('GET', '/api/admin/products', (ctx) => {
  requireAdmin(ctx)
  const status = ctx.query.get('status') || 'all'
  if (!['all', 'active', 'hidden'].includes(status)) invalidQuery('status', "Input should be 'all', 'active' or 'hidden'")
  const department = departmentParam(ctx)
  const q = (ctx.query.get('q') || '').trim().toLowerCase()
  const category = ctx.query.get('category')
  return db().products
    .filter((p) => department === null || p.department === department)
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
    .filter((p) => !category || p.category === category)
    .filter((p) => status === 'all' || p.is_active === (status === 'active'))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : b.id - a.id))
    .map(productOut)
})

route('GET', '/api/admin/products/:id', (ctx) => {
  requireAdmin(ctx)
  return productOut(loadProduct(ctx.params.id))
})

route('POST', '/api/admin/products', (ctx) => {
  requireAdmin(ctx)
  const body = productIn(ctx)
  checkMrp(body)
  checkBarcodes(body)
  return atomic(() => {
    const { variants, ...fields } = body
    const p: Product = { id: nextId('products'), slug: uniqueSlug(body.name), ...fields, created_at: nowIso() }
    db().products.push(p)
    saveVariants(p, variants)
    assignBarcodes()
    return new Reply(productOut(p), 201)
  })
})

route('PUT', '/api/admin/products/:id', (ctx) => {
  requireAdmin(ctx)
  const body = productIn(ctx)
  checkMrp(body)
  checkBarcodes(body)
  const id = loadProduct(ctx.params.id).id
  return atomic(() => {
    const p = db().products.find((x) => x.id === id) as Product
    if (body.name !== p.name) p.slug = uniqueSlug(body.name, p.id)
    for (const k of PRODUCT_FIELDS) (p as unknown as Record<string, unknown>)[k] = body[k]
    saveVariants(p, body.variants)
    assignBarcodes()
    return productOut(p)
  })
})

route('DELETE', '/api/admin/products/:id', (ctx) => {
  requireAdmin(ctx)
  const p = loadProduct(ctx.params.id)
  if (db().order_items.some((i) => i.product_id === p.id)) {
    p.is_active = false
    return { deleted: false, message: 'This product has orders, so it was hidden from the store instead.' }
  }
  const s = db()
  deleteVariants(new Set(s.variants.filter((v) => v.product_id === p.id).map((v) => v.id)))
  s.wishlist_items = s.wishlist_items.filter((w) => w.product_id !== p.id)
  s.products = s.products.filter((x) => x.id !== p.id)
  return { deleted: true, message: 'Product deleted' }
})

// ------------------------------------------------------------------ stock
route('GET', '/api/admin/stock', (ctx) => {
  const user = requireStaff(ctx)
  const low = ['true', '1', 'yes', 'on'].includes((ctx.query.get('low') || '').toLowerCase())
  const q = (ctx.query.get('q') || '').trim()
  const ql = q.toLowerCase()
  const department = departmentParam(ctx)
  const category = (ctx.query.get('category') || '').trim().toLowerCase()
  const products = new Map(db().products.map((p) => [p.id, p]))
  const prod = (v: Variant) => products.get(v.product_id) as Product
  const depOrder = (d: string) => (DEPARTMENTS.includes(d) ? DEPARTMENTS.indexOf(d) : DEPARTMENTS.length)
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  const rows = db().variants
    .filter((v) => v.is_active && products.has(v.product_id))
    .filter((v) => !low || v.stock_qty <= LOW_STOCK)
    .filter((v) => !q || prod(v).name.toLowerCase().includes(ql) || prod(v).category.toLowerCase().includes(ql) || v.barcode === q)
    .filter((v) => department === null || prod(v).department === department)
    .filter((v) => !category || prod(v).category.toLowerCase() === category)
    .sort((a, b) => {
      const p = prod(a), r = prod(b)
      return depOrder(p.department) - depOrder(r.department) || cmp(p.category.toLowerCase(), r.category.toLowerCase())
        || cmp(p.name.toLowerCase(), r.name.toLowerCase()) || p.id - r.id || compareSizes(a.size, b.size)
    })
    .map(stockRow)
  if (user.role !== 'admin') for (const r of rows) r.cost_price = 0   // billing staff: cost prices stay private
  return rows
})

route('POST', '/api/admin/variants/:id/adjust', (ctx) => {
  requireAdmin(ctx)
  const b = bodyOf(ctx)
  const change = reqInt(b, 'change', { ge: -100000, le: 100000 })
  const reason = str(b, 'reason', { def: 'adjust' })
  if (!['adjust', 'restock'].includes(reason)) invalid(['reason'], 'Value error, Reason must be adjust or restock')
  const note = str(b, 'note', { max: 300, def: '' })
  const v = db().variants.find((x) => x.id === Number(ctx.params.id))
  if (!v) return fail(404, 'Size not found')
  try { adjustStock(v, change, reason, note.trim()) } catch (e) {
    if (e instanceof OutOfStock) fail(409, e.message)
    throw e
  }
  return stockRow(v)
})

route('GET', '/api/admin/movements', (ctx) => {
  requireAdmin(ctx)
  const productId = Number(ctx.query.get('product_id') || 0)
  const limit = Math.min(Math.max(Number(ctx.query.get('limit') || 100) || 100, 1), 500)
  const variants = new Map(db().variants.map((v) => [v.id, v]))
  const products = new Map(db().products.map((p) => [p.id, p]))
  return db().stock_movements
    .filter((m) => variants.has(m.variant_id) && (!productId || variants.get(m.variant_id)?.product_id === productId))
    .sort((a, b) => b.id - a.id)
    .slice(0, limit)
    .map((m) => {
      const v = variants.get(m.variant_id) as Variant
      return { id: m.id, product_name: products.get(v.product_id)?.name ?? '', size: v.size, change: m.change, stock_after: m.stock_after,
        reason: m.reason, note: m.note, order_id: m.order_id, created_at: m.created_at }
    })
})

// ------------------------------------------------------------------ home page banners
interface BannerIn { image: string; title: string; subtitle: string; button_label: string; link: string; is_active: boolean }

function bannerIn(ctx: Ctx): BannerIn {
  const b = bodyOf(ctx)
  const image = str(b, 'image', { min: 1 })
  if (!image.startsWith('data:image/') && image.length > 300) invalid(['image'], 'String should have at most 300 characters')
  if (!pictureOk(image)) invalid(['image'], 'Value error, Upload the banner picture here, or use an https:// link')
  const link = str(b, 'link', { max: 300, def: '' }).trim()
  if (link && !((link.startsWith('/') && !link.startsWith('//')) || link.startsWith('https://'))) {
    invalid(['link'], 'Value error, Link: a page of this store such as /shop?department=women, or an https:// address')
  }
  return {
    image, link,
    title: squash(str(b, 'title', { max: 120, def: '' })),
    subtitle: squash(str(b, 'subtitle', { max: 240, def: '' })),
    button_label: squash(str(b, 'button_label', { max: 40, def: '' })),
    is_active: bool(b, 'is_active', true),
  }
}

const findBanner = (id: string): Banner => db().banners.find((x) => x.id === Number(id)) ?? fail(404, 'Banner not found')
const listBanners = () => [...db().banners].sort((a, b) => a.position - b.position || a.id - b.id).map(bannerOut)

route('GET', '/api/admin/banners', (ctx) => {
  requireAdmin(ctx)
  return listBanners()
})

route('POST', '/api/admin/banners', (ctx) => {
  requireAdmin(ctx)
  const body = bannerIn(ctx)
  const last = Math.max(0, ...db().banners.map((b) => b.position))
  const b: Banner = { id: nextId('banners'), ...body, position: last + 1, created_at: nowIso() }
  db().banners.push(b)
  return new Reply(bannerOut(b), 201)
})

route('PUT', '/api/admin/banners/order', (ctx) => {
  requireAdmin(ctx)
  const ids = bodyOf(ctx).ids
  if (!Array.isArray(ids) || ids.some((x) => !Number.isInteger(x))) return invalid(['ids'], 'Input should be a valid list')
  if (ids.length > 50) invalid(['ids'], `List should have at most 50 items after validation, not ${ids.length}`)
  const order = ids as number[]
  const byId = new Map(db().banners.map((x) => [x.id, x]))
  const a = [...order].sort((x, y) => x - y), have = [...byId.keys()].sort((x, y) => x - y)
  if (a.length !== have.length || a.some((x, i) => x !== have[i])) fail(409, 'The banners changed meanwhile. Reload the page and try again.')
  order.forEach((id, i) => { (byId.get(id) as Banner).position = i + 1 })
  return listBanners()
})

route('PUT', '/api/admin/banners/:id', (ctx) => {
  requireAdmin(ctx)
  const body = bannerIn(ctx)
  const b = findBanner(ctx.params.id)
  Object.assign(b, body)
  return bannerOut(b)
})

route('DELETE', '/api/admin/banners/:id', (ctx) => {
  requireAdmin(ctx)
  const b = findBanner(ctx.params.id)
  db().banners = db().banners.filter((x) => x.id !== b.id)
  return new Reply('', 204)
})

// ------------------------------------------------------------------ pictures
function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((ok, bad) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result))
    r.onerror = () => bad(r.error)
    r.readAsDataURL(blob)
  })
}

const NOT_A_PICTURE = "That file isn't a picture we can read (use JPG, PNG or WebP)"

/** Like the real save_image: re-encode at most DEMO_MAX_SIDE px, on white; null where the browser can't */
async function shrink(file: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return null
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file) } catch { return fail(400, NOT_A_PICTURE) }
  const scale = Math.min(1, DEMO_MAX_SIDE / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale))
  const canvas = new OffscreenCanvas(w, h)
  const g = canvas.getContext('2d')
  if (!g) return null
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  g.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const webp = await canvas.convertToBlob({ type: 'image/webp', quality: 0.82 })
  return webp.type === 'image/webp' ? webp : canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 })
}

route('POST', '/api/admin/uploads', async (ctx) => {
  requireAdmin(ctx)
  const file = ctx.form?.get('file')
  if (!file || typeof file === 'string') return fail(422, [{ type: 'missing', loc: ['body', 'file'], msg: 'Field required', input: null }])
  if (file.size > MAX_UPLOAD) fail(413, 'Pictures must be 15 MB or smaller')
  if (file.type && !file.type.startsWith('image/')) fail(400, NOT_A_PICTURE)
  const picture = (await shrink(file)) ?? file
  if (picture.size > DEMO_MAX_PICTURE) fail(413, 'In this demo, pictures must be 600 KB or smaller')
  const url = await readDataUrl(picture)
  if (!url.startsWith('data:image/')) fail(400, NOT_A_PICTURE)
  return new Reply({ url }, 201)
})

// ------------------------------------------------------------------ purchases (supplier bills)
/** Python's round(): halves go to the even number */
function pyRound(x: number): number {
  const f = Math.floor(x)
  if (Math.abs(x - f - 0.5) < 1e-9) return f % 2 === 0 ? f : f + 1
  return Math.round(x)
}

/** Weighted average cost per piece after buying qty more at unitCost (an unknown old cost is ignored) */
export function averageCost(oldCost: number, oldStock: number, qty: number, unitCost: number): number {
  oldStock = Math.max(oldStock, 0)
  if (oldCost <= 0 || oldStock === 0) return unitCost
  return pyRound((oldCost * oldStock + unitCost * qty) / (oldStock + qty))
}

const itemsOfPurchase = (id: number): PurchaseItem[] => db().purchase_items.filter((i) => i.purchase_id === id).sort((a, b) => a.id - b.id)
const itemOut = (i: PurchaseItem) => ({ variant_id: i.variant_id, name: i.name, size: i.size, qty: i.qty, unit_cost: i.unit_cost })
const purchaseOut = (p: Purchase) => ({ id: p.id, supplier: p.supplier, bill_number: p.bill_number, bill_date: p.bill_date, note: p.note, total: p.total, created_at: p.created_at, items: itemsOfPurchase(p.id).map(itemOut) })
const newestBills = (a: Purchase, b: Purchase) => (a.bill_date < b.bill_date ? 1 : a.bill_date > b.bill_date ? -1 : b.id - a.id)
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

function dateParam(ctx: Ctx, name: string): string | null {
  const v = ctx.query.get(name)
  if (!v) return null
  if (!isDate(v)) invalidQuery(name, 'Input should be a valid date')
  return v
}

route('GET', '/api/admin/purchases', (ctx) => {
  requireAdmin(ctx)
  const start = dateParam(ctx, 'start'), end = dateParam(ctx, 'end')
  const q = (ctx.query.get('q') || '').trim().toLowerCase()
  return db().purchases
    .filter((p) => (!start || p.bill_date >= start) && (!end || p.bill_date <= end))
    .filter((p) => !q || p.supplier.toLowerCase().includes(q) || p.bill_number.toLowerCase().includes(q))
    .sort(newestBills)
    .slice(0, 500)
    .map((p) => ({ id: p.id, supplier: p.supplier, bill_number: p.bill_number, bill_date: p.bill_date,
      pieces: itemsOfPurchase(p.id).reduce((s, i) => s + i.qty, 0), total: p.total, created_at: p.created_at }))
})

route('GET', '/api/admin/suppliers', (ctx) => {
  requireAdmin(ctx)
  const last = new Map<string, number>()
  for (const p of db().purchases) last.set(p.supplier, Math.max(last.get(p.supplier) ?? 0, p.id))
  return [...last.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s)
})

route('GET', '/api/admin/products/:id/purchases', (ctx) => {
  requireAdmin(ctx)
  const p = loadProduct(ctx.params.id)
  const mine = new Set(db().variants.filter((v) => v.product_id === p.id).map((v) => v.id))
  if (!mine.size) return []
  const isMine = (i: PurchaseItem) => i.variant_id != null && mine.has(i.variant_id)
  const billIds = new Set(db().purchase_items.filter(isMine).map((i) => i.purchase_id))
  return db().purchases.filter((b) => billIds.has(b.id)).sort(newestBills).slice(0, 100).map((b) => {
    const items = itemsOfPurchase(b.id)
    return { id: b.id, supplier: b.supplier, bill_number: b.bill_number, bill_date: b.bill_date, note: b.note,
      items: items.filter(isMine).map(itemOut), other_items: items.filter((i) => !isMine(i)).length }
  })
})

route('GET', '/api/admin/purchases/:id', (ctx) => {
  requireAdmin(ctx)
  const p = db().purchases.find((x) => x.id === Number(ctx.params.id))
  return purchaseOut(p ?? fail(404, 'Purchase not found'))
})

route('POST', '/api/admin/purchases', (ctx) => {
  requireAdmin(ctx)
  const b = bodyOf(ctx)
  const supplier = str(b, 'supplier', { min: 2, max: 160, strip: true })
  const bill_number = str(b, 'bill_number', { max: 60, def: '', strip: true })
  const bill_date = str(b, 'bill_date')
  if (!isDate(bill_date)) invalid(['bill_date'], 'Input should be a valid date')
  const note = str(b, 'note', { max: 500, def: '', strip: true })
  const rawItems = b.items
  if (!Array.isArray(rawItems)) return invalid(['items'], 'Field required')
  if (rawItems.length < 1) invalid(['items'], 'List should have at least 1 item after validation, not 0')
  if (rawItems.length > 300) invalid(['items'], `List should have at most 300 items after validation, not ${rawItems.length}`)
  const items = rawItems.map((r: unknown, i) => {
    if (!r || typeof r !== 'object') return invalid(['items', i], 'Input should be a valid dictionary')
    const row = r as Body, loc = ['items', i]
    return { variant_id: reqInt(row, 'variant_id', {}, loc), qty: reqInt(row, 'qty', { ge: 1, le: 100000 }, loc), unit_cost: reqInt(row, 'unit_cost', { ge: 0, le: 1e8 }, loc) }
  })
  if (items.some((i) => !db().variants.some((v) => v.id === i.variant_id))) fail(422, 'Some sizes no longer exist. Reload the page and try again.')
  return atomic(() => {
    const p: Purchase = { id: nextId('purchases'), supplier, bill_number, bill_date, note, total: items.reduce((s, i) => s + i.qty * i.unit_cost, 0), created_at: nowIso() }
    db().purchases.push(p)
    const why = `Purchase from ${supplier}` + (bill_number ? `, bill ${bill_number}` : '')
    for (const i of items) {
      const v = db().variants.find((x) => x.id === i.variant_id) as Variant
      const product = db().products.find((x) => x.id === v.product_id) as Product
      if (!product.supplier) product.supplier = supplier   // the first supplier becomes the product's supplier
      v.cost_price = averageCost(v.cost_price, v.stock_qty, i.qty, i.unit_cost)
      adjustStock(v, i.qty, 'purchase', why)
      db().purchase_items.push({ id: nextId('purchase_items'), purchase_id: p.id, variant_id: v.id, name: product.name, size: v.size, qty: i.qty, unit_cost: i.unit_cost })
    }
    return new Reply(purchaseOut(p), 201)
  })
})

route('DELETE', '/api/admin/purchases/:id', (ctx) => {
  requireAdmin(ctx)
  const p = db().purchases.find((x) => x.id === Number(ctx.params.id)) ?? fail(404, 'Purchase not found')
  return atomic(() => {
    for (const i of itemsOfPurchase(p.id)) {
      const v = i.variant_id != null ? db().variants.find((x) => x.id === i.variant_id) : undefined
      if (!v) continue
      try { adjustStock(v, -i.qty, 'purchase_removed', `Purchase from ${p.supplier} deleted`) } catch (e) {
        if (e instanceof OutOfStock) fail(409, `Some of these pieces are already sold (${e.message}). Adjust the stock by hand instead.`)
        throw e
      }
    }
    db().purchases = db().purchases.filter((x) => x.id !== p.id)
    db().purchase_items = db().purchase_items.filter((x) => x.purchase_id !== p.id)
    return new Reply('', 204)
  })
})
