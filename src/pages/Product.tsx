import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { QtyStepper } from '../components/CartDrawer'
import Icon from '../components/Icon'
import WishlistButton from '../components/WishlistButton'
import { Alert, Button, Empty, Loading, Price } from '../components/ui'
import { useCart } from '../context/CartContext'
import { money } from '../lib/format'
import useTitle from '../lib/useTitle'
import { useApi } from '../lib/hooks'
import { departmentLabel, shopLink } from '../lib/departments'
import { MAX_PER_LINE } from '../lib/cart'
import type { Product as ProductData, Size } from '../types'

function Gallery({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0)
  useEffect(() => { setI(0) }, [images])
  if (!images.length) return <div className="aspect-[3/4] rounded-2xl bg-sand" />
  const go = (d: number) => setI((x) => (x + d + images.length) % images.length)
  return (
    <div className="md:sticky md:top-24">
      <div className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-sand">
        <img src={images[i]} alt={name} className="h-full w-full object-cover" />
        {images.length > 1 && <>
          <button type="button" onClick={() => go(-1)} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-2 shadow-sm hover:bg-white" aria-label="Previous picture"><Icon name="chevronLeft" /></button>
          <button type="button" onClick={() => go(1)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/85 p-2 shadow-sm hover:bg-white" aria-label="Next picture"><Icon name="chevronRight" /></button>
        </>}
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-2">
          {images.map((src, k) => (
            <button type="button" key={src} onClick={() => setI(k)} className={`h-20 w-16 overflow-hidden rounded-lg border-2 ${k === i ? 'border-ink' : 'border-transparent opacity-70 hover:opacity-100'}`} aria-label={`Picture ${k + 1}`}>
              <img src={src} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Size buttons: sold-out sizes are crossed out and can't be picked */
interface SizePickerProps {
  variants: Pick<Size, 'id' | 'size' | 'price' | 'in_stock'>[]
  value: number | null
  onChange: (id: number) => void
  error?: string
}

export function SizePicker({ variants, value, onChange, error }: SizePickerProps) {
  return (
    <fieldset>
      <legend className="mb-3 flex w-full items-center justify-between text-sm">
        <span className="font-medium">Size{value ? <span className="font-normal text-stone-500">: {variants.find((v) => v.id === value)?.size}</span> : ''}</span>
      </legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Size">
        {variants.map((v) => {
          const on = v.id === value
          return (
            <button key={v.id} type="button" role="radio" aria-checked={on} disabled={!v.in_stock} onClick={() => onChange(v.id)}
              title={v.in_stock ? undefined : 'Sold out'}
              className={`relative h-12 min-w-14 rounded-lg border px-4 text-sm font-medium transition-colors ${on ? 'border-ink bg-ink text-white' : v.in_stock ? 'border-stone-300 bg-white hover:border-ink' : 'cursor-not-allowed border-stone-200 bg-stone-50 text-stone-300 line-through'}`}>
              {v.size}
              {variants.some((x) => x.price !== v.price) && <span className="block text-[11px] font-normal leading-none opacity-70">{money(v.price)}</span>}
            </button>
          )
        })}
      </div>
      {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
    </fieldset>
  )
}

function Details({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group border-b border-stone-200 py-4" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between font-medium">
        {title}<Icon name="chevronDown" className="h-4 w-4 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 text-sm leading-relaxed text-stone-600">{children}</div>
    </details>
  )
}

export default function Product() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { add } = useCart()
  const { data: p, error, loading } = useApi<ProductData>(`/api/products/${slug}`)
  useTitle(p?.name || '')
  const [sizeId, setSizeId] = useState<number | null>(null)
  const [qty, setQty] = useState(1)
  const [sizeError, setSizeError] = useState('')

  useEffect(() => {
    // Only one size in stock (e.g. Free size): pick it
    const live = p?.variants.filter((v) => v.in_stock) || []
    setSizeId(live.length === 1 && p?.variants.length === 1 ? live[0].id : null)
    setQty(1); setSizeError('')
  }, [p])

  if (loading && !p) return <Loading />
  if (error) return <div className="container-x pt-10"><Empty title={error.status === 404 ? 'This piece isn\'t available' : 'Something went wrong'}>{error.status !== 404 && error.message}<div className="mt-4"><Button to="/shop" variant="secondary">Back to the shop</Button></div></Empty></div>
  if (!p) return <Loading />

  const v = p.variants.find((x) => x.id === sizeId)
  const max = Math.min(v?.left ?? MAX_PER_LINE, MAX_PER_LINE)
  const put = (thenCheckout: boolean) => {
    if (!v) { setSizeError('Please choose a size'); return }
    add({ variant_id: v.id, product_id: p.id, slug: p.slug, name: p.name, size: v.size, price: v.price ?? p.price, image: p.images[0] || '', max }, qty, max)
    if (thenCheckout) navigate('/checkout')
  }

  return (
    <div className="container-x pt-6">
      <nav className="mb-6 text-sm text-stone-500"><Link to="/shop" className="hover:text-ink">Shop</Link>{p.department && <> / <Link to={shopLink(p.department)} className="hover:text-ink">{departmentLabel(p.department)}</Link></>}{p.category && <> / <Link to={shopLink(p.department, p.category)} className="hover:text-ink">{p.category}</Link></>}</nav>
      <div className="grid gap-10 md:grid-cols-2 lg:gap-16">
        <Gallery images={p.images} name={p.name} />
        <div>
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-display text-3xl font-semibold leading-tight sm:text-4xl">{p.name}</h1>
            <WishlistButton product={p} className="mt-1 h-11 w-11 shrink-0 rounded-full border border-stone-300 bg-white hover:border-ink" />
          </div>
          {/* The chosen size's price; before choosing, the lowest one ("From") when sizes are priced differently */}
          <Price price={v ? v.price ?? p.price : p.price} mrp={p.mrp} from={!v && p.price_max > p.price} className="mt-3 text-xl" />
          <p className="mt-1 text-xs text-stone-500">Inclusive of all taxes</p>

          {p.sold_out ? (
            <Alert tone="info" className="mt-8">This piece is sold out for now. <Link to="/contact" className="underline">Ask us</Link> about a restock.</Alert>
          ) : (
            <div className="mt-8 space-y-6">
              <SizePicker variants={p.variants} value={sizeId} onChange={(id) => { setSizeId(id); setSizeError(''); setQty(1) }} error={sizeError} />
              {v?.left && <p className="-mt-3 text-sm font-medium text-clay-600">Only {v.left} left in {v.size}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <QtyStepper qty={qty} max={max} onChange={(q: number) => setQty(Math.max(1, Math.min(q, max)))} />
                <Button size="lg" className="flex-1" icon="bag" onClick={() => put(false)}>Add to bag</Button>
              </div>
              <Button size="lg" variant="accent" className="w-full" onClick={() => put(true)}>Buy now</Button>
            </div>
          )}

          <div className="mt-8 border-t border-stone-200">
            {p.description && <Details title="Description" open><p className="whitespace-pre-line">{p.description}</p></Details>}
            {(p.fabric || p.care) && (
              <Details title="Fabric & care">
                {p.fabric && <p><span className="font-medium text-ink">Fabric:</span> {p.fabric}</p>}
                {p.care && <p className="mt-1"><span className="font-medium text-ink">Care:</span> {p.care}</p>}
              </Details>
            )}
            <Details title="Shipping & returns">
              <p>Dispatched within 2–4 business days, with tracking. <Link to="/shipping-policy" className="underline">Shipping policy</Link></p>
              <p className="mt-2">Returns only for manufacturing defects reported within 24 hours of delivery, with an unboxing video. <Link to="/return-policy" className="underline">Return policy</Link></p>
            </Details>
          </div>
        </div>
      </div>
    </div>
  )
}
