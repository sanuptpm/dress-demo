import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Barcode from '../components/Barcode'
import { Alert, Button, Empty, Loading } from '../components/ui'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { Iso, OrderStatus, Paise } from '../types'
import { PageTitle } from './AdminLayout'

/** GET /api/admin/shipping-labels (routers/admin.py shipping_labels) */
export interface LabelStore { name: string; legal_name: string; address: string; phone: string; state: string }
export interface ParcelOrder {
  id: number; number: string; status: OrderStatus; paid_at: Iso | null; name: string; phone: string
  address1: string; address2: string; city: string; state: string; pincode: string; courier: string; tracking_number: string; total: Paise
  items: { name: string; size: string; qty: number }[]
}
interface ShippingLabelsData { store: LabelStore; labels: ParcelOrder[] }

/** A6 labels four to an A4 sheet (cut along the lines), or 4 × 6 inch labels on a thermal label printer */
export type SheetKind = 'a4' | 'thermal'
export const PARCEL_SHEETS: Record<SheetKind, { label: string; page: string; w: string; h: string; cols: number }> = {
  a4: { label: 'A4 sheet · 4 labels', page: 'A4', w: '105mm', h: '148mm', cols: 2 },
  thermal: { label: 'Label printer · 4 × 6 in', page: '100mm 150mm', w: '100mm', h: '150mm', cols: 1 },
}
const MAX_ITEMS = 5

/** Where the parcel goes, written as couriers expect: city, state and PIN on the last lines */
export const addressLines = (o: Pick<ParcelOrder, 'address1' | 'address2' | 'city' | 'state'>): string[] => [o.address1, o.address2, [o.city, o.state].filter(Boolean).join(', ')].filter(Boolean)

