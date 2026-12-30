import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { addLine, emptyCart, itemCount, parseCart, removeLine, setQty, subtotal, type Cart, type CartItem } from '../lib/cart'

const KEY = 'store.cart'

interface CartValue {
  cart: Cart
  open: boolean
  setOpen: (open: boolean) => void
  /** Add a size to the bag (up to `max`, the stock left) and open the drawer */
  add: (item: CartItem, qty?: number, max?: number) => void
  setQty: (variantId: number, qty: number) => void
  remove: (variantId: number) => void
  clear: () => void
  count: number
  subtotal: number
}

const CartContext = createContext<CartValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(() => parseCart(localStorage.getItem(KEY)))
  const [open, setOpen] = useState(false)

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(cart)) }, [cart])
  // Keep tabs in step
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === KEY) setCart(parseCart(e.newValue)) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const add = useCallback((item: CartItem, qty?: number, max?: number) => { setCart((c) => addLine(c, item, qty, max)); setOpen(true) }, [])
  const value = useMemo<CartValue>(() => ({
    cart, open, setOpen, add,
    setQty: (vid, q) => setCart((c) => setQty(c, vid, q)),
    remove: (vid) => setCart((c) => removeLine(c, vid)),
    clear: () => setCart(emptyCart()),
    count: itemCount(cart),
    subtotal: subtotal(cart),
  }), [cart, open, add])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartValue {
  const v = useContext(CartContext)
  if (!v) throw new Error('useCart needs a CartProvider')
  return v
}
