import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { dateTime, money, STATUS_LABEL } from '../lib/format'
import { api, type ApiError } from '../lib/api'
import { RETURN_STATUS } from '../lib/returns'
import type { MyOrder } from '../types'
import Icon from './Icon'
import { Alert, Button, Empty, Loading } from './ui'


/** Where a shipped order is: the line shown under it in the signed-in customer's order list */
export function trackingLine(o: Pick<MyOrder, 'status'> & Partial<Pick<MyOrder, 'courier' | 'tracking_number' | 'delivered_at'>>): string {
  if (o.status === 'delivered') return `Delivered ${dateTime(o.delivered_at)}`
  if (o.status === 'shipped') return [`Shipped${o.courier ? ` with ${o.courier}` : ''}`, o.tracking_number && `tracking no. ${o.tracking_number}`].filter(Boolean).join(' · ')
  if (o.status === 'paid') return 'Paid · we are packing your order'
  return ''
}

/** The signed-in customer's orders, newest first, each opening its order page. `only` picks some of them. */
interface MyOrdersProps {
  only?: (o: MyOrder) => boolean
  empty?: ReactNode
}

export default function MyOrders({ only, empty }: MyOrdersProps) {
  const [orders, setOrders] = useState<MyOrder[] | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  useEffect(() => { api<MyOrder[]>('/api/account/orders').then(setOrders).catch(setError) }, [])
  if (error) return <Alert>{error.message}</Alert>
  if (!orders) return <Loading label="Loading your orders…" />
  const shown = only ? orders.filter(only) : orders
  if (!shown.length) return empty || <Empty icon="bag" title="No orders yet">Orders you place while signed in show here.<Button to="/shop" variant="secondary" className="mt-4">Start shopping</Button></Empty>
  return (
    <ul className="divide-y divide-stone-100">
      {shown.map((o) => {
        const where = trackingLine(o)
        return (
          <li key={o.token}>
            <Link to={`/order/${o.token}`} className="flex items-center gap-4 py-4 hover:bg-sand/40">
              <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-sand">{o.image && <img src={o.image} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">Order #{o.number}</p>
                <p className="text-stone-500">{dateTime(o.created_at)} · {o.item_count} item{o.item_count === 1 ? '' : 's'}</p>
                {where && <p className="mt-1 inline-flex items-center gap-1.5 text-stone-700"><Icon name="truck" className="h-4 w-4 shrink-0 text-clay-600" />{where}</p>}
              </div>
              <div className="text-right text-sm">
                <p className="font-medium tabular-nums">{money(o.total)}</p>
                <p className="mt-1 inline-block rounded-full bg-sand px-2 py-0.5 text-xs">{STATUS_LABEL[o.status]}</p>
                {o.return_status && <p className="mt-1 text-xs font-medium text-clay-600">{RETURN_STATUS[o.return_status]?.label}</p>}
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
