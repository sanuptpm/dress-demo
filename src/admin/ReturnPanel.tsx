import { useState } from 'react'
import Icon from '../components/Icon'
import { Button } from '../components/ui'
import { dateTime } from '../lib/format'
import { reasonLabel, RETURN_STATUS } from '../lib/returns'
import type { AdminOrder } from '../types'

/** WhatsApp chat with the customer: Indian mobile numbers are stored as 10 digits */
export const customerWhatsApp = (phone: string, number: string): string =>
  `https://wa.me/91${phone}?text=${encodeURIComponent(`Hello, this is about the problem you reported with order #${number}.`)}`

/** Admin order page: the customer's reported problem, and approve or reject it */
export interface ReturnDecision { status: 'approved' | 'rejected'; admin_note: string }

interface ReturnPanelProps {
  order: AdminOrder
  /** What the order page is busy with: 'return-approved' or 'return-rejected' while deciding */
  busy?: string | null
  onDecide: (decision: ReturnDecision) => void
}

export default function ReturnPanel({ order, busy, onDecide }: ReturnPanelProps) {
  const req = order.return_request
  // the server sends open | approved | rejected (types.ts ReturnStatus says pending)
  const status = req?.status
  const [note, setNote] = useState(req?.admin_note || '')
  if (!req) return null
  const decide = (to: ReturnDecision['status']) => {
    const word = to === 'approved' ? 'Approve' : 'Reject'
    if (window.confirm(`${word} the return request for order #${order.number}? The customer sees your note on their order page.`)) onDecide({ status: to, admin_note: note })
  }
  return (
    <section className={`card p-5 ${status === 'open' ? 'ring-2 ring-amber-300' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{status && RETURN_STATUS[status]?.label}</h2>
        <span className="text-xs text-stone-500">Reported {dateTime(req.created_at)}{order.delivered_at && ` · delivered ${dateTime(order.delivered_at)}`}</span>
      </div>
      <dl className="mt-3 space-y-2 text-sm">
        <div><dt className="inline text-stone-500">Reason: </dt><dd className="inline font-medium">{reasonLabel(req.reason)}</dd></div>
        <div><dt className="text-stone-500">Items</dt><dd><ul className="list-disc pl-5">{req.items.map((i) => <li key={i.order_item_id}>{i.name} · size {i.size} · qty {i.qty}</li>)}</ul></dd></div>
        <div><dt className="text-stone-500">What the customer says</dt><dd className="whitespace-pre-line">{req.description}</dd></div>
        <div className="text-stone-600"><Icon name="check" className="mr-1 inline h-4 w-4 text-emerald-700" />Confirmed: unboxing video recorded, unused with tags, not size or change of mind</div>
      </dl>
      <p className="mt-4 text-sm text-stone-600">The photos and unboxing video come on WhatsApp. Check them before deciding.</p>
      <a href={customerWhatsApp(order.phone, order.number)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-[#188046] underline">
        <Icon name="chat" className="h-4 w-4" /> Chat with {order.name.split(' ')[0]} on WhatsApp ({order.phone})
      </a>
      <label className="label mt-4" htmlFor="ret-note">Note for the customer</label>
      <textarea id="ret-note" rows={2} maxLength={1000} className="input" placeholder="e.g. A replacement in size M is on its way." value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" icon="check" loading={busy === 'return-approved'} onClick={() => decide('approved')}>{status === 'approved' ? 'Save note' : 'Approve'}</Button>
        <Button size="sm" variant="secondary" loading={busy === 'return-rejected'} onClick={() => decide('rejected')}>{status === 'rejected' ? 'Save note' : 'Reject'}</Button>
      </div>
      {req.decided_at && <p className="mt-2 text-xs text-stone-500">Decided {dateTime(req.decided_at)}. Arrange the replacement or refund with the customer.</p>}
    </section>
  )
}
