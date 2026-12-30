import { useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Field } from '../components/ui'
import { useAdmin } from '../context/AdminAuth'
import { api, download } from '../lib/api'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import type { StaffSignedIn } from '../types'
import { reloadAt } from '../lib/appUrl'

/** GET /api/admin/backups (owner.list_backups): created is seconds since 1970 */
interface Backup { name: string; size: number; created: number }
type Msg = { tone: 'ok' | 'error'; text: string } | null
interface OwnerForm { name: string; email: string; new_password: string; again: string; current_password: string }

export const CLEAR_PARTS: [string, string, string][] = [
  ['sample_products', 'Sample products and banners', 'The pieces and slides the store started with'],
  ['products', 'All products', 'Every product with its sizes, stock history and pictures'],
  ['orders', 'Orders and bills', 'Online orders, counter sales, invoices and return requests'],
  ['customers', 'Customer accounts', 'Sign-ins and wishlists (orders stay, without the account)'],
  ['purchases', 'Supplier bills', 'Purchase entries (stock and costs stay as they are)'],
  ['banners', 'All banners', 'Every home page slide'],
  ['messages', 'Contact messages', 'Messages from the Contact page'],
]

export const fileSize = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** The owner's sign-in: email and password. A new password signs out every other device. */
export function OwnerAccount() {
  const { adopt } = useAdmin()
  const me = useApi<{ email: string; name: string; role: string }>('/api/admin/owner')
  const [f, setF] = useState<OwnerForm | null>(null)
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)
  const form: OwnerForm = f || { name: me.data?.name || '', email: me.data?.email || '', new_password: '', again: '', current_password: '' }
  const set = (k: keyof OwnerForm) => (e: ChangeEvent<HTMLInputElement>) => setF({ ...form, [k]: e.target.value })
  const save = async () => {
    if (form.new_password !== form.again) return setMsg({ tone: 'error', text: 'The two new passwords are different' })
    setBusy(true); setMsg(null)
    try {
      const r = await api<StaffSignedIn>('/api/admin/owner', { method: 'PUT', body: { name: form.name, email: form.email, new_password: form.new_password, current_password: form.current_password } })
      adopt(r.token, r)
      setF({ name: r.name || '', email: r.email, new_password: '', again: '', current_password: '' })
      setMsg({ tone: 'ok', text: form.new_password ? 'Saved. Other devices are signed out.' : 'Saved' })
    } catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy(false) }
  }
  return (
    <section className="card grid gap-4 p-5 sm:grid-cols-2">
      <div className="sm:col-span-2"><h2 className="font-semibold">Your account</h2><p className="text-sm text-stone-500">How you sign in to admin. Your name is printed on the bills you make at the counter.</p></div>
      <Field label="Your name" htmlFor="o-name"><input id="o-name" className="input" autoComplete="name" value={form.name} onChange={set('name')} /></Field>
      <Field label="Email" htmlFor="o-email"><input id="o-email" type="email" className="input" autoComplete="username" value={form.email} onChange={set('email')} /></Field>
      <Field label="New password (optional)" htmlFor="o-new" hint="At least 10 characters"><input id="o-new" type="password" className="input" autoComplete="new-password" value={form.new_password} onChange={set('new_password')} /></Field>
      <Field label="New password again" htmlFor="o-again"><input id="o-again" type="password" className="input" autoComplete="new-password" value={form.again} onChange={set('again')} /></Field>
      <Field label="Current password" htmlFor="o-cur" hint="Needed to save these changes"><input id="o-cur" type="password" className="input" autoComplete="current-password" value={form.current_password} onChange={set('current_password')} /></Field>
      <div className="flex items-end"><Button variant="secondary" loading={busy} disabled={!form.current_password} onClick={save}>Save my account</Button></div>
      {msg && <Alert tone={msg.tone} className="sm:col-span-2">{msg.text}</Alert>}
    </section>
  )
}

