import { describe, expect, it } from 'vitest'
import { shippingNote } from './CartDrawer'
import { trackingLine } from './MyOrders'

describe('trackingLine', () => {
  it('shows the courier and tracking number once shipped', () => {
    expect(trackingLine({ status: 'shipped', courier: 'Delhivery', tracking_number: 'AWB123' })).toBe('Shipped with Delhivery · tracking no. AWB123')
  })
  it('says when an order is being packed, and nothing for unpaid ones', () => {
    expect(trackingLine({ status: 'paid' })).toMatch(/packing/)
    expect(trackingLine({ status: 'pending' })).toBe('')
  })
  it('names the delivery', () => expect(trackingLine({ status: 'delivered', delivered_at: '2026-12-01T10:00:00Z' })).toMatch(/^Delivered /))
})

describe('shippingNote', () => {
  it('always mentions the shipping charge, never free shipping', () => {
    expect(shippingNote({ shipping_fee: 7900 })).toBe('Shipping ₹79 is added at checkout')
    expect(shippingNote({ shipping_fee: 0 })).toBe(null)
  })
})
