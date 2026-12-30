import { money } from './format'
import type { Store } from '../types'

export type RichBlock = { type: 'p' | 'h'; text: string } | { type: 'ul'; items: string[] }

/**
 * Policy text to blocks: "## " starts a heading, "- " a list item, a blank line a new paragraph.
 * {shipping_fee} becomes the store's current shipping charge.
 */
export function parseRichText(text: string | null | undefined, store: Partial<Pick<Store, 'shipping_fee'>> = {}): RichBlock[] {
  const filled = String(text || '')
    .replaceAll('{shipping_fee}', money(store.shipping_fee))
  const blocks: RichBlock[] = []
  let para: string[] = []
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') })
    para = []
  }
  for (const raw of filled.split('\n')) {
    const line = raw.trim()
    if (!line) { flushPara(); continue }
    if (line.startsWith('## ')) { flushPara(); blocks.push({ type: 'h', text: line.slice(3).trim() }); continue }
    if (line.startsWith('- ')) {
      flushPara()
      const last = blocks[blocks.length - 1]
      if (last?.type === 'ul') last.items.push(line.slice(2).trim())
      else blocks.push({ type: 'ul', items: [line.slice(2).trim()] })
      continue
    }
    para.push(line)
  }
  flushPara()
  return blocks
}
