import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { useAdmin } from '../context/AdminAuth'
import { dateTime, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { Iso, Paise } from '../types'
import { PageTitle } from './AdminLayout'
import { billUrl } from './Counter'
import { appUrl } from '../lib/appUrl'

/** GET /api/admin/sales (routers/counter.py day_sales) */
interface DaySale { id: number; number: string; paid_at: Iso | null; total: Paise; name: string; payment_method: string; sold_by: string; pieces: number }
interface DaySales { date: string; count: number; total: Paise; by_method: Record<string, Paise>; sales: DaySale[] }

const PAY: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card (POS)' }
const time = (d: Iso | null) => dateTime(d).split(', ').pop()

/** Today's counter bills: your own (to reprint and to count the cash drawer), or everyone's for an admin */
export default function TodaySales() {
  const { role } = useAdmin()
  const [everyone, setEveryone] = useState(false)
  const { data: d, error } = useApi<DaySales>('/api/admin/sales', { everyone: everyone || undefined })
  return (
    <>
      <PageTitle title="Today's bills" subtitle={everyone ? 'Every counter sale today.' : 'The counter sales you made today: reprint a bill, or count your cash.'}
        actions={<>
          {role === 'admin' && (
            <div className="flex rounded-full border border-stone-300 bg-white p-0.5 text-sm">
              {([[false, 'Mine'], [true, 'Everyone']] as const).map(([v, label]) => <button key={label} type="button" aria-pressed={everyone === v} onClick={() => setEveryone(v)} className={`rounded-full px-3 py-1.5 ${everyone === v ? 'bg-ink text-white' : ''}`}>{label}</button>)}
            </div>
          )}
          <Link to="/admin/counter"><Button icon="plus">New sale</Button></Link>
        </>} />
      {error ? <Alert>{error.message}</Alert> : !d ? <Loading /> : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">Bills</p><p className="mt-1 text-2xl font-semibold tabular-nums">{d.count}</p></div>
            <div className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">Total</p><p className="mt-1 text-2xl font-semibold tabular-nums">{money(d.total)}</p></div>
            {['cash', 'upi', 'card'].map((m) => d.by_method[m] ? (
              <div key={m} className="card p-4"><p className="text-xs uppercase tracking-wide text-stone-500">{PAY[m]}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{money(d.by_method[m])}</p></div>
            ) : null)}
          </div>
          {!d.sales.length ? <div className="card"><Empty icon="receipt" title="No bills yet today"><Link to="/admin/counter" className="underline">Start a counter sale</Link></Empty></div> : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Bill</th><th className="th">Time</th><th className="th">Customer</th>{everyone && <th className="th">Billed by</th>}<th className="th">Paid by</th><th className="th text-right">Pieces</th><th className="th text-right">Total</th><th className="th" /></tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {d.sales.map((s) => (
                    <tr key={s.id}>
                      <td className="td font-medium">#{s.number}</td>
                      <td className="td whitespace-nowrap text-stone-600">{time(s.paid_at)}</td>
                      <td className="td">{s.name}</td>
                      {everyone && <td className="td">{s.sold_by || '—'}</td>}
                      <td className="td">{PAY[s.payment_method] || s.payment_method}</td>
                      <td className="td text-right tabular-nums">{s.pieces}</td>
                      <td className="td text-right font-medium tabular-nums">{money(s.total)}</td>
                      <td className="td text-right"><Button size="sm" variant="secondary" icon="printer" onClick={() => window.open(appUrl(billUrl(s.id)), '_blank', 'noopener')}>Reprint</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  )
}
