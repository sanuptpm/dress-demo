import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AdminLayout from '../admin/AdminLayout'
import AccountLayout from '../pages/account/AccountLayout'
import { getToken } from '../lib/api'
import { AdminAuthProvider } from './AdminAuth'
import { CustomerAuthProvider } from './CustomerAuth'
import { StoreProvider } from './StoreContext'
import { WishlistProvider } from './Wishlist'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

function serve(calls: string[], routes: Record<string, [number, unknown]>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url: RequestInfo | URL, opts?: RequestInit) => {
    const u = String(url)
    calls.push(`${opts?.method || 'GET'} ${new URL(u).pathname}`)
    for (const [end, [status, body]] of Object.entries(routes)) if (u.endsWith(end)) return Promise.resolve(new Response(JSON.stringify(body), { status }))
    return Promise.resolve(new Response(JSON.stringify(u.endsWith('/api/store') ? { store_name: 'Loom' } : [])))
  })
}

describe('Picking up a sign-in when the page opens', () => {
  it('admin: trades the session cookie for an access token instead of asking to sign in', async () => {
    const calls: string[] = []
    localStorage.setItem('store.admin.session', '1')
    serve(calls, { '/api/admin/session': [200, { token: 'fresh', email: 'o@example.com', name: 'Owner', role: 'admin' }] })
    render(<StoreProvider><AdminAuthProvider><MemoryRouter initialEntries={['/admin']}>
      <Routes><Route path="/admin" element={<AdminLayout />}><Route index element={<p>Dashboard page</p>} /></Route>
        <Route path="/admin/login" element={<p>Sign-in page</p>} /></Routes>
    </MemoryRouter></AdminAuthProvider></StoreProvider>)
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument()
    expect(calls).toContain('POST /api/admin/session')
    expect(getToken('admin')).toBe('fresh')
  })

  it('customer: an ended session goes to sign in, and a page with no session never asks the server', async () => {
    const calls: string[] = []
    localStorage.setItem('store.customer.session', '1')
    serve(calls, { '/api/account/session': [401, { detail: 'Your session has ended. Please sign in again.' }] })
    const page = () => render(<StoreProvider><CustomerAuthProvider><MemoryRouter initialEntries={['/account']}><WishlistProvider>
      <Routes><Route path="/account" element={<AccountLayout />}><Route index element={<p>Orders page</p>} /></Route>
        <Route path="/account/login" element={<p>Sign-in page</p>} /></Routes>
    </WishlistProvider></MemoryRouter></CustomerAuthProvider></StoreProvider>)
    const first = page()
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument()
    expect(localStorage.getItem('store.customer.session')).toBeNull()
    first.unmount()
    calls.length = 0
    page()
    expect(await screen.findByText('Sign-in page')).toBeInTheDocument()
    expect(calls).not.toContain('POST /api/account/session')
  })
})
