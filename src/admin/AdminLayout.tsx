import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import Icon, { type IconName } from '../components/Icon'
import { Alert, Button, Field, Loading } from '../components/ui'
import { useAdmin } from '../context/AdminAuth'
import { useStore } from '../context/StoreContext'
import type { ApiError } from '../lib/api'
import { useApi } from '../lib/hooks'
import { ResendStaffConfirmation } from './AdminAccess'
import { canOpen, homeFor, ROLES } from '../lib/staff'
import type { OrderStatus } from '../types'
import { appUrl } from '../lib/appUrl'

const NAV: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/admin', label: 'Dashboard', icon: 'home', end: true },
  { to: '/admin/counter', label: 'Counter sale', icon: 'receipt' },
  { to: '/admin/today', label: "Today's bills", icon: 'clock' },
  { to: '/admin/orders', label: 'Orders', icon: 'bag' },
  { to: '/admin/products', label: 'Products', icon: 'layers' },
  { to: '/admin/stock', label: 'Stock', icon: 'list' },
  { to: '/admin/labels', label: 'Barcode labels', icon: 'barcode' },
  { to: '/admin/reports', label: 'Sales report', icon: 'chart' },
  { to: '/admin/banners', label: 'Banners', icon: 'image' },
  { to: '/admin/messages', label: 'Messages', icon: 'inbox' },
  { to: '/admin/users', label: 'Users', icon: 'user' },
  { to: '/admin/settings', label: 'Settings', icon: 'settings' },
]

export function AdminLogin() {
  const { token, me, checking, signIn } = useAdmin()
  const { store } = useStore()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const setup = useApi<{ needed: boolean }>('/api/setup')
  if (checking || (token && !me)) return <Loading />
  const from = (location.state as { from?: string } | null)?.from
  if (token && me) return <Navigate to={from && canOpen(me.role, from) ? from : homeFor(me.role)} replace />
  if (setup.data?.needed) return <Navigate to="/admin/setup" replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await signIn(email, password) } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-7">
        <div>
          <p className="font-display text-2xl font-semibold">{store?.store_name}</p>
          <p className="text-sm text-stone-500">Store admin</p>
        </div>
        <Field label="Email" htmlFor="a-email"><input id="a-email" type="email" className="input" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password" htmlFor="a-pass"><input id="a-pass" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
        {error && <Alert>{error.message}{error.data?.detail?.unconfirmed && <ResendStaffConfirmation email={email} />}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>Sign in</Button>
        {store?.email_enabled
          ? <Link to="/admin/forgot" className="block text-center text-sm text-stone-600 underline hover:text-ink">Forgot your password?</Link>
          : <p className="text-center text-xs text-stone-500">Forgot the password? Staff: ask the store admin. Admin: on the server run <code className="rounded bg-stone-100 px-1">./start.sh password</code></p>}
        <Link to="/" className="block text-center text-sm text-stone-500 hover:text-ink">Back to the store</Link>
      </form>
    </div>
  )
}

export default function AdminLayout() {
  const { token, me, checking, signOut } = useAdmin()
  const { store } = useStore()
  const location = useLocation()
  if (checking) return <Loading />
  if (!token) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  if (!me) return <Loading />
  if (!canOpen(me.role, location.pathname)) return <Navigate to={homeFor(me.role)} replace />
  const nav = NAV.filter((n) => canOpen(me.role, n.to))
  const link = ({ isActive }: { isActive: boolean }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-ink text-white' : 'text-stone-600 hover:bg-sand'}`
  return (
    <div className="min-h-dvh bg-stone-50 lg:flex print:block print:min-h-0 print:bg-white">
      <aside className="border-b border-stone-200 bg-white print:hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4 lg:px-5">
          <div>
            <p className="font-display text-lg font-semibold leading-tight">{store?.store_name}</p>
            <p className="truncate text-xs text-stone-500" title={me.email}>{ROLES[me.role]?.label || me.role}{me.name ? ` · ${me.name}` : ''}</p>
          </div>
          <button type="button" onClick={signOut} className="rounded-lg p-2 text-stone-500 hover:bg-sand lg:hidden" aria-label="Sign out"><Icon name="logout" /></button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-visible">
          {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={link}><Icon name={n.icon} className="h-4 w-4" /><span className="whitespace-nowrap">{n.label}</span></NavLink>)}
        </nav>
        <div className="hidden space-y-1 border-t border-stone-200 p-3 lg:block">
          <a href={appUrl('/')} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-sand"><Icon name="external" className="h-4 w-4" /> View store</a>
          <button type="button" onClick={signOut} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-sand"><Icon name="logout" className="h-4 w-4" /> Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8 print:p-0">
        {store?.test_mode && <Alert tone="warn" className="mb-6 print:hidden">Demo: payments are pretend and every change is saved only in this browser. Use Reset demo data (bottom left) to start over.</Alert>}
        <Outlet />
      </main>
    </div>
  )
}

export function PageTitle({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-stone-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const tones: Record<OrderStatus, string> = { pending: 'bg-amber-100 text-amber-800', paid: 'bg-sky-100 text-sky-800', shipped: 'bg-violet-100 text-violet-800', delivered: 'bg-emerald-100 text-emerald-800', cancelled: 'bg-stone-200 text-stone-700', expired: 'bg-stone-100 text-stone-500' }
  const label: Record<OrderStatus, string> = { pending: 'Awaiting payment', paid: 'To ship', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', expired: 'Not paid' }
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[status]}`}>{label[status] || status}</span>
}
