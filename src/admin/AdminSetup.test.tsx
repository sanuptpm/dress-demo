import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import AdminSetup from './AdminSetup'
import { ClearData } from './SettingsData'

const adopt = vi.fn()
const signOut = vi.fn()
vi.mock('../context/AdminAuth', () => ({ useAdmin: () => ({ adopt, signOut }) }))
vi.mock('../context/StoreContext', () => ({ useStore: () => ({ store: { store_name: 'Studio Loom' }, reload: () => {} }) }))
afterEach(() => { vi.restoreAllMocks(); adopt.mockClear() })

function serve(handler: (url: string, opts: RequestInit) => Response) {
  const calls: { url: string; method: string; body: unknown }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts = {}) => {
    calls.push({ url: String(url), method: opts.method || 'GET', body: opts.body && JSON.parse(opts.body as string) })
    return Promise.resolve(handler(String(url), opts))
  })
  return calls
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status })
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('First-time setup', () => {
  it('makes the owner account with the setup code and signs in', async () => {
    const calls = serve((_url, opts) => (opts.method === 'POST' ? json({ token: 'T1', email: 'me@shop.in' }) : json({ needed: true })))
    render(<MemoryRouter initialEntries={['/admin/setup']}><Routes><Route path="/admin/setup" element={<AdminSetup />} /><Route path="/admin/settings" element={<p>Settings page</p>} /></Routes></MemoryRouter>)
    await screen.findByLabelText('Setup code')
    type('Setup code', 'abcd-efgh')
    type('Your email', 'me@shop.in')
    type('Password', 'long-password-1')
    type('Password again', 'long-password-2')
    fireEvent.click(screen.getByRole('button', { name: 'Create the owner account' }))
    expect(await screen.findByText('The two passwords are different')).toBeInTheDocument()
    type('Password again', 'long-password-1')
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Create the owner account' }))
    expect(await screen.findByText('Settings page')).toBeInTheDocument()
    expect(adopt).toHaveBeenCalledWith('T1')
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ code: 'abcd-efgh', store_name: 'Studio Loom', email: 'me@shop.in', password: 'long-password-1', samples: true })
  })
})

describe('Clear data', () => {
  it('deletes only the ticked data, with the password', async () => {
    const calls = serve(() => json({ removed: { orders: 3 }, backup: 'backup-x.zip' }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MemoryRouter><ClearData /></MemoryRouter>)
    const del = screen.getByRole('button', { name: 'Delete the ticked data' })
    expect(del).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Orders and bills/ }))
    type('Your password', 'pw-123456789')
    fireEvent.click(del)
    expect(await screen.findByText(/Deleted: 3 orders\. Backup backup-x\.zip/)).toBeInTheDocument()
    expect(calls[0]).toMatchObject({ url: expect.stringContaining('/api/admin/clear'), body: { password: 'pw-123456789', parts: ['orders'] } })
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeDisabled()
    type('Type START FRESH', 'start fresh')
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeDisabled()     // the password is asked again
    type('Your password', 'pw-123456789')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start fresh' })).toBeEnabled())
  })
})
