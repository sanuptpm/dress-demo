import { describe, expect, it } from 'vitest'
import { clampPan, coverScale, SHAPES, START } from './imageEdit'

describe('coverScale', () => {
  it('fills a portrait frame with a landscape photo by its height', () => {
    expect(coverScale(2000, 1000, 300, 400, 0)).toBeCloseTo(0.4)
  })
  it('swaps sides for a quarter turn', () => {
    expect(coverScale(2000, 1000, 300, 400, Math.PI / 2)).toBeCloseTo(0.3)
  })
  it('grows when straightened so no corner is empty', () => {
    expect(coverScale(1200, 1600, 1200, 1600, (5 * Math.PI) / 180)).toBeGreaterThan(1)
  })
})

describe('clampPan', () => {
  it('lets a landscape photo slide sideways but not up and down', () => {
    const e = clampPan({ ...START, panX: 5, panY: 5 }, 2000, 1000)
    expect(e.panX).toBeCloseTo((2000 * (4 / 3) / 1000 - 1) / 2)
    expect(e.panY).toBe(0)
  })
  it('allows moving once zoomed in, both ways', () => {
    const e = clampPan({ ...START, zoom: 2, straighten: 4, panX: -9, panY: 9 }, 1200, 1600)
    expect(e).toMatchObject({ panX: -0.5, panY: 0.5 })
  })
  it('lets a portrait phone photo slide up and down in a wide banner, not sideways', () => {
    const e = clampPan({ ...START, panX: 3, panY: -3 }, 1000, 1500, SHAPES.banner)
    const H = SHAPES.banner.h / SHAPES.banner.w
    expect(e.panX).toBe(0)
    expect(e.panY).toBeCloseTo(-((1.5 - H) / 2 / H))
  })
})
