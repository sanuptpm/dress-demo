import ProductCard from '../../components/ProductCard'
import { Alert, Button, Empty, Loading } from '../../components/ui'
import { useWishlist } from '../../context/Wishlist'
import { AccountPage } from './AccountLayout'

export default function AccountWishlist() {
  const { items, error } = useWishlist()
  return (
    <AccountPage title="Wishlist" subtitle="Pieces you saved with the heart. Tap the heart again to remove one.">
      {error && <Alert className="mb-4">{error.message}</Alert>}
      {!items ? <Loading /> : !items.length ? (
        <div className="card"><Empty icon="heart" title="Your wishlist is empty">Tap the heart on any piece to save it here.<Button to="/shop" variant="secondary" className="mt-4">Start shopping</Button></Empty></div>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3">
          {items.map((p) => <ProductCard key={p.id} p={p} />)}
        </div>
      )}
    </AccountPage>
  )
}
