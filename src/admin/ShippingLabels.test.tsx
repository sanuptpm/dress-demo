import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Orders from './Orders'
import ShippingLabels, { addressLines } from './ShippingLabels'

afterEach(() => vi.restoreAllMocks())
const ORDER = { id: 4, number: '1004', status: 'shipped', paid_at: '2026-12-01T05:00:00Z', name: 'Asha Nair', phone: '+919876543210',
  address1: '12 MG Road', address2: 'Near the bus stand', city: 'Kochi', state: 'Kerala', pincode: '682001', courier: 'Delhivery',
  tracking_number: 'DL12345', total: 300000, items: Array.from({ length: 7 }, (_, i) => ({ name: `Shirt ${i + 1}`, size: 'M', qty: 1 })) }
const STORE = { name: 'Loom', legal_name: 'Loom Textiles LLP', address: '5 Broadway, Kochi', phone: '0484 222', state: 'Kerala' }

function serve(calls: string[], body: unknown) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    calls.push(String(url))
    return Promise.resolve(new Response(JSON.stringify(body)))
  })
}

describe('Address labels', () => {
  it('writes the address as couriers read it', () => {
    expect(addressLines(ORDER)).toEqual(['12 MG Road', 'Near the bus stand', 'Kochi, Kerala'])
    expect(addressLines({ ...ORDER, address2: '' })).toEqual(['12 MG Road', 'Kochi, Kerala'])
  })

  it('prints the ship-to address, order and tracking barcodes, contents and the return address', async () => {
    const calls: string[] = []
    serve(calls, { store: STORE, labels: [ORDER] })
    render(<MemoryRouter initialEntries={['/admin/shipping-labels?ids=4']}><Routes><Route path="/admin/shipping-labels" element={<ShippingLabels />} /></Routes></MemoryRouter>)
    const label = within(await screen.findByRole('article', { name: 'Address label for order 1004' }))
    expect(calls[0]).toContain('/api/admin/shipping-labels?ids=4')
    for (const text of ['Asha Nair', '12 MG Road', 'Kochi, Kerala', 'PIN 682001', 'Prepaid', 'Order #1004', '+ 2 more', 'Loom Textiles LLP', '5 Broadway, Kochi'])
      expect(label.getByText(text)).toBeInTheDocument()
    expect(label.getByRole('img', { name: 'Barcode 1004' })).toBeInTheDocument()
    expect(label.getByRole('img', { name: 'Barcode DL12345' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Print 1 label' })).toBeEnabled()
  })

  it('asks for every order still to ship', async () => {
    const calls: string[] = []
    serve(calls, { store: { ...STORE, address: '' }, labels: [] })
    render(<MemoryRouter initialEntries={['/admin/shipping-labels?status=paid']}><Routes><Route path="/admin/shipping-labels" element={<ShippingLabels />} /></Routes></MemoryRouter>)
    expect(await screen.findByText('No labels to print')).toBeInTheDocument()
    expect(calls[0]).toContain('status=paid')
    expect(screen.getByText(/labels have no return address/)).toBeInTheDocument()
  })

  it('lets the owner tick paid online orders on the Orders page and print their labels', async () => {
    const rows = [
      { id: 4, number: '1004', status: 'paid', channel: 'online', name: 'Asha', phone: '', city: 'Kochi', total: 1, item_count: 1, created_at: '2026-12-01T05:00:00Z', return_status: '' },
      { id: 5, number: '1005', status: 'delivered', channel: 'store', name: 'Walk-in', phone: '', city: '', total: 1, item_count: 1, created_at: '2026-12-01T05:00:00Z', return_status: '' },
    ]
    serve([], { items: rows, total: 2, page: 1, page_size: 30 })
    let where: Location | undefined
    const Spy = () => { where = useLocation(); return null }
    render(<MemoryRouter initialEntries={['/admin/orders?status=paid']}><Routes><Route path="/admin/orders" element={<Orders />} /><Route path="*" element={<Spy />} /></Routes></MemoryRouter>)
    const box = await screen.findByRole('checkbox', { name: 'Address label for order 1004' })
    expect(screen.queryByRole('checkbox', { name: 'Address label for order 1005' })).toBeNull()   // counter sale
    expect(screen.getByRole('button', { name: 'Address labels for all to ship' })).toBeInTheDocument()
    fireEvent.click(box)
    fireEvent.click(screen.getByRole('button', { name: 'Address labels for 1' }))
    expect(`${where?.pathname}${where?.search}`).toBe('/admin/shipping-labels?ids=4')
  })
})
