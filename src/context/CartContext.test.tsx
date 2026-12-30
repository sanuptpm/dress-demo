import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { CartProvider, useCart } from './CartContext'

afterEach(() => localStorage.clear())

const wrapper = ({ children }: { children: ReactNode }) => <CartProvider>{children}</CartProvider>
const tee = { variant_id: 7, product_id: 1, name: 'Tee', size: 'M', price: 89900, image: '' }

describe('CartContext', () => {
  it('adds, counts, totals and opens the drawer', () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    expect(result.current.count).toBe(0)
    act(() => result.current.add(tee, 2))
    expect(result.current.count).toBe(2)
    expect(result.current.subtotal).toBe(179800)
    expect(result.current.open).toBe(true)
    act(() => result.current.setQty(7, 3))
    expect(result.current.count).toBe(3)
    act(() => result.current.remove(7))
    expect(result.current.cart.lines).toEqual([])
  })

  it('keeps the bag in localStorage and reads it back', () => {
    const first = renderHook(() => useCart(), { wrapper })
    act(() => first.result.current.add(tee, 1))
    expect(JSON.parse(localStorage.getItem('store.cart')!).lines[0].variant_id).toBe(7)
    first.unmount()
    const again = renderHook(() => useCart(), { wrapper })
    expect(again.result.current.count).toBe(1)
    act(() => again.result.current.clear())
    expect(again.result.current.count).toBe(0)
  })

  it('follows the bag changed in another tab', () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const other = JSON.stringify({ lines: [{ ...tee, qty: 4 }] })
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'store.cart', newValue: other })) })
    expect(result.current.count).toBe(4)
  })

  it('says clearly when used outside its provider', () => {
    expect(() => renderHook(() => useCart())).toThrow('useCart needs a CartProvider')
  })
})
