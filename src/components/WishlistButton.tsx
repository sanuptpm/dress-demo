import { useWishlist } from '../context/Wishlist'
import type { ProductCard } from '../types'
import Icon from './Icon'

/** A heart that saves the product to the wishlist (or asks the shopper to sign in) */
interface WishlistButtonProps {
  product: ProductCard
  className?: string
  withLabel?: boolean
}

export default function WishlistButton({ product, className = '', withLabel = false }: WishlistButtonProps) {
  const { has, toggle } = useWishlist()
  const saved = has(product.id)
  const label = saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
  return (
    <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(product) }} aria-pressed={saved} aria-label={withLabel ? undefined : label} title={label}
      className={`inline-flex items-center justify-center gap-2 transition-colors ${saved ? 'text-clay-600' : 'text-stone-700 hover:text-clay-600'} ${className}`}>
      <Icon name="heart" className="h-5 w-5" filled={saved} />
      {withLabel && <span className="text-sm font-medium">{saved ? 'Saved to wishlist' : 'Save to wishlist'}</span>}
    </button>
  )
}
