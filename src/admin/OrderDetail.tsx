import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Alert, Button, Field, Loading } from '../components/ui'
import { api, type ApiError } from '../lib/api'
import { dateTime, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { PageTitle, StatusBadge } from './AdminLayout'

const PAY: Record<string, string> = { cash: 'cash', upi: 'UPI', card: 'card (POS machine)' }
import ReturnPanel from './ReturnPanel'
import type { AdminOrder } from '../types'
import { appUrl } from '../lib/appUrl'

export default function OrderDetail() {
  const { id } = useParams()
  const { data: o, error, setData } = useApi<AdminOrder>(`/api/admin/orders/${id}`)
  const [ship, setShip] = useState({ courier: '', tracking_number: '' })
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  if (error) return <Alert>{error.message}</Alert>
  if (!o) return <Loading />

  const act = async (name: string, path: string, body?: unknown) => {
    setBusy(name); setMsg(null)
    try { setData(await api<AdminOrder>(`/api/admin/orders/${id}/${path}`, { method: path === 'note' ? 'PUT' : 'POST', body })); return true } catch (e) { setMsg((e as ApiError).message); return false } finally { setBusy('') }
  }
  const cancel = () => {
    const paid = o.status === 'paid'
    if (!window.confirm(paid ? `Cancel order #${o.number} and refund ${money(o.total)} through Razorpay? The items go back into stock.` : `Cancel order #${o.number}? The items go back into stock.`)) return
    act('cancel', 'cancel', { refund: paid, reason: '' })
  }
  const shipFilled = ship.courier.trim().length >= 2 && ship.tracking_number.trim().length >= 3

  return (
    <>
      <PageTitle title={<span className="flex items-center gap-3">Order #{o.number} <StatusBadge status={o.status} /></span>} subtitle={o.channel === 'store' ? `Sold at the counter ${dateTime(o.created_at)} · paid by ${PAY[o.payment_method] || o.payment_method}${o.payment_ref ? ` (ref ${o.payment_ref})` : ''}${o.sold_by ? ` · billed by ${o.sold_by}` : ''}` : `Placed ${dateTime(o.created_at)}`}
        actions={o.paid_at && <>
          {o.channel !== 'store' && ['paid', 'shipped'].includes(o.status) && <Button variant="secondary" icon="truck" onClick={() => window.open(appUrl(`/admin/shipping-labels?ids=${o.id}&print=1`), '_blank', 'noopener')}>Address label</Button>}
          <Button variant="secondary" icon="printer" onClick={() => window.open(appUrl(`/admin/orders/${o.id}/bill?format=${o.channel === 'store' ? 'receipt' : 'a4'}&print=1`), '_blank', 'noopener')}>Print bill</Button>
        </>} />
      {msg && <Alert className="mb-4">{msg}</Alert>}
      {o.admin_note && <Alert tone="warn" className="mb-4 whitespace-pre-line">{o.admin_note}</Alert>}
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <section className="card divide-y divide-stone-100">
            {o.items.map((it) => (
              <div key={it.id} className="flex items-center gap-4 p-4 text-sm">
                <span className="h-16 w-12 shrink-0 overflow-hidden rounded bg-sand">{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</span>
                <div className="flex-1"><p className="font-medium">{it.name}</p><p className="text-stone-500">Size <b className="text-ink">{it.size}</b> · {money(it.unit_price)} × {it.qty}</p></div>
                <span className="tabular-nums">{money(it.unit_price * it.qty)}</span>
              </div>
            ))}
            <dl className="space-y-1 p-4 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{money(o.subtotal)}</dd></div>
              {o.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd className="tabular-nums">− {money(o.discount)}</dd></div>}
              {o.channel !== 'store' && <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{money(o.shipping_fee)}</dd></div>}
              <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(o.total)}</dd></div>
            </dl>
          </section>

          <ReturnPanel order={o} busy={busy} onDecide={(body) => act(`return-${body.status}`, 'return-request', body)} />

          {o.status === 'paid' && (
            <section className="card p-5">
              <h2 className="font-semibold">Ship this order</h2>
              <p className="text-sm text-stone-500">The customer sees the courier and tracking number on their order page.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field label="Courier" htmlFor="s-courier"><input id="s-courier" className="input" placeholder="e.g. Delhivery" value={ship.courier} onChange={(e) => setShip({ ...ship, courier: e.target.value })} /></Field>
                <Field label="Tracking number" htmlFor="s-track"><input id="s-track" className="input" value={ship.tracking_number} onChange={(e) => setShip({ ...ship, tracking_number: e.target.value })} /></Field>
                <Button icon="truck" disabled={!shipFilled} loading={busy === 'ship'} onClick={() => act('ship', 'ship', ship)}>Mark shipped</Button>
              </div>
            </section>
          )}
          {o.status === 'shipped' && (
            <section className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="text-sm">Sent with <b>{o.courier}</b>, tracking <span className="font-mono">{o.tracking_number}</span> · {dateTime(o.shipped_at)}</p>
              <Button icon="check" loading={busy === 'deliver'} onClick={() => act('deliver', 'deliver')}>Mark delivered</Button>
            </section>
          )}

          <section className="card p-5">
            <h2 className="font-semibold">Private note</h2>
            <textarea rows={3} className="input mt-3" placeholder="Only you see this" value={note ?? o.admin_note} onChange={(e) => setNote(e.target.value)} />
            {note !== null && note !== o.admin_note && <Button size="sm" className="mt-2" loading={busy === 'note'} onClick={async () => { if (await act('note', 'note', { admin_note: note })) setNote(null) }}>Save note</Button>}
          </section>
        </div>

        <div className="space-y-6 text-sm">
          <section className="card p-5">
            <h2 className="font-semibold">Customer</h2>
            <p className="mt-2">{o.name}</p>
            <p><a href={`tel:${o.phone}`} className="underline">{o.phone}</a> · <a href={`mailto:${o.email}`} className="underline">{o.email}</a></p>
            <h3 className="mt-4 font-semibold">Ship to</h3>
            <p className="mt-1 whitespace-pre-line text-stone-700">{[o.name, o.address1, o.address2, `${o.city}, ${o.state} ${o.pincode}`, o.phone].filter(Boolean).join('\n')}</p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => navigator.clipboard?.writeText([o.name, o.address1, o.address2, `${o.city}, ${o.state} ${o.pincode}`, o.phone].filter(Boolean).join('\n'))}>Copy address</Button>
            {o.note && <><h3 className="mt-4 font-semibold">Customer's note</h3><p className="mt-1 text-stone-700">{o.note}</p></>}
          </section>
          <section className="card p-5">
            <h2 className="font-semibold">Payment</h2>
            <dl className="mt-2 space-y-1 text-stone-700">
              <div><dt className="inline text-stone-500">Paid: </dt><dd className="inline">{o.paid_at ? dateTime(o.paid_at) : 'Not yet'}</dd></div>
              {o.razorpay_payment_id && <div><dt className="inline text-stone-500">Payment id: </dt><dd className="inline font-mono text-xs">{o.razorpay_payment_id}</dd></div>}
              {o.razorpay_order_id && <div><dt className="inline text-stone-500">Razorpay order: </dt><dd className="inline font-mono text-xs">{o.razorpay_order_id}</dd></div>}
              {o.refund_id && <div><dt className="inline text-stone-500">Refund: </dt><dd className="inline font-mono text-xs">{o.refund_id}</dd></div>}
            </dl>
          </section>
          {['pending', 'paid'].includes(o.status) && (
            <Button variant="dangerGhost" icon="close" loading={busy === 'cancel'} onClick={cancel}>{o.status === 'paid' ? 'Cancel and refund' : 'Cancel order'}</Button>
          )}
        </div>
      </div>
    </>
  )
}
