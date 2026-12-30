import { Link } from 'react-router-dom'
import HeroSlider from '../components/HeroSlider'
import LatestOrder from '../components/LatestOrder'
import ProductCard from '../components/ProductCard'
import { Loading } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { useApi } from '../lib/hooks'
import useTitle from '../lib/useTitle'
import type { Banner, ProductCard as Card } from '../types'

const NEW_ARRIVALS = 8   // two rows
const MORE = 8           // two more rows below, then a link to the shop

export default function Home() {
  const { store } = useStore()
  useTitle('')
  const featured = useApi<Card[]>('/api/products', { featured: true })
  const latest = useApi<Card[]>('/api/products', { sort: 'new' })
  const banners = useApi<Banner[]>('/api/banners')
  // The 8 newest pieces (in-stock ones first: the API puts sold-out pieces last)
  const newest = (latest.data || []).slice(0, NEW_ARRIVALS)
  // Below them: the featured pieces, or else the next newest so nothing shows twice
  const shown = new Set(newest.map((p) => p.id))
  const more = (featured.data?.length ? featured.data : (latest.data || []).slice(NEW_ARRIVALS)).filter((p) => !shown.has(p.id))

  return (
    <>
      {banners.data || banners.error ? (
        <HeroSlider banners={banners.data} products={featured.data?.length ? featured.data : latest.data} tagline={store?.tagline} />
      ) : <div className="h-[72vh] min-h-[28rem] max-h-[46rem] bg-stone-900" aria-hidden="true" />}
      <LatestOrder />

      {newest.length > 0 && (
        <section className="container-x pt-16" aria-labelledby="new-in">
          <div className="mb-6 flex items-end justify-between">
            <h2 id="new-in" className="font-display text-3xl font-semibold">New arrivals</h2>
            <Link to="/shop" className="text-sm underline underline-offset-4">View all</Link>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 lg:gap-x-6">
            {newest.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}

      {(featured.loading || latest.loading) && !latest.data ? <Loading /> : more.length > 0 && (
        <section className="container-x pt-16">
          <div className="mb-6 flex items-end justify-between">
            <h2 className="font-display text-3xl font-semibold">{featured.data?.length ? 'Our favourites' : 'More to explore'}</h2>
            <Link to="/shop" className="text-sm underline underline-offset-4">View all</Link>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-4 lg:gap-x-6">
            {more.slice(0, MORE).map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}

      {(latest.data?.length ?? 0) > 0 && (
        <div className="container-x pt-14 text-center">
          <Link to="/shop" className="inline-flex items-center rounded-full border border-ink px-7 py-3 text-sm font-medium transition hover:bg-ink hover:text-white">Browse all products</Link>
        </div>
      )}
    </>
  )
}
