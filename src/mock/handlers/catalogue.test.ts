import { beforeEach, describe, expect, it } from 'vitest'
import '../index'
import { staffToken } from '../auth'
import { db, resetDemo } from '../db'
import { handle } from '../router'
import type { AdminProduct, Banner, Movement, ProductPurchase, StockRow } from '../../types'
import { averageCost } from './catalogue'

const owner = (email: string) => db().owners.find((o) => o.email === email)!
let admin = '', cashier = ''

beforeEach(() => {
  resetDemo()
  admin = staffToken(owner('admin@example.com'))
  cashier = staffToken(owner('cashier@example.com'))
})

async function call<T>(method: string, url: string, body?: unknown, token = admin) {
  const res = await handle(method, url, body instanceof FormData ? body : body === undefined ? null : JSON.stringify(body), { authorization: `Bearer ${token}` })
  return res as { status: number; data: T }
}
const detail = (r: { data: unknown }) => (r.data as { detail: unknown }).detail

const newProduct = {
  name: 'Demo Linen Kurta', department: 'men', category: 'Kurtas', price: 129900, mrp: 159900,
  variants: [{ size: 'l', stock_qty: 4, cost_price: 60000 }, { size: 'M', stock_qty: 0 }, { size: 'S', stock_qty: 2, price: 119900 }],
}

describe('products', () => {
  it('lists and searches', async () => {
    const all = await call<AdminProduct[]>('GET', '/api/admin/products')
    expect(all.status).toBe(200)
    expect(all.data.length).toBe(db().products.length)
    const shirts = await call<AdminProduct[]>('GET', '/api/admin/products?q=shirt&department=men')
    expect(shirts.data.length).toBeGreaterThan(0)
    expect(shirts.data.every((p) => p.department === 'men' && /shirt/i.test(p.name + p.category))).toBe(true)
    expect((await call('GET', '/api/admin/products?department=pets')).status).toBe(422)
  })

  it('creates a product with sizes, stock movements and barcodes', async () => {
    const r = await call<AdminProduct>('POST', '/api/admin/products', newProduct)
    expect(r.status).toBe(201)
    const p = r.data
    expect(p.slug).toBe('demo-linen-kurta')
    expect(p.variants.map((v) => v.size)).toEqual(['S', 'M', 'L'])
    expect(p.variants.map((v) => v.stock_qty)).toEqual([2, 0, 4])
    expect(p.variants.every((v) => /^2\d{7}/.test(v.barcode || ''))).toBe(true)
    const moves = await call<Movement[]>('GET', `/api/admin/movements?product_id=${p.id}`)
    expect(moves.data.map((m) => [m.size, m.change, m.reason]).sort()).toEqual([['L', 4, 'initial'], ['S', 2, 'initial']])
    // the same name gets its own slug
    expect((await call<AdminProduct>('POST', '/api/admin/products', newProduct)).data.slug).toBe('demo-linen-kurta-2')
  })

  it('refuses bad products', async () => {
    expect((await call('POST', '/api/admin/products', { ...newProduct, department: '' })).status).toBe(422)
    const mrp = await call('POST', '/api/admin/products', { ...newProduct, mrp: 1000 })
    expect([mrp.status, detail(mrp)]).toEqual([422, "MRP can't be lower than the price"])
    const twice = await call('POST', '/api/admin/products', { ...newProduct, variants: [{ size: 'M', stock_qty: 1 }, { size: 'm', stock_qty: 1 }] })
    expect(twice.status).toBe(422)
    const code = db().variants[0].barcode
    const taken = await call('POST', '/api/admin/products', { ...newProduct, variants: [{ size: 'M', stock_qty: 1, barcode: code }] })
    expect(taken.status).toBe(409)
  })

  it('edits price and sizes, applying stock as a difference', async () => {
    const p = (await call<AdminProduct>('POST', '/api/admin/products', newProduct)).data
    const [s, m, l] = p.variants
    // someone sold one L while the form was open: stock_was 4, now 3; the form asks for 6 -> +2
    l.stock_qty = 3
    db().variants.find((v) => v.id === l.id)!.stock_qty = 3
    const body = {
      ...newProduct, name: 'Demo Linen Kurta Sand', price: 139900,
      variants: [
        { id: s.id, size: 'S', stock_qty: 2, stock_was: 2, price: null },
        { id: l.id, size: 'L', stock_qty: 6, stock_was: 4 },
        { size: 'XL', stock_qty: 5 },
      ],
    }
    const r = await call<AdminProduct>('PUT', `/api/admin/products/${p.id}`, body)
    expect(r.status).toBe(200)
    expect(r.data.price).toBe(139900)
    expect(r.data.slug).toBe('demo-linen-kurta-sand')
    expect(r.data.variants.map((v) => [v.size, v.stock_qty, v.price])).toEqual([['S', 2, null], ['L', 5, null], ['XL', 5, null]])
    expect(db().variants.some((v) => v.id === m.id)).toBe(false)   // M had no orders: deleted
    expect(r.data.variants.find((v) => v.size === 'L')!.cost_price).toBe(60000)
  })

  it('refuses an edit that would take stock below zero, changing nothing', async () => {
    const p = (await call<AdminProduct>('POST', '/api/admin/products', newProduct)).data
    const s = p.variants[0]
    const before = db().stock_movements.length
    const r = await call('PUT', `/api/admin/products/${p.id}`, { ...newProduct, price: 1, mrp: null, variants: [{ id: s.id, size: 'S', stock_qty: 0, stock_was: 5 }] })
    expect(r.status).toBe(409)
    expect(detail(r)).toBe('Size S has only 2 in stock. Reload the page and try again.')
    expect(db().stock_movements.length).toBe(before)
    expect(db().products.find((x) => x.id === p.id)!.price).toBe(129900)
  })

  it('deletes a new product, hides one with orders', async () => {
    const p = (await call<AdminProduct>('POST', '/api/admin/products', newProduct)).data
    expect((await call<{ deleted: boolean }>('DELETE', `/api/admin/products/${p.id}`)).data.deleted).toBe(true)
    expect(db().variants.some((v) => v.product_id === p.id)).toBe(false)
    const old = await call<{ deleted: boolean }>('DELETE', '/api/admin/products/1')
    expect(old.data.deleted).toBe(false)
    expect(db().products.find((x) => x.id === 1)!.is_active).toBe(false)
    expect((await call('GET', '/api/admin/products/9999')).status).toBe(404)
  })
})

