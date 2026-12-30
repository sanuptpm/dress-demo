import { expect, it } from 'vitest'
import { db, relativePictures, resetDemo } from './db'

it('serves pictures with relative paths, so the site works under a sub-path', () => {
  resetDemo()
  const all = JSON.stringify([db().products, db().banners, db().order_items])
  expect(all).not.toContain('"/uploads/')
  expect(db().products[0].images[0]).toMatch(/^uploads\//)
  expect(relativePictures({ a: ['/uploads/x.webp', 'https://x/y.png'] })).toEqual({ a: ['uploads/x.webp', 'https://x/y.png'] })
})
