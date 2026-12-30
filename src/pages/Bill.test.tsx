import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerBill } from './Bill'

afterEach(() => vi.restoreAllMocks())
const BILL = (inter: boolean) => ({
  store: { name: 'Loom Textiles LLP', store_name: 'Studio Loom', gstin: '32ABCDE1234F1Z5', address: 'MG Road, Kochi', state: 'Kerala', phone: '', email: '' },
  order: { number: '1001', channel: 'online', payment_method: '', date: '2026-05-01T10:00:00Z', name: 'Asha', phone: '9876543210', email: '', address: '1 Lane', city: 'Pune', state: inter ? 'Maharashtra' : 'Kerala', pincode: '411001', status: 'paid' },
  lines: [{ description: 'Linen Shirt (M)', hsn: '6205', qty: 1, unit_price: 150000, amount: 150000, rate: 5, taxable: 142857, cgst: inter ? 0 : 3571, sgst: inter ? 0 : 3572, igst: inter ? 7143 : 0 }],
  by_rate: [{ rate: 5, taxable: 142857, cgst: inter ? 0 : 3571, sgst: inter ? 0 : 3572, igst: inter ? 7143 : 0 }],
  inter_state: inter, subtotal: 150000, discount: 0, shipping: 0, taxable: 142857, cgst: inter ? 0 : 3571, sgst: inter ? 0 : 3572, igst: inter ? 7143 : 0,
  total: 150000, total_in_words: 'Rupees One Thousand Five Hundred Only',
})
const show = (inter: boolean) => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(BILL(inter))))
  render(<MemoryRouter initialEntries={['/order/tok/bill']}><Routes><Route path="/order/:token/bill" element={<CustomerBill />} /></Routes></MemoryRouter>)
}

describe('Bill', () => {
  it('prints a tax invoice with CGST and SGST within the state', async () => {
    show(false)
    expect(await screen.findByText('Tax invoice')).toBeInTheDocument()
    expect(screen.getByText('GSTIN: 32ABCDE1234F1Z5')).toBeInTheDocument()
    expect(screen.getByText('6205')).toBeInTheDocument()
    expect(screen.getAllByText('CGST').length).toBeGreaterThan(0)
    expect(screen.queryByText('IGST')).not.toBeInTheDocument()
    expect(screen.getByText(/Rupees One Thousand Five Hundred Only/)).toBeInTheDocument()
  })
  it('uses IGST for another state', async () => {
    show(true)
    expect((await screen.findAllByText('IGST')).length).toBeGreaterThan(0)
    expect(screen.queryByText('CGST')).not.toBeInTheDocument()
  })
})
