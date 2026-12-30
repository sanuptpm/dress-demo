import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Alert, Button, Empty, Field, Loading } from '../components/ui'
import { api } from '../lib/api'
import { dateTime } from '../lib/format'
import { useApi } from '../lib/hooks'
import { ROLES } from '../lib/staff'
import { useStore } from '../context/StoreContext'
import type { StaffMember, StaffRole } from '../types'

interface NewStaff { name: string; email: string; role: StaffRole; password: string }
const BLANK: NewStaff = { name: '', email: '', role: 'billing', password: '' }

function RolePicker({ value, onChange, disabled, idPrefix }: { value: StaffRole; onChange: (role: StaffRole) => void; disabled?: boolean; idPrefix: string }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2" disabled={disabled}>
      <legend className="label">Role</legend>
      {(Object.entries(ROLES) as [StaffRole, (typeof ROLES)[StaffRole]][]).map(([k, r]) => (
        <label key={k} htmlFor={`${idPrefix}-${k}`} className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm ${value === k ? 'border-ink bg-sand/40' : 'border-stone-200'} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}>
          <input id={`${idPrefix}-${k}`} type="radio" name={`${idPrefix}-role`} className="mt-0.5 accent-ink" checked={value === k} onChange={() => onChange(k)} />
          <span><span className="font-medium">{r.label}</span><span className="block text-xs text-stone-500">{r.note}</span></span>
        </label>
      ))}
    </fieldset>
  )
}

