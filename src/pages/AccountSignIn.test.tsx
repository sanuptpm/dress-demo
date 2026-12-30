import type { ReactElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CustomerAuthProvider } from '../context/CustomerAuth'
import { StoreProvider } from '../context/StoreContext'
import AccountSignIn, { ConfirmEmail } from './AccountSignIn'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })
const ACCOUNT = { id: 1, name: 'Asha Nair', email: 'asha@example.com', phone: '', address1: '', address2: '', city: '', state: '', pincode: '', created_at: '2026-12-11T05:00:00Z' }

type Call = [method: string, url: string, body: unknown]

function serve(calls: Call[], routes: Record<string, [status: number, body: unknown]>) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
    const u = String(url)
    calls.push([opts?.method || 'GET', u, opts?.body && JSON.parse(opts.body as string)])
    for (const [end, [status, body]] of Object.entries(routes)) if (u.endsWith(end)) return Promise.resolve(new Response(JSON.stringify(body), { status }))
    return Promise.resolve(new Response(JSON.stringify({ store_name: 'Loom', email_enabled: true })))
  })
}
const page = (path: string, el: ReactElement) => render(<StoreProvider><CustomerAuthProvider><MemoryRouter initialEntries={[path]}>
  <Routes><Route path="/account/register" element={el} /><Route path="/account/login" element={el} /><Route path="/account/confirm" element={el} /><Route path="/account" element={<p>My account page</p>} /></Routes>
</MemoryRouter></CustomerAuthProvider></StoreProvider>)

describe('Email confirmation', () => {
  it('asks a new account to check its email, and can send the link again', async () => {
    const calls: Call[] = []
    serve(calls, { '/api/account/register': [201, { confirm_sent: true, email: 'asha@example.com', token: null }], '/resend-confirmation': [200, { sent: true }] })
    page('/account/register', <AccountSignIn mode="register" />)
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Asha Nair' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'asha@example.com' } })
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'secret-pass-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Check your email')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send the confirmation email again' }))
    expect(await screen.findByText(/A new link is on its way/)).toBeInTheDocument()
    expect(calls.find(([, u]) => u.endsWith('/resend-confirmation'))?.[2]).toEqual({ email: 'asha@example.com' })
  })

  it('tells an unconfirmed account to confirm when signing in', async () => {
    serve([], { '/api/account/login': [403, { detail: { message: 'Please confirm your email first: open the link we sent you.', unconfirmed: true } }] })
    page('/account/login', <AccountSignIn mode="login" />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'asha@example.com' } })
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'secret-pass-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/Please confirm your email first/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send the confirmation email again' })).toBeInTheDocument()
  })

  it('confirms from the emailed link and signs in', async () => {
    const calls: Call[] = []
    serve(calls, { '/api/account/confirm': [200, { token: 'customer-token', customer: ACCOUNT }] })
    page('/account/confirm?token=abc', <ConfirmEmail />)
    expect(await screen.findByText('My account page')).toBeInTheDocument()
    expect(calls.filter(([m, u]) => m === 'POST' && u.endsWith('/confirm'))).toHaveLength(1)
    expect(calls.find(([, u]) => u.endsWith('/confirm'))?.[2]).toEqual({ token: 'abc' })
  })

  it('explains a link that no longer works', async () => {
    serve([], { '/api/account/confirm': [400, { detail: "This link has expired or isn't right. Sign in to get a new one." }] })
    page('/account/confirm?token=old', <ConfirmEmail />)
    expect(await screen.findByText("This link didn't work")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument())
  })
})

describe('Forgot your password?', () => {
  it('sits right under the password on the sign-in page and opens the reset page when the store sends email', async () => {
    serve([], {})
    page('/account/login', <AccountSignIn mode="login" />)
    const link = await screen.findByRole('link', { name: 'Forgot your password?' })
    await waitFor(() => expect(link).toHaveAttribute('href', '/account/forgot'))
    expect(screen.getByLabelText(/Password/).compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(link.compareDocumentPosition(screen.getByRole('button', { name: 'Sign in' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('without email it points to the contact page', async () => {
    serve([], { '/api/store': [200, { store_name: 'Loom', email_enabled: false }] })
    page('/account/login', <AccountSignIn mode="login" />)
    await screen.findByText('Sign in', { selector: 'h1' })
    await waitFor(() => expect(screen.getByRole('link', { name: 'Forgot your password?' })).toHaveAttribute('href', '/contact'))
  })

  it('is not on the create-account page', async () => {
    serve([], {})
    page('/account/register', <AccountSignIn mode="register" />)
    await screen.findByRole('button', { name: 'Create account' })
    expect(screen.queryByRole('link', { name: 'Forgot your password?' })).not.toBeInTheDocument()
  })
})
