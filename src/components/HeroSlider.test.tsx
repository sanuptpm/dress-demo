import type { ComponentProps } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { linkProblem } from '../admin/Banners'
import HeroSlider, { counter, eyebrow, wrap } from './HeroSlider'

const banners = [
  { id: 1, image: '/uploads/a.webp', title: 'Festive edit', subtitle: 'Kurtas and sets', button_label: 'Shop women', link: '/shop?department=women' },
  { id: 2, image: '/uploads/b.webp', title: 'Kids collection', subtitle: '', button_label: 'Shop kids', link: '/shop?department=kids' },
  { id: 3, image: '/uploads/c.webp', title: 'Lookbook', subtitle: '', button_label: 'Read', link: 'https://example.com/look' },
]
const slide = (n: number) => screen.getByRole('group', { name: `${n} of 3` })
const page = (props: ComponentProps<typeof HeroSlider>) => render(<MemoryRouter><HeroSlider {...props} /></MemoryRouter>)

beforeEach(() => { vi.useFakeTimers(); window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia })
afterEach(() => vi.useRealTimers())

describe('HeroSlider', () => {
  it('wraps round both ways and counts', () => { expect(wrap(3, 3)).toBe(0); expect(wrap(-1, 3)).toBe(2); expect(counter(0, 4)).toBe('01 / 04') })

  it('shows banners with their buttons, and moves with arrows, dots and by itself', () => {
    page({ banners })
    expect(slide(1)).toHaveAttribute('aria-hidden', 'false')
    expect(screen.getByRole('link', { name: /Shop women/ })).toHaveAttribute('href', '/shop?department=women')
    expect(screen.getByRole('link', { name: /Read/, hidden: true })).toHaveAttribute('target', '_blank')

    fireEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(slide(2)).toHaveAttribute('aria-hidden', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }))
    expect(slide(3)).toHaveAttribute('aria-hidden', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Go to slide 1' }))
    expect(slide(1)).toHaveAttribute('aria-hidden', 'false')

    act(() => { vi.advanceTimersByTime(6000) })
    expect(slide(2)).toHaveAttribute('aria-hidden', 'false')
  })

  it('keeps sliding under the mouse, but holds while the tab is hidden', () => {
    page({ banners })
    fireEvent.mouseEnter(screen.getByRole('region', { name: 'Highlights' }))
    act(() => { vi.advanceTimersByTime(6000) })
    expect(slide(2)).toHaveAttribute('aria-hidden', 'false')
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    act(() => { vi.advanceTimersByTime(30000) })
    expect(slide(2)).toHaveAttribute('aria-hidden', 'false')
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
  })

  it('shows featured pieces when there are no banners, and nothing when there is nothing to show', () => {
    page({ banners: [], products: [{ id: 5, slug: 'linen-shirt', name: 'Linen Shirt', category: 'Shirts', price: 249900, images: ['/uploads/s.webp'] }], tagline: 'Made with care' })
    expect(screen.getByRole('heading', { name: 'Made with care' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next slide' })).not.toBeInTheDocument()   // one slide: no arrows
    const { container } = render(<MemoryRouter><HeroSlider banners={[]} products={[]} /></MemoryRouter>)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('banner links', () => {
  it('accepts store pages and https, refuses the rest', () => {
    expect(linkProblem('/shop?department=kids')).toBe(null)
    expect(linkProblem('https://example.com')).toBe(null)
    expect(linkProblem('')).toBe(null)
    expect(linkProblem('//evil.example')).toMatch(/https/)
    expect(linkProblem('javascript:alert(1)')).toMatch(/https/)
  })
})

describe('eyebrow', () => {
  it('names the collection a banner leads to', () => {
    expect(eyebrow('/shop?department=women')).toBe('Womenswear · New season')
    expect(eyebrow('/shop?category=Shirts')).toBe('')
    expect(eyebrow('')).toBe('')
  })
})
