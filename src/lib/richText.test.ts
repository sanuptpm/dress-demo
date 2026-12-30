import { describe, expect, it } from 'vitest'
import { parseRichText } from './richText'

describe('parseRichText', () => {
  it('reads headings, lists and paragraphs', () => {
    const text = 'Intro line one\nline two\n\n## Rules\n- First\n- Second\nAfter list'
    expect(parseRichText(text)).toEqual([
      { type: 'p', text: 'Intro line one line two' },
      { type: 'h', text: 'Rules' },
      { type: 'ul', items: ['First', 'Second'] },
      { type: 'p', text: 'After list' },
    ])
  })
  it('fills in the shipping charges', () => {
    expect(parseRichText('- {shipping_fee} per order', { shipping_fee: 7900 }))
      .toEqual([{ type: 'ul', items: ['₹79 per order'] }])
  })
  it('copes with nothing', () => expect(parseRichText(null)).toEqual([]))
})
