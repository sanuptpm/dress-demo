import { describe, expect, it } from 'vitest'
import { canOpen, homeFor } from './staff'

describe('staff access', () => {
  it('lets admins open everything', () => {
    for (const p of ['/admin', '/admin/products', '/admin/staff', '/admin/settings']) expect(canOpen('admin', p)).toBe(true)
  })
  it('keeps billing staff to the counter, today\'s bills and reprints', () => {
    for (const p of ['/admin/counter', '/admin/today', '/admin/orders/12/bill']) expect(canOpen('billing', p)).toBe(true)
    for (const p of ['/admin', '/admin/account', '/admin/users', '/admin/orders', '/admin/orders/12', '/admin/products', '/admin/staff', '/admin/reports', '/admin/counterfeit'])
      expect(canOpen('billing', p)).toBe(false)
    expect(homeFor('billing')).toBe('/admin/counter')
    expect(homeFor('admin')).toBe('/admin')
  })
})
