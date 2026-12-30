import { describe, expect, it } from 'vitest'
import { checkProfile, checkRegister, prefill } from './account'

const blank = { name: 'Asha', phone: '', address1: '', address2: '', city: '', state: '', pincode: '' }

describe('checkRegister', () => {
  it('accepts a good sign-up', () => expect(checkRegister({ name: 'Asha', email: 'a@b.co', password: '12345678' })).toEqual({}))
  it('names every problem', () => expect(Object.keys(checkRegister({ name: 'A', email: 'x', password: 'short' })).sort()).toEqual(['email', 'name', 'password']))
})

describe('checkProfile', () => {
  it('allows no phone and no address', () => expect(checkProfile(blank)).toEqual({}))
  it('wants a whole address once one part is filled', () => {
    expect(Object.keys(checkProfile({ ...blank, city: 'Kochi' })).sort()).toEqual(['address1', 'pincode', 'state'])
  })
  it('accepts a complete address and +91 phone', () => {
    expect(checkProfile({ ...blank, phone: '+91 98765 43210', address1: '12 MG Road', city: 'Kochi', state: 'Kerala', pincode: '682 001' })).toEqual({})
  })
})

describe('prefill', () => {
  const remembered = { name: 'Old', email: 'old@x.in', phone: '9000000000', address1: 'Old street', address2: 'Near park', city: 'Pune', state: 'Maharashtra', pincode: '411001' }
  it('uses what the browser remembered when signed out', () => expect(prefill(remembered, null)).toEqual(remembered))
  it('prefers the account and keeps its address whole', () => {
    const account = { name: 'Asha', email: 'asha@x.in', phone: '', address1: '12 MG Road', address2: '', city: 'Kochi', state: 'Kerala', pincode: '682001' }
    expect(prefill(remembered, account)).toEqual({ ...account, phone: '9000000000' })
  })
  it('keeps the remembered address when the account has none', () => {
    expect(prefill(remembered, { name: 'Asha', email: 'asha@x.in', address1: '' }).city).toBe('Pune')
  })
})
