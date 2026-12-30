import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StoreProvider } from '../context/StoreContext'
import Counter from './Counter'

afterEach(() => vi.restoreAllMocks())

type Call = [string, string, unknown]
const ROW = { variant_id: 7, product_id: 1, product_name: 'Linen Shirt', department: 'men', category: 'Shirts', image: '', size: 'M', barcode: '20000007', price: 150000, cost_price: 0, stock_qty: 2, is_active: true }

function serve(calls: Call[], store: object = { store_name: 'Loom', legal_name: 'Loom Textiles LLP', upi_id: 'loomshop@okaxis' }) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
    const u = String(url)
    calls.push([opts?.method || 'GET', u, opts?.body && JSON.parse(opts.body as string)])
    if (u.includes('/api/admin/scan/20000007')) return Promise.resolve(new Response(JSON.stringify(ROW)))
    if (u.includes('/api/admin/scan/')) return Promise.resolve(new Response(JSON.stringify({ detail: 'No size has the barcode 999' }), { status: 404 }))
    if (u.endsWith('/api/store')) return Promise.resolve(new Response(JSON.stringify(store)))
    if (u.includes('/api/admin/sales')) return Promise.resolve(new Response(JSON.stringify({ id: 5, number: '1005', total: 280000, change: 20000 }), { status: 201 }))
    return Promise.resolve(new Response('[]'))
  })
}
const scan = (code: string) => {
  const box = screen.getByLabelText('Barcode')
  fireEvent.change(box, { target: { value: code } })
  fireEvent.keyDown(box, { key: 'Enter' })
}

describe('Counter sale', () => {
  it('rings up scanned pieces, works out change and records the sale', async () => {
    const calls: Call[] = []
    serve(calls)
    render(<MemoryRouter><Counter /></MemoryRouter>)
    scan('20000007')
    expect(await screen.findByText('Linen Shirt')).toBeInTheDocument()
    scan('20000007')
    await waitFor(() => expect(screen.getByLabelText('Quantity of Linen Shirt M')).toHaveValue('2'))
    scan('999')
    expect(await screen.findByText('No size has the barcode 999')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Discount (₹)'), { target: { value: '200' } })
    fireEvent.change(screen.getByLabelText('Cash received (₹)'), { target: { value: '2000' } })
    expect(screen.getByText('₹800 still to collect')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Finish sale/ })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Cash received (₹)'), { target: { value: '3000' } })
    expect(screen.getByText('Change to give: ₹200')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Finish sale · ₹2,800/ }))
    expect(await screen.findByText('Sold · bill 1005')).toBeInTheDocument()
    const sale = calls.find(([m, u]) => m === 'POST' && u.includes('/sales'))?.[2]
    expect(sale).toMatchObject({ items: [{ variant_id: 7, qty: 2 }], discount: 20000, payment_method: 'cash', amount_received: 300000 })
  })

  it('shows a UPI QR for the bill amount, full screen for the customer, and keeps the transaction id', async () => {
    const calls: Call[] = []
    serve(calls)
    render(<StoreProvider><MemoryRouter><Counter /></MemoryRouter></StoreProvider>)
    scan('20000007')
    await screen.findByText('Linen Shirt')
    fireEvent.click(screen.getByRole('button', { name: 'UPI QR' }))
    const qr = await screen.findByRole('img', { name: 'UPI QR code for ₹1,500' })
    expect(qr.dataset.qr).toBe('upi://pay?pa=loomshop@okaxis&pn=Loom%20Textiles%20LLP&am=1500.00&cu=INR&tn=Bill%20at%20Loom')
    expect(screen.queryByLabelText('Cash received (₹)')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show to customer' }))
    expect(screen.getByRole('dialog', { name: 'Pay by UPI' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.change(screen.getByLabelText('UPI transaction ID (optional)'), { target: { value: '412345678901' } })
    fireEvent.click(screen.getByRole('button', { name: /Paid · finish sale · ₹1,500/ }))
    expect(await screen.findByText(/received by UPI/)).toBeInTheDocument()
    const sale = calls.find(([m, u]) => m === 'POST' && u.includes('/sales'))?.[2]
    expect(sale).toMatchObject({ payment_method: 'upi', payment_ref: '412345678901', amount_received: 0 })
  })

  it('asks for a UPI ID when none is set, and records card machine sales with the approval code', async () => {
    const calls: Call[] = []
    serve(calls, { store_name: 'Loom', upi_id: '' })
    render(<StoreProvider><MemoryRouter><Counter /></MemoryRouter></StoreProvider>)
    scan('20000007')
    await screen.findByText('Linen Shirt')
    fireEvent.click(screen.getByRole('button', { name: 'UPI QR' }))
    expect(await screen.findByText(/Add your shop's UPI ID/)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /UPI QR code/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Card / POS' }))
    expect(screen.getByText(/on the card machine/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Approval code from the slip (optional)'), { target: { value: '004213' } })
    fireEvent.click(screen.getByRole('button', { name: /Paid · finish sale/ }))
    expect(await screen.findByText(/received on the card machine/)).toBeInTheDocument()
    const sale = calls.find(([m, u]) => m === 'POST' && u.includes('/sales'))?.[2]
    expect(sale).toMatchObject({ payment_method: 'card', payment_ref: '004213' })
  })
})
