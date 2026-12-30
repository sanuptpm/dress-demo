/** A small bar on every page: this is a demo, the sign-ins to try, and a button to start over. */
import { useState } from 'react'
import { api } from '../lib/api'
import { appUrl, reloadAt } from '../lib/appUrl'

export const SIGN_INS = [
  { who: 'Admin', where: '/admin', email: 'admin@example.com', password: 'admin12345' },
  { who: 'Cashier (counter)', where: '/admin', email: 'cashier@example.com', password: 'cashier1234' },
  { who: 'Customer', where: '/account/login', email: 'customer@example.com', password: 'customer1234' },
]

export async function resetDemo(): Promise<void> {
  await api('/api/demo/reset', { method: 'POST' })
  for (const k of Object.keys(localStorage)) if (k.startsWith('store.')) localStorage.removeItem(k)   // bag, wishlist, sign-in hints
  reloadAt('/')
}

export default function DemoBar() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <div className="fixed bottom-3 left-3 z-[60] max-w-[calc(100vw-1.5rem)] text-sm print:hidden">
      {open && (
        <div className="mb-2 w-80 max-w-full rounded-xl border border-stone-200 bg-white p-4 shadow-xl">
          <p className="font-semibold">This is a demo</p>
          <p className="mt-1 text-stone-600">Everything runs in your browser: orders, stock and changes are saved on this device only. Payments are pretend.</p>
          <ul className="mt-3 space-y-2">
            {SIGN_INS.map((s) => (
              <li key={s.email} className="rounded-lg bg-stone-50 px-3 py-2">
                <a href={appUrl(s.where)} className="font-medium underline">{s.who}</a>
                <div className="font-mono text-xs text-stone-600">{s.email} · {s.password}</div>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} onClick={() => { if (confirm('Start the demo again with the original data? Your changes here are lost.')) { setBusy(true); resetDemo().catch(() => setBusy(false)) } }}
            className="mt-3 w-full rounded-lg border border-stone-300 px-3 py-2 font-medium hover:bg-stone-50 disabled:opacity-50">
            {busy ? 'Resetting…' : 'Reset demo data'}
          </button>
        </div>
      )}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="rounded-full bg-stone-900 px-4 py-2 font-medium text-white shadow-lg hover:bg-stone-700">
        {open ? 'Close' : 'Demo · sign-ins'}
      </button>
    </div>
  )
}
