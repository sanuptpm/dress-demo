import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { api } from '../lib/api'
import { dateTime } from '../lib/format'
import { reasonLabel, RETURN_CONDITIONS, RETURN_REASONS, RETURN_STATUS, returnLink, timeLeft } from '../lib/returns'
import type { Order, ReturnRequest as Request } from '../types'
import Icon from './Icon'
import { Alert, Button, Field } from './ui'


function SendProof({ order, request }: { order: Order; request: Request }) {
  const { store } = useStore()
  const link = returnLink(store, order, request)
  if (!link) return <p className="text-sm">Send the photos and unboxing video from the <Link to="/contact" className="underline">Contact page</Link>, with order #{order.number}.</p>
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer"
      className="inline-flex h-11 items-center gap-2 rounded-full bg-[#1f9d55] px-5 text-sm font-medium text-white hover:bg-[#188046]">
      <Icon name={link.kind === 'whatsapp' ? 'chat' : 'mail'} className="h-4 w-4" />
      {link.kind === 'whatsapp' ? 'Send photos & video on WhatsApp' : 'Send photos & video by email'}
    </a>
  )
}

interface FormProps {
  order: Order
  onDone: (order: Order) => void
  onCancel: () => void
}

function Form({ order, onDone, onCancel }: FormProps) {
  const [itemIds, setItemIds] = useState<number[]>(order.items.length === 1 ? [order.items[0].id] : [])
  const [reason, setReason] = useState('')
  const [description, setDescription] = useState('')
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)
  const allChecked = RETURN_CONDITIONS.every((c) => checks[c.key])
  const toggleItem = (id: number) => setItemIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!itemIds.length) return setError({ message: 'Choose the piece with the problem' })
    if (!reason) return setError({ message: 'Choose what went wrong' })
    if (description.trim().length < 10) return setError({ message: 'Tell us a little more about the problem' })
    if (!allChecked) return setError({ message: 'Please confirm each condition of the return policy' })
    setBusy(true); setError(null)
    try {
      onDone(await api<Order>(`/api/orders/${order.token}/return-request`, { method: 'POST', body: { item_ids: itemIds, reason, description, ...checks } }))
    } catch (err) { setError(err as Error) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="mt-5 space-y-5" noValidate>
      <fieldset>
        <legend className="label">Which piece?</legend>
        <div className="space-y-2">
          {order.items.map((it) => (
            <label key={it.id} className="flex items-center gap-3 rounded-lg border border-stone-200 p-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-ink" checked={itemIds.includes(it.id)} onChange={() => toggleItem(it.id)} />
              <span className="h-12 w-9 shrink-0 overflow-hidden rounded bg-sand">{it.image && <img src={it.image} alt="" className="h-full w-full object-cover" />}</span>
              <span>{it.name} <span className="text-stone-500">· Size {it.size} · Qty {it.qty}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">What went wrong?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {RETURN_REASONS.map((r) => (
            <label key={r.key} className={`cursor-pointer rounded-lg border p-3 text-sm ${reason === r.key ? 'border-ink bg-sand/50' : 'border-stone-200'}`}>
              <input type="radio" name="reason" className="sr-only" value={r.key} checked={reason === r.key} onChange={() => setReason(r.key)} />
              <span className="font-medium">{r.label}</span><span className="mt-0.5 block text-xs text-stone-500">{r.hint}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-stone-500">Change of mind, the wrong size ordered, small colour differences and wear or washing damage don't qualify.</p>
      </fieldset>
      <Field label="Describe the problem" htmlFor="r-desc" hint="Where it is on the piece and what you noticed">
        <textarea id="r-desc" rows={3} maxLength={2000} className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="label">Please confirm</legend>
        {RETURN_CONDITIONS.map((c) => (
          <label key={c.key} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={!!checks[c.key]} onChange={(e) => setChecks((x) => ({ ...x, [c.key]: e.target.checked }))} />{c.label}
          </label>
        ))}
      </fieldset>
      {error && <Alert>{error.message}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={!allChecked}>Submit and continue to WhatsApp</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

/** Order page: report a defect within the return window, then send the photos and video on WhatsApp */
export default function ReturnRequest({ order, onChange }: { order: Order; onChange: (order: Order) => void }) {
  const [open, setOpen] = useState(false)
  const req = order.return_request
  if (req) {
    const status = req.status   // open, approved, rejected
    const st = RETURN_STATUS[status] || RETURN_STATUS.open
    return (
      <section className="card mt-6 p-5" aria-labelledby="return-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="return-title" className="text-lg font-semibold">{st.label}</h2>
          <span className="text-xs text-stone-500">Reported {dateTime(req.created_at)}</span>
        </div>
        <p className="mt-1 text-sm text-stone-600">{reasonLabel(req.reason)} · {req.items.map((i) => `${i.name} (${i.size})`).join(', ')}</p>
        <Alert tone={st.tone} className="mt-4">{st.text}{req.admin_note && <span className="mt-1 block font-medium">“{req.admin_note}”</span>}</Alert>
        {status === 'open' && <div className="mt-4"><SendProof order={order} request={req} /></div>}
      </section>
    )
  }
  if (order.status === 'shipped') {
    return <p className="mt-6 text-sm text-stone-600"><Icon name="clock" className="mr-1 inline h-4 w-4" />Record a video while you open the parcel. If something is wrong, you can report it here within 24 hours of delivery.</p>
  }
  if (order.status !== 'delivered' || !order.return_deadline) return null
  if (!order.can_request_return) {
    return <Alert tone="info" className="mt-6">The time to report a problem with this order ended on {dateTime(order.return_deadline)}. If you need help, <Link to="/contact" className="underline">contact us</Link>.</Alert>
  }
  return (
    <section className="card mt-6 p-5" aria-labelledby="return-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="return-title" className="text-lg font-semibold">Something wrong with your order?</h2>
          <p className="mt-1 text-sm text-stone-600">Report a manufacturing defect, damage or a wrong item within 24 hours of delivery: <span className="font-medium text-ink">{timeLeft(order.return_deadline)} left</span> (until {dateTime(order.return_deadline)}). Then send us the photos and unboxing video on WhatsApp.</p>
        </div>
        {!open && <Button variant="secondary" icon="alert" onClick={() => setOpen(true)}>Report a problem</Button>}
      </div>
      {open && <Form order={order} onDone={(o) => { onChange(o); setOpen(false) }} onCancel={() => setOpen(false)} />}
    </section>
  )
}
