import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Button, Field } from '../../components/ui'
import { useCustomer } from '../../context/CustomerAuth'
import { checkProfile, STATES } from '../../lib/account'
import { api, type ApiError } from '../../lib/api'
import type { Account, SignedIn } from '../../types'
import { AccountPage } from './AccountLayout'

type Profile = Pick<Account, 'name' | 'phone' | 'address1' | 'address2' | 'city' | 'state' | 'pincode'>
type Msg = { tone: 'ok' | 'error'; text: string } | null

function Details({ customer, onSaved }: { customer: Account; onSaved: (c: Account) => void }) {
  const pick = (c: Account): Profile => ({ name: c.name, phone: c.phone, address1: c.address1, address2: c.address2, city: c.city, state: c.state, pincode: c.pincode })
  const [form, setForm] = useState(() => pick(customer))
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const errors: Partial<Record<keyof Profile, string>> = touched ? checkProfile(form) : {}
  const set = (k: keyof Profile) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setMsg(null); setForm((f) => ({ ...f, [k]: e.target.value })) }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (Object.keys(checkProfile(form)).length) return
    setBusy(true); setMsg(null)
    try {
      const c = await api<Account>('/api/account/me', { method: 'PUT', body: form })
      onSaved(c); setForm(pick(c)); setTouched(false); setMsg({ tone: 'ok', text: 'Saved' })
    } catch (err) { setMsg({ tone: 'error', text: (err as ApiError).message }) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name" htmlFor="p-name" error={errors.name}><input id="p-name" className="input" autoComplete="name" value={form.name} onChange={set('name')} /></Field>
      <Field label="Mobile number" htmlFor="p-phone" error={errors.phone}><input id="p-phone" type="tel" inputMode="numeric" className="input" autoComplete="tel" value={form.phone} onChange={set('phone')} /></Field>
      <Field label="Email" htmlFor="p-email" hint="Your sign-in email" className="sm:col-span-2"><input id="p-email" className="input bg-stone-50" value={customer.email} readOnly /></Field>
      <Field label="House / flat, street" htmlFor="p-address1" error={errors.address1} className="sm:col-span-2"><input id="p-address1" className="input" autoComplete="address-line1" value={form.address1} onChange={set('address1')} /></Field>
      <Field label="Area, landmark (optional)" htmlFor="p-address2" className="sm:col-span-2"><input id="p-address2" className="input" autoComplete="address-line2" value={form.address2} onChange={set('address2')} /></Field>
      <Field label="City" htmlFor="p-city" error={errors.city}><input id="p-city" className="input" autoComplete="address-level2" value={form.city} onChange={set('city')} /></Field>
      <Field label="PIN code" htmlFor="p-pincode" error={errors.pincode}><input id="p-pincode" className="input" inputMode="numeric" maxLength={7} autoComplete="postal-code" value={form.pincode} onChange={set('pincode')} /></Field>
      <Field label="State" htmlFor="p-state" error={errors.state} className="sm:col-span-2">
        <select id="p-state" className="input" autoComplete="address-level1" value={form.state} onChange={set('state')}>
          <option value="">Choose…</option>{STATES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" loading={busy}>Save details</Button>
        {msg && <span className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role="status">{msg.text}</span>}
      </div>
    </form>
  )
}

function ChangePassword({ onChanged }: { onChanged: (r: SignedIn) => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < 8) { setMsg({ tone: 'error', text: 'Use at least 8 characters for your new password' }); return }
    setBusy(true); setMsg(null)
    try {
      onChanged(await api<SignedIn>('/api/account/password', { method: 'POST', body: { current_password: current, new_password: next } }))
      setCurrent(''); setNext(''); setMsg({ tone: 'ok', text: 'Password changed. Other devices are signed out.' })
    } catch (err) { setMsg({ tone: 'error', text: (err as ApiError).message }) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Current password" htmlFor="pw-cur"><input id="pw-cur" type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
      <Field label="New password" htmlFor="pw-new" hint="At least 8 characters"><input id="pw-new" type="password" className="input" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" variant="secondary" loading={busy}>Change password</Button>
        {msg && <span className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role="status">{msg.text}</span>}
      </div>
    </form>
  )
}

export default function AccountDetails() {
  const { customer, setCustomer, keep } = useCustomer()
  if (!customer) return null   // AccountLayout shows its pages only when signed in
  return (
    <AccountPage title="Account details" subtitle="Your contact details and address are filled in for you at checkout.">
      <div className="card p-5 sm:p-6"><Details customer={customer} onSaved={setCustomer} /></div>
      <div className="card mt-6 p-5 sm:p-6">
        <h3 className="mb-5 text-lg font-semibold">Password</h3>
        <ChangePassword onChanged={keep} />
      </div>
    </AccountPage>
  )
}
