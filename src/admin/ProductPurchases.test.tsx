import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { billTotal, ReceiveStock } from './ProductPurchases'

afterEach(() => vi.restoreAllMocks())
const PRODUCT = { id: 3, supplier: 'Weavers Co', variants: [
  { id: 11, size: 'M', is_active: true, cost_price: 60000 }, { id: 12, size: 'L', is_active: true, cost_price: 0 }, { id: 13, size: 'XL', is_active: false, cost_price: 0 }] }

describe('ReceiveStock', () => {
  it('adds up the bill', () => {
    expect(billTotal([{ qty: '2', cost: '600' }, { qty: '', cost: '5' }, { qty: '1', cost: '99.50' }])).toBe(129950)
  })
  it("records the supplier's bill for the sizes that came in, and offers their labels", async () => {
    const posted: unknown[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, opts) => {
      posted.push(JSON.parse(opts?.body as string))
      return Promise.resolve(new Response(JSON.stringify({ id: 9, supplier: 'Weavers Co', total: 380000, items: [{ variant_id: 11, size: 'M', qty: 5, unit_cost: 60000 }, { variant_id: 12, size: 'L', qty: 1, unit_cost: 80000 }] }), { status: 201 }))
    })
    const onDone = vi.fn()
    render(<ReceiveStock product={PRODUCT} suppliers={['Weavers Co']} onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }))
    expect(screen.getByLabelText('Supplier')).toHaveValue('Weavers Co')
    expect(screen.getByLabelText('Cost of M')).toHaveValue('600')          // filled from the size's cost
    expect(screen.queryByLabelText('Pieces of XL received')).not.toBeInTheDocument()   // hidden sizes left out
    const add = screen.getByRole('button', { name: 'Add to stock' })
    expect(add).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Pieces of M received'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Pieces of L received'), { target: { value: '1' } })
    expect(add).toBeDisabled()                                               // L has no cost yet
    fireEvent.change(screen.getByLabelText('Cost of L'), { target: { value: '800' } })
    fireEvent.change(screen.getByLabelText('Bill no.'), { target: { value: 'B-7' } })
    fireEvent.click(add)
    expect(await screen.findByText(/Added 6 pieces from Weavers Co/)).toBeInTheDocument()
    expect(posted[0]).toMatchObject({ supplier: 'Weavers Co', bill_number: 'B-7', items: [{ variant_id: 11, qty: 5, unit_cost: 60000 }, { variant_id: 12, qty: 1, unit_cost: 80000 }] })
    expect(screen.getByRole('link', { name: 'Print their labels' })).toHaveAttribute('href', '#/admin/labels?v=11:5,12:1')
    expect(onDone).toHaveBeenCalled()
  })
})
