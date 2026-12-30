import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Order } from '../types'
import ReturnRequest from './ReturnRequest'

vi.mock('../context/StoreContext', () => ({ useStore: () => ({ store: { whatsapp: '919876543210', email: 'hi@shop.in' } }) }))
afterEach(() => vi.restoreAllMocks())

const soon = new Date(Date.now() + 5 * 3600e3).toISOString()
const base = { token: 'tok', number: '1024', status: 'delivered', delivered_at: new Date().toISOString(), return_deadline: soon, can_request_return: true, return_request: null,
  items: [{ id: 11, name: 'Linen Shirt', size: 'M', qty: 1, image: '' }] }
const page = (order: object, onChange = () => {}) => render(<MemoryRouter><ReturnRequest order={order as Order} onChange={onChange} /></MemoryRouter>)

describe('ReturnRequest', () => {
  it('lets a customer report a problem only after confirming every condition', async () => {
    const onChange = vi.fn()
    const f = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ...base, return_request: {} }), { status: 201 }))
    page(base, onChange)
    expect(screen.getByText(/left/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Report a problem/ }))
    fireEvent.click(screen.getByLabelText(/Manufacturing defect/))
    fireEvent.change(screen.getByLabelText('Describe the problem'), { target: { value: 'The seam on the sleeve is open' } })
    const submit = screen.getByRole('button', { name: /Submit and continue/ })
    expect(submit).toBeDisabled()
    for (const box of screen.getAllByRole('checkbox').slice(1)) fireEvent.click(box)   // the item is already ticked
    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    const body = JSON.parse(f.mock.calls[0][1]?.body as string)
    expect(body).toMatchObject({ item_ids: [11], reason: 'defect', has_unboxing_video: true, unused: true, not_size_or_mind: true })
  })

  it('after reporting, offers WhatsApp with the order details', () => {
    page({ ...base, can_request_return: false, return_request: { status: 'open', reason: 'defect', description: 'Seam open', admin_note: '', created_at: base.delivered_at, items: [{ order_item_id: 11, name: 'Linen Shirt', size: 'M', qty: 1 }] } })
    const link = screen.getByRole('link', { name: /Send photos & video on WhatsApp/ })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=.*1024/)
  })

  it('says when the window has closed', () => {
    page({ ...base, can_request_return: false })
    expect(screen.getByText(/time to report a problem with this order ended/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Report a problem/ })).not.toBeInTheDocument()
  })
})
