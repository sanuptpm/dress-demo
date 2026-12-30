import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SizePicker } from './Product'

const variants = [
  { id: 1, size: 'S', price: 150000, in_stock: false, left: null },
  { id: 2, size: 'M', price: 150000, in_stock: true, left: 2 },
  { id: 3, size: 'L', price: 150000, in_stock: true, left: null },
]

describe('SizePicker', () => {
  it('lets only sizes in stock be picked', () => {
    const onChange = vi.fn()
    render(<SizePicker variants={variants} value={null} onChange={onChange} />)
    expect(screen.getByRole('radio', { name: 'S' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'S' }))
    fireEvent.click(screen.getByRole('radio', { name: 'L' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(3)
  })
  it('shows the chosen size and an error', () => {
    render(<SizePicker variants={variants} value={2} onChange={() => {}} error="Please choose a size" />)
    expect(screen.getByRole('radio', { name: 'M' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Please choose a size')
  })
})

describe('SizePicker prices', () => {
  it('shows each size’s price only when sizes are priced differently', async () => {
    const { SizePicker } = await import('./Product')
    const sizes = (xxl: number) => [{ id: 1, size: 'M', price: 150000, in_stock: true }, { id: 2, size: 'XXL', price: xxl, in_stock: true }]
    const { rerender } = render(<SizePicker variants={sizes(175000)} value={null} onChange={() => {}} />)
    expect(screen.getByRole('radio', { name: /XXL/ })).toHaveTextContent('₹1,750')
    rerender(<SizePicker variants={sizes(150000)} value={null} onChange={() => {}} />)
    expect(screen.getByRole('radio', { name: /XXL/ })).not.toHaveTextContent('₹')
  })
})
