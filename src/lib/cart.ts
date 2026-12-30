/** The bag, kept in the browser. A line is one size of one product. */
export interface CartLine {
  variant_id: number
  product_id?: number
  slug?: string
  name?: string
  size?: string
  image?: string
  price: number
  /** stock left when it was added; the drawer's stepper stops there */
  max?: number
  qty: number
}
export type CartItem = Omit<CartLine, 'qty'>
export interface Cart {
  lines: CartLine[]
}

export const MAX_PER_LINE = 10

export const emptyCart = (): Cart => ({ lines: [] })

export function addLine(cart: Cart, item: CartItem, qty = 1, max = MAX_PER_LINE): Cart {
  const limit = Math.min(max, MAX_PER_LINE)
  const found = cart.lines.find((l) => l.variant_id === item.variant_id)
  if (found) {
    return { ...cart, lines: cart.lines.map((l) => (l === found ? { ...l, ...item, qty: Math.min(l.qty + qty, limit) } : l)) }
  }
  return { ...cart, lines: [...cart.lines, { ...item, qty: Math.min(qty, limit) }] }
}

export function setQty(cart: Cart, variantId: number, qty: number): Cart {
  if (qty < 1) return removeLine(cart, variantId)
  return { ...cart, lines: cart.lines.map((l) => (l.variant_id === variantId ? { ...l, qty: Math.min(qty, MAX_PER_LINE) } : l)) }
}

export function removeLine(cart: Cart, variantId: number): Cart {
  return { ...cart, lines: cart.lines.filter((l) => l.variant_id !== variantId) }
}

export const itemCount = (cart: Cart): number => cart.lines.reduce((s, l) => s + l.qty, 0)
export const subtotal = (cart: Cart): number => cart.lines.reduce((s, l) => s + l.price * l.qty, 0)
export const toItems = (cart: Cart): { variant_id: number; qty: number }[] => cart.lines.map((l) => ({ variant_id: l.variant_id, qty: l.qty }))

/** Read a saved bag, dropping anything malformed */
export function parseCart(text: string | null): Cart {
  try {
    const c = JSON.parse(text ?? '')
    const lines = ((c?.lines || []) as CartLine[]).filter((l) => Number.isInteger(l?.variant_id) && Number.isInteger(l?.qty) && l.qty > 0)
    return { lines }
  } catch {
    return emptyCart()
  }
}
