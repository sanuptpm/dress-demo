import { describe, expect, it } from 'vitest'
import { checkCustomer } from './Checkout'

const ok = { name: 'Asha Nair', email: 'asha@example.com', phone: '+91 98765 43210', address1: '12 MG Road', address2: '', city: 'Kochi', state: 'Kerala', pincode: '682001' }

describe('checkCustomer', () => {
  it('accepts a complete address', () => expect(checkCustomer(ok)).toEqual({}))
  it('accepts a phone with a leading 0', () => expect(checkCustomer({ ...ok, phone: '09876543210' })).toEqual({}))
  it('names every problem', () => {
    expect(Object.keys(checkCustomer({ ...ok, email: 'x', phone: '12345', pincode: '012345', state: '' })).sort())
      .toEqual(['email', 'phone', 'pincode', 'state'])
  })
})
