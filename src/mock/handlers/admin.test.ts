import { beforeEach, describe, expect, it, vi } from 'vitest'
import '../index'
import { db, resetDemo } from '../db'
import { handle } from '../router'

type Res = { status: number; data: unknown; headers: Record<string, string> }
const call = (method: string, url: string, body?: unknown, token?: string): Promise<Res> =>
  handle(method, url, body ?? null, token ? { authorization: `Bearer ${token}` } : {})
const detail = (r: Res): unknown => (r.data as { detail?: unknown }).detail
const json = <T>(r: Res): T => r.data as T

async function login(email = 'admin@example.com', password = 'admin12345'): Promise<string> {
  const r = await call('POST', '/api/admin/login', { email, password })
  expect(r.status).toBe(200)
  return json<{ token: string }>(r).token
}

beforeEach(() => {
  resetDemo()
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

describe('staff sign-in', () => {
  it('signs in and reads /me; wrong password is a 401', async () => {
    const r = await call('POST', '/api/admin/login', { email: ' Admin@Example.com ', password: 'admin12345' })
    expect(r.status).toBe(200)
    expect(json<{ email: string; role: string }>(r)).toMatchObject({ email: 'admin@example.com', role: 'admin' })
    const me = await call('GET', '/api/admin/me', null, json<{ token: string }>(r).token)
    expect(me.data).toEqual({ email: 'admin@example.com', name: 'Store Owner', role: 'admin' })

    const bad = await call('POST', '/api/admin/login', { email: 'admin@example.com', password: 'nope' })
    expect(bad.status).toBe(401)
    expect(detail(bad)).toBe('Wrong email or password')
    expect((await call('GET', '/api/admin/me')).status).toBe(401)
  })

  it('refreshes from the session, and signing out ends it', async () => {
    await login()
    const r = await call('POST', '/api/admin/session')
    expect(r.status).toBe(200)
    expect(json<{ token: string; email: string }>(r).email).toBe('admin@example.com')
    expect((await call('DELETE', '/api/admin/session')).status).toBe(204)
    const after = await call('POST', '/api/admin/session')
    expect(after.status).toBe(401)
    expect(detail(after)).toBe('Your session has ended. Please sign in again.')
  })

  it('a switched-off account cannot sign in', async () => {
    db().owners.find((o) => o.email === 'cashier@example.com')!.is_active = false
    const r = await call('POST', '/api/admin/login', { email: 'cashier@example.com', password: 'cashier1234' })
    expect(r.status).toBe(403)
    expect(detail(r)).toBe('This account is switched off. Ask the store admin.')
  })

  it('changing your own password ends old tokens and gives a fresh one', async () => {
    const old = await login()
    const bad = await call('PUT', '/api/admin/owner', { current_password: 'wrong', email: 'admin@example.com', new_password: 'a-new-password-1' }, old)
    expect(bad.status).toBe(403)
    const r = await call('PUT', '/api/admin/owner', { current_password: 'admin12345', email: 'admin@example.com', name: '  Asha  Rao ', new_password: 'a-new-password-1' }, old)
    expect(r.status).toBe(200)
    const fresh = json<{ token: string; name: string }>(r)
    expect(fresh.name).toBe('Asha Rao')
    expect((await call('GET', '/api/admin/me', null, old)).status).toBe(401)
    expect((await call('GET', '/api/admin/me', null, fresh.token)).status).toBe(200)
    expect((await call('POST', '/api/admin/login', { email: 'admin@example.com', password: 'a-new-password-1' })).status).toBe(200)
  })

  it('an admin setting a staff password ends their sessions', async () => {
    const admin = await login()
    const cashier = await login('cashier@example.com', 'cashier1234')
    const r = await call('PUT', '/api/admin/staff/1', { name: 'Sample Cashier', role: 'billing', is_active: true, password: 'another-pass-1' }, admin)
    expect(r.status).toBe(200)
    expect((await call('GET', '/api/admin/me', null, cashier)).status).toBe(401)
    expect((await call('POST', '/api/admin/session')).status).toBe(401)   // the cashier's "cookie" was the last one set
  })

  it('forgot and resend answer as the real store does without email', async () => {
    expect((await call('POST', '/api/admin/forgot', { email: 'admin@example.com' })).status).toBe(409)
    expect((await call('POST', '/api/admin/resend-confirmation', { email: 'admin@example.com' })).status).toBe(409)
    expect((await call('POST', '/api/admin/reset', { token: 'x', new_password: 'long-enough-1' })).status).toBe(400)
    expect((await call('POST', '/api/admin/confirm', { token: 'x' })).status).toBe(400)
  })
})

describe('roles', () => {
  it('billing staff get 403 on admin-only routes', async () => {
    const t = await login('cashier@example.com', 'cashier1234')
    expect((await call('GET', '/api/admin/me', null, t)).status).toBe(200)
    for (const [m, u] of [['GET', '/api/admin/staff'], ['GET', '/api/admin/settings'], ['GET', '/api/admin/messages'], ['GET', '/api/admin/backups']]) {
      const r = await call(m, u, null, t)
      expect(r.status, u).toBe(403)
      expect(detail(r)).toBe('Only an admin can do this. Ask the store owner.')
    }
    const own = await call('PUT', '/api/admin/owner', { current_password: 'cashier1234', email: 'cashier@example.com' }, t)
    expect(own.status).toBe(403)
    expect(detail(own)).toBe('Ask the store admin to change your details or password')
  })
})

describe('staff', () => {
  it('adds and edits staff, keeping one active admin', async () => {
    const t = await login()
    const list = json<{ email: string; is_me: boolean }[]>(await call('GET', '/api/admin/staff', null, t))
    expect(list.find((s) => s.is_me)?.email).toBe('admin@example.com')

    const weak = await call('POST', '/api/admin/staff', { name: 'Neha', email: 'neha@example.com', role: 'billing', password: 'short' }, t)
    expect(weak.status).toBe(422)
    const add = await call('POST', '/api/admin/staff', { name: 'Neha  S', email: 'Neha@Example.com', role: 'billing', password: 'neha-password-1' }, t)
    expect(add.status).toBe(201)
    const neha = json<{ id: number; email: string; name: string; email_verified: boolean }>(add)
    expect(neha).toMatchObject({ email: 'neha@example.com', name: 'Neha S', email_verified: true })
    expect((await call('POST', '/api/admin/staff', { name: 'Neha', email: 'neha@example.com', password: 'neha-password-1' }, t)).status).toBe(409)
    expect((await call('POST', '/api/admin/login', { email: 'neha@example.com', password: 'neha-password-1' })).status).toBe(200)

    // can't change your own role, and the only admin can't be demoted
    const self = await call('PUT', '/api/admin/staff/3', { name: 'Store Owner', role: 'billing', is_active: true }, t)
    expect(self.status).toBe(409)
    expect(detail(self)).toBe("You can't change your own role or switch yourself off")
    expect((await call('DELETE', '/api/admin/staff/3', null, t)).status).toBe(409)

    // with a second admin, the first can be switched off by them
    expect((await call('PUT', `/api/admin/staff/${neha.id}`, { name: 'Neha S', role: 'admin', is_active: true }, t)).status).toBe(200)
    const nehaToken = await login('neha@example.com', 'neha-password-1')
    expect((await call('PUT', '/api/admin/staff/3', { name: 'Store Owner', role: 'admin', is_active: false }, nehaToken)).status).toBe(200)
    const last = await call('PUT', `/api/admin/staff/${neha.id}`, { name: 'Neha S', role: 'billing', is_active: true }, nehaToken)
    expect(last.status).toBe(409)   // her own role
    expect((await call('DELETE', '/api/admin/staff/1', null, nehaToken)).status).toBe(204)
    expect((await call('DELETE', '/api/admin/staff/1', null, nehaToken)).status).toBe(404)
  })
})

describe('settings and messages', () => {
  it('updates the settings', async () => {
    const t = await login()
    const s = json<Record<string, unknown>>(await call('GET', '/api/admin/settings', null, t))
    expect(s.store_name).toBe('Studio Loom')
    expect(s.test_mode).toBe(true)
    const r = await call('PUT', '/api/admin/settings', { ...s, store_name: '  New   Name ', shipping_fee: 5000, instagram: '@newshop', upi_id: null }, t)
    expect(r.status).toBe(200)
    expect(json<Record<string, unknown>>(r)).toMatchObject({ store_name: 'New Name', shipping_fee: 5000, instagram: 'newshop' })
    expect(db().store_settings[0].store_name).toBe('New Name')
    const bad = await call('PUT', '/api/admin/settings', { ...s, gstin: 'nope' }, t)
    expect(bad.status).toBe(422)
  })

  it('marks messages read and deletes them', async () => {
    const t = await login()
    const list = json<{ id: number; is_read: boolean }[]>(await call('GET', '/api/admin/messages', null, t))
    expect(list.length).toBeGreaterThan(0)
    expect(list[0].id).toBeGreaterThan(list[list.length - 1].id)
    const id = list[0].id
    expect(json<{ is_read: boolean }>(await call('POST', `/api/admin/messages/${id}/read`, null, t)).is_read).toBe(true)
    expect(json<{ is_read: boolean }>(await call('POST', `/api/admin/messages/${id}/read?read=false`, null, t)).is_read).toBe(false)
    expect((await call('POST', '/api/admin/messages/9999/read', null, t)).status).toBe(404)
    expect((await call('DELETE', `/api/admin/messages/${id}`, null, t)).data).toEqual({ ok: true })
    expect(db().contact_messages.some((m) => m.id === id)).toBe(false)
  })
})

describe('backups, clearing, restore', () => {
  it('backup, clear, then restore brings the data back', async () => {
    const t = await login()
    const orders = db().orders.length
    const made = await call('POST', '/api/admin/backups', null, t)
    expect(made.status).toBe(201)
    const { name } = json<{ name: string; size: number }>(made)

    const dl = await call('GET', `/api/admin/backups/${name}`, null, t)
    expect(dl.status).toBe(200)
    expect(dl.headers['content-disposition']).toContain(name)
    const blob = dl.data as Blob

    expect((await call('POST', '/api/admin/clear', { password: 'wrong', parts: ['orders'] }, t)).status).toBe(403)
    const cleared = await call('POST', '/api/admin/clear', { password: 'admin12345', parts: ['orders', 'messages'] }, t)
    expect(cleared.status).toBe(200)
    expect(json<{ removed: Record<string, number>; backup: string }>(cleared).removed.orders).toBe(orders)
    expect(db().orders).toHaveLength(0)
    expect(db().contact_messages).toHaveLength(0)
    const list = json<{ name: string }[]>(await call('GET', '/api/admin/backups', null, t))
    expect(list.map((b) => b.name)).toContain(json<{ backup: string }>(cleared).backup)

    const bad = new FormData()
    bad.append('file', new File(['not json'], 'x.json'))
    bad.append('password', 'admin12345')
    expect((await call('POST', '/api/admin/restore', bad, t)).status).toBe(422)

    const form = new FormData()
    form.append('file', new File([blob], name, { type: 'application/json' }))
    form.append('password', 'admin12345')
    const r = await call('POST', '/api/admin/restore', form, t)
    expect(r.status).toBe(200)
    expect(r.data).toEqual({ restored: true, setup: false })
    expect(db().orders).toHaveLength(orders)
    expect(db().contact_messages.length).toBeGreaterThan(0)
    expect(db().backups.length).toBeLessThanOrEqual(5)

    expect((await call('DELETE', `/api/admin/backups/${name}`, null, t)).status).toBe(204)
    expect((await call('GET', `/api/admin/backups/${name}`, null, t)).status).toBe(404)
  })

  it('start fresh empties the store and setup works with the code', async () => {
    const t = await login()
    expect((await call('POST', '/api/admin/start-fresh', { password: 'admin12345', confirm: 'nope' }, t)).status).toBe(422)
    expect((await call('POST', '/api/admin/start-fresh', { password: 'admin12345', confirm: 'start fresh' }, t)).status).toBe(200)
    expect(db().owners).toHaveLength(0)
    expect(db().products).toHaveLength(0)
    expect(db().store_settings).toHaveLength(1)
    expect(db().backups.length).toBeGreaterThan(0)
    expect((await call('GET', '/api/setup')).data).toEqual({ needed: true })
    const body = { code: 'WRONG', store_name: 'Mine', email: 'me@example.com', password: 'my-password-1' }
    expect((await call('POST', '/api/setup', body)).status).toBe(403)
    const ok = await call('POST', '/api/setup', { ...body, code: db().setup_code })
    expect(ok.status).toBe(200)
    expect((await call('GET', '/api/setup')).data).toEqual({ needed: false })
    expect((await call('POST', '/api/setup', { ...body, code: db().setup_code })).status).toBe(409)
  })
})

describe('demo reset', () => {
  it('brings back the original data', async () => {
    const t = await login()
    await call('POST', '/api/admin/clear', { password: 'admin12345', parts: ['orders'] }, t)
    expect(db().orders).toHaveLength(0)
    const r = await call('POST', '/api/demo/reset')
    expect(r.status).toBe(200)
    expect(db().orders.length).toBeGreaterThan(0)
    expect(db().backups).toHaveLength(0)
    expect((await call('POST', '/api/admin/session')).status).toBe(401)
  })
})
