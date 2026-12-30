import { describe, expect, it } from 'vitest'
import { addLine, emptyCart, itemCount, parseCart, removeLine, setQty, subtotal, toItems } from './cart'

const tee = (variant_id: number, price = 89900) => ({ variant_id, product_id: 1, name: 'Tee', size: 'M', price, image: '' })

describe('cart', () => {
  it('adds a size and adds up repeats', () => {
    let c = addLine(emptyCart(), tee(1))
    c = addLine(c, tee(1), 2)
    c = addLine(c, tee(2, 50000))
    expect(c.lines.map((l) => [l.variant_id, l.qty])).toEqual([[1, 3], [2, 1]])
    expect(itemCount(c)).toBe(4)
    expect(subtotal(c)).toBe(89900 * 3 + 50000)
    expect(toItems(c)).toEqual([{ variant_id: 1, qty: 3 }, { variant_id: 2, qty: 1 }])
  })
  it('never goes over the stock it was given or 10', () => {
    expect(addLine(emptyCart(), tee(1), 5, 2).lines[0].qty).toBe(2)
    expect(addLine(emptyCart(), tee(1), 50).lines[0].qty).toBe(10)
  })
  it('setting a quantity below 1 removes the line', () => {
    const c = addLine(emptyCart(), tee(1))
    expect(setQty(c, 1, 0).lines).toEqual([])
    expect(setQty(c, 1, 4).lines[0].qty).toBe(4)
    expect(removeLine(c, 1).lines).toEqual([])
  })
  it('reads a saved bag safely', () => {
    expect(parseCart('not json')).toEqual({ lines: [] })
    expect(parseCart(JSON.stringify({ lines: [tee(1), { variant_id: 'x', qty: 1 }, { ...tee(2), qty: 0 }] })).lines).toHaveLength(0)
    expect(parseCart(JSON.stringify({ lines: [{ ...tee(1), qty: 2 }] })).lines[0].qty).toBe(2)
  })
})
