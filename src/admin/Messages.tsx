import { Alert, Button, Empty, Loading } from '../components/ui'
import { api } from '../lib/api'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import { PageTitle } from './AdminLayout'
import type { Message } from '../types'

export default function Messages() {
  const list = useApi<Message[]>('/api/admin/messages')
  const rows = list.data || []
  const mark = async (m: Message, read: boolean) => {
    const r = await api<Message>(`/api/admin/messages/${m.id}/read`, { method: 'POST', params: { read } })
    list.setData(rows.map((x) => (x.id === m.id ? r : x)))
  }
  const remove = async (m: Message) => {
    if (!window.confirm(`Delete the message from ${m.name}?`)) return
    await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' })
    list.setData(rows.filter((x) => x.id !== m.id))
  }
  return (
    <>
      <PageTitle title="Messages" subtitle="From the contact form" />
      {list.error ? <Alert>{list.error.message}</Alert> : !list.data ? <Loading /> : !list.data.length ? <div className="card"><Empty icon="inbox" title="No messages yet" /></div> : (
        <ul className="space-y-3">
          {list.data.map((m) => (
            <li key={m.id} className={`card p-5 ${m.is_read ? '' : 'border-l-4 border-l-clay-600'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{m.name}{!m.is_read && <span className="ml-2 rounded bg-clay-600 px-1.5 py-0.5 text-[11px] text-white">New</span>}</p>
                  <p className="text-sm text-stone-500">
                    <a href={`mailto:${m.email}?subject=${encodeURIComponent('Re: your message')}`} className="underline">{m.email}</a>
                    {m.phone && <> · <a href={`tel:${m.phone}`} className="underline">{m.phone}</a></>}
                    {m.order_number && <> · Order #{m.order_number}</>}
                  </p>
                </div>
                <span className="text-xs text-stone-400">{dateTime(m.created_at)}</span>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm text-stone-700">{m.message}</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => mark(m, !m.is_read)}>{m.is_read ? 'Mark unread' : 'Mark read'}</Button>
                <Button size="sm" variant="dangerGhost" onClick={() => remove(m)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
