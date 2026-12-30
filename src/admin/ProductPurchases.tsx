import { useState } from 'react'
import Icon from '../components/Icon'
import { Alert, Button, Field } from '../components/ui'
import { api } from '../lib/api'
import { labelsQuery } from '../lib/counter'
import { dateOnly, money, toPaise, toRupeesText } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { AdminProduct, AdminVariant, Iso, Paise, ProductPurchase, PurchaseItem } from '../types'
import { appUrl } from '../lib/appUrl'

/** POST /api/admin/purchases answers with the whole bill (schemas.PurchaseOut) */
interface Purchase { id: number; supplier: string; bill_number: string; bill_date: string; note: string; total: Paise; created_at: Iso; items: PurchaseItem[] }
/** What the stock form needs of the product */
type ReceivingProduct = Pick<AdminProduct, 'supplier'> & { variants: Pick<AdminVariant, 'id' | 'size' | 'is_active' | 'cost_price'>[] }
interface ReceiveRow { variant_id: number; size: string; qty: string; cost: string }

/** Today in the shop's own calendar, as YYYY-MM-DD */
export const today = (): string => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

/** Bill total in paise, from rows of { qty, cost } as typed (cost in rupees) */
export const billTotal = (rows: { qty: string; cost: string }[]): number => rows.reduce((s, r) => s + (toPaise(r.cost) || 0) * (parseInt(r.qty, 10) || 0), 0)

const labelsFor = (items: PurchaseItem[]) => `/admin/labels?v=${labelsQuery(items.flatMap((i) => (i.variant_id ? [{ variant_id: i.variant_id, qty: i.qty }] : [])))}`

/**
 * On the product page: stock arriving from the supplier. Saving records the supplier's bill, adds the pieces to
 * stock and updates each size's cost (the average of what's in stock and what came in).
 */
