import { describe, expect, it } from 'vitest'
import { presetRange, reportCsv, type SalesTotals } from './reports'

const now = new Date(2026, 4, 15, 10)   // 15 May 2026

describe('presetRange', () => {
  it('works out the common periods', () => {
    expect(presetRange('today', now)).toEqual(['2026-05-15', '2026-05-15'])
    expect(presetRange('yesterday', now)).toEqual(['2026-05-14', '2026-05-14'])
    expect(presetRange('7d', now)).toEqual(['2026-05-09', '2026-05-15'])
    expect(presetRange('month', now)).toEqual(['2026-05-01', '2026-05-15'])
    expect(presetRange('lastmonth', now)).toEqual(['2026-04-01', '2026-04-30'])
  })
  it('starts the financial year in April', () => {
    expect(presetRange('fy', now)).toEqual(['2026-04-01', '2026-05-15'])
    expect(presetRange('fy', new Date(2027, 1, 3))).toEqual(['2026-04-01', '2027-02-03'])
  })
})

describe('reportCsv', () => {
  it('writes rupees and quotes awkward names', () => {
    const totals = Object.fromEntries(['orders', 'pieces', 'gross', 'discount', 'shipping', 'net_sales', 'taxable', 'cgst', 'sgst', 'igst', 'cost', 'gross_profit'].map((k) => [k, 0])) as Record<keyof SalesTotals, number>
    const csv = reportCsv({ start: '2026-05-01', end: '2026-05-02', totals: { ...totals, net_sales: 199950 }, purchases: { total: 0 },
      days: [{ date: '2026-05-01', orders: 1, pieces: 2, net_sales: 199950 }], products: [{ name: 'Tee, "olive"', pieces: 2, net_sales: 199950, cost: 0 }], categories: [], gst_rates: [] })
    expect(csv).toContain('Net sales,1999.50')
    expect(csv).toContain('"Tee, ""olive""",2,1999.50,0.00')
  })
})
