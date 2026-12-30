import { beforeEach, describe, expect, it } from 'vitest'
import '../index'
import { staffToken } from '../auth'
import { db, resetDemo } from '../db'
import { handle } from '../router'
import { addDays, today } from '../services'
import { colName, crc32 } from './sales'

type Json = Record<string, unknown>
const owner = (email: string) => db().owners.find((o) => o.email === email)!
const admin = () => ({ authorization: `Bearer ${staffToken(owner('admin@example.com'))}` })
const cashier = () => ({ authorization: `Bearer ${staffToken(owner('cashier@example.com'))}` })
const get = (url: string, headers = admin()) => handle('GET', url, null, headers)
const post = (url: string, body: unknown, headers = admin()) => handle('POST', url, JSON.stringify(body), headers)
const data = <T = Json>(r: { data: unknown }) => r.data as T

beforeEach(() => resetDemo())

describe('dashboard', () => {
  it('has the numbers', async () => {
    const r = await get('/api/admin/dashboard')
    expect(r.status).toBe(200)
    const d = data(r)
    for (const k of ['to_ship', 'awaiting_payment', 'orders_30d', 'revenue_30d', 'unread_messages', 'open_returns']) expect(typeof d[k]).toBe('number')
    expect(d.to_ship).toBe(db().orders.filter((o) => o.status === 'paid').length)
    expect((d.recent_orders as unknown[]).length).toBe(8)
    expect(d.orders_30d as number).toBeGreaterThan(0)
    expect(d.test_mode).toBe(true)
  })
})

describe('orders', () => {
  it('filters, searches and pages', async () => {
    const paid = data<{ items: Json[]; total: number; page_size: number }>(await get('/api/admin/orders?status=paid'))
    expect(paid.total).toBe(4)
    expect(paid.items.every((o) => o.status === 'paid')).toBe(true)
    const active = data<{ items: Json[]; total: number; page_size: number }>(await get('/api/admin/orders'))
    expect(active.page_size).toBe(30)
    expect(active.items.length).toBe(30)
    expect(active.items.some((o) => o.status === 'expired')).toBe(false)
    const store = data<{ items: Json[] }>(await get('/api/admin/orders?status=store'))
    expect(store.items.every((o) => o.channel === 'store')).toBe(true)
    const one = db().orders.find((o) => o.channel === 'online' && o.status === 'paid')!
    const found = data<{ items: Json[] }>(await get(`/api/admin/orders?status=all&q=%23${one.number}`))
    expect(found.items.map((o) => o.id)).toEqual([one.id])
    const returns = data<{ items: Json[] }>(await get('/api/admin/orders?status=returns'))
    expect(returns.items.every((o) => o.return_status === 'open')).toBe(true)
  })

  it('ships, then delivers', async () => {
    const o = db().orders.find((x) => x.status === 'paid')!
    expect((await post(`/api/admin/orders/${o.id}/deliver`, {})).status).toBe(409)
    expect((await post(`/api/admin/orders/${o.id}/ship`, { courier: 'D', tracking_number: 'X1' })).status).toBe(422)
    const shipped = await post(`/api/admin/orders/${o.id}/ship`, { courier: 'Delhivery', tracking_number: 'DL123' })
    expect(shipped.status).toBe(200)
    expect(data(shipped)).toMatchObject({ status: 'shipped', courier: 'Delhivery', tracking_number: 'DL123' })
    const delivered = data(await post(`/api/admin/orders/${o.id}/deliver`, {}))
    expect(delivered.status).toBe('delivered')
    expect(delivered.can_request_return).toBe(true)
    expect((await post(`/api/admin/orders/${o.id}/cancel`, {})).status).toBe(409)
  })

  it('cancel gives the stock back and logs it', async () => {
    const o = db().orders.find((x) => x.status === 'paid')!
    const item = db().order_items.find((i) => i.order_id === o.id)!
    const v = db().variants.find((x) => x.id === item.variant_id)!
    const before = v.stock_qty
    const r = data(await post(`/api/admin/orders/${o.id}/cancel`, { refund: true, reason: 'Customer asked' }))
    expect(r.status).toBe('cancelled')
    expect(String(r.admin_note)).toContain('Cancelled: Customer asked')
    expect(db().variants.find((x) => x.id === v.id)!.stock_qty).toBeGreaterThanOrEqual(before + item.qty)
    expect(db().stock_movements.some((m) => m.order_id === o.id && m.reason === 'cancelled' && m.variant_id === v.id && m.change === item.qty)).toBe(true)
  })

  it('decides a return and keeps a note', async () => {
    const rr = db().return_requests.find((x) => x.status === 'open')!
    const r = data<{ return_request: Json }>(await post(`/api/admin/orders/${rr.order_id}/return-request`, { status: 'approved', admin_note: ' ok ' }))
    expect(r.return_request).toMatchObject({ status: 'approved', admin_note: 'ok' })
    const n = await handle('PUT', `/api/admin/orders/${rr.order_id}/note`, JSON.stringify({ admin_note: 'Call first' }), admin())
    expect(data(n).admin_note).toBe('Call first')
    expect((await get('/api/admin/orders/999999')).status).toBe(404)
  })

  it('shipping labels and customers', async () => {
    const labels = data<{ labels: Json[] }>(await get('/api/admin/shipping-labels?status=paid'))
    expect(labels.labels.length).toBe(4)
    expect((await get('/api/admin/shipping-labels')).status).toBe(422)
    const store = db().orders.find((o) => o.channel === 'store')!
    expect(data<{ labels: Json[] }>(await get(`/api/admin/shipping-labels?ids=${store.id}`)).labels).toEqual([])
    const c = data<{ items: Json[]; total: number }>(await get('/api/admin/customers?q=customer@example'))
    expect(c.items[0]).toMatchObject({ email: 'customer@example.com' })
    expect(typeof c.items[0].orders).toBe('number')
  })
})

