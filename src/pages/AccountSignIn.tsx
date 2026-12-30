import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, Button, Field, Loading } from '../components/ui'
import { useCustomer } from '../context/CustomerAuth'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'
import { checkRegister } from '../lib/account'
import type { SignedIn } from '../types'

type RegisterForm = { name: string; email: string; password: string }
type FormErrors = Partial<Record<keyof RegisterForm, string>>

/** Sign in, or create an account (mode "register"). Goes back to where the shopper came from. */
export default function AccountSignIn({ mode }: { mode: 'login' | 'register' }) {
  const { signedIn, signIn, register } = useCustomer()
  const { store } = useStore()
  const location = useLocation()
  const next = (location.state as { from?: string } | null)?.from || '/account'
  const [form, setForm] = useState<RegisterForm>({ name: '', email: '', password: '' })
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [waiting, setWaiting] = useState<string | null>(null)   // the email a confirmation link went to
  const isNew = mode === 'register'
  if (signedIn) return <Navigate to={next} replace />
  if (waiting) return <CheckYourEmail email={waiting} />

  const errors: FormErrors = touched && isNew ? checkRegister(form) : {}
  const set = (k: keyof RegisterForm) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (isNew && Object.keys(checkRegister(form)).length) return
    setBusy(true); setError(null)
    try {
      if (isNew) {
        const r = await register(form)
        if (r.confirm_sent) setWaiting(r.email)
      } else await signIn(form.email, form.password)
    } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }

  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">{isNew ? 'Create an account' : 'Sign in'}</h1>
      <p className="mt-2 text-stone-600">{isNew ? 'Save your address for a quicker checkout and see all your orders in one place.' : 'Welcome back. Sign in to see your orders and check out faster.'}</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-4">
        {isNew && <Field label="Full name" htmlFor="s-name" error={errors.name}><input id="s-name" className="input" autoComplete="name" value={form.name} onChange={set('name')} /></Field>}
        <Field label="Email" htmlFor="s-email" error={errors.email}><input id="s-email" type="email" className="input" autoComplete="email" value={form.email} onChange={set('email')} required /></Field>
        <Field label="Password" htmlFor="s-pass" error={errors.password} hint={isNew ? 'At least 8 characters' : undefined}>
          <input id="s-pass" type="password" className="input" autoComplete={isNew ? 'new-password' : 'current-password'} value={form.password} onChange={set('password')} required />
        </Field>
        {/* Right under the password, where people look for it. Without email the store helps by hand. */}
        {!isNew && <p className="-mt-2 text-right text-sm">
          <Link to={store?.email_enabled ? '/account/forgot' : '/contact'} className="text-stone-600 underline hover:text-ink">Forgot your password?</Link>
        </p>}
        {error && <Alert>{error.message}{error.data?.detail?.unconfirmed && <ResendLink email={form.email} />}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>{isNew ? 'Create account' : 'Sign in'}</Button>
        {isNew && store?.email_enabled && <p className="text-center text-xs text-stone-500">We'll email you a link to confirm your email address.</p>}
      </form>
      <p className="mt-6 text-center text-sm text-stone-600">
        {isNew ? 'Already have an account? ' : 'New here? '}
        <Link to={isNew ? '/account/login' : '/account/register'} state={location.state} className="font-medium text-ink underline">{isNew ? 'Sign in' : 'Create an account'}</Link>
      </p>
      <p className="mt-3 text-center text-sm text-stone-600">Ordered as a guest? <Link to="/track" className="underline">Track your order</Link></p>
    </div>
  )
}

/** Send the confirmation link again (same answer whether or not the email has an account) */
function ResendLink({ email }: { email: string }) {
  const [state, setState] = useState<'' | 'busy' | 'sent' | 'failed'>('')
  const send = async () => {
    setState('busy')
    try { await api('/api/account/resend-confirmation', { method: 'POST', body: { email } }); setState('sent') } catch { setState('failed') }
  }
  if (state === 'sent') return <span className="mt-1 block">A new link is on its way. Check your spam folder too.</span>
  return <button type="button" onClick={send} disabled={state === 'busy'} className="mt-1 block font-medium underline">{state === 'failed' ? 'Could not send. Try again' : 'Send the confirmation email again'}</button>
}

