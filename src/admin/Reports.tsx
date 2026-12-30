import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { download as downloadFile } from '../lib/api'
import { DEPARTMENTS } from '../lib/departments'
import { dateOnly, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import { PRESETS, presetRange, reportCsv, type SalesReport, type SalesTotals } from '../lib/reports'
import type { Department, Paise } from '../types'
import { PageTitle } from './AdminLayout'

/** GET /api/admin/reports/sales (routers/reports.py build_report, without the invoices); amounts in paise */
interface Sold { orders: number; net_sales: Paise }
interface Report extends SalesReport {
  totals: SalesTotals & { gst: Paise; pieces_without_cost: number }
  purchases: { count: number; total: Paise }
  channels: (Sold & { channel: string })[]
  payments: (Sold & { method: string })[]
  staff?: (Sold & { name: string })[]
  products: { product_id: number | null; name: string; pieces: number; net_sales: Paise; taxable: Paise; cost: Paise }[]
  categories: { department: Department | ''; category: string; pieces: number; net_sales: Paise }[]
}
type Day = Report['days'][number]

const PAY: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card (POS)', online: 'Online (Razorpay)' }
const CHANNEL: Record<string, string> = { online: 'Online store', store: 'Shop counter' }
const depLabel = (k: string) => DEPARTMENTS.find((d) => d.key === k)?.label || 'No department'

function Tile({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone || ''}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-stone-500">{note}</p>}
    </div>
  )
}

