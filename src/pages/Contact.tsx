import { useState, type ChangeEvent, type FormEvent } from 'react'
import Icon, { type IconName } from '../components/Icon'
import { Alert, Button, Field } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'

const BLANK = { name: '', email: '', phone: '', order_number: '', message: '', website: '' }
/** A way to reach the store: icon, label, text, and a link (none for the address and hours) */
type Way = [icon: IconName, label: string, text: string, href: string | null]

export default function Contact() {
  const { store } = useStore()
  const [form, setForm] = useState(BLANK)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const set = (k: keyof typeof BLANK) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await api('/api/contact', { method: 'POST', body: form }); setSent(true); setForm(BLANK) } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  const all: (Way | '')[] = store ? [
    store.email && ['mail', 'Email', store.email, `mailto:${store.email}`],
    store.phone && ['phone', 'Phone', store.phone, `tel:${store.phone.replace(/\s/g, '')}`],
    store.whatsapp && ['chat', 'WhatsApp', 'Chat with us', `https://wa.me/${store.whatsapp}`],
    store.instagram && ['instagram', 'Instagram', `@${store.instagram}`, `https://instagram.com/${store.instagram}`],
    store.address && ['pin', 'Studio', store.address, null],
    store.hours && ['clock', 'Hours', store.hours, null],
  ] : []
  const ways = all.filter((w): w is Way => Boolean(w))

  return (
    <div className="container-x pt-10">
      <h1 className="font-display text-4xl font-semibold">Contact us</h1>
      <p className="mt-2 max-w-xl text-stone-600">Questions about sizing, an order or a defect? We usually reply within one business day.</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <ul className="space-y-5">
          {ways.map(([icon, label, text, href]) => (
            <li key={label} className="flex gap-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sand"><Icon name={icon} className="h-4 w-4" /></span>
              <div>
                <p className="text-xs uppercase tracking-widest text-stone-500">{label}</p>
                {href ? <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="font-medium hover:underline">{text}</a> : <p className="whitespace-pre-line font-medium">{text}</p>}
              </div>
            </li>
          ))}
          <li className="rounded-xl bg-sand/70 p-4 text-sm text-stone-700">
            <p className="font-medium">Reporting a defect?</p>
            <p className="mt-1">Write within 24 hours of delivery with your order number, clear photos and an uninterrupted unboxing video.</p>
          </li>
        </ul>
        <div className="card p-6">
          {sent ? (
            <div className="py-10 text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Icon name="check" /></span>
              <p className="mt-3 font-display text-xl font-semibold">Message sent</p>
              <p className="mt-1 text-sm text-stone-600">Thank you. We'll get back to you soon.</p>
              <Button variant="secondary" className="mt-5" onClick={() => setSent(false)}>Send another</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" htmlFor="m-name"><input id="m-name" className="input" required minLength={2} value={form.name} onChange={set('name')} autoComplete="name" /></Field>
              <Field label="Email" htmlFor="m-email"><input id="m-email" type="email" className="input" required value={form.email} onChange={set('email')} autoComplete="email" /></Field>
              <Field label="Phone (optional)" htmlFor="m-phone"><input id="m-phone" type="tel" className="input" value={form.phone} onChange={set('phone')} autoComplete="tel" /></Field>
              <Field label="Order number (optional)" htmlFor="m-order"><input id="m-order" className="input" value={form.order_number} onChange={set('order_number')} /></Field>
              <Field label="Message" htmlFor="m-msg" className="sm:col-span-2"><textarea id="m-msg" rows={5} className="input" required minLength={5} maxLength={3000} value={form.message} onChange={set('message')} /></Field>
              {/* Hidden from people; bots fill it in */}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} className="hidden" aria-hidden="true" />
              {error && <Alert className="sm:col-span-2">{error.message}</Alert>}
              <Button type="submit" loading={busy} className="sm:col-span-2">Send message</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
