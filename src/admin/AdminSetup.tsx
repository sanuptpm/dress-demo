import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Alert, Button, Field, Loading } from '../components/ui'
import { useAdmin } from '../context/AdminAuth'
import { useStore } from '../context/StoreContext'
import { api, type ApiError } from '../lib/api'
import { useApi } from '../lib/hooks'

/**
 * First-time setup: the person running the server gives the setup code (from the server log or the setup_code
 * file), names the store and makes the owner's sign-in.
 */
export default function AdminSetup() {
  const { adopt } = useAdmin()
  const { store, reload } = useStore()
  const navigate = useNavigate()
  const needed = useApi<{ needed: boolean }>('/api/setup')
  const [f, setF] = useState({ code: '', store_name: '', email: '', password: '', again: '', samples: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (needed.data && !needed.data.needed) return <Navigate to="/admin/login" replace />
  if (!needed.data) return <Loading />
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.password !== f.again) return setError('The two passwords are different')
    setBusy(true); setError(null)
    try {
      const r = await api<{ token: string; email: string }>('/api/setup', { method: 'POST', body: { code: f.code, store_name: f.store_name || store?.store_name || 'My store', email: f.email, password: f.password, samples: f.samples } })
      adopt(r.token)
      reload?.()
      navigate('/admin/settings', { replace: true, state: { welcome: true } })
    } catch (err) { setError((err as ApiError).message) } finally { setBusy(false) }
  }
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper p-4">
      <form onSubmit={submit} className="card w-full max-w-md space-y-4 p-7">
        <div>
          <p className="font-display text-2xl font-semibold">Set up your store</p>
          <p className="mt-1 text-sm text-stone-500">Make the owner's sign-in. You'll fill in the rest (contact details, GST, policies) in Settings next.</p>
        </div>
        <Field label="Setup code" htmlFor="su-code" hint="Shown in the server log when it starts (docker compose logs store), and in the setup_code file in the data folder.">
          <input id="su-code" className="input font-mono uppercase tracking-widest" placeholder="XXXX-XXXX" autoComplete="off" required value={f.code} onChange={set('code')} />
        </Field>
        <Field label="Store name" htmlFor="su-name"><input id="su-name" className="input" placeholder={store?.store_name} value={f.store_name} onChange={set('store_name')} /></Field>
        <Field label="Your email" htmlFor="su-email"><input id="su-email" type="email" className="input" autoComplete="username" required value={f.email} onChange={set('email')} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Password" htmlFor="su-pass" hint="At least 10 characters"><input id="su-pass" type="password" className="input" autoComplete="new-password" required minLength={10} value={f.password} onChange={set('password')} /></Field>
          <Field label="Password again" htmlFor="su-again"><input id="su-again" type="password" className="input" autoComplete="new-password" required value={f.again} onChange={set('again')} /></Field>
        </div>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={f.samples} onChange={set('samples')} />
          <span><span className="font-medium">Start with sample products</span><span className="block text-xs text-stone-500">To try the shop out. Clear them any time in Settings › Clear data.</span></span></label>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy}>Create the owner account</Button>
      </form>
    </div>
  )
}