describe('the counter', () => {
  it('scans a barcode', async () => {
    const v = db().variants.find((x) => x.barcode)!
    const r = await get(`/api/admin/scan/${v.barcode}`, cashier())
    expect(r.status).toBe(200)
    expect(data(r)).toMatchObject({ variant_id: v.id, barcode: v.barcode })
    const miss = await get('/api/admin/scan/999', cashier())
    expect(miss.status).toBe(404)
    expect(data(miss).detail).toBe('No size has the barcode 999')
  })

  it('a sale takes stock and shows in today\'s sales with who sold it', async () => {
    const v = db().variants.find((x) => x.stock_qty >= 2 && x.is_active)!
    const before = v.stock_qty
    const r = await post('/api/admin/sales', { items: [{ variant_id: v.id, qty: 2 }], payment_method: 'cash', amount_received: 10_000_000 }, cashier())
    expect(r.status).toBe(201)
    const sale = data<{ id: number; number: string; total: number; change: number }>(r)
    expect(sale.change).toBe(10_000_000 - sale.total)
    expect(db().variants.find((x) => x.id === v.id)!.stock_qty).toBe(before - 2)
    const o = db().orders.find((x) => x.id === sale.id)!
    expect(o).toMatchObject({ channel: 'store', status: 'delivered', sold_by: 'Sample Cashier', name: 'Walk-in customer' })
    const day = data<{ sales: Json[]; count: number }>(await get('/api/admin/sales', cashier()))
    expect(day.sales[0]).toMatchObject({ id: sale.id, sold_by: 'Sample Cashier', pieces: 2 })
    expect(day.sales.every((s) => s.sold_by === 'Sample Cashier')).toBe(true)
    // the admin's own list doesn't have it; everyone's does
    expect(data<{ sales: Json[] }>(await get('/api/admin/sales')).sales.some((s) => s.id === sale.id)).toBe(false)
    expect(data<{ sales: Json[] }>(await get('/api/admin/sales?everyone=true')).sales.some((s) => s.id === sale.id)).toBe(true)
    // billing staff may print counter bills, not online ones
    expect((await get(`/api/admin/orders/${sale.id}/invoice`, cashier())).status).toBe(200)
    const online = db().orders.find((x) => x.channel === 'online')!
    expect((await get(`/api/admin/orders/${online.id}/invoice`, cashier())).status).toBe(404)
  })

  it('refuses more than is in stock, and a discount above the bill', async () => {
    const v = db().variants.find((x) => x.stock_qty > 0 && x.is_active)!
    const r = await post('/api/admin/sales', { items: [{ variant_id: v.id, qty: v.stock_qty + 1 }], payment_method: 'upi' }, cashier())
    expect(r.status).toBe(409)
    expect(data<{ detail: Json }>(r).detail.message).toBe("Some items can't be sold")
    const d = await post('/api/admin/sales', { items: [{ variant_id: v.id, qty: 1 }], payment_method: 'card', discount: 10 ** 9 }, cashier())
    expect(d.status).toBe(422)
  })

  it('keeps admin-only things from billing staff', async () => {
    const o = db().orders[0]
    for (const url of ['/api/admin/dashboard', '/api/admin/orders', `/api/admin/orders/${o.id}`, '/api/admin/customers',
      '/api/admin/shipping-labels?status=paid', `/api/admin/reports/sales?start=${today()}&end=${today()}`, `/api/admin/reports/sales.xlsx?start=${today()}&end=${today()}`]) {
      expect((await get(url, cashier())).status, url).toBe(403)
    }
    expect((await post(`/api/admin/orders/${o.id}/cancel`, {}, cashier())).status).toBe(403)
    expect((await get('/api/admin/sales', {} as { authorization: string })).status).toBe(401)
  })
})

