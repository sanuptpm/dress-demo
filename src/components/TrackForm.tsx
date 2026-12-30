import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type ApiError } from '../lib/api'
import { Alert, Button, Field } from './ui'

/** Find an order by its number and the phone or email used at checkout (works for guest orders too) */
export default function TrackForm({ className = 'mt-6' }: { className?: string }) {
  const navigate = useNavigate()
  const [number, setNumber] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const r = await api<{ token: string }>('/api/orders/track', { method: 'POST', body: { number, contact } })
      navigate(`/order/${r.token}`)
    } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className={`space-y-4 ${className}`}>
      <Field label="Order number" htmlFor="t-num"><input id="t-num" className="input" placeholder="e.g. 1024" value={number} onChange={(e) => setNumber(e.target.value)} required /></Field>
      <Field label="Mobile number or email" htmlFor="t-contact"><input id="t-contact" className="input" value={contact} onChange={(e) => setContact(e.target.value)} required /></Field>
      {error && <Alert>{error.message}</Alert>}
      <Button type="submit" className="w-full" loading={busy}>Find my order</Button>
    </form>
  )
}