describe('stock', () => {
  it('adjusts stock, never below zero', async () => {
    const v = db().variants[0]
    const start = v.stock_qty
    const up = await call<StockRow>('POST', `/api/admin/variants/${v.id}/adjust`, { change: 3, reason: 'restock' })
    expect(up.data.stock_qty).toBe(start + 3)
    const down = await call('POST', `/api/admin/variants/${v.id}/adjust`, { change: -(start + 10) })
    expect(down.status).toBe(409)
    expect(detail(down)).toBe(`Size ${v.size} has only ${start + 3} in stock`)
    expect((await call('POST', `/api/admin/variants/${v.id}/adjust`, { change: 1, reason: 'gift' })).status).toBe(422)
    const moves = await call<Movement[]>('GET', '/api/admin/movements?limit=1')
    expect(moves.data[0]).toMatchObject({ change: 3, reason: 'restock', stock_after: start + 3 })
  })

  it('searches stock; billing staff see no cost prices and can\'t change things', async () => {
    const code = db().variants[0].barcode!
    const byCode = await call<StockRow[]>('GET', `/api/admin/stock?q=${code}`)
    expect(byCode.data.map((r) => r.variant_id)).toEqual([db().variants[0].id])
    const mine = await call<StockRow[]>('GET', '/api/admin/stock', undefined, admin)
    expect(mine.data.some((r) => r.cost_price > 0)).toBe(true)
    const theirs = await call<StockRow[]>('GET', '/api/admin/stock?low=true', undefined, cashier)
    expect(theirs.status).toBe(200)
    expect(theirs.data.every((r) => r.cost_price === 0 && r.stock_qty <= 3)).toBe(true)
    expect((await call('GET', '/api/admin/products', undefined, cashier)).status).toBe(403)
    expect((await call('POST', '/api/admin/products', newProduct, cashier)).status).toBe(403)
    expect((await call('POST', `/api/admin/variants/${db().variants[0].id}/adjust`, { change: 1 }, cashier)).status).toBe(403)
    expect((await call('GET', '/api/admin/stock', undefined, 'nope')).status).toBe(401)
  })
})

describe('uploads', () => {
  it('answers with a data URL', async () => {
    const form = new FormData()
    form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'a.png', { type: 'image/png' }))
    const r = await call<{ url: string }>('POST', '/api/admin/uploads', form)
    expect(r.status).toBe(201)
    expect(r.data.url).toMatch(/^data:image\/png;base64,/)
    // the URL is accepted on a product
    const p = await call<AdminProduct>('POST', '/api/admin/products', { ...newProduct, images: [r.data.url] })
    expect(p.data.images).toEqual([r.data.url])
  })

  it('refuses big files and non-pictures', async () => {
    const big = new FormData()
    big.append('file', new File([new Uint8Array(700 * 1024)], 'big.jpg', { type: 'image/jpeg' }))
    expect((await call('POST', '/api/admin/uploads', big)).status).toBe(413)
    const text = new FormData()
    text.append('file', new File(['hello'], 'a.txt', { type: 'text/plain' }))
    expect((await call('POST', '/api/admin/uploads', text)).status).toBe(400)
  })
})

