import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Alert, Button, Loading } from '../components/ui'
import { dateTime, money } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { Iso, OrderStatus, Paise } from '../types'

/** What GET /api/orders/{token}/invoice and /api/admin/orders/{id}/invoice send (services.invoice_payload) */
interface TaxSplit {
  cgst: Paise
  sgst: Paise
  igst: Paise
}
interface BillLine extends TaxSplit {
  description: string
  hsn: string
  qty: number
  unit_price: Paise   // tax included, before discount
  amount: Paise       // tax included, after this line's share of the discount
  rate: number
  taxable: Paise
}
interface RateRow extends TaxSplit {
  rate: number
  taxable: Paise
}
interface BillStore {
  name: string        // the legal name, or the store's name
  store_name: string
  gstin: string
  address: string
  state: string
  phone: string
  email: string
}
interface BillOrder {
  number: string
  channel: 'online' | 'store'
  payment_method: string
  payment_ref: string
  sold_by: string
  date: Iso           // paid, or else placed
  name: string
  phone: string
  email: string
  address: string
  city: string
  state: string
  pincode: string
  status: OrderStatus
}
interface Bill extends TaxSplit {
  store: BillStore
  order: BillOrder
  lines: BillLine[]
  by_rate: RateRow[]
  inter_state: boolean
  subtotal: Paise
  discount: Paise
  shipping: Paise
  taxable: Paise
  total: Paise
  total_in_words: string
}

const PAY: Record<string, string> = { cash: 'Cash', upi: 'UPI', card: 'Card (POS)', '': 'Online (Razorpay)' }
const paidBy = (o: BillOrder) => `${PAY[o.payment_method] ?? o.payment_method}${o.payment_ref ? ` · Ref ${o.payment_ref}` : ''}`
const pct = (r: number) => `${r}%`

/** GST columns: CGST + SGST within the state, IGST to other states */
function taxCells(row: TaxSplit, inter: boolean) {
  return inter ? [money(row.igst)] : [money(row.cgst), money(row.sgst)]
}

