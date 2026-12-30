import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Barcode from '../components/Barcode'
import { Alert, Button, Loading } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { labelsQuery, parseLabels } from '../lib/counter'
import { money } from '../lib/format'
import { useApi } from '../lib/hooks'
import ItemPicker from './ItemPicker'
import { PageTitle } from './AdminLayout'
import type { StockRow } from '../types'

type SheetKind = 'a4' | 'roll'
interface Line { row: StockRow; qty: number }
type LabelRow = StockRow & { key: string }

/** Label sheets: A4 with 24 labels (3 × 8, 70 × 37 mm) or a label printer roll (50 × 25 mm, one per label) */
export const SHEETS: Record<SheetKind, { label: string; page: string; margin: string; w: string; h: string; cols: number }> = {
  a4: { label: 'A4 sheet · 24 labels', page: 'A4', margin: '8mm 0', w: '70mm', h: '37mm', cols: 3 },
  roll: { label: 'Label printer · 50 × 25 mm', page: '50mm 25mm', margin: '0', w: '50mm', h: '25mm', cols: 1 },
}

/** One label for each piece: lines like { row, qty } become qty copies of the row */
export const expandLabels = (lines: Line[]): LabelRow[] => lines.flatMap((l) => Array.from({ length: l.qty }, (_, i) => ({ ...l.row, key: `${l.row.variant_id}-${i}` })))

function Label({ r, sheet, storeName }: { r: LabelRow; sheet: SheetKind; storeName: string }) {
  const roll = sheet === 'roll'
  return (
    <div className="flex flex-col overflow-hidden bg-white outline outline-1 -outline-offset-1 outline-stone-200 print:outline-none px-[2.5mm] py-[1.5mm] text-black" style={{ width: SHEETS[sheet].w, height: SHEETS[sheet].h, breakInside: 'avoid', pageBreakAfter: roll ? 'always' : 'auto' }}>
      <div className="flex items-baseline justify-between gap-1 text-[7pt] leading-tight">
        <span className="truncate font-semibold uppercase tracking-wide">{storeName}</span>
        <span className="shrink-0 font-bold">Size {r.size}</span>
      </div>
      <div className="flex items-baseline justify-between gap-1 text-[7.5pt] leading-tight">
        <span className="truncate">{r.product_name}</span>
        <span className="shrink-0 font-bold">{money(r.price)}</span>
      </div>
      <Barcode value={r.barcode || ''} height={30} className="mt-[0.8mm] min-h-0 flex-1 [&_svg]:h-[calc(100%-9px)]" />
    </div>
  )
}

/** Print barcode labels for sizes: /admin/labels?v=12:3,15:1 (size 12 three times, size 15 once) */
export default function Labels() {
  const { store } = useStore()
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState<SheetKind>(params.get('sheet') === 'roll' ? 'roll' : 'a4')
  const stock = useApi<StockRow[]>('/api/admin/stock')
  const wanted = useMemo(() => parseLabels(params.get('v')), [params])
  const [lines, setLines] = useState<Line[] | null>(null)
  useEffect(() => {
    if (!stock.data || lines) return
    const byId = new Map(stock.data.map((r) => [r.variant_id, r]))
    setLines(wanted.map((w) => ({ row: byId.get(w.variant_id), qty: w.qty })).filter((l): l is Line => !!l.row?.barcode))
  }, [stock.data, wanted, lines])
  useEffect(() => {   // keep the link in step, so it can be bookmarked or reopened
    if (!lines) return
    const p = new URLSearchParams(params)
    const v = labelsQuery(lines.map((l) => ({ variant_id: l.row.variant_id, qty: l.qty })))
    if (v) p.set('v', v); else p.delete('v')
    p.set('sheet', sheet)
    if (p.toString() !== params.toString()) setParams(p, { replace: true })
  }, [lines, sheet])
  if (stock.error) return <Alert>{stock.error.message}</Alert>
  if (!lines) return <Loading />
  const add = (row: StockRow) => setLines((ls) => !ls ? ls : ls.some((l) => l.row.variant_id === row.variant_id)
    ? ls.map((l) => (l.row.variant_id === row.variant_id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { row, qty: 1 }])
  const setQty = (id: number, qty: number) => setLines((ls) => ls && ls.map((l) => (l.row.variant_id === id ? { ...l, qty } : l)).filter((l) => l.qty > 0))
  const labels = expandLabels(lines)
  const s = SHEETS[sheet]
  return (
    <>
      <style>{`@media print { @page { size: ${s.page}; margin: ${s.margin}; } }`}</style>
      <div className="space-y-4 print:hidden">
        <PageTitle title="Barcode labels" subtitle="Scan or search the sizes to label, or tick them on the Stock page, then print."
          actions={<>
            <div className="flex rounded-full border border-stone-300 bg-white p-0.5 text-sm">
              {(Object.entries(SHEETS) as [SheetKind, (typeof SHEETS)[SheetKind]][]).map(([k, v]) => <button key={k} type="button" aria-pressed={sheet === k} onClick={() => setSheet(k)} className={`rounded-full px-3 py-1.5 ${sheet === k ? 'bg-ink text-white' : ''}`}>{v.label}</button>)}
            </div>
            <Button icon="printer" disabled={!labels.length} onClick={() => window.print()}>Print {labels.length} label{labels.length === 1 ? '' : 's'}</Button>
          </>} />
        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <div className="card p-4"><p className="mb-2 text-sm font-medium">Add a size</p><ItemPicker onPick={add} allowSoldOut /></div>
          <div className="card divide-y divide-stone-100">
            {!lines.length ? <p className="p-6 text-center text-sm text-stone-500">Scan or search for the sizes to label, or tick them on the Stock page.</p> : lines.map(({ row, qty }) => (
              <div key={row.variant_id} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="flex-1"><span className="font-medium">{row.product_name}</span> · {row.size}<span className="block font-mono text-xs text-stone-500">{row.barcode}</span></span>
                <label className="flex items-center gap-2 text-stone-500">Labels
                  <input className="input h-8 w-16 text-center tabular-nums" inputMode="numeric" value={qty} aria-label={`Labels for ${row.product_name} ${row.size}`}
                    onChange={(e) => setQty(row.variant_id, Math.min(parseInt(e.target.value.replace(/\D/g, ''), 10) || 0, 500))} /></label>
                <button type="button" onClick={() => setQty(row.variant_id, row.stock_qty || 1)} className="text-xs text-stone-500 underline" title="One label for every piece in stock">= stock ({row.stock_qty})</button>
              </div>
            ))}
          </div>
        </div>
        {sheet === 'a4' && <p className="text-xs text-stone-500">For A4 sticker sheets of 24 (3 × 8, about 70 × 37 mm). In the print window choose “Actual size” / scale 100%, no headers.</p>}
        {sheet === 'roll' && <p className="text-xs text-stone-500">For thermal label printers with 50 × 25 mm labels: pick the label printer and that paper size in the print window.</p>}
      </div>
      {labels.length > 0 && (
        <div className="card mt-6 w-fit max-w-full overflow-x-auto p-4 print:mt-0 print:overflow-visible print:rounded-none print:border-0 print:p-0">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${s.cols}, ${s.w})` }}>
            {labels.map((r) => <Label key={r.key} r={r} sheet={sheet} storeName={store?.store_name || ''} />)}
          </div>
        </div>
      )}
    </>
  )
}