/** After signing up: the account waits for the link in the email */
function CheckYourEmail({ email }: { email: string }) {
  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">Check your email</h1>
      <p className="mt-4 text-stone-700">We sent a link to <b>{email}</b>. Open it to confirm your email and finish creating your account. The link works for 48 hours.</p>
      <Alert tone="info" className="mt-6">Nothing there? Check the spam folder. <ResendLink email={email} /></Alert>
      <p className="mt-6 text-center text-sm"><Link to="/account/login" className="underline">Back to sign in</Link></p>
    </div>
  )
}

/** The page the confirmation email opens: confirms the account and signs the shopper in */
export function ConfirmEmail() {
  const [params] = useSearchParams()
  const { keep } = useCustomer()
  const navigate = useNavigate()
  const [error, setError] = useState<ApiError | null>(null)
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return            // once, even in React's development double-run
    sent.current = true
    api<SignedIn>('/api/account/confirm', { method: 'POST', body: { token: params.get('token') || '' } })
      .then((r) => { keep(r); navigate('/account', { replace: true, state: { welcome: true } }) })
      .catch(setError)
  }, [])
  if (!error) return <Loading label="Confirming your email…" />
  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">{error.status === 409 ? 'Already confirmed' : 'This link didn\'t work'}</h1>
      <Alert tone={error.status === 409 ? 'ok' : 'error'} className="mt-6">{error.message}</Alert>
      <p className="mt-6 text-center text-sm"><Link to="/account/login" className="font-medium underline">Sign in</Link>{error.status !== 409 && ' to get a new link'}</p>
    </div>
  )
}

/** "Forgot password": email a link to choose a new one. Says the same whether or not the email has an account. */
export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await api('/api/account/forgot', { method: 'POST', body: { email } }); setSent(true) } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">Reset your password</h1>
      {sent ? (
        <Alert tone="ok" className="mt-8">If {email} has an account, a link to choose a new password is on its way. It works for 1 hour. Check your spam folder too.</Alert>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4">
          <p className="text-stone-600">Enter the email of your account and we'll send you a link.</p>
          <Field label="Email" htmlFor="f-email"><input id="f-email" type="email" className="input" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {error && <Alert>{error.message}</Alert>}
          <Button type="submit" className="w-full" loading={busy}>Send the link</Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm"><Link to="/account/login" className="underline">Back to sign in</Link></p>
    </div>
  )
}

/** The page the emailed link opens: choose a new password, and be signed in */
export function ResetPassword() {
  const [params] = useSearchParams()
  const { keep } = useCustomer()
  const navigate = useNavigate()
  const [pw, setPw] = useState({ a: '', b: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.a !== pw.b) return setError({ message: 'The two passwords are different' })
    setBusy(true); setError(null)
    try {
      keep(await api<SignedIn>('/api/account/reset', { method: 'POST', body: { token: params.get('token') || '', new_password: pw.a } }))
      navigate('/account', { replace: true })
    } catch (err) { setError(err as ApiError) } finally { setBusy(false) }
  }
  return (
    <div className="container-x max-w-md pt-12">
      <h1 className="font-display text-4xl font-semibold">Choose a new password</h1>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label="New password" htmlFor="r-a" hint="At least 8 characters"><input id="r-a" type="password" className="input" autoComplete="new-password" required minLength={8} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></Field>
        <Field label="New password again" htmlFor="r-b"><input id="r-b" type="password" className="input" autoComplete="new-password" required value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} /></Field>
        {error && <Alert>{error.message} {/expired|used/.test(error.message) && <Link to="/account/forgot" className="underline">Send a new link</Link>}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>Save and sign in</Button>
      </form>
    </div>
  )
}
