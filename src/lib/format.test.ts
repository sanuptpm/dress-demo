import { describe, expect, it } from 'vitest'
import { discountPct, money, toPaise, toRupeesText } from './format'

describe('money', () => {
  it('shows whole rupees without decimals', () => expect(money(199900)).toBe('₹1,999'))
  it('shows paise when there are any', () => expect(money(7950)).toBe('₹79.50'))
  it('uses Indian grouping', () => expect(money(12345600)).toBe('₹1,23,456'))
  it('treats missing as zero', () => expect(money(undefined)).toBe('₹0'))
})

describe('discountPct', () => {
  it('rounds the saving', () => expect(discountPct(89900, 109900)).toBe(18))
  it('is 0 without a higher MRP', () => {
    expect(discountPct(1000, null)).toBe(0)
    expect(discountPct(1000, 900)).toBe(0)
  })
})

describe('toPaise / toRupeesText', () => {
  it('reads typed rupees', () => {
    expect(toPaise('1,999.50')).toBe(199950)
    expect(toPaise('₹ 79')).toBe(7900)
    expect(toPaise('')).toBeNull()
    expect(toPaise('abc')).toBeNull()
    expect(toPaise('-5')).toBeNull()
  })
  it('round-trips', () => {
    expect(toRupeesText(199900)).toBe('1999')
    expect(toRupeesText(7950)).toBe('79.50')
    expect(toRupeesText(null)).toBe('')
  })
})
