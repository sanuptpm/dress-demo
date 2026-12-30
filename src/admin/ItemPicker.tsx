import { useEffect, useRef, useState } from 'react'
import ScanBox, { type ScanBoxHandle } from '../components/ScanBox'
import { api, type ApiError } from '../lib/api'
import { money } from '../lib/format'
import type { StockRow } from '../types'

/**
 * Find a size to add: scan its barcode (USB scanner or camera), or search by name and pick it.
 * onPick receives a stock row. allowSoldOut: purchases add stock to sold-out sizes too.
 */
export default function ItemPicker({ onPick, allowSoldOut = false }: { onPick: (row: StockRow) => void; allowSoldOut?: boolean }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<StockRow[]>([])
  const [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null)
  const scan = useRef<ScanBoxHandle>(null)
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return }
    const ctrl = new AbortController()
    const t = setTimeout(() => api<StockRow[]>('/api/admin/stock', { params: { q }, signal: ctrl.signal }).then((r) => setHits(r.slice(0, 12))).catch(() => {}), 200)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [q])
  const pick = (row: StockRow) => {
    if (!allowSoldOut && row.stock_qty < 1) { setMsg({ bad: true, text: `${row.product_name} (${row.size}) is out of stock` }); return }
    setMsg({ text: `Added ${row.product_name} (${row.size})` })
    onPick(row)
  }
  const onScan = async (code: string) => {
    try { pick(await api<StockRow>(`/api/admin/scan/${encodeURIComponent(code)}`)) }
    catch (e) { setMsg({ bad: true, text: (e as ApiError).message }) }
  }
  return (
    <div className="space-y-3">
      <ScanBox ref={scan} onScan={onScan} />
      <div className="relative">
        <input className="input" placeholder="…or search by product name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        {hits.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-lg">
            {hits.map((r) => (
              <li key={r.variant_id}>
                <button type="button" onClick={() => { pick(r); setQ(''); scan.current?.focus() }} disabled={!allowSoldOut && r.stock_qty < 1}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-sand disabled:opacity-40">
                  <span className="h-10 w-8 shrink-0 overflow-hidden rounded bg-sand">{r.image && <img src={r.image} alt="" className="h-full w-full object-cover" />}</span>
                  <span className="flex-1"><span className="font-medium">{r.product_name}</span> · {r.size}<span className="block text-xs text-stone-500">{r.barcode} · {r.stock_qty} in stock</span></span>
                  <span className="tabular-nums">{money(r.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {msg && <p className={`text-sm ${msg.bad ? 'text-red-700' : 'text-emerald-700'}`} role="status">{msg.text}</p>}
    </div>
  )
}
