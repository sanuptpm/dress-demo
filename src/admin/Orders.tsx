import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { dateTime, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { OrderRow, OrderStatus, Page } from '../types'
import { RETURN_STATUS } from '../lib/returns'
import { PageTitle, StatusBadge } from './AdminLayout'

/** Paid online orders are parcels: they can get an address label */
export const isParcel = (o: { channel: string; status: OrderStatus }): boolean => o.channel !== 'store' && ['paid', 'shipped', 'delivered'].includes(o.status)

/** An order row as the list sends it: with the return request's state ("" when there is none) */

const FILTERS: [string, string][] = [['active', 'All sold'], ['paid', 'To ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['store', 'In-store'], ['returns', 'Return requests'], ['cancelled', 'Cancelled'], ['pending', 'Awaiting payment'], ['all', 'Everything']]

export default function Orders() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') || 'active'
  const page = Number(params.get('page')) || 1
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<number>>(() => new Set())
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const list = useApi<Page<OrderRow>>('/api/admin/orders', { status, q, page })
  const d = list.data
  const go = ({ status: st = status, page: pg = 1 }: { status?: string; page?: number }) => setParams({ status: st, page: String(pg) })
  return (
    <>
      <PageTitle title="Orders" actions={<>
        {picked.size > 0 && <Button icon="truck" onClick={() => navigate(`/admin/shipping-labels?ids=${[...picked].join(',')}`)}>Address labels for {picked.size}</Button>}
        {status === 'paid' && !picked.size && !!d?.items.length && <Button variant="secondary" icon="truck" onClick={() => navigate('/admin/shipping-labels?status=paid')}>Address labels for all to ship</Button>}
      </>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, label]) => (
          <button type="button" key={k} onClick={() => go({ status: k })} className={`rounded-full px-3 py-1.5 text-sm ${status === k ? 'bg-ink text-white' : 'border border-stone-300 bg-white hover:border-ink'}`}>{label}</button>
        ))}
        <input className="input ml-auto max-w-xs" placeholder="Order no., name, phone, email" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list.error ? <Alert>{list.error.message}</Alert> : !d ? <Loading /> : !d.items.length ? <div className="card"><Empty title="No orders here" /></div> : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th w-10"><span className="sr-only">Pick for address labels</span></th><th className="th">Order</th><th className="th">Date</th><th className="th">Customer</th><th className="th text-right">Items</th><th className="th text-right">Total</th><th className="th">Status</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {d.items.map((o) => (
                  <tr key={o.id} className="cursor-pointer hover:bg-stone-50" onClick={() => navigate(`/admin/orders/${o.id}`)}>
                    <td className="td" onClick={(e) => e.stopPropagation()}>{isParcel(o) && <input type="checkbox" className="h-4 w-4 accent-ink" checked={picked.has(o.id)} onChange={() => toggle(o.id)} aria-label={`Address label for order ${o.number}`} />}</td>
                    <td className="td font-medium"><Link to={`/admin/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">#{o.number}</Link></td>
                    <td className="td whitespace-nowrap text-stone-600">{dateTime(o.created_at)}</td>
                    <td className="td">{o.name}<span className="block text-xs text-stone-500">{o.channel === 'store' ? <span className="rounded bg-sand px-1.5 py-0.5 font-medium text-stone-700">Counter sale</span> : [o.phone, o.city].filter(Boolean).join(' · ')}</span></td>
                    <td className="td text-right tabular-nums">{o.item_count}</td>
                    <td className="td text-right font-medium tabular-nums">{money(o.total)}</td>
                    <td className="td"><StatusBadge status={o.status} />{o.return_status && <span className={`mt-1 block text-xs font-medium ${o.return_status === 'open' ? 'text-amber-700' : 'text-stone-500'}`}>{RETURN_STATUS[o.return_status]?.label}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.total > d.page_size && (
            <div className="mt-4 flex items-center justify-end gap-2 text-sm">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>Previous</Button>
              <span>Page {page} of {Math.ceil(d.total / d.page_size)}</span>
              <Button size="sm" variant="secondary" disabled={page * d.page_size >= d.total} onClick={() => go({ page: page + 1 })}>Next</Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
