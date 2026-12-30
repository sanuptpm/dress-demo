import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminAuthProvider } from '../context/AdminAuth'
import { StoreProvider } from '../context/StoreContext'
import { setToken } from '../lib/api'
import AdminLayout from './AdminLayout'
import Users from './Users'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })
const ME = { id: 1, name: 'Owner', email: 'owner@example.com', role: 'admin', is_active: true, created_at: '2026-12-01T05:00:00Z', is_me: true }

type Call = [string, string, Record<string, string> | undefined]

function serve(calls: Call[], { role = 'admin' } = {}) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
    const u = String(url), method = opts?.method || 'GET'
    const body = opts?.body ? JSON.parse(opts.body as string) : undefined
    calls.push([method, u, body])
    const json = (d: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(d), { status }))
    if (u.endsWith('/api/admin/me')) return json({ email: 'x@example.com', name: 'Ravi', role })
    if (u.endsWith('/api/store')) return json({ store_name: 'Loom' })
    if (u.endsWith('/api/admin/staff') && method === 'POST') return json({ ...body, id: 2, email: body?.email.toLowerCase(), is_active: true, created_at: '2026-12-11T05:00:00Z', is_me: false }, 201)
    if (u.endsWith('/api/admin/staff')) return json([ME])
    if (u.includes('/api/admin/customers')) return json({ items: [{ id: 9, name: 'Asha Nair', email: 'asha@example.com', phone: '9876543210', city: 'Kochi', state: 'Kerala', email_verified: false, created_at: '2026-12-02T05:00:00Z', orders: 3 }], total: 1, page: 1, page_size: 50 })
    return json({})
  })
}

function renderAdmin(path: string, calls: Call[], opts?: { role?: string }) {
  serve(calls, opts)
  setToken('admin', 'tok')
  render(<StoreProvider><AdminAuthProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/admin" element={<AdminLayout />}>
      <Route index element={<p>Dashboard page</p>} />
      <Route path="counter" element={<p>Counter page</p>} />
      <Route path="users" element={<Users />} />
    </Route></Routes>
  </MemoryRouter></AdminAuthProvider></StoreProvider>)
}

describe('Staff', () => {
  it('lets an admin add billing staff with a first password', async () => {
    const calls: Call[] = []
    renderAdmin('/admin/users', calls)
    expect(await screen.findByText('owner@example.com · added 1 Dec 2026')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add staff' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ravi' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'Ravi@Example.com' } })
    fireEvent.change(screen.getByLabelText('First password'), { target: { value: 'cashier-pass-1' } })
    expect(screen.getByLabelText(/Billing staff/)).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Add billing staff' }))
    expect(await screen.findByText('ravi@example.com · added 11 Dec 2026')).toBeInTheDocument()
    expect(calls.find(([m, u]) => m === 'POST' && u.endsWith('/staff'))?.[2]).toEqual({ name: 'Ravi', email: 'Ravi@Example.com', role: 'billing', password: 'cashier-pass-1' })
  })

  it('shows billing staff only the counter and today\'s bills (no account page: the admin sets their password)', async () => {
    renderAdmin('/admin/users', [], { role: 'billing' })
    expect(await screen.findByText('Counter page')).toBeInTheDocument()     // sent to the counter
    const nav = within(screen.getByRole('navigation'))
    expect(nav.getAllByRole('link').map((a) => a.textContent)).toEqual(['Counter sale', "Today's bills"])
    expect(screen.getByText('Billing staff · Ravi')).toBeInTheDocument()
  })

  it('shows admins every page, including Users', async () => {
    renderAdmin('/admin', [])
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation')).getAllByRole('link').map((a) => a.textContent)).toContain('Users')
  })

  it('lists customers on their own tab, apart from staff', async () => {
    renderAdmin('/admin/users', [])
    expect(await screen.findByText('owner@example.com · added 1 Dec 2026')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Staff' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByRole('tab', { name: 'Customers' }))
    expect(await screen.findByText('Asha Nair')).toBeInTheDocument()
    expect(screen.getByText('Not confirmed')).toBeInTheDocument()
    expect(screen.getByText('Kochi, Kerala')).toBeInTheDocument()
    expect(screen.queryByText('owner@example.com · added 1 Dec 2026')).toBeNull()
  })
})
