import { describe, expect, it } from 'vitest'
import { addLine, billTotals, labelsQuery, overStock, parseLabels, setQty } from './counter'

const row = (id: number, price = 50000, stock = 3) => ({ variant_id: id, price, stock_qty: stock, product_name: `P${id}`, size: 'M' })

describe('counter cart', () => {
  it('adds a size, then one more of it, up to the stock', () => {
    let l = addLine([], row(1, 50000, 2))
    l = addLine(l, row(1, 50000, 2))
    l = addLine(l, row(1, 50000, 2))
    expect(l).toHaveLength(1)
    expect(l[0].qty).toBe(2)
  })
  it("won't add a sold-out size", () => {
    expect(addLine([], row(1, 100, 0))).toEqual([])
  })
  it('sets a quantity and removes at 0', () => {
    const l = addLine(addLine([], row(1)), row(2))
    expect(setQty(l, 1, 3)[0].qty).toBe(3)
    expect(setQty(l, 1, 0).map((x) => x.row.variant_id)).toEqual([2])
  })
  it('totals with a capped discount and cash change', () => {
    const l = setQty(addLine(addLine([], row(1, 50000)), row(2, 120000)), 1, 2)
    expect(billTotals(l, 20000, 250000)).toEqual({ subtotal: 220000, discount: 20000, total: 200000, pieces: 3, change: 50000 })
    expect(billTotals(l, 999999).total).toBe(0)
  })
  it('flags lines over the stock', () => {
    expect(overStock(setQty(addLine([], row(1, 1, 2)), 1, 5))).toHaveLength(1)
  })
  it('round-trips label lists', () => {
    expect(labelsQuery([{ variant_id: 4, qty: 2 }, { variant_id: 9, qty: 0 }])).toBe('4:2')
    expect(parseLabels('4:2,9,x:3,7:9999')).toEqual([{ variant_id: 4, qty: 2 }, { variant_id: 9, qty: 1 }, { variant_id: 7, qty: 500 }])
  })
})
