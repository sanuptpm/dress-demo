import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import ReturnRequest from '../components/ReturnRequest'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'
import { dateTime, money, STATUS_LABEL } from '../lib/format'
import { useApi } from '../lib/hooks'
import { pay } from '../lib/razorpay'
import type { Order as OrderData, PaymentInfo, PaymentProof } from '../types'

type Step = 'paid' | 'shipped' | 'delivered'
const STEPS: [Step, string][] = [['paid', 'Order confirmed'], ['shipped', 'Shipped'], ['delivered', 'Delivered']]

function Timeline({ o }: { o: OrderData }) {
  const reached: Record<Step, boolean> = { paid: !!o.paid_at, shipped: !!o.shipped_at, delivered: !!o.delivered_at }
  const at: Record<Step, string | null> = { paid: o.paid_at, shipped: o.shipped_at, delivered: o.delivered_at }
  return (
    <ol className="grid grid-cols-3 gap-2">
      {STEPS.map(([k, label]) => (
        <li key={k} className="flex flex-col items-center text-center">
          <span className={`flex h-9 w-9 items-center justify-center rounded-full ${reached[k] ? 'bg-ink text-white' : 'border border-stone-300 text-stone-300'}`}><Icon name={reached[k] ? 'check' : k === 'shipped' ? 'truck' : 'box'} className="h-4 w-4" /></span>
          <span className={`mt-2 text-sm ${reached[k] ? 'font-medium' : 'text-stone-400'}`}>{label}</span>
          {at[k] && <span className="text-xs text-stone-500">{dateTime(at[k])}</span>}
        </li>
      ))}
    </ol>
  )
}

export default function Order() {
  const { token } = useParams()
  const [params] = useSearchParams()
  const { store } = useStore()
  const { data: o, error, loading, setData, reload } = useApi<OrderData>(`/api/orders/${token}`)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(params.get('failed') ? `Payment failed: ${params.get('failed')}` : null)

  if (loading && !o) return <Loading />
  if (error) return <div className="container-x pt-10"><Empty title="Order not found">Check the link, or <Link to="/track" className="underline">find your order</Link>.</Empty></div>
  if (!o) return <Loading />

  const payNow = async () => {
    setBusy(true); setMsg(null)
    try {
      const p = await api<PaymentInfo>(`/api/orders/${token}/pay`, { method: 'POST' })
      const r: PaymentProof = p.test_mode
        ? { razorpay_order_id: p.order_id, razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: 'mock' }
        : await pay({ payment: p, storeName: store?.store_name, customer: o, number: o.number })
      setData(await api<OrderData>(`/api/orders/${token}/verify`, { method: 'POST', body: r }))
    } catch (err) {
      const e = err as ApiError & { failed?: string; dismissed?: boolean }   // or how the payment window failed
      if (e?.failed) setMsg(`Payment failed: ${e.failed}`)
      else if (!e?.dismissed) { setMsg(e.message); reload() }
    } finally { setBusy(false) }
  }
  const cancel = async () => {
    setBusy(true)
    try { setData(await api<OrderData>(`/api/orders/${token}/cancel`, { method: 'POST' })) } catch (e) { setMsg((e as ApiError).message) } finally { setBusy(false) }
  }

  const fresh = params.get('new') && o.status === 'paid'
  return (
    <div className="container-x max-w-3xl pt-10">
      {fresh ? (
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" className="h-7 w-7" /></span>
          <h1 className="mt-4 font-display text-4xl font-semibold">Thank you, {o.name.split(' ')[0]}!</h1>
          <p className="mt-2 text-stone-600">Your order #{o.number} is confirmed. Save this page to check on it later.</p>
        </div>
      ) : (
        <div>
          <p className="text-sm text-stone-500">Placed {dateTime(o.created_at)}</p>
          <h1 className="mt-1 font-display text-4xl font-semibold">Order #{o.number}</h1>
          <p className="mt-2 inline-block rounded-full bg-sand px-3 py-1 text-sm font-medium">{STATUS_LABEL[o.status]}</p>
          {o.paid_at && o.status !== 'cancelled' && <Link to={`/order/${token}/bill`} className="ml-3 text-sm underline underline-offset-4">Download invoice</Link>}
        </div>
      )}

      {msg && <Alert className="mt-6">{msg}</Alert>}
      {o.status === 'pending' && (
        <div className="card mt-6 p-5">
          <p className="font-medium">This order isn't paid yet</p>
          <p className="mt-1 text-sm text-stone-600">We're holding your items until {dateTime(o.reserved_until)}. Complete the payment to confirm your order.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={payNow} loading={busy} icon="shield">Pay {money(o.total)}</Button>
            <Button variant="ghost" onClick={cancel} disabled={busy}>Cancel order</Button>
          </div>
        </div>
      )}
      {o.status === 'expired' && <Alert tone="info" className="mt-6">This order wasn't paid in time, so the items went back on sale. <Link to="/shop" className="underline">Shop again</Link></Alert>}
      {o.status === 'cancelled' && <Alert tone="info" className="mt-6">This order was cancelled. If you paid, the refund reaches your account in 6–7 business days.</Alert>}

      {['paid', 'shipped', 'delivered'].includes(o.status) && (
        <div className="card mt-8 p-6">
          <Timeline o={o} />
          {o.tracking_number && (
            <p className="mt-6 rounded-lg bg-sand px-4 py-3 text-sm"><span className="font-medium">{o.courier}</span> tracking number: <span className="font-mono font-medium">{o.tracking_number}</span></p>
          )}
        </div>
      )}

      <ReturnRequest order={o} onChange={setData} />

      <div className="card mt-6 divide-y divide-stone-100">
        {o.items.map((it) => (
          <div key={it.id} className="flex gap-4 p-4">
            <div className="h-20 w-15 shrink-0 overflow-hidden rounded-lg bg-sand">{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</div>
            <div className="flex-1 text-sm"><p className="font-medium">{it.name}</p><p className="text-stone-500">Size {it.size} · Qty {it.qty}</p></div>
            <span className="text-sm tabular-nums">{money(it.unit_price * it.qty)}</span>
          </div>
        ))}
        <dl className="space-y-1.5 p-4 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{money(o.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{o.shipping_fee ? money(o.shipping_fee) : 'Free'}</dd></div>
          <div className="flex justify-between pt-1 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(o.total)}</dd></div>
        </dl>
      </div>

      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        <div className="card p-4">
          <p className="font-medium">Delivering to</p>
          <p className="mt-1 text-stone-600">{o.name}<br />{o.address1}{o.address2 && <>, {o.address2}</>}<br />{o.city}, {o.state} {o.pincode}<br />{o.phone}</p>
        </div>
        <div className="card p-4">
          <p className="font-medium">Need help?</p>
          <p className="mt-1 text-stone-600">A manufacturing defect, damage or a wrong item can be reported on this page within 24 hours of delivery, with photos and an unboxing video sent on WhatsApp.</p>
          <p className="mt-2"><Link to="/return-policy" className="underline">Return policy</Link> · <Link to="/contact" className="underline">Contact us</Link></p>
        </div>
      </div>
    </div>
  )
}
