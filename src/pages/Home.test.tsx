import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProductCard } from '../types'
import Home from './Home'

vi.mock('../context/StoreContext', () => ({ useStore: () => ({ store: { tagline: 'Made with care' } }) }))
vi.mock('../context/CustomerAuth', () => ({ useCustomer: () => ({ signedIn: false }) }))
vi.mock('../context/Wishlist', () => ({ useWishlist: () => ({ has: () => false, toggle: () => {} }) }))
afterEach(() => vi.restoreAllMocks())

const product = (id: number): ProductCard => ({ id, slug: `p${id}`, name: `Piece ${id}`, department: 'women', category: 'Dresses', price: 100000, price_max: 100000, mrp: null, images: [], sizes: ['M'], sold_out: false })

function serve({ featured = [], latest }: { featured?: ProductCard[]; latest: ProductCard[] }) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    const data = String(url).includes('featured=true') ? featured : latest
    return Promise.resolve(new Response(JSON.stringify(data), { status: 200 }))
  })
}
const names = (section: HTMLElement | null) => within(section!).getAllByRole('link').map((a) => a.textContent?.match(/Piece \d+/)?.[0]).filter(Boolean)

describe('Home', () => {
  it('shows the 8 newest pieces under New arrivals, and the next ones below without repeating', async () => {
    serve({ latest: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(product) })
    render(<MemoryRouter><Home /></MemoryRouter>)
    const newIn = (await screen.findByRole('heading', { name: 'New arrivals' })).closest('section')
    expect(names(newIn)).toEqual(['Piece 1', 'Piece 2', 'Piece 3', 'Piece 4', 'Piece 5', 'Piece 6', 'Piece 7', 'Piece 8'])
    const more = screen.getByRole('heading', { name: 'More to explore' }).closest('section')
    expect(names(more)).toEqual(['Piece 9', 'Piece 10'])
    expect(screen.getByRole('link', { name: 'Browse all products' })).toHaveAttribute('href', '/shop')
    expect(screen.queryByText('Shop by')).not.toBeInTheDocument()
  })
  it('shows featured pieces below when there are some', async () => {
    serve({ featured: [product(9), product(1)], latest: [1, 2].map(product) })   // 1 is new and featured
    render(<MemoryRouter><Home /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Our favourites' })).toBeInTheDocument()
    expect(names(screen.getByRole('heading', { name: 'New arrivals' }).closest('section'))).toEqual(['Piece 1', 'Piece 2'])
    expect(names(screen.getByRole('heading', { name: 'Our favourites' }).closest('section'))).toEqual(['Piece 9'])
  })
})
