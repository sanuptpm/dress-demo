import type { ReactNode } from 'react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import Icon, { type IconName } from '../../components/Icon'
import { Loading } from '../../components/ui'
import { useCustomer } from '../../context/CustomerAuth'
import { useWishlist } from '../../context/Wishlist'

export const ACCOUNT_NAV: { to: string; label: string; icon: IconName }[] = [
  { to: '/account/orders', label: 'My orders', icon: 'bag' },
  { to: '/account/track', label: 'Track order', icon: 'truck' },
  { to: '/account/wishlist', label: 'Wishlist', icon: 'heart' },
  { to: '/account/details', label: 'Account details', icon: 'user' },
]

/** The signed-in customer's area: a menu of its pages beside the page itself */
export default function AccountLayout() {
  const { token, customer, loading, signOut } = useCustomer()
  const { count } = useWishlist()
  const location = useLocation()
  if (loading) return <Loading />
  if (!token || !customer) return <Navigate to="/account/login" replace state={{ from: location.pathname }} />
  const link = ({ isActive }: { isActive: boolean }) => `flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${isActive ? 'bg-ink text-white' : 'text-stone-700 hover:bg-sand'}`
  return (
    <div className="container-x pt-10">
      <h1 className="font-display text-4xl font-semibold">My account</h1>
      <p className="mt-1 text-stone-600">Hello, {customer.name.split(' ')[0]}</p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Account" className="-mx-4 flex gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:self-start lg:px-0">
          {ACCOUNT_NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={link}>
              <Icon name={n.icon} className="h-4 w-4" /><span className="whitespace-nowrap">{n.label}</span>
              {n.to === '/account/wishlist' && count > 0 && <span className="ml-auto rounded-full bg-sand px-2 text-xs text-ink">{count}</span>}
            </NavLink>
          ))}
          <button type="button" onClick={signOut} className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-stone-700 hover:bg-sand lg:mt-4 lg:border-t lg:border-stone-200 lg:pt-4">
            <Icon name="logout" className="h-4 w-4" /><span className="whitespace-nowrap">Sign out</span>
          </button>
        </nav>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </div>
  )
}

export function AccountPage({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-2xl font-semibold">{title}</h2>
      {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  )
}
