import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ProductCard } from '../types'
import WishlistButton from './WishlistButton'

const state = { saved: false, toggle: vi.fn() }
vi.mock('../context/Wishlist', () => ({ useWishlist: () => ({ has: () => state.saved, toggle: state.toggle }) }))

describe('WishlistButton', () => {
  it('saves the product and says whether it is saved', () => {
    const p = { id: 7, name: 'Oxford Shirt' } as ProductCard
    const { rerender } = render(<WishlistButton product={p} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save Oxford Shirt to wishlist' }))
    expect(state.toggle).toHaveBeenCalledWith(p)
    state.saved = true
    rerender(<WishlistButton product={p} />)
    expect(screen.getByRole('button', { name: 'Remove Oxford Shirt from wishlist' })).toHaveAttribute('aria-pressed', 'true')
  })
})