/** Net sales by day: one series, so one colour, no legend; hover (or focus) a bar for its numbers */
function DailyBars({ days }: { days: Day[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...days.map((d) => d.net_sales), 1)
  const h = hover == null ? undefined : days[hover]
  return (
    <div className="card p-5">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Net sales by day</h2>
        <p className="text-sm text-stone-500" aria-live="polite">{h ? <>{dateOnly(h.date)} · <b className="text-ink">{money(h.net_sales)}</b> · {h.orders} order{h.orders === 1 ? '' : 's'}, {h.pieces} pc</> : `Best day ${money(max === 1 ? 0 : max)}`}</p>
      </div>
      <div className="flex h-48 items-end gap-[2px] border-b border-stone-300" onMouseLeave={() => setHover(null)}>
        {days.map((d, i) => (
          <button key={d.date} type="button" className="group flex h-full min-w-0 flex-1 items-end focus:outline-none" aria-label={`${dateOnly(d.date)}: ${money(d.net_sales)}`}
            onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
            <span className={`block w-full max-w-10 mx-auto rounded-t-[4px] transition-colors ${hover === i ? 'bg-clay-700' : 'bg-clay-500'}`}
              style={{ height: d.net_sales ? `${Math.max((d.net_sales / max) * 100, 1.5)}%` : 0 }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-stone-500"><span>{dateOnly(days[0].date)}</span>{days.length > 1 && <span>{dateOnly(days[days.length - 1].date)}</span>}</div>
    </div>
  )
}

function Table({ title, head, rows, empty = 'Nothing sold' }: { title: string; head: string[]; rows: ReactNode[][]; empty?: string }) {
  return (
    <div className="card overflow-x-auto">
      <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">{title}</h2>
      {!rows.length ? <p className="px-4 py-6 text-sm text-stone-500">{empty}</p> : (
        <table className="w-full text-sm">
          <thead className="bg-stone-50"><tr>{head.map((x, i) => <th key={x} className={`th ${i ? 'text-right' : ''}`}>{x}</th>)}</tr></thead>
          <tbody className="divide-y divide-stone-100">{rows.map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i} className={`td ${i ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </div>
  )
}

export default function Reports() {
  const [params, setParams] = useSearchParams()
  const preset = params.get('p') || (params.get('start') ? '' : 'month')
  const [start, end] = presetRange(preset) || [params.get('start') || '', params.get('end') || '']
  const r = useApi<Report>('/api/admin/reports/sales', { start, end })
  const choose = (p: string) => setParams(p ? { p } : { start, end }, { replace: true })
  const setDay = (k: 'start' | 'end', v: string) => v && setParams({ start, end, [k]: v }, { replace: true })
  const download = () => {
    if (!r.data) return
    const url = URL.createObjectURL(new Blob(['﻿' + reportCsv(r.data)], { type: 'text/csv;charset=utf-8' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `sales-${start}-to-${end}.csv` })
    a.click()
    URL.revokeObjectURL(url)
  }
  const [excel, setExcel] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  const downloadExcel = async () => {
    setExcel({ busy: true, error: null })
    try { await downloadFile('/api/admin/reports/sales.xlsx', { start, end }, `sales-${start}-to-${end}.xlsx`); setExcel({ busy: false, error: null }) }
    catch (e) { setExcel({ busy: false, error: (e as Error).message }) }
  }
  const d = r.data
  const t = d?.totals
  return (
    <>
      <PageTitle title="Sales report" subtitle="Paid orders, online and at the counter. Prices include GST; profit is the sale value before GST, less the cost price."
        actions={d && <>
          <Button variant="secondary" onClick={download}>CSV</Button>
          <Button icon="upload" loading={excel.busy} onClick={downloadExcel}>Download Excel</Button>
        </>} />
      {excel.error && <Alert className="mb-4">{excel.error}</Alert>}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        {PRESETS.map(([k, label]) => <button key={k} type="button" aria-pressed={preset === k} onClick={() => choose(k)} className={`rounded-full border px-3 py-1.5 text-sm ${preset === k ? 'border-ink bg-ink text-white' : 'border-stone-300 bg-white hover:border-ink'}`}>{label}</button>)}
        <span className="ml-1 flex items-center gap-2 text-sm">
          <input type="date" className="input h-9 w-auto py-1" aria-label="From" value={start} max={end} onChange={(e) => setDay('start', e.target.value)} />
          to
          <input type="date" className="input h-9 w-auto py-1" aria-label="To" value={end} min={start} onChange={(e) => setDay('end', e.target.value)} />
        </span>
      </div>
      {r.error ? <Alert>{r.error.message}</Alert> : !d || !t ? <Loading /> : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label="Net sales" value={money(t.net_sales)} note={`${t.orders} order${t.orders === 1 ? '' : 's'} · ${t.pieces} piece${t.pieces === 1 ? '' : 's'}`} />
            <Tile label="GST collected" value={money(t.gst)} note={`CGST ${money(t.cgst)} · SGST ${money(t.sgst)} · IGST ${money(t.igst)}`} />
            <Tile label="Gross profit" value={money(t.gross_profit)} tone={t.gross_profit < 0 ? 'text-red-700' : ''} note={`Cost of goods ${money(t.cost)}`} />
            <Tile label="Purchases" value={money(d.purchases.total)} note={`${d.purchases.count} bill${d.purchases.count === 1 ? '' : 's'} from suppliers`} />
          </div>
          {t.pieces_without_cost > 0 && <Alert tone="warn">{t.pieces_without_cost} piece{t.pieces_without_cost === 1 ? '' : 's'} sold had no cost price, so the profit is higher than it really is. Enter purchases (or a cost on the product's sizes) to fix it from now on.</Alert>}
          {!t.orders ? <div className="card"><Empty icon="chart" title="No sales in this period" /></div> : (
            <>
              {d.days.length > 1 && <DailyBars days={d.days} />}
              <div className="grid gap-6 lg:grid-cols-2">
                <Table title="Where it sold" head={['Channel', 'Orders', 'Net sales']} rows={d.channels.map((c) => [CHANNEL[c.channel] || c.channel, c.orders, money(c.net_sales)])} />
                <Table title="How it was paid" head={['Payment', 'Orders', 'Net sales']} rows={d.payments.map((p) => [PAY[p.method] || p.method, p.orders, money(p.net_sales)])} />
                {!!d.staff?.length && <Table title="Counter sales by staff" head={['Billed by', 'Bills', 'Net sales']} rows={d.staff.map((s) => [s.name, s.orders, money(s.net_sales)])} />}
                <Table title="Best sellers" head={['Product', 'Pieces', 'Net sales', 'Profit']} rows={d.products.map((p) => [p.name, p.pieces, money(p.net_sales), p.cost ? money(p.taxable - p.cost) : '—'])} />
                <Table title="By category" head={['Category', 'Pieces', 'Net sales']} rows={d.categories.map((c) => [`${depLabel(c.department)} · ${c.category || 'Other'}`, c.pieces, money(c.net_sales)])} />
              </div>
              <Table title="GST by rate (for your GST return)" head={['Rate', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total tax']}
                rows={d.gst_rates.map((g) => [`${g.rate}%`, money(g.taxable), money(g.cgst), money(g.sgst), money(g.igst), money(g.cgst + g.sgst + g.igst)])} />
              <p className="text-xs text-stone-500">Gross sales {money(t.gross)} − discounts {money(t.discount)} + shipping {money(t.shipping)} = net sales {money(t.net_sales)}. Cancelled and unpaid orders are left out.</p>
            </>
          )}
        </div>
      )}
    </>
  )
}
