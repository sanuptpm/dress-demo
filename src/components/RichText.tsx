import type { Store } from '../types'
import { parseRichText } from '../lib/richText'

/** Policy pages: headings, lists and paragraphs from the plain text the owner edits in admin */
export default function RichText({ text, store }: { text?: string | null; store?: Partial<Pick<Store, 'shipping_fee'>> }) {
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-stone-700">
      {parseRichText(text, store).map((b, i) => {
        if (b.type === 'h') return <h2 key={i} className="pt-4 font-display text-xl font-semibold text-ink">{b.text}</h2>
        if (b.type === 'ul') {
          return (
            <ul key={i} className="space-y-2">
              {b.items.map((it, j) => <li key={j} className="flex gap-3"><span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-clay-500" />{it}</li>)}
            </ul>
          )
        }
        return <p key={i}>{b.text}</p>
      })}
    </div>
  )
}
