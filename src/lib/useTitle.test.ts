import { describe, expect, it } from 'vitest'
import { pageTitle } from './useTitle'

describe('pageTitle', () => {
  it('puts the page before the store name', () => {
    expect(pageTitle('Linen Shirt', 'Studio Loom')).toBe('Linen Shirt · Studio Loom')
    expect(pageTitle('', 'Studio Loom')).toBe('Studio Loom')
  })
})