/** Add someone: name, email, role and a first password (tell it to them; they can change it under My account) */
function AddStaff({ onAdded, onCancel }: { onAdded: (p: StaffMember) => void; onCancel: () => void }) {
  const { store } = useStore()
  const [f, setF] = useState(BLANK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof NewStaff) => (e: ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { onAdded(await api<StaffMember>('/api/admin/staff', { method: 'POST', body: f })) } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={save} className="card mb-6 grid gap-4 p-5 sm:grid-cols-2">
      <h2 className="font-semibold sm:col-span-2">Add a staff member</h2>
      <Field label="Name" htmlFor="st-name" hint="Printed on the bills they make"><input id="st-name" className="input" required minLength={2} value={f.name} onChange={set('name')} /></Field>
      <Field label="Email" htmlFor="st-email" hint="They sign in with it at /admin"><input id="st-email" type="email" className="input" autoComplete="off" required value={f.email} onChange={set('email')} /></Field>
      <div className="sm:col-span-2"><RolePicker value={f.role} onChange={(role) => setF((x) => ({ ...x, role }))} idPrefix="st-new" /></div>
      <Field label="First password" htmlFor="st-pass" hint="At least 10 characters. Give it to them; billing staff can't change it themselves, so set a new one here when needed."><input id="st-pass" type="text" className="input font-mono" autoComplete="off" required minLength={10} value={f.password} onChange={set('password')} /></Field>
      {store?.email_enabled && <p className="text-sm text-stone-600 sm:col-span-2">We'll email them a link to confirm their email. They can sign in once they've opened it.</p>}
      {error && <Alert className="sm:col-span-2">{error}</Alert>}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" icon="plus" loading={busy}>Add {f.role === 'admin' ? 'admin' : 'billing staff'}</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

function Person({ p, onSaved, onRemoved }: { p: StaffMember; onSaved: (p: StaffMember) => void; onRemoved: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: p.name, role: p.role, is_active: p.is_active, password: '' })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = async (patch: Partial<typeof f> = {}) => {
    setBusy('save'); setError(null)
    try {
      const r = await api<StaffMember>(`/api/admin/staff/${p.id}`, { method: 'PUT', body: { ...f, ...patch } })
      setF({ name: r.name, role: r.role, is_active: r.is_active, password: '' }); onSaved(r); setOpen(false)
    } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const [invited, setInvited] = useState(false)
  const invite = async () => {
    setBusy('invite'); setError(null)
    try { await api(`/api/admin/staff/${p.id}/invite`, { method: 'POST' }); setInvited(true) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const remove = async () => {
    if (!window.confirm(`Remove ${p.name || p.email}? They can't sign in any more. Their bills keep their name.`)) return
    setBusy('remove'); setError(null)
    try { await api(`/api/admin/staff/${p.id}`, { method: 'DELETE' }); onRemoved(p.id) } catch (e) { setError((e as Error).message); setBusy('') }
  }
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sand text-sm font-semibold uppercase">{(p.name || p.email)[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{p.name || '—'}{p.is_me && <span className="ml-2 text-xs font-normal text-stone-500">(you)</span>}</p>
          <p className="truncate text-sm text-stone-500">{p.email} · added {dateTime(p.created_at).split(',')[0]}</p>
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${p.role === 'admin' ? 'bg-ink text-white' : 'bg-sky-100 text-sky-800'}`}>{ROLES[p.role]?.label || p.role}</span>
        {!p.is_active && <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-medium text-stone-600">Switched off</span>}
        {!p.email_verified && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">Email not confirmed</span>}
        {!p.email_verified && (invited ? <span className="text-xs text-stone-500">Sent again</span>
          : <Button size="sm" variant="ghost" icon="mail" loading={busy === 'invite'} onClick={invite}>Send the email again</Button>)}
        <Button size="sm" variant="secondary" onClick={() => setOpen((o) => !o)}>{open ? 'Close' : 'Edit'}</Button>
      </div>
      {!open && error && <Alert className="mt-3">{error}</Alert>}
      {open && (
        <div className="mt-4 grid gap-4 rounded-lg bg-stone-50 p-4 sm:grid-cols-2">
          <Field label="Name" htmlFor={`sp-name-${p.id}`}><input id={`sp-name-${p.id}`} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="New password (optional)" htmlFor={`sp-pass-${p.id}`} hint={p.is_me ? 'Change your own under Settings > Your account' : 'Signs them out everywhere'}>
            <input id={`sp-pass-${p.id}`} type="text" className="input font-mono" autoComplete="off" disabled={p.is_me} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          </Field>
          <div className="sm:col-span-2"><RolePicker value={f.role} onChange={(role) => setF({ ...f, role })} disabled={p.is_me} idPrefix={`sp-${p.id}`} /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-ink" disabled={p.is_me} checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Can sign in (untick to switch them off for now)</label>
          {error && <Alert className="sm:col-span-2">{error}</Alert>}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button size="sm" icon="check" loading={busy === 'save'} disabled={f.name.trim().length < 2} onClick={() => save()}>Save</Button>
            {!p.is_me && <Button size="sm" variant="dangerGhost" icon="trash" loading={busy === 'remove'} onClick={remove}>Remove</Button>}
          </div>
        </div>
      )}
    </li>
  )
}

/** Admin > Staff: who can sign in to /admin, and what they can do */
/** Users > Staff: who can sign in to /admin, and what they can do */
export default function StaffTab() {
  const list = useApi<StaffMember[]>('/api/admin/staff')
  const [adding, setAdding] = useState(false)
  const rows = list.data || []
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-500">People who sign in to /admin. Billing staff only see the counter sale and today's bills; admins see everything.</p>
        {!adding && <Button icon="plus" onClick={() => setAdding(true)}>Add staff</Button>}
      </div>
      {adding && <AddStaff onAdded={(p) => { list.setData([...rows, p]); setAdding(false) }} onCancel={() => setAdding(false)} />}
      {list.error ? <Alert>{list.error.message}</Alert> : !list.data ? <Loading /> : !rows.length ? <div className="card"><Empty icon="user" title="No staff yet" /></div> : (
        <ul className="card divide-y divide-stone-100">
          {rows.map((p) => <Person key={p.id} p={p} onSaved={(np) => list.setData(rows.map((x) => (x.id === np.id ? np : x)))} onRemoved={(id) => list.setData(rows.filter((x) => x.id !== id))} />)}
        </ul>
      )}
      <p className="mt-4 text-xs text-stone-500">Staff sign in at /admin with the email and password you give them. With email set up, they first confirm their email once from the link we send them. Billing staff can't change their own password: set a new one here with Edit (admins can also reset theirs by email). Removing someone keeps their name on the bills they made.</p>
    </>
  )
}
