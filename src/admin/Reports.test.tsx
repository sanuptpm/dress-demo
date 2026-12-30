import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Reports from './Reports'

afterEach(() => vi.restoreAllMocks())
const zero = Object.fromEntries(['orders', 'pieces', 'gross', 'discount', 'shipping', 'net_sales', 'taxable', 'cgst', 'sgst', 'igst', 'gst', 'cost', 'gross_profit', 'pieces_without_cost'].map((k) => [k, 0]))
const REPORT = { start: '2026-05-01', end: '2026-05-02', totals: { ...zero, orders: 1, pieces: 2, net_sales: 300000, gst: 14286 }, purchases: { count: 0, total: 0 },
  days: [{ date: '2026-05-01', orders: 1, pieces: 2, net_sales: 300000 }, { date: '2026-05-02', orders: 0, pieces: 0, net_sales: 0 }],
  channels: [{ channel: 'store', orders: 1, net_sales: 300000 }], payments: [{ method: 'cash', orders: 1, net_sales: 300000 }],
  products: [{ name: 'Linen Shirt', pieces: 2, net_sales: 300000, taxable: 285714, cost: 0 }], categories: [], gst_rates: [] }

describe('Sales report', () => {
  it('downloads the Excel file for the chosen dates', async () => {
    const seen: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      seen.push(String(url))
      if (String(url).includes('sales.xlsx')) return Promise.resolve(new Response(new Blob(['xlsx']), { headers: { 'Content-Disposition': 'attachment; filename="sales-2026-05-01-to-2026-05-02.xlsx"' } }))
      return Promise.resolve(new Response(JSON.stringify(REPORT)))
    })
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { this.dataset.clicked = this.download })
    render(<MemoryRouter initialEntries={['/admin/reports?start=2026-05-01&end=2026-05-02']}><Reports /></MemoryRouter>)
    expect(await screen.findByText('Shop counter')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Download Excel' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(seen.some((u) => u.includes('/api/admin/reports/sales.xlsx?start=2026-05-01&end=2026-05-02'))).toBe(true)
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('sales-2026-05-01-to-2026-05-02.xlsx')
  })
})
