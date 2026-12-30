import { beforeEach, describe, expect, it } from 'vitest'
import '../index'
import { handle } from '../router'
import { db, resetDemo } from '../db'
import type { CheckoutResult, Order, Product as ProductOut, ProductCard, Quote, SignedIn } from '../../types'

type Res<T> = { status: number; data: T }
async function call<T = unknown>(method: string, url: string, body?: unknown, token?: string): Promise<Res<T>> {
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {}
  const r = await handle(method, url, body === undefined ? undefined : JSON.stringify(body), headers)
  return { status: r.status, data: r.data as T }
}

const shopper = { name: 'Test Buyer', email: 'buyer@example.com', phone: '9876501234', address1: '1 Beach Road', city: 'Kochi', state: 'Kerala', pincode: '682001' }

/** A size in stock (at least `qty`) of an active product */
function inStock(qty = 2) {
  const v = db().variants.find((x) => x.is_active && x.stock_qty >= qty && db().products.some((p) => p.id === x.product_id && p.is_active))!
  return v
}
const movementsFor = (orderId: number) => db().stock_movements.filter((m) => m.order_id === orderId)

beforeEach(() => resetDemo())

describe('products', () => {
  it('lists active products with filters and sorting', async () => {
    const all = await call<ProductCard[]>('GET', '/api/products')
    expect(all.status).toBe(200)
    expect(all.data.length).toBe(db().products.filter((p) => p.is_active).length)
    // sold-out pieces go last
    const firstSold = all.data.findIndex((c) => c.sold_out)
    if (firstSold >= 0) expect(all.data.slice(firstSold).every((c) => c.sold_out)).toBe(true)

    const women = await call<ProductCard[]>('GET', '/api/products?department=women')
    expect(women.data.length).toBeGreaterThan(0)
    expect(women.data.every((c) => c.department === 'women')).toBe(true)

    const cat = women.data[0].category
    const byCat = await call<ProductCard[]>('GET', `/api/products?category=${encodeURIComponent(cat.toUpperCase())}`)
    expect(byCat.data.length).toBeGreaterThan(0)
    expect(byCat.data.every((c) => c.category === cat)).toBe(true)

    const word = all.data[0].name.split(' ')[0].toLowerCase()
    const found = await call<ProductCard[]>('GET', `/api/products?q=${encodeURIComponent(word)}`)
    expect(found.data.some((c) => c.id === all.data[0].id)).toBe(true)

    const featured = await call<ProductCard[]>('GET', '/api/products?featured=true')
    const featuredIds = new Set(db().products.filter((p) => p.featured && p.is_active).map((p) => p.id))
    expect(featured.data.every((c) => featuredIds.has(c.id))).toBe(true)

    const cheap = await call<ProductCard[]>('GET', '/api/products?sort=price_asc')
    const live = cheap.data.filter((c) => !c.sold_out).map((c) => db().products.find((p) => p.id === c.id)!.price)
    expect(live).toEqual([...live].sort((a, b) => a - b))

    expect((await call('GET', '/api/products?department=pets')).status).toBe(422)
  })

  it('shows a product page and 404s unknown ones', async () => {
    const p = db().products.find((x) => x.is_active)!
    const r = await call<ProductOut>('GET', `/api/products/${p.slug}`)
    expect(r.status).toBe(200)
    expect(r.data.name).toBe(p.name)
    expect(r.data.variants.length).toBeGreaterThan(0)
    expect(r.data.variants[0]).toHaveProperty('in_stock')
    const missing = await call<{ detail: string }>('GET', '/api/products/no-such-thing')
    expect(missing.status).toBe(404)
    expect(missing.data.detail).toBe("This product isn't available")
  })

  it('gives store details, departments, categories and banners', async () => {
    const s = await call<{ test_mode: boolean; email_enabled: boolean; currency: string }>('GET', '/api/store')
    expect(s.data).toMatchObject({ test_mode: true, email_enabled: false, currency: 'INR' })
    const deps = await call<{ key: string }[]>('GET', '/api/departments')
    expect(deps.data.map((d) => d.key)).toEqual(['men', 'women', 'kids'])
    expect((await call<unknown[]>('GET', '/api/categories')).data.length).toBeGreaterThan(0)
    expect((await call<unknown[]>('GET', '/api/banners')).status).toBe(200)
  })
})

