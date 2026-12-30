import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCustomer } from '../context/CustomerAuth'
import { api } from '../lib/api'
import { dateTime, money, STATUS_LABEL } from '../lib/format'
import Icon from './Icon'
import type { MyOrder } from '../types'
import { trackingLine } from './MyOrders'

const DISMISSED = 'store.latestOrder.dismissed'

/** Worth showing on the home page: still on its way, or just delivered and a problem can still be reported */
export function needsAttention(o: MyOrder): boolean {
  if (['pending', 'paid', 'shipped'].includes(o.status)) return true
  return o.status === 'delivered' && (o.can_request_return || o.return_status === 'open')
}

/** Home page: the signed-in customer's most recent order while it needs attention, until they close it.
 * Delivered orders drop off when the window to report a problem ends; a newer order shows again. */
export default function LatestOrder() {
  const { signedIn, customer } = useCustomer()
  const [order, setOrder] = useState<MyOrder | null>(null)
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED))
  useEffect(() => {
    if (!signedIn) { setOrder(null); return }
    let live = true
    api<MyOrder[]>('/api/account/orders').then((list) => { if (live) setOrder(list[0] || null) }).catch(() => {})
    return () => { live = false }
  }, [signedIn, customer?.id])
  if (!order || !needsAttention(order) || dismissed === order.token) return null
  const close = () => { localStorage.setItem(DISMISSED, order.token); setDismissed(order.token) }
  const where = trackingLine(order)
  return (
    <section className="container-x pt-8" aria-labelledby="latest-order">
      <div className="card relative flex flex-wrap items-center gap-4 p-4 pr-12 sm:p-5 sm:pr-14">
        <button type="button" onClick={close} className="absolute right-2 top-2 rounded-full p-2 text-stone-400 hover:bg-sand hover:text-ink" aria-label="Hide this order from the home page" title="Hide"><Icon name="close" className="h-4 w-4" /></button>
        <div className="h-20 w-15 shrink-0 overflow-hidden rounded-lg bg-sand">{order.image && <img src={order.image} alt="" className="h-full w-full object-cover" />}</div>
        <div className="min-w-0 flex-1">
          <p id="latest-order" className="text-xs font-semibold uppercase tracking-widest text-stone-500">Your latest order</p>
          <p className="mt-1 font-medium">Order #{order.number} · {money(order.total)} <span className="ml-1 rounded-full bg-sand px-2 py-0.5 text-xs font-normal">{STATUS_LABEL[order.status]}</span></p>
          <p className="mt-0.5 text-sm text-stone-500">{dateTime(order.created_at)} · {order.item_count} item{order.item_count === 1 ? '' : 's'}</p>
          {where && <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-stone-700"><Icon name="truck" className="h-4 w-4 shrink-0 text-clay-600" />{where}</p>}
        </div>
        <div className="flex gap-2">
          <Link to={`/order/${order.token}`} className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-sm font-medium text-white hover:bg-stone-800">View order</Link>
          <Link to="/account/orders" className="inline-flex h-10 items-center rounded-full border border-stone-300 bg-white px-4 text-sm font-medium hover:border-ink">All orders</Link>
        </div>
      </div>
    </section>
  )
}
