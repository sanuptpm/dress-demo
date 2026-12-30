// Who sees what in /admin. The server checks every request too; this only keeps billing staff
// on the pages they can use, instead of showing pages that would answer "Only an admin can do this".
// Billing staff have no account page: the admin sets their name and password (Users > Staff).

import type { StaffRole } from '../types'

export const ROLES: Record<StaffRole, { label: string; note: string }> = {
  admin: { label: 'Admin', note: 'Everything: products, stock, orders, reports, settings and staff' },
  billing: { label: 'Billing staff', note: 'Counter sale, today\'s bills and reprints only' },
}

/** Pages billing staff may open (and their sub-pages) */
const BILLING_PAGES = ['/admin/counter', '/admin/today']
const BILLING_EXACT = [/^\/admin\/orders\/\d+\/bill$/]

export function canOpen(role: StaffRole | string | null | undefined, path: string): boolean {
  if (role === 'admin') return true
  const p = path.replace(/\/+$/, '') || '/'
  return BILLING_PAGES.some((x) => p === x || p.startsWith(`${x}/`)) || BILLING_EXACT.some((re) => re.test(p))
}

/** Where someone lands after signing in */
export const homeFor = (role: StaffRole | string | null | undefined): string => (role === 'billing' ? '/admin/counter' : '/admin')
