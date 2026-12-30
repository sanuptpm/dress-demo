import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import QrCode from '../components/QrCode'
import { Alert, Button, Field } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'
import { addLine, billTotals, overStock, setQty } from '../lib/counter'
import { money, toPaise, toRupeesText } from '../lib/format'
import { upiLink } from '../lib/upi'
import ItemPicker from './ItemPicker'
import { PageTitle } from './AdminLayout'
import type { CounterSale, StockRow, Store } from '../types'
import { appUrl } from '../lib/appUrl'

type Method = 'cash' | 'upi' | 'card'
interface Line { row: StockRow; qty: number }

const METHODS: [Method, string][] = [['cash', 'Cash'], ['upi', 'UPI QR'], ['card', 'Card / POS']]
const PAID_BY: Record<Method, string> = { cash: 'in cash', upi: 'by UPI', card: 'on the card machine' }

/** The QR turned to the customer: full screen, big amount, closes with Esc or a tap on Close */
function CustomerQr({ link, amount, store, onClose }: { link: string; amount: number; store: string; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label="Pay by UPI" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-white p-6 text-center">
      <p className="text-lg text-stone-600">{store}</p>
      <p className="text-5xl font-semibold tabular-nums sm:text-6xl">{money(amount)}</p>
      <QrCode text={link} label={`UPI QR code for ${money(amount)}`} className="aspect-square w-[min(70vw,55vh)]" />
      <p className="text-stone-600">Scan with any UPI app: Google Pay, PhonePe, Paytm, BHIM or your bank's app</p>
      <Button variant="secondary" icon="close" onClick={onClose}>Close</Button>
    </div>
  )
}

/** Open the bill in a new tab, ready to print */
export const billUrl = (id: number, format = 'receipt') => `/admin/orders/${id}/bill?format=${format}&print=1`

/** The UPI QR for the bill amount, made from the UPI ID in Settings */
function UpiPanel({ store, amount, onShow }: { store: Store | null; amount: number; onShow: () => void }) {
  if (!store?.upi_id) return (
    <Alert tone="info">Add your shop's UPI ID in <Link className="underline" to="/admin/settings">Settings</Link> to show a QR code with the bill amount here. Until then, use your printed QR and check the amount.</Alert>
  )
  const link = upiLink({ vpa: store.upi_id, name: store.legal_name || store.store_name, amount, note: `Bill at ${store.store_name}` })
  if (!link) return <p className="text-sm text-stone-500">The QR code appears once the bill has items.</p>
  return (
    <div className="space-y-2 rounded-lg border border-stone-200 p-3 text-center">
      <QrCode text={link} label={`UPI QR code for ${money(amount)}`} className="mx-auto aspect-square w-44" />
      <p className="text-sm">Pay <b className="tabular-nums">{money(amount)}</b> to <span className="font-mono">{store.upi_id}</span></p>
      <Button size="sm" variant="secondary" icon="external" onClick={onShow}>Show to customer</Button>
      <p className="text-xs text-stone-500">Finish only after the money shows on your phone or soundbox: a screenshot from the customer is not proof.</p>
    </div>
  )
}

