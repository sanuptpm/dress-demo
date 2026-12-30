import { Link } from 'react-router-dom'
import { placeLabel } from '../lib/departments'
import type { ProductCard as Card } from '../types'
import { Price } from './ui'
import WishlistButton from './WishlistButton'

export default function ProductCard({ p }: { p: Card }) {
  const [first, second] = p.images
  return (
    <div className="relative">
    <WishlistButton product={p} className="absolute right-2.5 top-2.5 z-10 h-9 w-9 rounded-full bg-white/90 shadow-sm backdrop-blur" />
    <Link to={`/product/${p.slug}`} className="group block">
      <div className="relative aspect-[3/4] overflow-hidden rounded-xl bg-sand">
        {first && <img src={first} alt={p.name} loading="lazy" className={`h-full w-full object-cover transition duration-500 group-hover:scale-[1.03] ${p.sold_out ? 'opacity-60 grayscale-[40%]' : ''}`} />}
        {second && !p.sold_out && <img src={second} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
        {p.sold_out && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-xs font-medium">Sold out</span>}
        {!p.sold_out && p.mrp != null && p.mrp > p.price && <span className="absolute left-3 top-3 rounded-full bg-clay-600 px-3 py-1 text-xs font-medium text-white">Sale</span>}
      </div>
      <div className="mt-3 space-y-1">
        <p className="text-xs uppercase tracking-widest text-stone-500">{placeLabel(p.department, p.category)}</p>
        <p className="font-medium leading-snug group-hover:underline group-hover:underline-offset-4">{p.name}</p>
        <Price price={p.price} mrp={p.mrp} from={p.price_max > p.price} className="text-sm" />
        {!p.sold_out && p.sizes.length > 0 && <p className="text-xs text-stone-500">{p.sizes.join(' · ')}</p>}
      </div>
    </Link>
    </div>
  )
}
