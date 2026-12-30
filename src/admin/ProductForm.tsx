import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { Alert, Button, Field, Loading, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { categoryChoices, DEPARTMENTS, quickSizes } from '../lib/departments'
import { dateTime, toPaise, toRupeesText } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { AdminProduct, Category, Department, Movement } from '../types'
import { PageTitle } from './AdminLayout'
import ImageEditor from './ImageEditor'
import { PurchaseHistory, ReceiveStock } from './ProductPurchases'
import { appUrl } from '../lib/appUrl'

const REASON: Record<string, string> = { initial: 'First stock', restock: 'Restocked', adjust: 'Adjusted', order: 'Order', released: 'Order not paid', cancelled: 'Order cancelled', late_payment: 'Paid late', purchase: 'Purchase', purchase_removed: 'Purchase deleted' }
const GST_RATES: [number, string][] = [[-1, 'Automatic: 5% up to ₹2,500, 18% above'], [0, '0% (exempt)'], [5, '5%'], [18, '18%'], [40, '40%']]
let rowKey = 0

/** A size row as typed in the form (numbers as text; cost and price in rupees) */
interface VariantRow { key: number; id?: number; size: string; stock_qty: string; stock_was?: number; barcode: string; cost: string; price: string }
interface ProductDraft {
  name: string; department: Department | ''; category: string; description: string; fabric: string; care: string
  price: string; mrp: string; hsn: string; gst_rate: number; supplier: string; images: string[]; is_active: boolean; featured: boolean
  variants: VariantRow[]
}
interface FormError { message: string }

const fromProduct = (p: AdminProduct): ProductDraft => ({
  name: p.name, department: p.department, category: p.category, description: p.description, fabric: p.fabric, care: p.care,
  price: toRupeesText(p.price), mrp: toRupeesText(p.mrp), hsn: p.hsn || '', gst_rate: p.gst_rate ?? -1, supplier: p.supplier || '', images: p.images, is_active: p.is_active, featured: p.featured,
  variants: p.variants.filter((v) => v.is_active).map((v) => ({ key: ++rowKey, id: v.id, size: v.size, stock_qty: String(v.stock_qty), stock_was: v.stock_qty, barcode: v.barcode || '', cost: v.cost_price ? toRupeesText(v.cost_price) : '', price: v.price ? toRupeesText(v.price) : '' })),
})
const BLANK: ProductDraft = { name: '', department: '', category: '', description: '', fabric: '', care: '', price: '', mrp: '', hsn: '', gst_rate: -1, supplier: '', images: [], is_active: true, featured: false, variants: [] }

function Images({ images, onChange }: { images: string[]; onChange: (images: string[]) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState<FormError | null>(null)
  const [editing, setEditing] = useState<number | null>(null)   // the index of the picture being edited
  const upload = async (files: FileList | null) => {
    setError(null)
    const list = [...(files || [])].slice(0, 8 - images.length)
    setBusy(list.length)
    const added: string[] = []
    for (const f of list) {
      const form = new FormData()
      form.append('file', f)
      try { added.push((await api<{ url: string }>('/api/admin/uploads', { method: 'POST', form })).url) } catch (e) { setError(e as Error) }
      setBusy((b) => b - 1)
    }
    onChange([...images, ...added])
  }
  const move = (i: number, d: number) => { const a = [...images]; [a[i], a[i + d]] = [a[i + d], a[i]]; onChange(a) }
  return (
    <div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {images.map((src, i) => (
          <div key={src} className="group relative aspect-[3/4] overflow-hidden rounded-lg bg-sand">
            <img src={src} alt="" className="h-full w-full object-cover" />
            {i === 0 && <span className="absolute left-1.5 top-1.5 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium">Main</span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/60 p-1.5">
              <div className="flex gap-1">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="rounded bg-white/90 p-1 disabled:opacity-30" aria-label="Move left"><Icon name="chevronLeft" className="h-3.5 w-3.5" /></button>
                <button type="button" disabled={i === images.length - 1} onClick={() => move(i, 1)} className="rounded bg-white/90 p-1 disabled:opacity-30" aria-label="Move right"><Icon name="chevronRight" className="h-3.5 w-3.5" /></button>
              </div>
              <div className="flex gap-1">
                <button type="button" onClick={() => setEditing(i)} className="rounded bg-white/90 p-1" aria-label="Edit picture" title="Crop, turn, straighten"><Icon name="crop" className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => onChange(images.filter((x) => x !== src))} className="rounded bg-white/90 p-1 text-red-700" aria-label="Remove picture"><Icon name="trash" className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          </div>
        ))}
        {images.length < 8 && (
          <button type="button" onClick={() => input.current?.click()} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-stone-300 text-sm text-stone-500 hover:border-ink hover:text-ink">
            {busy ? <Spinner className="h-5 w-5" /> : <Icon name="upload" />}<span>{busy ? 'Uploading…' : 'Add pictures'}</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
      <p className="mt-2 text-xs text-stone-500">Up to 8 pictures. The first one is shown in the shop. Use <Icon name="crop" className="inline h-3.5 w-3.5" /> on a picture to crop it to 3:4, zoom, turn, straighten or brighten it.</p>
      {editing != null && images[editing] && (
        <ImageEditor src={images[editing]} onClose={() => setEditing(null)}
          onSave={(url: string) => { onChange(images.map((x, j) => (j === editing ? url : x))); setEditing(null) }} />
      )}
      {error && <Alert className="mt-2">{error.message}</Alert>}
    </div>
  )
}

function History({ productId }: { productId: string }) {
  const { data } = useApi<Movement[]>(`/api/admin/movements`, { product_id: productId, limit: 30 })
  if (!data?.length) return null
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">Stock history</h2>
      <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto text-sm">
        {data.map((m) => (
          <li key={m.id} className="flex items-center gap-3 px-4 py-2">
            <span className="w-10 font-medium">{m.size}</span>
            <span className={`w-12 text-right font-medium tabular-nums ${m.change > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{m.change > 0 ? '+' : ''}{m.change}</span>
            <span className="min-w-0 flex-1 truncate text-stone-600">{REASON[m.reason] || m.reason}{m.note && ` · ${m.note}`}</span>
            <span className="text-xs text-stone-400">{dateTime(m.created_at)}</span>
            <span className="w-10 text-right text-xs tabular-nums text-stone-500">= {m.stock_after}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function ProductForm() {
  const { id = '' } = useParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const existing = useApi<AdminProduct>(isNew ? null : `/api/admin/products/${id}`)
  const [f, setF] = useState<ProductDraft | null>(isNew ? { ...BLANK, variants: ['S', 'M', 'L'].map((s) => ({ key: ++rowKey, size: s, stock_qty: '0', barcode: '', cost: '', price: '' })) } : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FormError | null>(null)
  const [saved, setSaved] = useState(false)
  const [historyKey, setHistoryKey] = useState(0)

  const cats = useApi<Category[]>('/api/categories', { department: f?.department || undefined })
  const suppliers = useApi<string[]>('/api/admin/suppliers')
  const supplierNames = [...new Set([...(suppliers.data || []), f?.supplier].filter((x): x is string => !!x))]
  const afterStockChange = () => { existing.reload(); suppliers.reload(); setHistoryKey((k) => k + 1) }
  useEffect(() => { if (existing.data) setF(fromProduct(existing.data)) }, [existing.data])
  if (existing.error) return <Alert>{existing.error.message}</Alert>
  if (!f) return <Loading />
  const edit = (fn: (x: ProductDraft) => ProductDraft) => setF((x) => (x ? fn(x) : x))

  const set = (k: keyof ProductDraft) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setSaved(false); edit((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })) }
  const setRow = (key: number, patch: Partial<VariantRow>) => { setSaved(false); edit((x) => ({ ...x, variants: x.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) })) }
  const addSize = (size = '') => {
    if (size && f.variants.some((v) => v.size.toUpperCase() === size.toUpperCase())) return
    edit((x) => ({ ...x, variants: [...x.variants, { key: ++rowKey, size, stock_qty: '0', barcode: '', cost: '', price: '' }] }))
  }

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const price = toPaise(f.price)
    const mrp = f.mrp.trim() ? toPaise(f.mrp) : null
    if (!f.department) return setError({ message: 'Choose who it is for: Men, Women or Kids' })
    if (!price) return setError({ message: 'Enter a price' })
    if (f.mrp.trim() && mrp == null) return setError({ message: 'MRP must be a number' })
    if (!f.variants.length) return setError({ message: 'Add at least one size' })
    if (f.variants.some((v) => !v.size.trim())) return setError({ message: 'Every size needs a name, e.g. M' })
    if (f.variants.some((v) => v.cost.trim() && toPaise(v.cost) == null)) return setError({ message: 'A cost price must be a number' })
    if (f.variants.some((v) => v.price.trim() && !toPaise(v.price))) return setError({ message: "A size's price must be a number above 0" })
    const body = {
      ...f, price, mrp, variants: f.variants.map((v) => ({ id: v.id, size: v.size.trim(), stock_qty: Math.max(0, parseInt(v.stock_qty, 10) || 0), stock_was: v.stock_was,
        barcode: v.barcode.trim(), cost_price: v.cost.trim() ? toPaise(v.cost) : undefined,
        // Same as the product's price: no price of its own, so it follows the product's price later
        price: v.price.trim() && toPaise(v.price) !== price ? toPaise(v.price) : null })),
    }
    setBusy(true)
    try {
      const p = await api<AdminProduct>(isNew ? '/api/admin/products' : `/api/admin/products/${id}`, { method: isNew ? 'POST' : 'PUT', body })
      if (isNew) navigate(`/admin/products/${p.id}`, { replace: true })
      else { setF(fromProduct(p)); setSaved(true); setHistoryKey((k) => k + 1) }
    } catch (err) { setError(err as Error) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!window.confirm(`Delete “${f.name}”? Products with orders are hidden instead.`)) return
    try { const r = await api<{ deleted: boolean; message: string }>(`/api/admin/products/${id}`, { method: 'DELETE' }); window.alert(r.message); navigate('/admin/products') } catch (err) { setError(err as Error) }
  }

  return (
    <form onSubmit={save}>
      <PageTitle title={isNew ? 'Add product' : f.name || 'Product'}
        actions={<>
          {!isNew && existing.data?.is_active && <Button variant="secondary" icon="external" onClick={() => window.open(appUrl(`/product/${existing.data?.slug}`), '_blank')}>View in store</Button>}
          <Button type="submit" loading={busy} icon="check">Save</Button>
        </>} />
      {error && <Alert className="mb-4">{error.message}</Alert>}
      {saved && <Alert tone="ok" className="mb-4">Saved</Alert>}
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          <section className="card space-y-4 p-5">
            <Field label="Name" htmlFor="p-name"><input id="p-name" className="input" required minLength={2} value={f.name} onChange={set('name')} /></Field>
            <fieldset>
              <legend className="label">Who is it for?</legend>
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {DEPARTMENTS.map((d) => (
                  <button key={d.key} type="button" role="radio" aria-checked={f.department === d.key} onClick={() => { setSaved(false); edit((x) => ({ ...x, department: d.key })) }}
                    className={`h-11 rounded-lg border text-sm font-medium ${f.department === d.key ? 'border-ink bg-ink text-white' : 'border-stone-300 bg-white hover:border-ink'}`}>{d.label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="label">Category</legend>
              {f.department ? (
                <>
                  <div className="flex flex-wrap gap-2">
                    {categoryChoices(f.department, [...(cats.data || []).map((c) => c.name), f.category.trim()]).map((c) => {
                      const on = f.category.trim().toLowerCase() === c.toLowerCase()
                      return <button key={c} type="button" aria-pressed={on} onClick={() => { setSaved(false); edit((x) => ({ ...x, category: on ? '' : c })) }}
                        className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-ink bg-ink text-white' : 'border-stone-300 bg-white hover:border-ink'}`}>{c}</button>
                    })}
                  </div>
                  <Field label="Or type a new category" htmlFor="p-cat" className="mt-3 max-w-xs"><input id="p-cat" className="input" placeholder="e.g. Party wear" value={f.category} onChange={set('category')} /></Field>
                </>
              ) : <p className="text-sm text-stone-500">Choose Men, Women or Kids first to see its categories.</p>}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Price (₹)" htmlFor="p-price"><input id="p-price" className="input" inputMode="decimal" required value={f.price} onChange={set('price')} /></Field>
              <Field label="MRP (₹, optional)" htmlFor="p-mrp" hint="Shows a strike-through price"><input id="p-mrp" className="input" inputMode="decimal" value={f.mrp} onChange={set('mrp')} /></Field>
            </div>
            <Field label="Supplier" htmlFor="p-supplier" hint="Who you buy it from. Filled in by the first stock you receive, if empty.">
              <input id="p-supplier" className="input" list="p-suppliers" maxLength={160} value={f.supplier} onChange={set('supplier')} />
              <datalist id="p-suppliers">{supplierNames.map((x) => <option key={x} value={x} />)}</datalist>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="HSN code" htmlFor="p-hsn" hint="Printed on the GST invoice, e.g. 6205 for men's shirts"><input id="p-hsn" className="input" inputMode="numeric" maxLength={8} value={f.hsn} onChange={(e) => { setSaved(false); edit((x) => ({ ...x, hsn: e.target.value.replace(/\D/g, '') })) }} /></Field>
              <Field label="GST rate" htmlFor="p-gst" hint="Prices include GST"><select id="p-gst" className="input" value={f.gst_rate} onChange={(e) => { setSaved(false); edit((x) => ({ ...x, gst_rate: Number(e.target.value) })) }}>{GST_RATES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></Field>
            </div>
            <Field label="Description" htmlFor="p-desc"><textarea id="p-desc" rows={4} className="input" value={f.description} onChange={set('description')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fabric" htmlFor="p-fabric"><input id="p-fabric" className="input" placeholder="e.g. 100% cotton" value={f.fabric} onChange={set('fabric')} /></Field>
              <Field label="Care" htmlFor="p-care"><input id="p-care" className="input" placeholder="e.g. Hand wash cold" value={f.care} onChange={set('care')} /></Field>
            </div>
          </section>
          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Pictures</h2>
            <Images images={f.images} onChange={(images) => { setSaved(false); edit((x) => ({ ...x, images })) }} />
          </section>
        </div>
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="font-semibold">Sizes and stock</h2>
            <p className="mt-0.5 text-xs text-stone-500">Customers can only pick sizes with stock. Give a size its own price (e.g. XXL) or leave it empty for the product's price. Leave the barcode empty to get one made, or scan the maker's barcode into it. The cost (optional) is for the profit report; purchases update it.</p>
            {f.variants.length > 0 && (
              <div className="mt-4 flex gap-2 px-2 text-[11px] font-medium uppercase tracking-wide text-stone-500" aria-hidden="true">
                <span className="w-24">Price ₹</span><span className="flex-1">Barcode</span><span className="w-24 text-right">Cost ₹</span>
              </div>
            )}
            <ul className="mt-1 space-y-2">
              {f.variants.map((v) => (
                <li key={v.key} className="rounded-lg border border-stone-200 p-2">
                  <div className="flex items-center gap-2">
                    <input className="input w-28" aria-label="Size" placeholder="Size" value={v.size} onChange={(e) => setRow(v.key, { size: e.target.value })} maxLength={20} />
                    <input className="input w-24 text-right tabular-nums" aria-label={`Stock of ${v.size}`} inputMode="numeric" value={v.stock_qty} onChange={(e) => setRow(v.key, { stock_qty: e.target.value.replace(/\D/g, '') })} />
                    <span className="text-xs text-stone-500">in stock</span>
                    <button type="button" onClick={() => edit((x) => ({ ...x, variants: x.variants.filter((r) => r.key !== v.key) }))} className="ml-auto rounded p-2 text-stone-400 hover:bg-red-50 hover:text-red-700" aria-label={`Remove size ${v.size}`}><Icon name="trash" className="h-4 w-4" /></button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <input className="input h-9 w-24 text-right text-xs tabular-nums" aria-label={`Price of ${v.size}`} placeholder={f.price ? `₹${f.price}` : 'Price ₹'} title="This size's own price. Empty: the product's price" inputMode="decimal" value={v.price} onChange={(e) => setRow(v.key, { price: e.target.value })} />
                    <input className="input h-9 min-w-0 flex-1 font-mono text-xs" aria-label={`Barcode of ${v.size}`} placeholder="Barcode: automatic" value={v.barcode} maxLength={40} onChange={(e) => setRow(v.key, { barcode: e.target.value.trim() })} />
                    <input className="input h-9 w-24 text-right text-xs tabular-nums" aria-label={`Cost price of ${v.size}`} placeholder="Cost ₹" inputMode="decimal" value={v.cost} onChange={(e) => setRow(v.key, { cost: e.target.value })} />
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {quickSizes(f.department).filter((s) => !f.variants.some((v) => v.size.toUpperCase() === s.toUpperCase())).map((s) => (
                <button type="button" key={s} onClick={() => addSize(s)} className="rounded-full border border-stone-300 px-2.5 py-1 text-xs hover:border-ink">+ {s}</button>
              ))}
              <button type="button" onClick={() => addSize('')} className="rounded-full border border-dashed border-stone-400 px-2.5 py-1 text-xs hover:border-ink">+ Other</button>
            </div>
          </section>
          <section className="card space-y-3 p-5">
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.is_active} onChange={set('is_active')} /><span><span className="font-medium">On sale</span><span className="block text-xs text-stone-500">Untick to hide it from the store</span></span></label>
            <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-4 w-4" checked={f.featured} onChange={set('featured')} /><span><span className="font-medium">Featured</span><span className="block text-xs text-stone-500">Shown first on the home page</span></span></label>
          </section>
          {!isNew && existing.data && <ReceiveStock key={existing.data.variants.map((v) => `${v.id}:${v.cost_price}`).join()} product={existing.data} suppliers={supplierNames} onDone={afterStockChange} />}
          {!isNew && <PurchaseHistory productId={id} reloadKey={historyKey} onChange={afterStockChange} />}
          {!isNew && <History key={historyKey} productId={id} />}
          {!isNew && <Button variant="dangerGhost" icon="trash" onClick={remove}>Delete product</Button>}
        </div>
      </div>
    </form>
  )
}
