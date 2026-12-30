import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, download, endSession, errorMessage, expiresAt, getToken, kindFor, refreshSession, setToken } from './api'

afterEach(() => { vi.restoreAllMocks(); localStorage.clear() })

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })
const reply = (status: number, data: unknown) => vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json(data, status)))
/** A JWT-shaped token whose payload runs out `inSeconds` from now (only the payload matters to the site) */
/** The Authorization header a mocked fetch call was sent with */
const auth = (opts?: RequestInit) => (opts?.headers as Record<string, string> | undefined)?.Authorization
const jwtLike = (inSeconds: number) => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + inSeconds }))}.s`

describe('errorMessage', () => {
  it('reads the API shapes', () => {
    expect(errorMessage({ detail: 'Nope' }, 400)).toBe('Nope')
    expect(errorMessage({ detail: { message: 'Bag changed', problems: [] } }, 409)).toBe('Bag changed')
    expect(errorMessage(null, 500)).toMatch(/our side/)
  })
})

describe('api', () => {
  it('sends JSON and drops empty params', async () => {
    const f = reply(200, { ok: true })
    await api('/api/products', { params: { q: 'tee', category: '' } })
    expect(String(f.mock.calls[0][0])).toMatch(/\/api\/products\?q=tee$/)
  })
  it('adds the admin token only to admin calls', async () => {
    setToken('admin', 't0k')
    const f = reply(200, {})
    await api('/api/admin/me')
    await api('/api/store')
    expect(auth(f.mock.calls[0][1])).toBe('Bearer t0k')
    expect(auth(f.mock.calls[1][1])).toBeUndefined()
  })
  it('keeps the token in memory, never in storage', () => {
    setToken('customer', 'secret-token')
    expect(getToken('customer')).toBe('secret-token')
    expect(JSON.stringify({ ...localStorage })).not.toContain('secret-token')
  })
  it('throws with the message, status and data', async () => {
    reply(409, { detail: { message: 'Some items in your bag changed', problems: ['Tee (M): sold out'] } })
    await expect(api('/api/orders', { method: 'POST', body: {} })).rejects.toMatchObject({
      message: 'Some items in your bag changed', status: 409, data: { detail: { problems: ['Tee (M): sold out'] } },
    })
  })
  it('throws a plain message when the store is out of reach', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(api('/api/store')).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/Can't reach/) })
  })
})

describe('refreshing the access token', () => {
  it('on a 401, gets a new token from the session cookie once and repeats the call', async () => {
    setToken('admin', 'old')
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
      const u = String(url)
      if (u.endsWith('/api/admin/session')) return Promise.resolve(json({ token: 'new', email: 'o@example.com', role: 'admin' }))
      return Promise.resolve(auth(opts) === 'Bearer new' ? json({ rows: 1 }) : json({ detail: 'Your session has ended' }, 401))
    })
    await expect(api('/api/admin/orders')).resolves.toEqual({ rows: 1 })
    expect(f.mock.calls.map(([u, o]) => `${o?.method} ${new URL(String(u)).pathname}`)).toEqual(['GET /api/admin/orders', 'POST /api/admin/session', 'GET /api/admin/orders'])
    expect(getToken('admin')).toBe('new')
  })
  it('calls made together share one refresh', async () => {
    setToken('customer', 'old')
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((url, opts) => {
      if (String(url).endsWith('/api/account/session')) return Promise.resolve(json({ token: 'new', customer: {} }))
      return Promise.resolve(auth(opts) === 'Bearer new' ? json({ ok: 1 }) : json({}, 401))
    })
    await Promise.all([api('/api/account/me'), api('/api/account/orders'), api('/api/account/wishlist')])
    expect(f.mock.calls.filter(([u]) => String(u).endsWith('/session'))).toHaveLength(1)
  })
  it('signs out when the session has ended too', async () => {
    setToken('admin', 'old')
    reply(401, { detail: 'Your session has ended' })
    const seen = vi.fn()
    window.addEventListener('admin:signed-out', seen)
    await expect(api('/api/admin/me')).rejects.toThrow('Your session has ended')
    expect(seen).toHaveBeenCalled()
    expect(getToken('admin')).toBeNull()
    window.removeEventListener('admin:signed-out', seen)
  })
  it('never refreshes for a call made without a token (a wrong password stays a wrong password)', async () => {
    const f = reply(401, { detail: 'Wrong email or password' })
    await expect(api('/api/admin/login', { method: 'POST', body: {} })).rejects.toThrow('Wrong email or password')
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('renews a token about to run out before sending, so checkout stays signed in', async () => {
    setToken('customer', jwtLike(10))
    const fresh = jwtLike(900)
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      Promise.resolve(String(url).endsWith('/api/account/session') ? json({ token: fresh, customer: {} }) : json({ token: 't1001' }, 201)))
    await api('/api/orders', { method: 'POST', body: {} })
    expect(new URL(String(f.mock.calls[0][0])).pathname).toBe('/api/account/session')
    expect(auth(f.mock.calls[1][1])).toBe(`Bearer ${fresh}`)
  })
  it('refreshSession fails and forgets the token when there is no session', async () => {
    setToken('customer', 'old')
    reply(401, { detail: 'Your session has ended' })
    await expect(refreshSession('customer')).rejects.toMatchObject({ status: 401 })
    expect(getToken('customer')).toBeNull()
    expect(localStorage.getItem('store.customer.session')).toBeNull()
  })
})

describe('download and endSession', () => {
  it('saves the file under the server\'s name, with the sign-in', async () => {
    setToken('admin', 'tok')
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response('a,b\n1,2', {
      status: 200, headers: { 'Content-Disposition': 'attachment; filename="sales-2026-12.xlsx"' },
    })))
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    let saved = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved = this.download })
    await download('/api/admin/reports/sales.xlsx', { from: '2026-12-01', to: '' })
    expect(saved).toBe('sales-2026-12.xlsx')
    expect(String(f.mock.calls[0][0])).toMatch(/sales\.xlsx\?from=2026-12-01$/)
    expect((f.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('a failed download throws the server\'s message', async () => {
    reply(403, { detail: 'Only an admin can do this. Ask the store owner.' })
    await expect(download('/api/admin/backups/x.db')).rejects.toMatchObject({ status: 403, message: 'Only an admin can do this. Ask the store owner.' })
  })
  it('signing out forgets the token and ends the session cookie on the server', async () => {
    setToken('customer', 'tok')
    const f = reply(204, null)
    await endSession('customer')
    expect(getToken('customer')).toBeNull()
    expect(f.mock.calls[0][1]?.method).toBe('DELETE')
    expect(new URL(String(f.mock.calls[0][0])).pathname).toBe('/api/account/session')
  })
})

describe('kindFor and expiresAt', () => {
  it('sends the staff sign-in only to admin calls and the customer one to account and orders', () => {
    expect(kindFor('/api/admin/orders')).toBe('admin')
    expect(kindFor('/api/account/me')).toBe('customer')
    expect(kindFor('/api/orders')).toBe('customer')
    expect(kindFor('/api/products')).toBe(null)
  })
  it('reads when a token runs out', () => {
    expect(expiresAt(jwtLike(60))).toBeGreaterThan(Date.now())
    expect(expiresAt('not-a-jwt')).toBe(0)
  })
})
