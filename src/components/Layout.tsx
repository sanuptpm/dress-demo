import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useDepartments } from '../context/Departments'
import { shopLink } from '../lib/departments'
import { useCart } from '../context/CartContext'
import { useCustomer } from '../context/CustomerAuth'
import { useWishlist } from '../context/Wishlist'
import { useStore } from '../context/StoreContext'
import CartDrawer from './CartDrawer'
import Icon from './Icon'

interface NavItem {
  to: string
  label: string
  department?: string
}

/** Men, Women and Kids appear once they have something on sale; until then a plain Shop link */
function useNav(): NavItem[] {
  const { live } = useDepartments()
  return live.length ? live.map((d) => ({ to: shopLink(d.key), label: d.label, department: d.key })) : [{ to: '/shop', label: 'Shop' }]
}

/** Men, Women and Kids all live on /shop, so the active one is read from ?department= */
function useIsActive() {
  const { pathname, search } = useLocation()
  const dep = new URLSearchParams(search).get('department')
  return (n: NavItem) => (n.department ? pathname === '/shop' && dep === n.department : pathname === n.to)
}

function Header() {
  const { store } = useStore()
  const { count, setOpen } = useCart()
  const { token } = useCustomer()
  const { count: saved } = useWishlist()
  const [menu, setMenu] = useState(false)
  const { pathname, search } = useLocation()
  const isActive = useIsActive()
  const NAV = useNav()
  useEffect(() => { setMenu(false) }, [pathname, search])
  const link = (n: NavItem) => `text-sm transition-colors ${isActive(n) ? 'font-medium text-ink' : 'text-stone-500 hover:text-ink'}`

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-paper/90 backdrop-blur">
      {store?.announcement && <div className="bg-ink px-4 py-2 text-center text-xs tracking-wide text-stone-100">{store.announcement}</div>}
      <div className="container-x flex h-16 items-center gap-1 sm:gap-4">
        <button type="button" className="-ml-2 shrink-0 rounded-full p-2 md:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu}>
          <Icon name={menu ? 'close' : 'menu'} />
        </button>
        <Link to="/" className="min-w-0 truncate font-display text-xl font-semibold tracking-tight sm:text-2xl">{store?.store_name || ' '}</Link>
        <nav className="ml-8 hidden items-center gap-7 md:flex">
          {NAV.map((n) => <Link key={n.to} to={n.to} className={link(n)} aria-current={isActive(n) ? 'page' : undefined}>{n.label}</Link>)}
        </nav>
        <Link to="/account/wishlist" className="relative ml-auto shrink-0 rounded-full p-2 hover:bg-sand" aria-label={`Wishlist${saved ? `, ${saved} saved` : ''}`} title="Wishlist">
          <Icon name="heart" className="h-6 w-6" />
          {saved > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[11px] font-semibold text-white">{saved}</span>}
        </Link>
        <Link to={token ? '/account' : '/account/login'} className="shrink-0 rounded-full p-2 hover:bg-sand" aria-label={token ? 'My account' : 'Sign in'} title={token ? 'My account' : 'Sign in'}>
          <Icon name="user" className="h-6 w-6" />
        </Link>
        <button type="button" onClick={() => setOpen(true)} className="relative shrink-0 rounded-full p-2 hover:bg-sand" aria-label={`Bag, ${count} item${count === 1 ? '' : 's'}`}>
          <Icon name="bag" className="h-6 w-6" />
          {count > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-clay-600 px-1 text-[11px] font-semibold text-white">{count}</span>}
        </button>
      </div>
      {menu && (
        <nav className="container-x flex flex-col gap-1 border-t border-stone-200 pb-4 pt-2 md:hidden">
          {NAV.map((n) => <Link key={n.to} to={n.to} className={`rounded-lg px-2 py-2.5 ${isActive(n) ? 'bg-sand font-medium' : ''}`}>{n.label}</Link>)}
        </nav>
      )}
    </header>
  )
}

function Footer() {
  const { store } = useStore()
  const { live } = useDepartments()
  if (!store) return null
  return (
    <footer className="mt-24 border-t border-stone-200 bg-sand/50">
      <div className="border-b border-stone-200">
        <div className="container-x grid gap-6 py-8 text-sm sm:grid-cols-3">
          {([
            ['sparkle', 'Made in small batches', 'Inspected piece by piece before dispatch'],
            ['truck', 'Shipping across India', 'Tracked delivery to your door'],
            ['shield', 'Secure payments', 'UPI, cards and net banking via Razorpay'],
          ] as const).map(([icon, title, text]) => (
            <div key={title} className="flex items-start gap-3">
              <Icon name={icon} className="mt-0.5 h-5 w-5 text-clay-600" />
              <div><p className="font-medium">{title}</p><p className="text-stone-500">{text}</p></div>
            </div>
          ))}
        </div>
      </div>
      <div className="container-x grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="lg:col-span-2">
          <p className="font-display text-2xl font-semibold">{store.store_name}</p>
          <p className="mt-2 max-w-sm text-sm text-stone-600">{store.tagline}</p>
          {store.instagram && (
            <a href={`https://instagram.com/${store.instagram}`} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm text-stone-700 hover:text-ink">
              <Icon name="instagram" className="h-4 w-4" /> @{store.instagram}
            </a>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">Help</p>
          <ul className="mt-3 space-y-2 text-sm">
            {live.map((d) => <li key={d.key}><Link to={shopLink(d.key)} className="hover:underline">Shop {d.label.toLowerCase()}</Link></li>)}
            <li><Link to="/contact" className="hover:underline">Contact us</Link></li>
            <li><Link to="/shipping-policy" className="hover:underline">Shipping policy</Link></li>
            <li><Link to="/return-policy" className="hover:underline">Return policy</Link></li>
            <li><Link to="/privacy-policy" className="hover:underline">Privacy policy</Link></li>
            <li><Link to="/terms" className="hover:underline">Terms & conditions</Link></li>
            <li><Link to="/account" className="hover:underline">My account</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">Get in touch</p>
          <ul className="mt-3 space-y-2 text-sm text-stone-700">
            {store.email && <li><a href={`mailto:${store.email}`} className="hover:underline">{store.email}</a></li>}
            {store.phone && <li><a href={`tel:${store.phone.replace(/\s/g, '')}`} className="hover:underline">{store.phone}</a></li>}
            {store.hours && <li className="text-stone-500">{store.hours}</li>}
          </ul>
        </div>
      </div>
      <div className="border-t border-stone-200">
        <div className="container-x flex flex-wrap items-center justify-between gap-2 py-5 text-xs text-stone-500">
          <span>© {new Date().getFullYear()} {store.store_name}</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="shield" className="h-3.5 w-3.5" /> Secure payments by Razorpay</span>
        </div>
      </div>
    </footer>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main className="flex-1"><Outlet /></main>
      <Footer />
      <CartDrawer />
    </div>
  )
}
