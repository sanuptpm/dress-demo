import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Alert, Button, Empty, Field, Price } from './ui'

describe('Button', () => {
  it('is a button that clicks, and is disabled while loading', () => {
    const click = vi.fn()
    const { rerender } = render(<Button onClick={click}>Save</Button>)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(click).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button')
    rerender(<Button onClick={click} loading>Save</Button>)
    expect(screen.getByRole('button', { name: /Save/ })).toBeDisabled()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
  })

  it('with `to` it is a link', () => {
    render(<MemoryRouter><Button to="/shop" title="Go shopping">Shop</Button></MemoryRouter>)
    const link = screen.getByRole('link', { name: 'Shop' })
    expect(link).toHaveAttribute('href', '/shop')
    expect(link).toHaveAttribute('title', 'Go shopping')
  })
})

describe('Field, Alert and Empty', () => {
  it('a field shows its label, and the error in place of the hint', () => {
    const { rerender } = render(<Field label="Email" htmlFor="e" hint="We never share it"><input id="e" /></Field>)
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByText('We never share it')).toBeInTheDocument()
    rerender(<Field label="Email" htmlFor="e" hint="We never share it" error="Enter an email"><input id="e" /></Field>)
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an email')
    expect(screen.queryByText('We never share it')).not.toBeInTheDocument()
  })

  it('an error alert is announced, other tones are a status', () => {
    const { rerender } = render(<Alert>Something broke</Alert>)
    expect(screen.getByRole('alert')).toHaveTextContent('Something broke')
    rerender(<Alert tone="ok">Saved</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
  })

  it('an empty state shows its title and text', () => {
    render(<Empty title="Your bag is empty">Add something you like.</Empty>)
    expect(screen.getByText('Your bag is empty')).toBeInTheDocument()
    expect(screen.getByText('Add something you like.')).toBeInTheDocument()
  })
})

describe('Price', () => {
  it('shows the MRP struck through and the % off', () => {
    render(<Price price={150000} mrp={200000} />)
    expect(screen.getByText('₹1,500')).toBeInTheDocument()
    expect(screen.getByText('₹2,000')).toHaveClass('line-through')
    expect(screen.getByText('25% off')).toBeInTheDocument()
  })

  it('no MRP, or an MRP not above the price: just the price; `from` for sizes priced differently', () => {
    const { container, rerender } = render(<Price price={79950} />)
    expect(container).toHaveTextContent(/^₹799\.5$/)
    rerender(<Price price={79950} mrp={79950} from />)
    expect(container).toHaveTextContent(/^From ₹799\.5$/)
  })
})
