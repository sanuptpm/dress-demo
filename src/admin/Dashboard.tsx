import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Loading } from '../components/ui'
import { placeLabel } from '../lib/departments'
import { dateTime, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { PageTitle, StatusBadge } from './AdminLayout'
import type { Dashboard as DashboardData } from '../types'

function Stat({ label, value, to, tone }: { label: string; value: ReactNode; to?: string; tone?: '' | 'attention' }) {
  const body = (
    <div className={`card h-full p-4 ${tone === 'attention' ? 'border-clay-500 ring-1 ring-clay-500/30' : ''}`}>
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  )
  return to ? <Link to={to} className="block hover:opacity-90">{body}</Link> : body
}

export default function Dashboard() {
  const { data: d, error } = useApi<DashboardData>('/api/admin/dashboard')
  if (error) return <Alert>{error.message}</Alert>
  if (!d) return <Loading />
  return (
    <>
      <PageTitle title="Dashboard" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Orders to ship" value={d.to_ship} to="/admin/orders?status=paid" tone={d.to_ship ? 'attention' : ''} />
        <Stat label="Return requests" value={d.open_returns} to="/admin/orders?status=returns" tone={d.open_returns ? 'attention' : ''} />
        <Stat label="Unread messages" value={d.unread_messages} to="/admin/messages" tone={d.unread_messages ? 'attention' : ''} />
        <Stat label="Orders (30 days)" value={d.orders_30d} />
        <Stat label="Sales (30 days)" value={money(d.revenue_30d)} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3"><h2 className="font-semibold">Recent orders</h2><Link to="/admin/orders" className="text-sm underline">All orders</Link></div>
          {d.recent_orders.length === 0 ? <p className="px-4 py-8 text-center text-sm text-stone-500">No orders yet</p> : (
            <ul className="divide-y divide-stone-100">
              {d.recent_orders.map((o) => (
                <li key={o.id}><Link to={`/admin/orders/${o.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-stone-50">
                  <span className="w-14 font-medium">#{o.number}</span>
                  <span className="min-w-0 flex-1 truncate">{o.name} <span className="text-stone-400">· {dateTime(o.created_at)}</span></span>
                  <StatusBadge status={o.status} /><span className="w-20 text-right tabular-nums">{money(o.total)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3"><h2 className="font-semibold">Low stock</h2><Link to="/admin/stock?low=1" className="text-sm underline">Stock</Link></div>
          {d.low_stock.length === 0 ? <p className="px-4 py-8 text-center text-sm text-stone-500">Every size has more than 3 in stock</p> : (
            <ul className="divide-y divide-stone-100">
              {d.low_stock.map((s) => (
                <li key={s.variant_id}><Link to={`/admin/products/${s.product_id}`} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-stone-50">
                  <span className="h-10 w-8 shrink-0 overflow-hidden rounded bg-sand">{s.image && <img src={s.image} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate">{s.product_name} <span className="text-stone-500">· {s.size}</span></span><span className="block truncate text-xs text-stone-500">{placeLabel(s.department, s.category)}</span></span>
                  <span className={`font-medium tabular-nums ${s.stock_qty === 0 ? 'text-red-700' : 'text-amber-700'}`}>{s.stock_qty === 0 ? 'Sold out' : `${s.stock_qty} left`}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