describe('purchases', () => {
  it('raises stock, averages cost and fills the supplier', async () => {
    const p = (await call<AdminProduct>('POST', '/api/admin/products', newProduct)).data
    const l = p.variants.find((v) => v.size === 'L')!          // 4 in stock at 600.00
    const m = p.variants.find((v) => v.size === 'M')!          // 0 in stock, no cost
    const r = await call<{ id: number; total: number }>('POST', '/api/admin/purchases', {
      supplier: '  New  Weavers ', bill_number: 'B-1', bill_date: '2026-12-01',
      items: [{ variant_id: l.id, qty: 6, unit_cost: 70000 }, { variant_id: m.id, qty: 3, unit_cost: 65000 }],
    })
    expect(r.status).toBe(201)
    expect(r.data.total).toBe(6 * 70000 + 3 * 65000)
    const after = (await call<AdminProduct>('GET', `/api/admin/products/${p.id}`)).data
    expect(after.supplier).toBe('New Weavers')
    expect(after.variants.find((v) => v.id === l.id)).toMatchObject({ stock_qty: 10, cost_price: 66000 })
    expect(after.variants.find((v) => v.id === m.id)).toMatchObject({ stock_qty: 3, cost_price: 65000 })
    const moves = (await call<Movement[]>('GET', `/api/admin/movements?product_id=${p.id}&limit=2`)).data
    expect(moves.every((x) => x.reason === 'purchase' && x.note === 'Purchase from New Weavers, bill B-1')).toBe(true)
    const bills = (await call<ProductPurchase[]>('GET', `/api/admin/products/${p.id}/purchases`)).data
    expect(bills[0]).toMatchObject({ id: r.data.id, other_items: 0 })
    expect((await call<string[]>('GET', '/api/admin/suppliers')).data[0]).toBe('New Weavers')
    const list = (await call<{ id: number; pieces: number }[]>('GET', '/api/admin/purchases?q=new weavers')).data
    expect(list).toEqual([expect.objectContaining({ id: r.data.id, pieces: 9 })])
    // taking it back out
    expect((await call('DELETE', `/api/admin/purchases/${r.data.id}`)).status).toBe(204)
    expect(db().variants.find((v) => v.id === l.id)!.stock_qty).toBe(4)
  })

  it('keeps a known supplier and checks averages', async () => {
    expect(averageCost(0, 5, 2, 100)).toBe(100)
    expect(averageCost(100, 1, 1, 201)).toBe(150)   // 150.5 rounds to even, as Python does
    const v = db().variants[0]
    await call('POST', '/api/admin/purchases', { supplier: 'Someone Else', bill_date: '2026-12-01', items: [{ variant_id: v.id, qty: 1, unit_cost: 1 }] })
    expect(db().products.find((p) => p.id === v.product_id)!.supplier).toBe('Balaramapuram Weavers Co-op')
    expect((await call('POST', '/api/admin/purchases', { supplier: 'X Y', bill_date: '2026-12-01', items: [{ variant_id: 99999, qty: 1, unit_cost: 1 }] })).status).toBe(422)
  })
})

describe('banners', () => {
  it('adds, edits, orders and deletes', async () => {
    const add = await call<Banner>('POST', '/api/admin/banners', { image: 'https://example.com/a.jpg', title: ' New   slide ', link: '/shop' })
    expect(add.status).toBe(201)
    expect(add.data).toMatchObject({ title: 'New slide', position: 4 })
    expect((await call('POST', '/api/admin/banners', { image: 'http://x/a.jpg' })).status).toBe(422)
    expect((await call('POST', '/api/admin/banners', { image: 'https://x/a.jpg', link: '//evil' })).status).toBe(422)
    const edit = await call<Banner>('PUT', `/api/admin/banners/${add.data.id}`, { image: 'https://example.com/b.jpg', is_active: false })
    expect(edit.data).toMatchObject({ image: 'https://example.com/b.jpg', is_active: false, title: '' })
    const ordered = await call<Banner[]>('PUT', '/api/admin/banners/order', { ids: [add.data.id, 3, 1, 2] })
    expect(ordered.data.map((b) => [b.id, b.position])).toEqual([[add.data.id, 1], [3, 2], [1, 3], [2, 4]])
    expect((await call('PUT', '/api/admin/banners/order', { ids: [1, 2] })).status).toBe(409)
    expect((await call('DELETE', `/api/admin/banners/${add.data.id}`)).status).toBe(204)
    expect((await call<Banner[]>('GET', '/api/admin/banners')).data.map((b) => b.id)).toEqual([3, 1, 2])
    expect((await call('DELETE', '/api/admin/banners/99')).status).toBe(404)
  })
})
