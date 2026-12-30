/**
 * Sign-ins, as the real API does them: a 15-minute access token (JWT-shaped, so the site can read its expiry) and
 * a "session cookie" (kept in the demo database, standing in for the HttpOnly cookie). Both carry a stamp of the
 * password, so a new password ends other sessions. Demo passwords are kept as plain text: this is sample data only.
 */
import { db } from './db'
import { fail } from './http'
import type { Ctx } from './router'
import type { Customer, Owner } from './tables'

const ACCESS_MINUTES = 15
export const SESSION_ENDED = 'Your session has ended. Please sign in again.'

export function stamp(password: string): string {
  let h = 5381
  for (const c of password) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0
  return h.toString(36)
}

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

type Kind = 'staff' | 'customer'
interface Claims { sub: number; role: string; pw: string; exp: number; [k: string]: unknown }

/** A signed-looking token: header.payload.signature (the signature is a fixed marker in the demo) */
export function encode(claims: Record<string, unknown>, seconds: number): string {
  return `demo.${b64url(JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) + seconds }))}.sig`
}

export function decode(token: string | null | undefined, role: string): Claims | null {
  try {
    const [, payload, sig] = String(token).split('.')
    if (sig !== 'sig') return null
    const c = JSON.parse(unb64url(payload)) as Claims
    if (c.role !== role || c.exp * 1000 < Date.now()) return null
    return c
  } catch { return null }
}

const bearer = (ctx: Ctx): string | null => /^Bearer (.+)$/.exec(ctx.headers.authorization || '')?.[1] ?? null

// ------------------------------------------------------------------ staff
export const staffToken = (o: Owner): string => encode({ sub: o.id, role: 'staff', pw: stamp(o.password) }, ACCESS_MINUTES * 60)

export function startStaffSession(o: Owner): string {
  db().sessions.staff = { id: o.id, pw: stamp(o.password) }
  return staffToken(o)
}

export function staffFromSession(): Owner {
  const s = db().sessions.staff
  const o = s && db().owners.find((x) => x.id === s.id)
  if (!s || !o || !o.is_active || stamp(o.password) !== s.pw) { db().sessions.staff = null; return fail(401, SESSION_ENDED) }
  return o
}

/** Anyone signed in to /admin (admin or billing staff) */
export function requireStaff(ctx: Ctx): Owner {
  const t = bearer(ctx)
  if (!t) return fail(401, 'Please sign in')
  const c = decode(t, 'staff')
  const o = c && db().owners.find((x) => x.id === c.sub)
  if (!c || !o || !o.is_active || stamp(o.password) !== c.pw) return fail(401, SESSION_ENDED)
  return o
}

/** Admins only */
export function requireAdmin(ctx: Ctx): Owner {
  const o = requireStaff(ctx)
  if (o.role !== 'admin') fail(403, 'Only an admin can do this. Ask the store owner.')
  return o
}

// ------------------------------------------------------------------ customers
export const customerToken = (c: Customer): string => encode({ sub: c.id, role: 'customer', pw: stamp(c.password) }, ACCESS_MINUTES * 60)

export function startCustomerSession(c: Customer): string {
  db().sessions.customer = { id: c.id, pw: stamp(c.password) }
  return customerToken(c)
}

export function customerFromSession(): Customer {
  const s = db().sessions.customer
  const c = s && db().customers.find((x) => x.id === s.id)
  if (!s || !c || stamp(c.password) !== s.pw) { db().sessions.customer = null; return fail(401, SESSION_ENDED) }
  return c
}

function customerFrom(ctx: Ctx): Customer | null {
  const c = decode(bearer(ctx), 'customer')
  const cust = c && db().customers.find((x) => x.id === c.sub)
  return cust && stamp(cust.password) === c.pw ? cust : null
}

export function requireCustomer(ctx: Ctx): Customer {
  const c = customerFrom(ctx)
  if (!c) return fail(401, bearer(ctx) ? SESSION_ENDED : 'Please sign in')
  return c
}

/** Checkout: a bad or stale token counts as a guest */
export const optionalCustomer = (ctx: Ctx): Customer | null => customerFrom(ctx)

export function endSession(kind: Kind): void { db().sessions[kind] = null }
