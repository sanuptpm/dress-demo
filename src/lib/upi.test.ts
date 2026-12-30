import { describe, expect, it } from 'vitest'
import { upiLink } from './upi'

describe('UPI links', () => {
  it('asks for the exact amount in rupees, with the payee name', () => {
    expect(upiLink({ vpa: 'loomshop@okaxis', name: 'Loom & Co', amount: 280050, note: 'Bill 1005' }))
      .toBe('upi://pay?pa=loomshop@okaxis&pn=Loom%20%26%20Co&am=2800.50&cu=INR&tn=Bill%201005')
  })
  it('needs a valid UPI ID and an amount', () => {
    expect(upiLink({ vpa: '', amount: 100 })).toBeNull()
    expect(upiLink({ vpa: 'not upi', amount: 100 })).toBeNull()
    expect(upiLink({ vpa: 'a@ybl', amount: 0 })).toBeNull()
  })
})
