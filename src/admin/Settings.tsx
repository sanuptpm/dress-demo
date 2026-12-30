import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import RichText from '../components/RichText'
import { Alert, Button, Field, Loading } from '../components/ui'
import { useStore } from '../context/StoreContext'
import { api } from '../lib/api'
import { STATES } from '../lib/account'
import { toPaise, toRupeesText } from '../lib/format'
import { useApi } from '../lib/hooks'
import { useLocation } from 'react-router-dom'
import type { Store } from '../types'
import { PageTitle } from './AdminLayout'
import { Backups, ClearData, OwnerAccount } from './SettingsData'

/** GET /api/admin/settings: the store as the shop sees it (schemas.StoreOut), with the return policy */
/** The form: the shipping fee as typed, in rupees */
type SettingsForm = Omit<Store, 'shipping_fee'> & { shipping_fee: string }
type TextKey = 'store_name' | 'tagline' | 'announcement' | 'email' | 'phone' | 'whatsapp' | 'instagram' | 'hours'

const TEXT: [TextKey, string][] = [['store_name', 'Store name'], ['tagline', 'Tagline (home page)'], ['announcement', 'Announcement bar (leave empty to hide)'],
  ['email', 'Email'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp number (with 91)'], ['instagram', 'Instagram username'], ['hours', 'Opening hours']]

function PolicyEditor({ label, value, onChange, store }: { label: string; value: string; onChange: (value: string) => void; store: Store }) {
  const [preview, setPreview] = useState(false)
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{label}</h2>
        <Button size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>{preview ? 'Edit' : 'Preview'}</Button>
      </div>
      {preview ? <div className="mt-4 rounded-lg bg-paper p-5"><RichText text={value} store={store} /></div> : (
        <>
          <textarea rows={14} className="input mt-3 font-mono text-[13px]" value={value} onChange={(e) => onChange(e.target.value)} />
          <p className="mt-1 text-xs text-stone-500">“## ” starts a heading, “- ” a list item, a blank line a new paragraph. {'{shipping_fee}'} shows the charge set above.</p>
        </>
      )}
    </section>
  )
}

export default function Settings() {
  const welcome = (useLocation().state as { welcome?: boolean } | null)?.welcome
  const { data, error } = useApi<Store>('/api/admin/settings')
  const { reload } = useStore()
  const [f, setF] = useState<SettingsForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  useEffect(() => { if (data) setF({ ...data, shipping_fee: toRupeesText(data.shipping_fee) }) }, [data])
  if (error) return <Alert>{error.message}</Alert>
  if (!f || !data) return <Loading />
  const edit = (fn: (x: SettingsForm) => SettingsForm) => setF((x) => (x ? fn(x) : x))
  const set = (k: keyof SettingsForm) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => edit((x) => ({ ...x, [k]: e.target.value }))
  const fee = toPaise(f.shipping_fee) ?? 0
  // Policy previews only use the shipping fee
  const preview: Store = { ...data, shipping_fee: fee }

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const keys: (keyof SettingsForm)[] = ['address', 'shipping_policy', 'return_policy', 'privacy_policy', 'terms', 'legal_name', 'gstin', 'state', 'upi_id', ...TEXT.map(([k]) => k)]
      const body = Object.fromEntries(keys.map((k) => [k, f[k] ?? '']))
      await api('/api/admin/settings', { method: 'PUT', body: { ...body, shipping_fee: fee } })
      setMsg({ tone: 'ok', text: 'Saved' })
      reload()
    } catch (err) { setMsg({ tone: 'error', text: (err as Error).message }) } finally { setBusy(false) }
  }
  return (
    <>
    <form onSubmit={save} className="max-w-4xl">
      <PageTitle title="Settings" actions={<Button type="submit" loading={busy} icon="check">Save</Button>} />
      {welcome && <Alert tone="ok" className="mb-4">Your store is set up. Fill in your contact details, GST and policies here, then add your products. Sample data can be cleared at the bottom of this page.</Alert>}
      {msg && <Alert tone={msg.tone} className="mb-4">{msg.text}</Alert>}
      <div className="space-y-6">
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Store and contact details</h2>
          {TEXT.map(([k, label]) => <Field key={k} label={label} htmlFor={`s-${k}`}><input id={`s-${k}`} className="input" value={f[k] || ''} onChange={set(k)} /></Field>)}
          <Field label="Address (Contact page)" htmlFor="s-address" className="sm:col-span-2"><textarea id="s-address" rows={2} className="input" value={f.address} onChange={set('address')} /></Field>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><h2 className="font-semibold">GST and bills</h2><p className="text-sm text-stone-500">Printed on every invoice and counter bill. With a GSTIN the bill says “Tax invoice”. The state decides CGST + SGST (same state) or IGST (other states) for online orders.</p></div>
          <Field label="Legal business name" htmlFor="s-legal" hint="As on your GST registration; empty uses the store name"><input id="s-legal" className="input" value={f.legal_name || ''} onChange={set('legal_name')} /></Field>
          <Field label="GSTIN" htmlFor="s-gstin" hint="15 characters, e.g. 32ABCDE1234F1Z5"><input id="s-gstin" className="input font-mono uppercase" maxLength={15} value={f.gstin || ''} onChange={(e) => edit((x) => ({ ...x, gstin: e.target.value.toUpperCase().replace(/\s/g, '') }))} /></Field>
          <Field label="State the shop is in" htmlFor="s-state"><select id="s-state" className="input" value={f.state || ''} onChange={set('state')}><option value="">Choose…</option>{STATES.map((x) => <option key={x}>{x}</option>)}</select></Field>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2"><h2 className="font-semibold">Counter payments</h2><p className="text-sm text-stone-500">With a UPI ID, the counter shows a QR code for the exact bill amount, which the customer scans with any UPI app. Use the ID your shop's money should go to (a business/merchant UPI ID if you have one).</p></div>
          <Field label="UPI ID" htmlFor="s-upi" hint="e.g. yourshop@okaxis or 9876543210@ybl"><input id="s-upi" className="input font-mono" value={f.upi_id || ''} onChange={(e) => edit((x) => ({ ...x, upi_id: e.target.value.replace(/\s/g, '') }))} /></Field>
        </section>
        <section className="card grid gap-4 p-5 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Shipping charges</h2>
          <Field label="Shipping fee per order (₹)" htmlFor="s-fee" hint="Charged on every order"><input id="s-fee" className="input" inputMode="decimal" value={f.shipping_fee} onChange={set('shipping_fee')} /></Field>
        </section>
        <PolicyEditor label="Shipping policy" value={f.shipping_policy} onChange={(v) => edit((x) => ({ ...x, shipping_policy: v }))} store={preview} />
        <PolicyEditor label="Return policy" value={f.return_policy} onChange={(v) => edit((x) => ({ ...x, return_policy: v }))} store={preview} />
        <PolicyEditor label="Privacy policy" value={f.privacy_policy} onChange={(v) => edit((x) => ({ ...x, privacy_policy: v }))} store={preview} />
        <PolicyEditor label="Terms & conditions" value={f.terms} onChange={(v) => edit((x) => ({ ...x, terms: v }))} store={preview} />
        <div className="flex justify-end"><Button type="submit" loading={busy} icon="check">Save settings</Button></div>
      </div>
    </form>
    <div className="mt-10 max-w-4xl space-y-6">
      <OwnerAccount />
      <Backups />
      <ClearData />
    </div>
    </>
  )
}
