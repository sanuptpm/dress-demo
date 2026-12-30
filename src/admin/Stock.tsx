import { Fragment, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { labelsQuery } from '../lib/counter'
import { api } from '../lib/api'
import { DEPARTMENTS, groupStock } from '../lib/departments'
import { useApi } from '../lib/hooks'
import type { StockRow } from '../types'
import { PageTitle } from './AdminLayout'

function Adjust({ row, onDone }: { row: StockRow; onDone: (row: StockRow) => void }) {
  const [n, setN] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async (sign: 1 | -1) => {
    const change = sign * (parseInt(n, 10) || 0)
    if (!change) return
    setBusy(true); setError(null)
    try {
      onDone(await api<StockRow>(`/api/admin/variants/${row.variant_id}/adjust`, { method: 'POST', body: { change, reason: sign > 0 ? 'restock' : 'adjust' } }))
      setN('')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div>
      <div className="flex items-center justify-end gap-1">
        <button type="button" disabled={busy || !n} onClick={() => go(-1)} className="h-9 rounded-lg border border-stone-300 px-3 text-sm hover:border-ink disabled:opacity-40">− Remove</button>
        <input className="input h-9 w-16 text-center tabular-nums" inputMode="numeric" placeholder="0" aria-label={`Quantity for ${row.product_name} ${row.size}`} value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        <button type="button" disabled={busy || !n} onClick={() => go(1)} className="h-9 rounded-lg bg-ink px-3 text-sm text-white hover:bg-stone-800 disabled:opacity-40">+ Add</button>
      </div>
      {error && <p className="mt-1 text-right text-xs text-red-700">{error}</p>}
    </div>
  )
}

export default function Stock() {
  const [params, setParams] = useSearchParams()
  const low = params.get('low') === '1'
  const department = params.get('department') || ''
  const category = params.get('category') || ''
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<number>>(() => new Set())
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const list = useApi<StockRow[]>('/api/admin/stock', { low: low || undefined, q, department })
  const setParam = (k: string, v: string) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v); else p.delete(k)
    if (k === 'department') p.delete('category')
    setParams(p, { replace: true })
  }
  const update = (row: StockRow) => list.setData((list.data || []).map((r) => (r.variant_id === row.variant_id ? row : r)))
  // Categories of the chosen department, from the sizes listed (hidden products' categories included)
  const categories = useMemo(() => [...new Set((list.data || []).map((r) => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [list.data])
  const rows = (list.data || []).filter((r) => !category || r.category.toLowerCase() === category.toLowerCase())
  const groups = groupStock(rows)
  // One label for each piece in stock (at least one), for the ticked sizes
  const labelLink = `/admin/labels?v=${labelsQuery((list.data || []).filter((r) => picked.has(r.variant_id)).map((r) => ({ variant_id: r.variant_id, qty: Math.max(r.stock_qty, 1) })))}`
  const allShown = rows.length > 0 && rows.every((r) => picked.has(r.variant_id))
  return (
    <>
      <PageTitle title="Stock" subtitle="Add new stock when it arrives, or remove damaged pieces. Every change is recorded on the product's history. Tick sizes to print their barcode labels."
        actions={<>
          <Button to={labelLink} icon="barcode" variant={picked.size ? 'primary' : 'secondary'} aria-disabled={!picked.size} onClick={(e) => { if (!picked.size) e.preventDefault() }}>{picked.size ? `Print labels (${picked.size})` : 'Print labels'}</Button>
        </>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input max-w-xs" placeholder="Search, or scan a barcode" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto" value={department} onChange={(e) => setParam('department', e.target.value)} aria-label="Department">
          <option value="">All departments</option>{DEPARTMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}<option value="none">Department not set</option>
        </select>
        <select className="input w-auto" value={category} onChange={(e) => setParam('category', e.target.value)} aria-label="Category">
          <option value="">All categories</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={low} onChange={(e) => setParam('low', e.target.checked ? '1' : '')} /> Only 3 or fewer</label>
      </div>
      {list.error ? <Alert>{list.error.message}</Alert> : !list.data ? <Loading /> : !rows.length ? <div className="card"><Empty title={low ? 'Nothing is running low' : 'No sizes here'} /></div> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th w-8"><input type="checkbox" aria-label="Tick every size shown" checked={allShown} onChange={() => setPicked((s) => { const n = new Set(s); rows.forEach((r) => (allShown ? n.delete(r.variant_id) : n.add(r.variant_id))); return n })} /></th><th className="th">Product</th><th className="th">Size</th><th className="th text-right">In stock</th><th className="th text-right">Change</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {groups.map((g) => (
                <Fragment key={g.key}>
                  <tr className="bg-sand/50">
                    <th colSpan={5} scope="colgroup" className="px-4 py-2 text-left">
                      <span className={`font-semibold ${g.department ? '' : 'text-amber-700'}`}>{g.title}</span>
                      <span className="ml-2 font-normal text-stone-500">{g.pieces} piece{g.pieces === 1 ? '' : 's'} in {g.rows.length} size{g.rows.length === 1 ? '' : 's'}</span>
                    </th>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.variant_id} className={r.is_active ? '' : 'opacity-60'}>
                      <td className="td"><input type="checkbox" checked={picked.has(r.variant_id)} onChange={() => toggle(r.variant_id)} aria-label={`Label ${r.product_name} ${r.size}`} /></td>
                      <td className="td"><Link to={`/admin/products/${r.product_id}`} className="flex items-center gap-3 hover:underline">
                        <span className="h-10 w-8 shrink-0 overflow-hidden rounded bg-sand">{r.image && <img src={r.image} alt="" className="h-full w-full object-cover" />}</span>{r.product_name}{!r.is_active && <span className="text-xs text-stone-400">(hidden)</span>}
                      </Link></td>
                      <td className="td"><span className="font-medium">{r.size}</span>{r.barcode && <span className="block font-mono text-xs text-stone-500">{r.barcode}</span>}</td>
                      <td className={`td text-right text-base font-semibold tabular-nums ${r.stock_qty === 0 ? 'text-red-700' : r.stock_qty <= 3 ? 'text-amber-700' : ''}`}>{r.stock_qty}</td>
                      <td className="td"><Adjust row={r} onDone={update} /></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