describe('cart and checkout', () => {
  it('quotes a cart and reports a sold-out size', async () => {
    const ok = inStock()
    const sold = db().variants.find((x) => x.is_active && x.stock_qty > 0 && x.id !== ok.id)!
    sold.stock_qty = 0   // test setup only
    const q = await call<Quote>('POST', '/api/cart/quote', { items: [{ variant_id: ok.id, qty: 1 }, { variant_id: sold.id, qty: 1 }] })
    expect(q.status).toBe(200)
    expect(q.data.problems).toHaveLength(1)
    expect(q.data.problems[0]).toContain('sold out')
    expect(q.data.subtotal).toBe(q.data.lines[0].line_total)

    const blocked = await call<{ detail: { message: string; problems: string[] } }>('POST', '/api/orders',
      { items: [{ variant_id: sold.id, qty: 1 }], customer: shopper })
    expect(blocked.status).toBe(409)
    expect(blocked.data.detail.message).toBe('Some items in your bag changed')
  })

  it('checks out, pays in test mode, reduces stock and logs it', async () => {
    const v = inStock(2)
    const before = v.stock_qty
    const co = await call<CheckoutResult>('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 2 }], customer: shopper })
    expect(co.status).toBe(201)
    expect(co.data.payment.test_mode).toBe(true)
    expect(co.data.payment.order_id).toMatch(/^order_mock_/)
    expect(v.stock_qty).toBe(before - 2)
    const order = db().orders.find((o) => o.token === co.data.token)!
    expect(order.status).toBe('pending')
    expect(movementsFor(order.id)).toEqual([expect.objectContaining({ variant_id: v.id, change: -2, reason: 'order' })])

    const bad = await call('POST', `/api/orders/${co.data.token}/verify`, { razorpay_order_id: co.data.payment.order_id, razorpay_payment_id: 'pay_x', razorpay_signature: 'nope' })
    expect(bad.status).toBe(400)

    const paid = await call<Order>('POST', `/api/orders/${co.data.token}/verify`,
      { razorpay_order_id: co.data.payment.order_id, razorpay_payment_id: 'pay_mock_1', razorpay_signature: 'mock' })
    expect(paid.status).toBe(200)
    expect(paid.data.status).toBe('paid')
    expect(paid.data.paid_at).toBeTruthy()
    expect(v.stock_qty).toBe(before - 2)

    const again = await call<{ detail: string }>('POST', `/api/orders/${co.data.token}/pay`)
    expect(again.status).toBe(409)
    expect(again.data.detail).toBe('This order is already paid.')
    const inv = await call<{ total: number }>('GET', `/api/orders/${co.data.token}/invoice`)
    expect(inv.status).toBe(200)
    expect(inv.data.total).toBe(co.data.total)
  })

  it('rejects a bad phone with the API\'s 422 shape', async () => {
    const v = inStock()
    const r = await call<{ detail: string; errors: Record<string, string> }>('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 1 }], customer: { ...shopper, phone: '123' } })
    expect(r.status).toBe(422)
    expect(r.data.detail).toBe('Enter a 10-digit Indian mobile number')
    expect(r.data.errors['customer.phone']).toBeTruthy()
  })

  it('tracks an order by number and phone or email', async () => {
    const v = inStock()
    const co = await call<CheckoutResult>('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 1 }], customer: shopper })
    const byPhone = await call<{ token: string }>('POST', '/api/orders/track', { number: `#${co.data.number}`, contact: '+91 98765 01234' })
    expect(byPhone.data.token).toBe(co.data.token)
    const byEmail = await call<{ token: string }>('POST', '/api/orders/track', { number: co.data.number, contact: 'BUYER@example.com' })
    expect(byEmail.data.token).toBe(co.data.token)
    expect((await call('POST', '/api/orders/track', { number: co.data.number, contact: 'someone@else.com' })).status).toBe(404)
    const page = await call<Order>('GET', `/api/orders/${co.data.token}`)
    expect(page.data.number).toBe(co.data.number)
    expect(page.data.items).toHaveLength(1)
  })

  it('cancels an unpaid order and puts the stock back', async () => {
    const v = inStock()
    const before = v.stock_qty
    const co = await call<CheckoutResult>('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 1 }], customer: shopper })
    expect(v.stock_qty).toBe(before - 1)
    const r = await call<Order>('POST', `/api/orders/${co.data.token}/cancel`)
    expect(r.data.status).toBe('cancelled')
    expect(v.stock_qty).toBe(before)
    const order = db().orders.find((o) => o.token === co.data.token)!
    expect(movementsFor(order.id).map((m) => m.reason)).toEqual(['order', 'released'])
    expect((await call('POST', `/api/orders/${co.data.token}/cancel`)).status).toBe(409)
  })
})

describe('accounts', () => {
  it('registers, signs in, refreshes the session and signs out', async () => {
    const reg = await call<SignedIn & { confirm_sent: boolean }>('POST', '/api/account/register', { name: 'New Person', email: 'New@Example.com', password: 'secret123' })
    expect(reg.status).toBe(201)
    expect(reg.data.confirm_sent).toBe(false)
    expect(reg.data.customer.email).toBe('new@example.com')
    expect((await call('POST', '/api/account/register', { name: 'New Person', email: 'new@example.com', password: 'secret123' })).status).toBe(409)

    expect((await call('POST', '/api/account/login', { email: 'new@example.com', password: 'wrong-one' })).status).toBe(401)
    const login = await call<SignedIn>('POST', '/api/account/login', { email: 'new@example.com', password: 'secret123' })
    expect(login.status).toBe(200)
    const me = await call<{ email: string }>('GET', '/api/account/me', undefined, login.data.token)
    expect(me.data.email).toBe('new@example.com')

    const refreshed = await call<SignedIn>('POST', '/api/account/session')
    expect(refreshed.status).toBe(200)
    expect(refreshed.data.customer.email).toBe('new@example.com')

    expect((await call('DELETE', '/api/account/session')).status).toBe(204)
    expect((await call('POST', '/api/account/session')).status).toBe(401)
    expect((await call('GET', '/api/account/me')).status).toBe(401)

    const forgot = await call<{ detail: string }>('POST', '/api/account/forgot', { email: 'new@example.com' })
    expect(forgot.status).toBe(409)
  })

  it('a new password ends the old token', async () => {
    const reg = await call<SignedIn>('POST', '/api/account/register', { name: 'Pat', email: 'pat@example.com', password: 'secret123' })
    const changed = await call<SignedIn>('POST', '/api/account/password', { current_password: 'secret123', new_password: 'another123' }, reg.data.token)
    expect(changed.status).toBe(200)
    expect((await call('GET', '/api/account/me', undefined, reg.data.token)).status).toBe(401)
    expect((await call('GET', '/api/account/me', undefined, changed.data.token)).status).toBe(200)
  })

  it('my orders only shows the account\'s own orders', async () => {
    const reg = await call<SignedIn>('POST', '/api/account/register', { name: 'Own Orders', email: 'own@example.com', password: 'secret123' })
    const v = inStock()
    const mine = await call<CheckoutResult>('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 1 }], customer: { ...shopper, email: 'own@example.com' }, save_details: true }, reg.data.token)
    // a guest order with the same email is not theirs
    await call('POST', '/api/orders', { items: [{ variant_id: v.id, qty: 1 }], customer: { ...shopper, email: 'own@example.com' } })
    const list = await call<{ token: string; item_count: number }[]>('GET', '/api/account/orders', undefined, reg.data.token)
    expect(list.data.map((o) => o.token)).toEqual([mine.data.token])
    expect(list.data[0].item_count).toBe(1)
    // save_details kept the address, not a new email
    const me = await call<{ city: string; email: string }>('GET', '/api/account/me', undefined, reg.data.token)
    expect(me.data).toMatchObject({ city: 'Kochi', email: 'own@example.com' })
  })

  it('adds and removes wishlist items', async () => {
    const reg = await call<SignedIn>('POST', '/api/account/register', { name: 'Wisher', email: 'wish@example.com', password: 'secret123' })
    const t = reg.data.token
    const p = db().products.find((x) => x.is_active)!
    expect((await call('PUT', `/api/account/wishlist/${p.id}`, undefined, t)).status).toBe(204)
    expect((await call('PUT', `/api/account/wishlist/${p.id}`, undefined, t)).status).toBe(204)
    let list = await call<ProductCard[]>('GET', '/api/account/wishlist', undefined, t)
    expect(list.data.map((c) => c.id)).toEqual([p.id])
    expect((await call('DELETE', `/api/account/wishlist/${p.id}`, undefined, t)).status).toBe(204)
    list = await call<ProductCard[]>('GET', '/api/account/wishlist', undefined, t)
    expect(list.data).toEqual([])
    expect((await call('PUT', '/api/account/wishlist/999999', undefined, t)).status).toBe(404)
  })
})
