import { describe, expect, it } from 'vitest'
import type { DepartmentRow, StockRow } from '../types'
import { groupStock, placeLabel, quickSizes, shopLink } from './departments'

describe('departments', () => {
  it('labels a place in the shop', () => {
    expect(placeLabel('men', 'Shirts')).toBe('Men · Shirts')
    expect(placeLabel('kids', '')).toBe('Kids')
    expect(placeLabel('', '')).toBe('')
  })
  it('builds shop links', () => {
    expect(shopLink('women', 'Dresses & Gowns')).toBe('/shop?department=women&category=Dresses+%26+Gowns')
    expect(shopLink('', '')).toBe('/shop')
  })
  it('offers age sizes for kids', () => {
    expect(quickSizes('kids')).toContain('2-3Y')
    expect(quickSizes('men')).toContain('M')
  })
  it('groups stock rows by department and category with totals', () => {
    const rows = [
      { department: 'men', category: 'Shirts', stock_qty: 3 },
      { department: 'men', category: 'shirts', stock_qty: 2 },
      { department: 'kids', category: 'Dresses', stock_qty: 4 },
      { department: '', category: '', stock_qty: 1 },
    ] as StockRow[]   // only the fields grouping reads
    expect(groupStock(rows).map((g) => [g.title, g.rows.length, g.pieces])).toEqual([
      ['Men · Shirts', 2, 5], ['Kids · Dresses', 1, 4], ['No department or category', 1, 1],
    ])
  })
})

describe('categoryChoices and liveDepartments', async () => {
  const { categoryChoices, liveDepartments } = await import('./departments')
  it('offers presets plus categories already used, once each', () => {
    const c = categoryChoices('kids', ['Frocks', 'Party wear'])
    expect(c[0]).toBe('Frocks')
    expect(c.filter((x) => x.toLowerCase() === 'frocks')).toHaveLength(1)
    expect(c.at(-1)).toBe('Party wear')
    expect(categoryChoices('', ['Shirts'])).toEqual(['Shirts'])
  })
  it('keeps only departments with something on sale', () => {
    expect(liveDepartments([{ key: 'men', count: 5 }, { key: 'women', count: 0 }, { key: 'kids', count: 2 }] as DepartmentRow[]).map((d) => d.key)).toEqual(['men', 'kids'])
    expect(liveDepartments(null)).toEqual([])
  })
})
