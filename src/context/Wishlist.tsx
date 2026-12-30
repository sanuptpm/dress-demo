import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, type ApiError } from '../lib/api'
import type { ProductCard } from '../types'
import { useCustomer } from './CustomerAuth'

interface WishlistValue {
  items: ProductCard[] | null
  error: ApiError | null
  has: (productId: number) => boolean
  toggle: (product: ProductCard) => Promise<void>
  reload: () => Promise<void>
  count: number
}

const WishlistContext = createContext<WishlistValue | null>(null)

/** The signed-in customer's saved products. Signed out, the heart sends them to sign in first. */
export function WishlistProvider({ children }: { children: ReactNode }) {
  const { signedIn, customer } = useCustomer()
  const navigate = useNavigate()
  const location = useLocation()
  const [items, setItems] = useState<ProductCard[] | null>(null)   // product cards, newest first; null until loaded
  const [error, setError] = useState<ApiError | null>(null)

  const load = useCallback(() => {
    setError(null)
    return api<ProductCard[]>('/api/account/wishlist').then(setItems).catch(setError)
  }, [])
  useEffect(() => { if (signedIn) load(); else setItems(null) }, [signedIn, customer?.id, load])

  const has = (productId: number) => Boolean(items?.some((p) => p.id === productId))
  const toggle = async (product: ProductCard) => {
    if (!signedIn) { navigate('/account/login', { state: { from: location.pathname + location.search } }); return }
    const saved = has(product.id)
    setItems((list) => (saved ? (list || []).filter((p) => p.id !== product.id) : [product, ...(list || [])]))
    try {
      await api(`/api/account/wishlist/${product.id}`, { method: saved ? 'DELETE' : 'PUT' })
    } catch (e) {
      setError(e as ApiError)
      load()
    }
  }
  return <WishlistContext.Provider value={{ items, error, has, toggle, reload: load, count: items?.length || 0 }}>{children}</WishlistContext.Provider>
}

export function useWishlist(): WishlistValue {
  const v = useContext(WishlistContext)
  if (!v) throw new Error('useWishlist needs a WishlistProvider')
  return v
}
