import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useApi } from './hooks'

afterEach(() => vi.restoreAllMocks())

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status })

describe('useApi', () => {
  it('loads, then gives the data', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json([{ id: 1 }])))
    const { result } = renderHook(() => useApi<{ id: number }[]>('/api/products'))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual([{ id: 1 }])
    expect(result.current.error).toBeNull()
  })

  it('gives the error with the server message', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json({ detail: 'Not found' }, 404)))
    const { result } = renderHook(() => useApi('/api/products/nope'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toMatchObject({ message: 'Not found', status: 404 })
    expect(result.current.data).toBeNull()
  })

  it('loads nothing without a path', () => {
    const f = vi.spyOn(globalThis, 'fetch')
    const { result } = renderHook(() => useApi(null))
    expect(result.current.loading).toBe(false)
    expect(f).not.toHaveBeenCalled()
  })

  it('reloads on reload() and when the params change, and setData replaces the data', async () => {
    let n = 0
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(json({ n: ++n })))
    const { result, rerender } = renderHook(({ q }) => useApi<{ n: number }>('/api/products', { q }), { initialProps: { q: 'tee' } })
    await waitFor(() => expect(result.current.data).toEqual({ n: 1 }))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.data).toEqual({ n: 2 }))
    rerender({ q: 'shirt' })
    await waitFor(() => expect(result.current.data).toEqual({ n: 3 }))
    expect(String(f.mock.calls[2][0])).toMatch(/q=shirt$/)
    act(() => result.current.setData({ n: 99 }))
    expect(result.current.data).toEqual({ n: 99 })
  })
})