export function ParcelLabel({ o, store, sheet }: { o: ParcelOrder; store: LabelStore; sheet: SheetKind }) {
  const pieces = o.items.reduce((n, i) => n + i.qty, 0)
  const from = store.legal_name || store.name
  return (
    <article className="flex flex-col overflow-hidden bg-white p-[5mm] text-[10pt] leading-snug text-black outline outline-1 -outline-offset-1 outline-dashed outline-stone-300 print:outline-stone-400"
      style={{ width: PARCEL_SHEETS[sheet].w, height: PARCEL_SHEETS[sheet].h, breakInside: 'avoid', pageBreakAfter: sheet === 'thermal' ? 'always' : 'auto' }}
      aria-label={`Address label for order ${o.number}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[8pt] font-bold uppercase tracking-[0.2em]">Ship to</p>
        <p className="border-2 border-black px-2 py-0.5 text-[9pt] font-bold uppercase tracking-wide">Prepaid</p>
      </div>
      <p className="mt-1 text-[15pt] font-bold leading-tight">{o.name}</p>
      {addressLines(o).map((l, i) => <p key={i} className="break-words">{l}</p>)}
      <p className="mt-1 text-[20pt] font-extrabold leading-none tracking-wider">PIN {o.pincode}</p>
      <p className="mt-1.5 text-[11pt]">Phone <b className="tracking-wide">{o.phone}</b></p>

      <div className="mt-[3mm] flex items-end justify-between gap-3 border-t-2 border-black pt-[2.5mm]">
        <div className="min-w-0 text-[9pt]">
          <p className="text-[12pt] font-bold">Order #{o.number}</p>
          <p>{o.paid_at && dateTime(o.paid_at).split(',')[0]} · {pieces} piece{pieces === 1 ? '' : 's'}</p>
        </div>
        <Barcode value={o.number} height={34} className="h-[13mm] w-[38mm] shrink-0 [&_svg]:h-[10mm]" />
      </div>

      {o.tracking_number && (
        <div className="mt-[2mm] border-t border-black pt-[2mm] text-center">
          <p className="text-[9pt]"><b>{o.courier}</b> · AWB {o.tracking_number}</p>
          <Barcode value={o.tracking_number} height={34} showText={false} className="mx-auto h-[11mm] w-[70mm]" />
        </div>
      )}

      <div className="mt-[2mm] min-h-0 flex-1 border-t border-black pt-[1.5mm] text-[8pt] leading-tight">
        <p className="font-bold uppercase tracking-wide">Contents</p>
        {o.items.slice(0, MAX_ITEMS).map((i, k) => <p key={k} className="truncate">{i.qty} × {i.name} · {i.size}</p>)}
        {o.items.length > MAX_ITEMS && <p>+ {o.items.length - MAX_ITEMS} more</p>}
      </div>

      <div className="mt-[2mm] border-t-2 border-black pt-[1.5mm] text-[8pt] leading-tight">
        <p><span className="font-bold uppercase tracking-wide">From · if undelivered return to</span></p>
        <p className="font-semibold">{from}</p>
        {store.address && <p className="line-clamp-2 whitespace-pre-line">{store.address}</p>}
        {store.phone && <p>Phone {store.phone}</p>}
      </div>
    </article>
  )
}

/**
 * Address labels for parcels: /admin/shipping-labels?ids=4,7 (those orders) or ?status=paid (everything to ship).
 * ?print=1 opens the print window as soon as they're ready.
 */
export default function ShippingLabels() {
  const [params, setParams] = useSearchParams()
  const [sheet, setSheet] = useState<SheetKind>(params.get('sheet') === 'thermal' ? 'thermal' : 'a4')
  const query: { status?: string; ids?: string } = params.get('status') === 'paid' ? { status: 'paid' } : { ids: params.get('ids') || '' }
  const { data, error } = useApi<ShippingLabelsData>('/api/admin/shipping-labels', query)
  const [autoPrint] = useState(() => params.get('print') === '1')
  useEffect(() => {
    const p = new URLSearchParams(params)
    p.set('sheet', sheet); p.delete('print')
    if (p.toString() !== params.toString()) setParams(p, { replace: true })
  }, [sheet])
  useEffect(() => { if (autoPrint && data?.labels.length) setTimeout(() => window.print(), 300) }, [autoPrint, data])

  if (error) return <Alert>{error.message}</Alert>
  if (!data) return <Loading />
  const s = PARCEL_SHEETS[sheet]
  const n = data.labels.length
  return (
    <>
      <style>{`@media print { @page { size: ${s.page}; margin: 0; } }`}</style>
      <div className="space-y-4 print:hidden">
        <PageTitle title="Address labels" subtitle={query.status ? 'Every paid order that is still to ship.' : 'Stick one on each parcel. Couriers read the PIN code and phone number first.'}
          actions={<>
            <div className="flex rounded-full border border-stone-300 bg-white p-0.5 text-sm">
              {(Object.entries(PARCEL_SHEETS) as [SheetKind, (typeof PARCEL_SHEETS)[SheetKind]][]).map(([k, v]) => <button key={k} type="button" aria-pressed={sheet === k} onClick={() => setSheet(k)} className={`rounded-full px-3 py-1.5 ${sheet === k ? 'bg-ink text-white' : ''}`}>{v.label}</button>)}
            </div>
            <Button icon="printer" disabled={!n} onClick={() => window.print()}>Print {n} label{n === 1 ? '' : 's'}</Button>
          </>} />
        {!data.store.address && <Alert tone="warn">Your shop's address is empty, so labels have no return address. Add it in <Link className="underline" to="/admin/settings">Settings</Link>.</Alert>}
        {sheet === 'a4' && <p className="text-xs text-stone-500">Four A6 labels on each A4 page: print on A4 sticker paper (4 per sheet) or plain paper and cut along the lines. Choose “Actual size” / 100%, no headers or margins.</p>}
        {sheet === 'thermal' && <p className="text-xs text-stone-500">For thermal label printers with 4 × 6 inch (100 × 150 mm) labels: pick the label printer and that paper size in the print window.</p>}
      </div>
      {!n ? <div className="card mt-6 print:hidden"><Empty icon="truck" title="No labels to print">Only paid online orders get address labels. <Link className="underline" to="/admin/orders?status=paid">Orders to ship</Link></Empty></div> : (
        <div className="card mt-6 w-fit max-w-full overflow-x-auto p-4 print:mt-0 print:overflow-visible print:rounded-none print:border-0 print:p-0">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${s.cols}, ${s.w})` }}>
            {data.labels.map((o) => <ParcelLabel key={o.id} o={o} store={data.store} sheet={sheet} />)}
          </div>
        </div>
      )}
    </>
  )
}
