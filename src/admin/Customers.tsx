import { useState } from 'react'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { CustomerRow, Page } from '../types'

/** Users > Customers: every shop account, newest first */
export default function Customers() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const { data: d, error } = useApi<Page<CustomerRow>>('/api/admin/customers', { q, page })
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">Shoppers who made an account on the store{d ? ` · ${d.total} in all` : ''}. Guests who checked out without one aren't here.</p>
        <input className="input max-w-xs" placeholder="Name, email or phone" aria-label="Search customers" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
      </div>
      {error ? <Alert>{error.message}</Alert> : !d ? <Loading /> : !d.items.length ? <div className="card"><Empty icon="user" title={q ? 'No customer matches' : 'No customer accounts yet'} /></div> : (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Customer</th><th className="th">Phone</th><th className="th">City</th><th className="th">Email</th><th className="th text-right">Orders</th><th className="th">Joined</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {d.items.map((c) => (
                  <tr key={c.id}>
                    <td className="td"><p className="font-medium">{c.name}</p><p className="text-xs text-stone-500">{c.email}</p></td>
                    <td className="td whitespace-nowrap">{c.phone || '—'}</td>
                    <td className="td">{[c.city, c.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="td">{c.email_verified
                      ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">Confirmed</span>
                      : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Not confirmed</span>}</td>
                    <td className="td text-right tabular-nums">{c.orders}</td>
                    <td className="td whitespace-nowrap text-stone-600">{dateTime(c.created_at).split(',')[0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.total > d.page_size && (
            <div className="mt-4 flex items-center justify-end gap-2 text-sm">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page} of {Math.ceil(d.total / d.page_size)}</span>
              <Button size="sm" variant="secondary" disabled={page * d.page_size >= d.total} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
