import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, Button, Field, Loading } from '../components/ui'
import { useAdmin } from '../context/AdminAuth'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'
import { homeFor } from '../lib/staff'
import type { StaffSignedIn } from '../types'

/** The plain card that admin sign-in pages share */
function Card({ title, children }: { title: ReactNode; children?: ReactNode }) {
  const { store } = useStore()
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper p-4">
      <div className="card w-full max-w-sm space-y-4 p-7">
        <div>
          <p className="font-display text-2xl font-semibold">{store?.store_name}</p>
          <p className="text-sm text-stone-500">{title}</p>
        </div>
        {children}
        <Link to="/admin/login" className="block text-center text-sm text-stone-500 hover:text-ink">Back to sign in</Link>
      </div>
    </div>
  )
}

/** Send the confirmation email again (same answer whether or not the email signs in here) */
export function ResendStaffConfirmation({ email }: { email: string }) {
  const [state, setState] = useState<'' | 'busy' | 'sent' | 'failed'>('')
  const send = async () => {
    setState('busy')
    try { await api('/api/admin/resend-confirmation', { method: 'POST', body: { email } }); setState('sent') } catch { setState('failed') }
  }
  if (state === 'sent') return <span className="mt-1 block">A new link is on its way. Check your spam folder too.</span>
  return <button type="button" onClick={send} disabled={state === 'busy'} className="mt-1 block font-medium underline">{state === 'failed' ? 'Could not send. Ask the store admin' : 'Send the confirmation email again'}</button>
}

/** Forgot password: email a link (admins and billing staff) */
export function AdminForgot() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await api('/api/admin/forgot', { method: 'POST', body: { email } }); setSent(true) } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <Card title="Reset your password">
      {sent ? <Alert tone="ok">If {email} is an admin here, a link to choose a new password is on its way. It works for 1 hour. Check your spam folder too.</Alert> : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-stone-600">Admins: enter the email you sign in with and we'll send you a link. Billing staff: ask the store admin to set a new password.</p>
          <Field label="Email" htmlFor="af-email"><input id="af-email" type="email" className="input" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {error && <Alert>{error.message}</Alert>}
          <Button type="submit" className="w-full" loading={busy}>Send the link</Button>
        </form>
      )}
    </Card>
  )
}

/** The page the reset email opens: choose a new password and be signed in */
export function AdminReset() {
  const [params] = useSearchParams()
  const { adopt } = useAdmin()
  const navigate = useNavigate()
  const [pw, setPw] = useState({ a: '', b: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.a !== pw.b) return setError({ message: 'The two passwords are different' })
    setBusy(true); setError(null)
    try {
      const r = await api<StaffSignedIn>('/api/admin/reset', { method: 'POST', body: { token: params.get('token') || '', new_password: pw.a } })
      adopt(r.token, r)
      navigate(homeFor(r.role), { replace: true })
    } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <Card title="Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password" htmlFor="ar-a" hint="At least 10 characters"><input id="ar-a" type="password" className="input" autoComplete="new-password" required minLength={10} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
        <Field label="New password again" htmlFor="ar-b"><input id="ar-b" type="password" className="input" autoComplete="new-password" required value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
        {error && <Alert>{error.message} {/expired|used/.test(error.message) && <Link to="/admin/forgot" className="underline">Send a new link</Link>}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>Save and sign in</Button>
      </form>
    </Card>
  )
}

/** The page the "you've been added" email opens: confirms the email and signs in */
export function AdminConfirm() {
  const [params] = useSearchParams()
  const { adopt } = useAdmin()
  const navigate = useNavigate()
  const [error, setError] = useState<ApiError | null>(null)
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    api<StaffSignedIn>('/api/admin/confirm', { method: 'POST', body: { token: params.get('token') || '' } })
      .then((r) => { adopt(r.token, r); navigate(homeFor(r.role), { replace: true }) })
      .catch(setError)
  }, [])
  if (!error) return <Loading label="Confirming your email…" />
  return (
    <Card title={error.status === 409 ? 'Already confirmed' : "This link didn't work"}>
      <Alert tone={error.status === 409 ? 'ok' : 'error'}>{error.message}</Alert>
    </Card>
  )
}