export function ReceiveStock({ product, suppliers, onDone }: { product: ReceivingProduct; suppliers: string[]; onDone: () => void }) {
  const sizes = product.variants.filter((v) => v.is_active)
  const blank = () => ({ supplier: product.supplier || '', bill_number: '', bill_date: today(), note: '',
    rows: sizes.map((v): ReceiveRow => ({ variant_id: v.id, size: v.size, qty: '', cost: v.cost_price ? toRupeesText(v.cost_price) : '' })) })
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Purchase | null>(null)
  const filled = f.rows.filter((r) => parseInt(r.qty, 10) > 0)
  const bad = filled.some((r) => toPaise(r.cost) === null)
  const setRow = (i: number, patch: Partial<ReceiveRow>) => setF((x) => ({ ...x, rows: x.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const bill = await api<Purchase>('/api/admin/purchases', { method: 'POST', body: {
        supplier: f.supplier, bill_number: f.bill_number, bill_date: f.bill_date, note: f.note,
        items: filled.map((r) => ({ variant_id: r.variant_id, qty: parseInt(r.qty, 10), unit_cost: toPaise(r.cost) })),
      } })
      setDone(bill); setOpen(false); onDone()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Receive stock from supplier</h2>
          <p className="mt-0.5 text-xs text-stone-500">Adds the pieces to stock and keeps what they cost you, for the profit report.</p>
        </div>
        {!open && <Button size="sm" icon="truckIn" onClick={() => { setF(blank()); setOpen(true); setDone(null) }}>Receive stock</Button>}
      </div>
      {done && !open && (
        <Alert tone="ok" className="mt-3">
          Added {done.items.reduce((s, i) => s + i.qty, 0)} pieces from {done.supplier} ({money(done.total)}).{' '}
          <a href={appUrl(labelsFor(done.items))} className="font-medium underline">Print their labels</a>
        </Alert>
      )}
      {open && (
        <div className="mt-4 space-y-3">
          <Field label="Supplier" htmlFor="rs-sup">
            <input id="rs-sup" className="input" list="rs-suppliers" required minLength={2} value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
            <datalist id="rs-suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bill no." htmlFor="rs-no"><input id="rs-no" className="input" value={f.bill_number} onChange={(e) => setF({ ...f, bill_number: e.target.value })} /></Field>
            <Field label="Bill date" htmlFor="rs-date"><input id="rs-date" type="date" className="input" max={today()} value={f.bill_date} onChange={(e) => setF({ ...f, bill_date: e.target.value })} /></Field>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-stone-500"><th className="pb-1 font-medium">Size</th><th className="pb-1 text-right font-medium">Pieces</th><th className="pb-1 text-right font-medium">Cost each ₹</th></tr></thead>
            <tbody>
              {f.rows.map((r, i) => (
                <tr key={r.variant_id}>
                  <td className="py-1 font-medium">{r.size}</td>
                  <td className="py-1"><input className="input ml-auto h-9 w-20 text-right tabular-nums" inputMode="numeric" placeholder="0" aria-label={`Pieces of ${r.size} received`} value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></td>
                  <td className="py-1"><input className="input ml-auto h-9 w-24 text-right tabular-nums" inputMode="decimal" placeholder="0" aria-label={`Cost of ${r.size}`} value={r.cost} onChange={(e) => setRow(i, { cost: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-baseline justify-between border-t border-stone-200 pt-2 text-sm"><span className="text-stone-500">{filled.reduce((s, r) => s + parseInt(r.qty, 10), 0)} pieces</span><span className="text-lg font-semibold tabular-nums">{money(billTotal(filled))}</span></div>
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" icon="check" loading={busy} disabled={!filled.length || bad || f.supplier.trim().length < 2} onClick={save}>Add to stock</Button>
          </div>
        </div>
      )}
    </section>
  )
}

/** The supplier bills this product came on, with what each size cost */
export function PurchaseHistory({ productId, reloadKey, onChange }: { productId: string | number; reloadKey: number; onChange: () => void }) {
  const list = useApi<ProductPurchase[]>(`/api/admin/products/${productId}/purchases`, { k: reloadKey })
  const [error, setError] = useState<string | null>(null)
  if (!list.data?.length) return null
  const remove = async (b: ProductPurchase) => {
    const also = b.other_items ? ` It also has ${b.other_items} size${b.other_items === 1 ? '' : 's'} of other products, which come out too.` : ''
    if (!window.confirm(`Delete the bill from ${b.supplier}${b.bill_number ? ` (${b.bill_number})` : ''}? Its pieces leave stock again.${also}`)) return
    setError(null)
    try { await api(`/api/admin/purchases/${b.id}`, { method: 'DELETE' }); list.reload(); onChange() } catch (e) { setError((e as Error).message) }
  }
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">Bought from suppliers</h2>
      {error && <Alert className="m-3">{error}</Alert>}
      <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto text-sm">
        {list.data.map((b) => (
          <li key={b.id} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-2">
              <p><span className="font-medium">{b.supplier}</span><span className="text-stone-500"> · {dateOnly(b.bill_date)}{b.bill_number && ` · bill ${b.bill_number}`}</span></p>
              <span className="font-medium tabular-nums">{money(b.items.reduce((s, i) => s + i.qty * i.unit_cost, 0))}</span>
            </div>
            <p className="mt-0.5 text-stone-600">{b.items.map((i) => `${i.size} × ${i.qty} at ${money(i.unit_cost)}`).join(' · ')}</p>
            <div className="mt-1 flex gap-3 text-xs">
              <a href={appUrl(labelsFor(b.items))} className="inline-flex items-center gap-1 text-stone-500 hover:text-ink"><Icon name="barcode" className="h-3.5 w-3.5" /> Labels</a>
              <button type="button" onClick={() => remove(b)} className="inline-flex items-center gap-1 text-stone-500 hover:text-red-700"><Icon name="trash" className="h-3.5 w-3.5" /> Delete bill</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
