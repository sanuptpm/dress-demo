import { expect, it } from 'vitest'
import { appUrl } from './appUrl'

it('makes hash links that work on any static host', () => {
  expect(appUrl('/admin/orders/5/bill?print=1')).toBe('#/admin/orders/5/bill?print=1')
  expect(appUrl('shop')).toBe('#/shop')
})