/** Backups: everything (database and pictures) in one .zip. Made by hand here, and automatically before data is cleared. */
export function Backups() {
  const list = useApi<Backup[]>('/api/admin/backups')
  const navigate = useNavigate()
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<Msg>(null)
  const [restore, setRestore] = useState<{ file: File | null; password: string }>({ file: null, password: '' })
  const make = async () => {
    setBusy('make'); setMsg(null)
    try {
      const b = await api<{ name: string; size: number }>('/api/admin/backups', { method: 'POST' })
      list.reload()
      await download(`/api/admin/backups/${b.name}`, undefined, b.name)
      setMsg({ tone: 'ok', text: `Backup made (${fileSize(b.size)}) and downloading. Keep a copy somewhere safe, off this server.` })
    } catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy('') }
  }
  const doRestore = async () => {
    if (!window.confirm('Put this backup back? Everything in the store now is replaced by what is in the backup (a backup of the current state is made first).')) return
    setBusy('restore'); setMsg(null)
    try {
      const form = new FormData()
      if (restore.file) form.append('file', restore.file)
      form.append('password', restore.password)
      const r = await api<{ restored: boolean; setup: boolean }>('/api/admin/restore', { method: 'POST', form })
      if (r.setup) { navigate('/admin/setup'); return }
      window.alert('Backup restored. Please sign in again.')
      reloadAt('/admin/login')
    } catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy('') }
  }
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-semibold">Backups</h2><p className="text-sm text-stone-500">Products, orders, customers, settings and every picture, in one file. Download one regularly (weekly at least) and keep it off this server.</p></div>
        <Button icon="upload" loading={busy === 'make'} onClick={make}>Back up now</Button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {!!list.data?.length && (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 text-sm">
          {list.data.slice(0, 8).map((b) => (
            <li key={b.name} className="flex items-center gap-3 px-3 py-2">
              <span className="flex-1">{dateTime(new Date(b.created * 1000).toISOString())}<span className="ml-2 text-xs text-stone-500">{b.name.includes('-before-') ? `automatic, ${b.name.split('-before-')[1].replace('.zip', '').replace('-', ' ')}` : 'made by hand'} · {fileSize(b.size)}</span></span>
              <button type="button" className="text-stone-600 underline hover:text-ink" onClick={() => download(`/api/admin/backups/${b.name}`, undefined, b.name).catch((e: Error) => setMsg({ tone: 'error', text: e.message }))}>Download</button>
            </li>
          ))}
        </ul>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Restore from a backup</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Backup file (.zip)" htmlFor="r-file"><input id="r-file" ref={file} type="file" accept=".zip,application/zip" className="input py-2" onChange={(e) => setRestore({ ...restore, file: e.target.files?.[0] || null })} /></Field>
          <Field label="Your password" htmlFor="r-pass"><input id="r-pass" type="password" className="input" autoComplete="current-password" value={restore.password} onChange={(e) => setRestore({ ...restore, password: e.target.value })} /></Field>
          <Button variant="secondary" loading={busy === 'restore'} disabled={!restore.file || !restore.password} onClick={doRestore}>Restore</Button>
        </div>
        <p className="mt-2 text-xs text-stone-500">Replaces everything in the store with the backup. The current state is backed up first, just in case.</p>
      </details>
    </section>
  )
}

/** Delete chosen data (a backup is made first), or start completely fresh with a new owner */
export function ClearData() {
  const navigate = useNavigate()
  const { signOut } = useAdmin()
  const [parts, setParts] = useState<string[]>([])
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<Msg>(null)
  const toggle = (k: string) => setParts((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]))
  const clear = async () => {
    const names = CLEAR_PARTS.filter(([k]) => parts.includes(k)).map(([, label]) => label.toLowerCase()).join(', ')
    if (!window.confirm(`Delete ${names}? This can't be undone here (a backup is made first).`)) return
    setBusy('clear'); setMsg(null)
    try {
      const r = await api<{ removed: Record<string, number>; backup: string }>('/api/admin/clear', { method: 'POST', body: { password, parts } })
      const done = Object.entries(r.removed).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ')
      setMsg({ tone: 'ok', text: `Deleted: ${done || 'nothing to delete'}. Backup ${r.backup} was made first.` })
      setParts([]); setPassword('')
    } catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy('') }
  }
  const fresh = async () => {
    if (!window.confirm('Start fresh? Every product, order, customer, picture and setting is deleted, and you will set the store up again. A backup is made first.')) return
    setBusy('fresh'); setMsg(null)
    try {
      await api('/api/admin/start-fresh', { method: 'POST', body: { password, confirm } })
      signOut()
      navigate('/admin/setup', { replace: true })
    } catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy('') }
  }
  return (
    <section className="card space-y-4 border-red-200 p-5">
      <div><h2 className="font-semibold text-red-800">Clear data</h2><p className="text-sm text-stone-500">For removing the sample data before you open, or tidying up. A backup is made automatically first.</p></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {CLEAR_PARTS.map(([k, label, hint]) => (
          <label key={k} className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${parts.includes(k) ? 'border-red-300 bg-red-50' : 'border-stone-200'}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={parts.includes(k)} onChange={() => toggle(k)} />
            <span><span className="font-medium">{label}</span><span className="block text-xs text-stone-500">{hint}</span></span>
          </label>
        ))}
      </div>
      <Field label="Your password" htmlFor="c-pass" className="max-w-xs"><input id="c-pass" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button variant="danger" icon="trash" loading={busy === 'clear'} disabled={!parts.length || !password} onClick={clear}>Delete the ticked data</Button>
      <div className="border-t border-stone-200 pt-4">
        <p className="font-medium">Start fresh</p>
        <p className="text-sm text-stone-500">Deletes <b>everything</b>, including settings and the owner account, and shows the setup page again (with a new setup code in the server log). Use it to hand the store to a new owner.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Type START FRESH" htmlFor="c-fresh"><input id="c-fresh" className="input w-48 uppercase" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <Button variant="dangerGhost" icon="alert" loading={busy === 'fresh'} disabled={confirm.trim().toUpperCase() !== 'START FRESH' || !password} onClick={fresh}>Start fresh</Button>
        </div>
      </div>
    </section>
  )
}