function A4({ b }: { b: Bill }) {
  const inter = b.inter_state
  const taxed = !!b.store.gstin
  return (
    <div className="mx-auto w-[210mm] max-w-full bg-white p-[12mm] text-[12px] leading-snug text-black print:w-auto print:p-0">
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
        <div>
          <p className="text-xl font-bold">{b.store.name}</p>
          {b.store.name !== b.store.store_name && <p>{b.store.store_name}</p>}
          <p className="whitespace-pre-line">{b.store.address}</p>
          <p>{[b.store.phone, b.store.email].filter(Boolean).join(' · ')}</p>
          {taxed && <p className="font-semibold">GSTIN: {b.store.gstin}</p>}
          {b.store.state && <p>State: {b.store.state}</p>}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold uppercase tracking-wide">{taxed ? 'Tax invoice' : 'Invoice'}</p>
          <p>Invoice no. <b>{b.order.number}</b></p>
          <p>Date: {dateTime(b.order.date)}</p>
          <p>{b.order.channel === 'store' ? 'Sold at the store' : 'Online order'}</p>
        </div>
      </header>
      <section className="grid grid-cols-2 gap-6 border-b border-black py-3">
        <div>
          <p className="font-semibold">Billed to</p>
          <p>{b.order.name}</p>
          {b.order.address && <p>{b.order.address}</p>}
          {b.order.city && <p>{b.order.city}, {b.order.state} {b.order.pincode}</p>}
          {b.order.phone && <p>Phone: {b.order.phone}</p>}
        </div>
        <div className="text-right">
          <p><span className="font-semibold">Place of supply:</span> {b.order.state || b.store.state || '—'}</p>
          <p><span className="font-semibold">Payment:</span> {paidBy(b.order)}</p>
          {b.order.sold_by && <p><span className="font-semibold">Billed by:</span> {b.order.sold_by}</p>}
        </div>
      </section>
      <table className="mt-3 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-1.5 pr-2">#</th><th className="pr-2">Item</th><th className="pr-2">HSN</th><th className="pr-2 text-right">Qty</th>
            <th className="pr-2 text-right">Rate</th><th className="pr-2 text-right">Taxable</th><th className="pr-2 text-right">GST</th>
            {inter ? <th className="pr-2 text-right">IGST</th> : <><th className="pr-2 text-right">CGST</th><th className="pr-2 text-right">SGST</th></>}
            <th className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {b.lines.map((ln, i) => (
            <tr key={i} className="border-b border-stone-300 align-top">
              <td className="py-1.5 pr-2">{i + 1}</td><td className="pr-2">{ln.description}</td><td className="pr-2">{ln.hsn || '—'}</td>
              <td className="pr-2 text-right">{ln.qty}</td><td className="pr-2 text-right">{money(ln.unit_price)}</td>
              <td className="pr-2 text-right">{money(ln.taxable)}</td><td className="pr-2 text-right">{pct(ln.rate)}</td>
              {taxCells(ln, inter).map((c, j) => <td key={j} className="pr-2 text-right">{c}</td>)}
              <td className="text-right font-medium">{money(ln.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex justify-between gap-8">
        <div className="flex-1">
          <p className="font-semibold">Tax summary</p>
          <table className="mt-1 w-full max-w-sm text-[11px]">
            <thead><tr className="border-b border-black text-left"><th>Rate</th><th className="text-right">Taxable</th>{inter ? <th className="text-right">IGST</th> : <><th className="text-right">CGST</th><th className="text-right">SGST</th></>}</tr></thead>
            <tbody>{b.by_rate.map((r) => <tr key={r.rate}><td>{pct(r.rate)}</td><td className="text-right">{money(r.taxable)}</td>{taxCells(r, inter).map((c, j) => <td key={j} className="text-right">{c}</td>)}</tr>)}</tbody>
          </table>
          <p className="mt-3"><span className="font-semibold">Amount in words:</span> {b.total_in_words}</p>
        </div>
        <dl className="w-64 space-y-0.5">
          <div className="flex justify-between"><dt>Items</dt><dd>{money(b.subtotal)}</dd></div>
          {b.discount > 0 && <div className="flex justify-between"><dt>Discount</dt><dd>− {money(b.discount)}</dd></div>}
          {b.shipping > 0 && <div className="flex justify-between"><dt>Shipping</dt><dd>{money(b.shipping)}</dd></div>}
          <div className="flex justify-between border-t border-stone-300 pt-1"><dt>Taxable value</dt><dd>{money(b.taxable)}</dd></div>
          {inter ? <div className="flex justify-between"><dt>IGST</dt><dd>{money(b.igst)}</dd></div>
            : <><div className="flex justify-between"><dt>CGST</dt><dd>{money(b.cgst)}</dd></div><div className="flex justify-between"><dt>SGST</dt><dd>{money(b.sgst)}</dd></div></>}
          <div className="flex justify-between border-t-2 border-black pt-1 text-base font-bold"><dt>Total</dt><dd>{money(b.total)}</dd></div>
        </dl>
      </div>
      <footer className="mt-10 flex items-end justify-between border-t border-stone-300 pt-3 text-[11px]">
        <p>Prices include GST. This is a computer-generated invoice.<br />Thank you for shopping with {b.store.store_name}.</p>
        <p className="text-right">For {b.store.name}<br /><br /><br />Authorised signatory</p>
      </footer>
    </div>
  )
}

function Receipt({ b }: { b: Bill }) {
  const inter = b.inter_state
  const items = b.lines.filter((ln) => ln.description !== 'Shipping' || ln.hsn !== '9965')
  return (
    <div className="mx-auto w-[72mm] bg-white p-[3mm] font-mono text-[11px] leading-tight text-black print:p-0">
      <div className="text-center">
        <p className="text-sm font-bold">{b.store.store_name}</p>
        {b.store.name !== b.store.store_name && <p>{b.store.name}</p>}
        <p className="whitespace-pre-line">{b.store.address}</p>
        {b.store.phone && <p>Ph: {b.store.phone}</p>}
        {b.store.gstin && <p>GSTIN: {b.store.gstin}</p>}
        <p className="mt-1 font-bold">{b.store.gstin ? 'TAX INVOICE' : 'BILL'}</p>
      </div>
      <div className="my-1 border-y border-dashed border-black py-1">
        <p>Bill: {b.order.number}</p>
        <p>{dateTime(b.order.date)}</p>
        {b.order.name && b.order.name !== 'Walk-in customer' && <p>{b.order.name}{b.order.phone && ` · ${b.order.phone}`}</p>}
      </div>
      {items.map((ln, i) => (
        <div key={i} className="mb-1">
          <p>{ln.description}</p>
          <p className="flex justify-between"><span>{ln.qty} × {money(ln.unit_price)}{ln.hsn && ` · HSN ${ln.hsn}`} · {pct(ln.rate)}</span><span>{money(ln.qty * ln.unit_price)}</span></p>
        </div>
      ))}
      <div className="border-t border-dashed border-black pt-1">
        <p className="flex justify-between"><span>Items</span><span>{money(b.subtotal)}</span></p>
        {b.discount > 0 && <p className="flex justify-between"><span>Discount</span><span>-{money(b.discount)}</span></p>}
        {b.shipping > 0 && <p className="flex justify-between"><span>Shipping</span><span>{money(b.shipping)}</span></p>}
        <p className="flex justify-between"><span>Taxable</span><span>{money(b.taxable)}</span></p>
        {inter ? <p className="flex justify-between"><span>IGST</span><span>{money(b.igst)}</span></p>
          : <><p className="flex justify-between"><span>CGST</span><span>{money(b.cgst)}</span></p><p className="flex justify-between"><span>SGST</span><span>{money(b.sgst)}</span></p></>}
        <p className="mt-1 flex justify-between border-t border-black pt-1 text-sm font-bold"><span>TOTAL</span><span>{money(b.total)}</span></p>
        <p>Paid by {paidBy(b.order)}</p>
        {b.order.sold_by && <p>Billed by {b.order.sold_by}</p>}
      </div>
      <p className="mt-2 border-t border-dashed border-black pt-1 text-center">Prices include GST<br />Thank you! Visit again</p>
    </div>
  )
}

/** A printable bill: the tax invoice (A4) or a till receipt (80 mm). ?print=1 opens the print window by itself. */
function BillView({ path, back, embedded = false }: { path: string; back: string; embedded?: boolean }) {
  const [params, setParams] = useSearchParams()
  const { data: b, error } = useApi<Bill>(path)
  const format = params.get('format') || (b?.order.channel === 'store' ? 'receipt' : 'a4')
  const autoPrint = params.get('print') === '1'
  useEffect(() => {
    if (!b || !autoPrint) return
    const t = setTimeout(() => window.print(), 300)
    return () => clearTimeout(t)
  }, [b, autoPrint])
  if (error) return <div className="mx-auto max-w-md p-8"><Alert>{error.message}</Alert><Link to={back} className="mt-4 inline-block underline">Back</Link></div>
  if (!b) return <Loading />
  const setFormat = (f: string) => { const p = new URLSearchParams(params); p.set('format', f); p.delete('print'); setParams(p, { replace: true }) }
  return (
    <div className={embedded ? 'print:bg-white' : 'min-h-dvh bg-stone-100 py-6 print:bg-white print:py-0'}>
      <style>{`@media print { @page { size: ${format === 'receipt' ? '80mm auto' : 'A4'}; margin: ${format === 'receipt' ? '3mm' : '12mm'}; } }`}</style>
      <div className={`mb-4 flex flex-wrap items-center gap-2 print:hidden ${embedded ? '' : 'mx-auto max-w-[210mm] px-4'}`}>
        <Button to={back} variant="ghost" icon="chevronLeft">Back</Button>
        <div className="ml-auto flex rounded-full border border-stone-300 bg-white p-0.5 text-sm">
          {[['a4', 'A4 invoice'], ['receipt', 'Receipt 80 mm']].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setFormat(k)} className={`rounded-full px-3 py-1.5 ${format === k ? 'bg-ink text-white' : ''}`}>{label}</button>
          ))}
        </div>
        <Button icon="printer" onClick={() => window.print()}>Print</Button>
      </div>
      <div className={embedded ? 'w-fit max-w-full overflow-x-auto rounded-xl border border-stone-200 print:overflow-visible print:rounded-none print:border-0' : 'shadow-sm print:shadow-none'}>{format === 'receipt' ? <Receipt b={b} /> : <A4 b={b} />}</div>
    </div>
  )
}

export function AdminBill() {
  const { id } = useParams()
  return <BillView path={`/api/admin/orders/${id}/invoice`} back={`/admin/orders/${id}`} embedded />
}

export function CustomerBill() {
  const { token } = useParams()
  return <BillView path={`/api/orders/${token}/invoice`} back={`/order/${token}`} />
}
