// UPI payment links (NPCI "upi://pay"), read by GPay, PhonePe, Paytm, BHIM and every bank's UPI app.

export const UPI_ID = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$/

/** A link that asks for `amount` paise to be paid to the UPI ID `vpa`. Null without a valid UPI ID or amount. */
export interface UpiRequest { vpa?: string | null; name?: string | null; amount: number; note?: string }

export function upiLink({ vpa, name, amount, note }: UpiRequest): string | null {
  if (!vpa || !UPI_ID.test(vpa) || !(amount > 0)) return null
  const q = [`pa=${vpa}`, `pn=${encodeURIComponent((name || 'Shop').slice(0, 50))}`, `am=${(amount / 100).toFixed(2)}`, 'cu=INR']
  if (note) q.push(`tn=${encodeURIComponent(note.slice(0, 50))}`)
  return `upi://pay?${q.join('&')}`
}
