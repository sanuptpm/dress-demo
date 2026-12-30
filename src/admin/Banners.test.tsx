import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Banners from './Banners'

afterEach(() => vi.restoreAllMocks())
const BANNER = { id: 1, image: '/uploads/banner.jpg', title: 'Festive edit', subtitle: '', button_label: 'Shop now', link: '/shop', is_active: true, position: 1 }

describe('Banners', () => {
  it('opens the picture editor at the wide banner shape', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(JSON.stringify([BANNER]))))
    render(<MemoryRouter><Banners /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit picture' }))
    expect(screen.getByRole('dialog', { name: 'Edit picture' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Edit banner picture' })).toBeInTheDocument()
    expect(screen.getByText(/saved as a wide 16:7 banner/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Replace' })).toBeInTheDocument()
  })
})