/** Ringing up a sale at the shop: scan or pick sizes, take payment, print the bill. Stock comes off straight away. */
export default function Counter() {
  const [lines, setLines] = useState<Line[]>([])
  const [discount, setDiscount] = useState('')
  const [method, setMethod] = useState<Method>('cash')
  const [received, setReceived] = useState('')
  const [customer, setCustomer] = useState({ name: '', phone: '' })
  const [ref, setRef] = useState('')
  const [showQr, setShowQr] = useState(false)
  const { store } = useStore()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<(CounterSale & { method: Method }) | null>(null)
  const t = billTotals(lines, toPaise(discount) || 0, toPaise(received) || 0)
  const over = overStock(lines)
  const cashShort = method === 'cash' && received !== '' && t.change < 0

  const reset = () => { setLines([]); setDiscount(''); setReceived(''); setMethod('cash'); setRef(''); setShowQr(false); setCustomer({ name: '', phone: '' }); setError(null); setDone(null) }
  const sell = async () => {
    setBusy(true); setError(null)
    try {
      const out = await api<CounterSale>('/api/admin/sales', { method: 'POST', body: {
        items: lines.map((l) => ({ variant_id: l.row.variant_id, qty: l.qty })), discount: t.discount, payment_method: method,
        amount_received: method === 'cash' ? toPaise(received) || 0 : 0, payment_ref: method === 'cash' ? '' : ref.trim(), customer_name: customer.name, customer_phone: customer.phone,
      } })
      setDone({ ...out, method })
    } catch (err) {
      const e = err as ApiError
      setError(e.data?.detail?.problems ? `${e.message}: ${e.data.detail.problems.join('; ')}` : e.message)
    } finally { setBusy(false) }
  }

  if (done) return (
    <div className="mx-auto max-w-md pt-10 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" className="h-7 w-7" /></span>
      <h1 className="mt-4 text-2xl font-semibold">Sold · bill {done.number}</h1>
      <p className="mt-1 text-stone-600">{money(done.total)} received {PAID_BY[done.method]}{done.change > 0 && <> · give back <b>{money(done.change)}</b> change</>}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button icon="printer" autoFocus onClick={() => window.open(appUrl(billUrl(done.id)), '_blank', 'noopener')}>Print receipt</Button>
        <Button variant="secondary" onClick={() => window.open(appUrl(billUrl(done.id, 'a4')), '_blank', 'noopener')}>A4 invoice</Button>
        <Button variant="secondary" icon="plus" onClick={reset}>New sale</Button>
      </div>
    </div>
  )

  return (
    <>
      <PageTitle title="Counter sale" subtitle="Scan each piece (or search for it), take payment and print the bill. Stock comes off as soon as you finish." />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <div className="card p-4"><ItemPicker onPick={(row) => setLines((l) => addLine(l, row))} /></div>
          <div className="card overflow-x-auto">
            {!lines.length ? <p className="px-4 py-12 text-center text-sm text-stone-500">Scan a barcode to start the bill.</p> : (
              <table className="w-full text-sm">
                <thead className="border-b border-stone-200 bg-stone-50"><tr><th className="th">Item</th><th className="th text-right">Price</th><th className="th text-center">Qty</th><th className="th text-right">Amount</th><th className="th" /></tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {lines.map(({ row, qty }) => (
                    <tr key={row.variant_id}>
                      <td className="td"><p className="font-medium">{row.product_name}</p><p className="text-xs text-stone-500">Size {row.size} · {row.barcode}{qty > row.stock_qty && <span className="text-red-700"> · only {row.stock_qty} in stock</span>}</p></td>
                      <td className="td text-right tabular-nums">{money(row.price)}</td>
                      <td className="td">
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" className="h-8 w-8 rounded-full border border-stone-300 hover:border-ink" onClick={() => setLines((l) => setQty(l, row.variant_id, qty - 1))} aria-label={`One less ${row.product_name}`}>−</button>
                          <input className="input h-8 w-12 px-1 text-center tabular-nums" inputMode="numeric" value={qty} aria-label={`Quantity of ${row.product_name} ${row.size}`}
                            onChange={(e) => setLines((l) => setQty(l, row.variant_id, e.target.value.replace(/\D/g, '') || 1))} />
                          <button type="button" className="h-8 w-8 rounded-full border border-stone-300 hover:border-ink disabled:opacity-40" disabled={qty >= row.stock_qty} onClick={() => setLines((l) => setQty(l, row.variant_id, qty + 1))} aria-label={`One more ${row.product_name}`}>+</button>
                        </div>
                      </td>
                      <td className="td text-right font-medium tabular-nums">{money(row.price * qty)}</td>
                      <td className="td text-right"><button type="button" className="rounded-full p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700" onClick={() => setLines((l) => setQty(l, row.variant_id, 0))} aria-label={`Remove ${row.product_name}`}><Icon name="trash" className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <aside className="card h-fit space-y-4 p-5 lg:sticky lg:top-6">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-stone-500">{t.pieces} piece{t.pieces === 1 ? '' : 's'}</dt><dd className="tabular-nums">{money(t.subtotal)}</dd></div>
            {t.discount > 0 && <div className="flex justify-between text-clay-700"><dt>Discount</dt><dd className="tabular-nums">− {money(t.discount)}</dd></div>}
            <div className="flex items-baseline justify-between border-t border-stone-200 pt-2"><dt className="font-medium">To pay</dt><dd className="text-3xl font-semibold tabular-nums">{money(t.total)}</dd></div>
          </dl>
          <Field label="Discount (₹)" htmlFor="c-disc"><input id="c-disc" className="input" inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
          <div>
            <p className="label">Paid by</p>
            <div className="grid grid-cols-3 gap-1 rounded-full border border-stone-300 p-1 text-sm">
              {METHODS.map(([k, label]) => <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)} className={`rounded-full py-1.5 ${method === k ? 'bg-ink text-white' : 'hover:bg-sand'}`}>{label}</button>)}
            </div>
          </div>
          {method === 'cash' && (
            <Field label="Cash received (₹)" htmlFor="c-cash" error={cashShort ? `${money(-t.change)} still to collect` : null}
              hint={received !== '' && t.change >= 0 ? `Change to give: ${money(t.change)}` : null}>
              <input id="c-cash" className="input" inputMode="decimal" placeholder={toRupeesText(t.total)} value={received} onChange={(e) => setReceived(e.target.value)} />
            </Field>
          )}
          {method === 'upi' && <UpiPanel store={store} amount={t.total} onShow={() => setShowQr(true)} />}
          {method === 'card' && (
            <p className="rounded-lg bg-sand/60 p-3 text-sm text-stone-700">
              Key in <b className="tabular-nums">{money(t.total)}</b> on the card machine and let the customer tap, insert or swipe (or scan the machine's own UPI QR). Finish here once it prints the slip saying approved.
            </p>
          )}
          {method !== 'cash' && (
            <Field label={method === 'upi' ? 'UPI transaction ID (optional)' : 'Approval code from the slip (optional)'} htmlFor="c-ref"
              hint="Printed on the bill; helps match the sale with your bank statement">
              <input id="c-ref" className="input font-mono" maxLength={40} value={ref} onChange={(e) => setRef(e.target.value)} placeholder={method === 'upi' ? '12-digit UTR' : 'e.g. 004213'} />
            </Field>
          )}
          <details className="text-sm">
            <summary className="cursor-pointer text-stone-600">Customer name and phone (optional)</summary>
            <div className="mt-3 space-y-3">
              <input className="input" placeholder="Name" aria-label="Customer name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
              <input className="input" placeholder="Phone" inputMode="tel" aria-label="Customer phone" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
            </div>
          </details>
          {error && <Alert>{error}</Alert>}
          <Button className="w-full" size="lg" icon="receipt" loading={busy} disabled={!lines.length || over.length > 0 || cashShort} onClick={sell}>
            {method === 'cash' ? 'Finish sale' : 'Paid · finish sale'}{lines.length > 0 && ` · ${money(t.total)}`}
          </Button>
          {lines.length > 0 && <button type="button" onClick={reset} className="w-full text-center text-sm text-stone-500 hover:text-ink">Clear the bill</button>}
        </aside>
      </div>
      {showQr && method === 'upi' && store && upiLink({ vpa: store.upi_id, name: store.legal_name || store.store_name, amount: t.total }) && (
        <CustomerQr link={upiLink({ vpa: store.upi_id, name: store.legal_name || store.store_name, amount: t.total, note: `Bill at ${store.store_name}` }) || ''}
          amount={t.total} store={store.store_name} onClose={() => setShowQr(false)} />
      )}
    </>
  )
}
