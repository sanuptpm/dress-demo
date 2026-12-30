import { dateTime } from './format'
import type { Order, ReturnReason, ReturnItem, ReturnStatus, Store } from '../types'

export interface ReturnDraft { reason: ReturnReason | string; description: string; items: Pick<ReturnItem, 'name' | 'size' | 'qty'>[] }
export interface ReturnLink { kind: 'whatsapp' | 'email'; href: string }

export const RETURN_REASONS: { key: ReturnReason; label: string; hint: string }[] = [
  { key: 'defect', label: 'Manufacturing defect', hint: 'e.g. a torn seam, a print fault, a broken zip' },
  { key: 'damaged', label: 'Arrived damaged', hint: 'the parcel or piece was damaged in delivery' },
  { key: 'wrong_item', label: 'Wrong item sent', hint: 'a different piece or size from what you ordered' },
]
export const reasonLabel = (key: string): string => RETURN_REASONS.find((r) => r.key === key)?.label || key

export const RETURN_STATUS: Record<ReturnStatus, { label: string; tone: 'warn' | 'ok' | 'info'; text: string }> = {
  open: { label: 'Return requested', tone: 'warn', text: "We've received your request. Send us the photos and unboxing video on WhatsApp if you haven't yet; we reply within one business day." },
  approved: { label: 'Return approved', tone: 'ok', text: 'We confirmed the problem and will arrange a replacement or a full refund with you.' },
  rejected: { label: 'Return declined', tone: 'info', text: "After checking the photos and video, this request doesn't qualify under our return policy." },
}

/** The conditions from the return policy that the customer confirms before reporting a problem */
export const RETURN_CONDITIONS: { key: string; label: string }[] = [
  { key: 'has_unboxing_video', label: 'I recorded an uninterrupted unboxing video while opening the parcel' },
  { key: 'unused', label: 'The piece is unused, unwashed and unaltered, with its tags still on' },
  { key: 'not_size_or_mind', label: "This isn't a change of mind or the wrong size ordered" },
]

/** The message the customer sends with their photos and video */
export function returnMessage(order: Pick<Order, 'number' | 'delivered_at'>, request: ReturnDraft): string {
  const items = request.items.map((i) => `- ${i.name} (size ${i.size}, qty ${i.qty})`).join('\n')
  return [
    `Hello, I'd like to report a problem with order #${order.number}.`,
    `Reason: ${reasonLabel(request.reason)}`,
    `Items:\n${items}`,
    `Details: ${request.description}`,
    order.delivered_at && `Delivered: ${dateTime(order.delivered_at)}`,
    "I'm attaching the photos of the problem and the unboxing video.",
  ].filter(Boolean).join('\n\n')
}

/** A WhatsApp chat with the store, the message already typed; email when the store has no WhatsApp number */
export function returnLink(store: Partial<Pick<Store, 'whatsapp' | 'email'>> | null | undefined, order: Pick<Order, 'number' | 'delivered_at'>, request: ReturnDraft): ReturnLink | null {
  const text = returnMessage(order, request)
  if (store?.whatsapp) return { kind: 'whatsapp', href: `https://wa.me/${store.whatsapp}?text=${encodeURIComponent(text)}` }
  if (store?.email) return { kind: 'email', href: `mailto:${store.email}?subject=${encodeURIComponent(`Problem with order #${order.number}`)}&body=${encodeURIComponent(text)}` }
  return null
}

/** "5 h 20 min" left to report a problem */
export function timeLeft(deadline: string | number | Date, now: number = Date.now()): string {
  const mins = Math.max(0, Math.floor((new Date(deadline).getTime() - now) / 60000))
  const h = Math.floor(mins / 60)
  return h ? `${h} h ${mins % 60} min` : `${mins} min`
}
