import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LatestOrder from '../components/LatestOrder'
import type { MyOrder, OrderStatus } from '../types'
import AccountTrack from './account/AccountTrack'
import Track from './Track'

const auth: { signedIn: boolean; customer: { id: number } | null } = { signedIn: false, customer: null }
vi.mock('../context/CustomerAuth', () => ({ useCustomer: () => auth }))
afterEach(() => { vi.restoreAllMocks(); auth.signedIn = false; auth.customer = null })

const order = (number: string, status: OrderStatus, extra: Partial<MyOrder> = {}): MyOrder => ({ token: `t${number}`, number, status, total: 157900, created_at: '2026-12-01T10:00:00Z', item_count: 1, image: '', courier: '', tracking_number: '', shipped_at: null, delivered_at: null, can_request_return: false, return_status: '', ...extra })
const replyWith = (orders: MyOrder[]) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(orders), { status: 200 }))

describe('Track', () => {
  it('asks a guest for the order number and offers sign-in', () => {
    render(<MemoryRouter><Track /></MemoryRouter>)
    expect(screen.getByLabelText('Order number')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
  })
  it('sends a signed-in customer to Track order in their account', () => {
    auth.signedIn = true
    render(<MemoryRouter initialEntries={['/track']}><Routes><Route path="/track" element={<Track />} /><Route path="/account/track" element={<p>account track</p>} /></Routes></MemoryRouter>)
    expect(screen.getByText('account track')).toBeInTheDocument()
  })
})

describe('AccountTrack', () => {
  it('lists only orders on their way, with tracking', async () => {
    replyWith([order('1003', 'delivered'), order('1002', 'shipped', { courier: 'Delhivery', tracking_number: 'AWB123' }), order('1001', 'paid')])
    render(<MemoryRouter><AccountTrack /></MemoryRouter>)
    expect(await screen.findByText('Order #1002')).toBeInTheDocument()
    expect(screen.getByText(/Shipped with Delhivery · tracking no\. AWB123/)).toBeInTheDocument()
    expect(screen.getByText('Order #1001')).toBeInTheDocument()
    expect(screen.queryByText('Order #1003')).not.toBeInTheDocument()
    expect(screen.getByText('Ordered as a guest?')).toBeInTheDocument()
  })
})

describe('LatestOrder', () => {
  it('shows nothing to a guest', () => {
    const { container } = render(<MemoryRouter><LatestOrder /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
  it('shows only an order that needs attention, and stays closed once closed', async () => {
    const { needsAttention } = await import('../components/LatestOrder')
    expect(needsAttention(order('1', 'shipped'))).toBe(true)
    expect(needsAttention(order('1', 'delivered', { can_request_return: true }))).toBe(true)
    expect(needsAttention(order('1', 'delivered', { return_status: 'open' }))).toBe(true)
    expect(needsAttention(order('1', 'delivered'))).toBe(false)          // the 24 hours are over
    expect(needsAttention(order('1', 'cancelled'))).toBe(false)
    expect(needsAttention(order('1', 'expired'))).toBe(false)

    auth.signedIn = true; auth.customer = { id: 1 }
    replyWith([order('1005', 'paid')])
    const { container } = render(<MemoryRouter><LatestOrder /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Hide this order from the home page' }))
    expect(container).toBeEmptyDOMElement()
    expect(localStorage.getItem('store.latestOrder.dismissed')).toBe('t1005')
    localStorage.clear()
  })
  it("shows a signed-in customer's newest order and where it is", async () => {
    auth.signedIn = true; auth.customer = { id: 1 }
    replyWith([order('1002', 'shipped', { courier: 'Blue Dart', tracking_number: 'BD9' }), order('1001', 'delivered')])
    render(<MemoryRouter><LatestOrder /></MemoryRouter>)
    expect(await screen.findByText('Your latest order')).toBeInTheDocument()
    expect(screen.getByText(/Order #1002/)).toBeInTheDocument()
    expect(screen.getByText(/Shipped with Blue Dart/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View order' })).toHaveAttribute('href', '/order/t1002')
  })
})
