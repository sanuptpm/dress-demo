import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { useStore } from '../context/StoreContext'
import { money } from '../lib/format'
import { MAX_PER_LINE } from '../lib/cart'
import type { Store } from '../types'
import Icon from './Icon'
import { Button, Empty } from './ui'

interface QtyStepperProps {
  qty: number
  onChange: (qty: number) => void
  max?: number
  small?: boolean
}

export function QtyStepper({ qty, onChange, max = MAX_PER_LINE, small }: QtyStepperProps) {
  const btn = `flex items-center justify-center text-stone-600 hover:text-ink disabled:text-stone-300 ${small ? 'h-8 w-8' : 'h-11 w-11'}`
  return (
    <div className="inline-flex items-center rounded-full border border-stone-300 bg-white">
      <button type="button" className={btn} onClick={() => onChange(qty - 1)} aria-label="One fewer"><Icon name={qty === 1 && small ? 'trash' : 'minus'} className="h-4 w-4" /></button>
      <span className={`text-center text-sm font-medium tabular-nums ${small ? 'w-6' : 'w-8'}`} aria-live="polite">{qty}</span>
      <button type="button" className={btn} onClick={() => onChange(qty + 1)} disabled={qty >= max} aria-label="One more"><Icon name="plus" className="h-4 w-4" /></button>
    </div>
  )
}

export function shippingNote(store: Pick<Store, 'shipping_fee'> | null | undefined): string | null {
  return store?.shipping_fee ? `Shipping ${money(store.shipping_fee)} is added at checkout` : null
}

export default function CartDrawer() {
  const { cart, open, setOpen, setQty, remove, subtotal } = useCart()
  const { store } = useStore()
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
  }, [open, setOpen])

  if (!open) return null
  const note = shippingNote(store)
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Your bag">
      <div className="animate-fade-in absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
      <aside className="animate-slide-in absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-paper shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 className="font-display text-xl font-semibold">Your bag</h2>
          <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-sand" aria-label="Close"><Icon name="close" /></button>
        </div>
        {cart.lines.length === 0 ? (
          <Empty icon="bag" title="Your bag is empty" className="flex-1">
            <Button variant="secondary" className="mt-4" onClick={() => { setOpen(false); navigate('/shop') }}>Start shopping</Button>
          </Empty>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-stone-200 overflow-y-auto px-5">
              {cart.lines.map((l) => (
                <li key={l.variant_id} className="flex gap-4 py-4">
                  <Link to={`/product/${l.slug}`} onClick={() => setOpen(false)} className="h-28 w-21 shrink-0 overflow-hidden rounded-lg bg-sand">
                    {l.image && <img src={l.image} alt="" className="h-full w-full object-cover" />}
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3">
                      <Link to={`/product/${l.slug}`} onClick={() => setOpen(false)} className="font-medium leading-snug hover:underline">{l.name}</Link>
                      <span className="shrink-0 text-sm font-medium tabular-nums">{money(l.price * l.qty)}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-stone-500">Size {l.size} · {money(l.price)}</p>
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <QtyStepper small qty={l.qty} max={l.max ?? MAX_PER_LINE} onChange={(q) => setQty(l.variant_id, q)} />
                      <button type="button" onClick={() => remove(l.variant_id)} className="text-xs text-stone-500 underline-offset-2 hover:text-ink hover:underline">Remove</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-3 border-t border-stone-200 px-5 py-5">
              {note && <p className="rounded-lg bg-sand px-3 py-2 text-center text-xs text-stone-700">{note}</p>}
              <div className="flex justify-between text-base font-semibold"><span>Subtotal</span><span className="tabular-nums">{money(subtotal)}</span></div>
              <p className="text-xs text-stone-500">Shipping is worked out at checkout.</p>
              <Button className="w-full" size="lg" onClick={() => { setOpen(false); navigate('/checkout') }}>Checkout</Button>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
