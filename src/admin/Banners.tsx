import { useRef, useState, type ChangeEvent } from 'react'
import Icon from '../components/Icon'
import { Alert, Button, Empty, Field, Loading, Spinner } from '../components/ui'
import { api, type ApiError } from '../lib/api'
import { DEPARTMENTS, shopLink } from '../lib/departments'
import { useApi } from '../lib/hooks'
import { PageTitle } from './AdminLayout'
import ImageEditor from './ImageEditor'
import type { Banner } from '../types'

type BannerForm = Omit<Banner, 'id' | 'position'> & Partial<Pick<Banner, 'id' | 'position'>>

const LINKS = [{ to: '/shop', label: 'All clothing' }, ...DEPARTMENTS.map((d) => ({ to: shopLink(d.key), label: d.label }))]
const BLANK: BannerForm = { image: '', title: '', subtitle: '', button_label: 'Shop now', link: '/shop', is_active: true }

/** Same rule as the server: a page of this store, or an https:// address */
export const linkProblem = (link: string): string | null => (!link || (link.startsWith('/') && !link.startsWith('//')) || link.startsWith('https://') ? null : 'Use a page of this store such as /shop?department=women, or an https:// address')

function Picture({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setError(null)
    const form = new FormData()
    form.append('file', file)
    try { onChange((await api<{ url: string }>('/api/admin/uploads', { method: 'POST', form })).url) } catch (e) { setError((e as ApiError).message) } finally { setBusy(false) }
  }
  return (
    <div>
      <button type="button" onClick={() => input.current?.click()} className="group relative block aspect-[16/7] w-full overflow-hidden rounded-xl border-2 border-dashed border-stone-300 bg-sand hover:border-ink">
        {value && <img src={value} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <span className={`absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm ${value ? 'bg-black/0 text-transparent group-hover:bg-black/40 group-hover:text-white' : 'text-stone-500'}`}>
          {busy ? <Spinner /> : <Icon name="upload" />}{busy ? 'Uploading…' : value ? 'Change picture' : 'Add a picture (wide, about 1600 × 700)'}
        </span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} />
      {value && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon="crop" onClick={() => setEditing(true)}>Edit picture</Button>
          <Button size="sm" variant="ghost" icon="upload" loading={busy} onClick={() => input.current?.click()}>Replace</Button>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      {editing && <ImageEditor src={value} shape="banner" onClose={() => setEditing(false)} onSave={(url) => { onChange(url); setEditing(false) }} />}
    </div>
  )
}

interface EditorProps {
  banner?: Banner
  onSaved: (b: Banner) => void
  onDeleted?: (id: number) => void
  onCancel?: () => void
  index?: number
  count?: number
  onMove?: (d: number) => void
}

function Editor({ banner, onSaved, onDeleted, onCancel, index = 0, count = 0, onMove }: EditorProps) {
  const [f, setF] = useState<BannerForm>(banner || BLANK)
  const [busy, setBusy] = useState<'' | 'save' | 'delete'>('')
  const [error, setError] = useState<string | null>(null)
  const isNew = !banner
  const dirty = isNew || JSON.stringify(f) !== JSON.stringify(banner)
  const set = (k: keyof BannerForm) => (e: ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const save = async (patch: Partial<BannerForm> = {}) => {
    const body = { ...f, ...patch }
    if (!body.image) return setError('Add a picture first')
    const bad = linkProblem(body.link.trim())
    if (bad) return setError(bad)
    setBusy('save'); setError(null)
    try {
      const b = await api<Banner>(!banner ? '/api/admin/banners' : `/api/admin/banners/${banner.id}`, { method: isNew ? 'POST' : 'PUT', body })
      setF(b); onSaved(b)
    } catch (e) { setError((e as ApiError).message) } finally { setBusy('') }
  }
  const remove = async () => {
    if (!banner || !window.confirm('Delete this banner?')) return
    setBusy('delete')
    try { await api(`/api/admin/banners/${banner.id}`, { method: 'DELETE' }); onDeleted?.(banner.id) } catch (e) { setError((e as ApiError).message); setBusy('') }
  }
  return (
    <section className={`card grid gap-5 p-5 lg:grid-cols-[minmax(0,26rem)_1fr] ${!isNew && !f.is_active ? 'opacity-70' : ''}`}>
      <div>
        <Picture value={f.image} onChange={(image) => setF((x) => ({ ...x, image }))} />
        {!isNew && (
          <div className="mt-3 flex items-center gap-2 text-sm">
            <span className="text-stone-500">Slide {index + 1} of {count}</span>
            <button type="button" disabled={index === 0} onClick={() => onMove?.(-1)} className="rounded-lg border border-stone-300 p-1.5 hover:border-ink disabled:opacity-30" aria-label="Show earlier"><Icon name="chevronLeft" className="h-4 w-4" /></button>
            <button type="button" disabled={index === count - 1} onClick={() => onMove?.(1)} className="rounded-lg border border-stone-300 p-1.5 hover:border-ink disabled:opacity-30" aria-label="Show later"><Icon name="chevronRight" className="h-4 w-4" /></button>
          </div>
        )}
      </div>
      <div className="grid content-start gap-4 sm:grid-cols-2">
        <Field label="Heading" htmlFor={`b-title-${f.id || 'new'}`} className="sm:col-span-2"><input id={`b-title-${f.id || 'new'}`} className="input" maxLength={120} placeholder="e.g. The festive edit" value={f.title} onChange={set('title')} /></Field>
        <Field label="Text (optional)" htmlFor={`b-sub-${f.id || 'new'}`} className="sm:col-span-2"><input id={`b-sub-${f.id || 'new'}`} className="input" maxLength={240} placeholder="e.g. Handblock kurtas and sets for the season" value={f.subtitle} onChange={set('subtitle')} /></Field>
        <Field label="Button" htmlFor={`b-btn-${f.id || 'new'}`} hint="Leave empty for no button"><input id={`b-btn-${f.id || 'new'}`} className="input" maxLength={40} value={f.button_label} onChange={set('button_label')} /></Field>
        <Field label="Opens" htmlFor={`b-link-${f.id || 'new'}`} hint="A page of this store or an https:// link">
          <input id={`b-link-${f.id || 'new'}`} className="input" list="banner-links" value={f.link} onChange={set('link')} />
        </Field>
        <div className="flex flex-wrap gap-1.5 sm:col-span-2">
          {LINKS.map((l) => <button key={l.to} type="button" onClick={() => setF((x) => ({ ...x, link: l.to }))} className={`rounded-full border px-2.5 py-1 text-xs ${f.link === l.to ? 'border-ink bg-ink text-white' : 'border-stone-300 hover:border-ink'}`}>{l.label}</button>)}
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-ink" checked={f.is_active} onChange={set('is_active')} /> Show on the home page</label>
        {error && <Alert className="sm:col-span-2">{error}</Alert>}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button size="sm" icon="check" loading={busy === 'save'} disabled={!dirty} onClick={() => save()}>{isNew ? 'Add banner' : 'Save'}</Button>
          {isNew ? <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
            : <Button size="sm" variant="dangerGhost" icon="trash" loading={busy === 'delete'} onClick={remove}>Delete</Button>}
        </div>
      </div>
    </section>
  )
}

export default function Banners() {
  const list = useApi<Banner[]>('/api/admin/banners')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rows = list.data || []
  const move = async (i: number, d: number) => {
    const ids = rows.map((b) => b.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]]
    try { list.setData(await api<Banner[]>('/api/admin/banners/order', { method: 'PUT', body: { ids } })) } catch (e) { setError((e as ApiError).message); list.reload() }
  }
  return (
    <>
      <datalist id="banner-links">{LINKS.map((l) => <option key={l.to} value={l.to}>{l.label}</option>)}</datalist>
      <PageTitle title="Banners" subtitle="The slider at the top of the home page. Slides change every few seconds, in this order. With no banners, it shows your featured pieces."
        actions={!adding && <Button icon="plus" onClick={() => setAdding(true)}>Add banner</Button>} />
      {error && <Alert className="mb-4">{error}</Alert>}
      {adding && <div className="mb-6"><Editor onSaved={(b) => { list.setData([...rows, b]); setAdding(false) }} onCancel={() => setAdding(false)} /></div>}
      {list.error ? <Alert>{list.error.message}</Alert> : !list.data ? <Loading /> : !rows.length && !adding ? (
        <div className="card"><Empty icon="image" title="No banners yet">The home page shows your featured pieces until you add one.<Button className="mt-4" icon="plus" onClick={() => setAdding(true)}>Add banner</Button></Empty></div>
      ) : (
        <div className="space-y-4">
          {rows.map((b, i) => (
            <Editor key={b.id} banner={b} index={i} count={rows.length} onMove={(d) => move(i, d)}
              onSaved={(nb) => list.setData(rows.map((x) => (x.id === nb.id ? nb : x)))}
              onDeleted={(id) => list.setData(rows.filter((x) => x.id !== id))} />
          ))}
        </div>
      )}
    </>
  )
}