describe('the sales report', () => {
  it('adds up a period by the store\'s day', async () => {
    const end = today(), start = addDays(end, -29)
    const r = data<{ totals: Record<string, number>; days: { date: string; orders: number; net_sales: number }[]; channels: Json[]; invoices?: unknown }>(
      await get(`/api/admin/reports/sales?start=${start}&end=${end}`))
    expect(r.days.length).toBe(30)
    expect(r.days[0].date).toBe(start)
    expect(r.invoices).toBeUndefined()
    expect(r.totals.orders).toBeGreaterThan(0)
    expect(r.days.reduce((a, d) => a + d.orders, 0)).toBe(r.totals.orders)
    expect(r.days.reduce((a, d) => a + d.net_sales, 0)).toBe(r.totals.net_sales)
    expect(r.totals.gst).toBe(r.totals.cgst + r.totals.sgst + r.totals.igst)
    expect(r.totals.net_sales).toBe(r.totals.gross - r.totals.discount + r.totals.shipping)
    expect((await get(`/api/admin/reports/sales?start=${end}&end=${start}`)).status).toBe(422)
    expect((await get(`/api/admin/reports/sales?start=${end}`)).status).toBe(422)
  })

  it('downloads an Excel file', async () => {
    const end = today(), start = addDays(end, -6)
    const r = await get(`/api/admin/reports/sales.xlsx?start=${start}&end=${end}`)
    expect(r.status).toBe(200)
    expect(r.data).toBeInstanceOf(Blob)
    expect(r.headers['content-disposition']).toBe(`attachment; filename="sales-${start}-to-${end}.xlsx"`)
    const bytes = new Uint8Array(await (r.data as Blob).arrayBuffer())
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])   // a ZIP
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('xl/worksheets/sheet7.xml')
    expect(text).toContain('Channels and payments')
  })

  it('xlsx helpers', () => {
    expect([colName(0), colName(25), colName(26), colName(27)]).toEqual(['A', 'Z', 'AA', 'AB'])
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})
