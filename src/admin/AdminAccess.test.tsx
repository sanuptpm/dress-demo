import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AdminAuthProvider } from '../context/AdminAuth'
import { StoreProvider } from '../context/StoreContext'
import { getToken } from '../lib/api'
import { AdminConfirm, AdminForgot, AdminReset } from './AdminAccess'
import { AdminLogin } from './AdminLayout'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

type Call = [string, string, unknown]

function serve(calls: Call[], routes: Record<string, [number, unknown]>, store: object = { store_name: 'Loom', email_enabled: true }) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
    const u = String(url)
    calls.push([opts?.method || 'GET', u, opts?.body && JSON.parse(opts.body as string)])
    for (const [end, [status, body]] of Object.entries(routes)) if (u.endsWith(end)) return Promise.resolve(new Response(JSON.stringify(body), { status }))
    if (u.endsWith('/api/setup')) return Promise.resolve(new Response(JSON.stringify({ needed: false })))
    return Promise.resolve(new Response(JSON.stringify(store)))
  })
}
const page = (path: string, el: ReactElement) => render(<StoreProvider><AdminAuthProvider><MemoryRouter initialEntries={[path]}>
  <Routes><Route path={path.split('?')[0]} element={el} /><Route path="/admin/counter" element={<p>Counter page</p>} /><Route path="/admin/forgot" element={<p>Forgot page</p>} /></Routes>
</MemoryRouter></AdminAuthProvider></StoreProvider>)

describe('Admin sign-in by email', () => {
  it('offers "Forgot your password?" when the store sends email, and resending the confirmation', async () => {
    serve([], { '/api/admin/login': [403, { detail: { message: 'Confirm your email first: open the link in the email we sent you.', unconfirmed: true } }] })
    page('/admin/login', <AdminLogin />)
    expect(await screen.findByRole('link', { name: 'Forgot your password?' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ravi@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'cashier-pass-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/Confirm your email first/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send the confirmation email again' })).toBeInTheDocument()
  })

  it('sends a reset link', async () => {
    const calls: Call[] = []
    serve(calls, { '/api/admin/forgot': [200, { sent: true }] })
    page('/admin/forgot', <AdminForgot />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ravi@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send the link' }))
    expect(await screen.findByText(/a link to choose a new password is on its way/)).toBeInTheDocument()
    expect(calls.find(([, u]) => u.endsWith('/forgot'))?.[2]).toEqual({ email: 'ravi@example.com' })
  })

  it('chooses a new password from the link and signs in where the role starts', async () => {
    const calls: Call[] = []
    serve(calls, { '/api/admin/reset': [200, { token: 'tok', email: 'ravi@example.com', name: 'Ravi', role: 'billing' }] })
    page('/admin/reset?token=abc', <AdminReset />)
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'brand-new-pass' } })
    fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'brand-new-pass' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and sign in' }))
    expect(await screen.findByText('Counter page')).toBeInTheDocument()
    expect(getToken('admin')).toBe('tok')
    expect(localStorage.getItem('store.admin.token')).toBeNull()   // the token itself is never stored
    expect(calls.find(([, u]) => u.endsWith('/reset'))?.[2]).toEqual({ token: 'abc', new_password: 'brand-new-pass' })
  })

  it('confirms the email from the invitation and signs in', async () => {
    serve([], { '/api/admin/confirm': [200, { token: 'tok2', email: 'ravi@example.com', name: 'Ravi', role: 'billing' }] })
    page('/admin/confirm?token=xyz', <AdminConfirm />)
    expect(await screen.findByText('Counter page')).toBeInTheDocument()
    expect(getToken('admin')).toBe('tok2')
  })
})
