import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import { Alert, Button, Empty, Field, Spinner } from '../components/ui'
import { useCart } from '../context/CartContext'
import { useCustomer } from '../context/CustomerAuth'
import { useStore } from '../context/StoreContext'
import { prefill, STATES } from '../lib/account'
import { api, type ApiError } from '../lib/api'
import { toItems } from '../lib/cart'
import { money } from '../lib/format'
import { pay } from '../lib/razorpay'
import type { CheckoutResult, PaymentProof, Quote } from '../types'

/** The checkout form: contact and delivery address */
export interface CustomerForm {
  name: string
  email: string
  phone: string
  address1: string
  address2: string
  city: string
  state: string
  pincode: string
}
type CustomerErrors = Partial<Record<keyof CustomerForm, string>>
/** How the payment window fails: closed by the customer, or the payment failed */
type PayError = { dismissed?: boolean; failed?: string }

const SAVED = 'store.customer'
const BLANK: CustomerForm = { name: '', email: '', phone: '', address1: '', address2: '', city: '', state: '', pincode: '' }

/** Same checks as the server, so mistakes show before paying */
export function checkCustomer(c: CustomerForm): CustomerErrors {
  const e: CustomerErrors = {}
  if (c.name.trim().length < 2) e.name = 'Enter your full name'
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email.trim())) e.email = 'Enter a valid email address'
  if (!/^[6-9]\d{9}$/.test(c.phone.replace(/[\s-]/g, '').replace(/^\+91/, '').replace(/^0(?=\d{10}$)/, ''))) e.phone = 'Enter a 10-digit mobile number'
  if (c.address1.trim().length < 3) e.address1 = 'Enter your house number and street'
  if (c.city.trim().length < 2) e.city = 'Enter your city'
  if (!c.state) e.state = 'Choose your state'
  if (!/^[1-9]\d{5}$/.test(c.pincode.trim())) e.pincode = 'Enter a 6-digit PIN code'
  return e
}

/** Test mode (no Razorpay keys): a stand-in payment window, so the whole flow can be tried */
function TestPayment({ amount, onPay, onClose }: { amount: number; onPay: () => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Test payment">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700"><Icon name="alert" /></span>
        <h2 className="mt-3 font-display text-xl font-semibold">Test payment</h2>
        <p className="mt-2 text-sm text-stone-600">This is a demo, so no money is taken. Choose what happens:</p>
        <p className="mt-4 text-3xl font-semibold tabular-nums">{money(amount)}</p>
        <div className="mt-6 grid gap-2">
          <Button onClick={onPay}>Pay (test)</Button>
          <Button variant="secondary" onClick={onClose}>Close without paying</Button>
        </div>
      </div>
    </div>
  )
}

export default function Checkout() {
  const { cart, clear } = useCart()
  const { store } = useStore()
  const navigate = useNavigate()
  const { customer: account, signedIn } = useCustomer()
  const remembered = (): CustomerForm => { try { return { ...BLANK, ...JSON.parse(localStorage.getItem(SAVED) || '{}') } } catch { return BLANK } }
  const [customer, setCustomer] = useState<CustomerForm>(() => prefill(remembered(), account))
  const [saveDetails, setSaveDetails] = useState(true)
  const accountId = account?.id
  // Signed in after the page opened (or the account loaded late): fill in its details
  useEffect(() => { if (account) setCustomer(prefill(remembered(), account)) }, [accountId])
  const [touched, setTouched] = useState(false)
  const [note, setNote] = useState('')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteError, setQuoteError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [testPay, setTestPay] = useState<CheckoutResult | null>(null)
  const items = useMemo(() => toItems(cart), [cart])
  const itemsKey = JSON.stringify(items)

  useEffect(() => {
    if (!items.length) return
    const ctrl = new AbortController()
    api<Quote>('/api/cart/quote', { method: 'POST', body: { items }, signal: ctrl.signal })
      .then((q) => { setQuote(q); setQuoteError(null) })
      .catch((e: ApiError) => { if (e.name !== 'AbortError') setQuoteError(e) })
    return () => ctrl.abort()
  }, [itemsKey])

  const errors: CustomerErrors = touched ? checkCustomer(customer) : {}
  const set = (k: keyof CustomerForm) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setCustomer((c) => ({ ...c, [k]: e.target.value }))

  if (!cart.lines.length) {
    return <div className="container-x pt-10"><Empty icon="bag" title="Your bag is empty"><Button to="/shop" className="mt-4" variant="secondary">Start shopping</Button></Empty></div>
  }

  const finish = async (token: string, r: PaymentProof) => {
    await api(`/api/orders/${token}/verify`, { method: 'POST', body: r })
    clear()
    navigate(`/order/${token}?new=1`, { replace: true })
  }

  const placeOrder = async (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    const errs = checkCustomer(customer)
    if (Object.keys(errs).length) { document.getElementById(`c-${Object.keys(errs)[0]}`)?.focus(); return }
    setBusy(true); setError(null)
    localStorage.setItem(SAVED, JSON.stringify(customer))
    try {
      const o = await api<CheckoutResult>('/api/orders', { method: 'POST', body: { items, customer, note, save_details: signedIn && saveDetails } })
      if (o.payment.test_mode) { setTestPay(o); return }
      try {
        const r: PaymentProof = await pay({ payment: o.payment, storeName: store?.store_name, customer, number: o.number })
        await finish(o.token, r)
      } catch (e) {
        // Closed or failed: the order waits on its own page, where payment can be tried again
        const p = e as PayError | null
        clear()
        navigate(`/order/${o.token}${p?.failed ? `?failed=${encodeURIComponent(p.failed)}` : ''}`, { replace: true })
      }
    } catch (e) {
      const err = e as ApiError
      setError(err)
      if (err.status === 409) api<Quote>('/api/cart/quote', { method: 'POST', body: { items } }).then(setQuote).catch(() => {})
    } finally {
      setBusy(false)
    }
  }

  const problems: string[] = error?.data?.detail?.problems || quote?.problems || []
  return (
    <div className="container-x pt-8">
      <h1 className="font-display text-4xl font-semibold">Checkout</h1>
      {store?.test_mode && <Alert tone="warn" className="mt-4">Test mode: payments aren't set up yet, so no money will be taken.</Alert>}
      <form onSubmit={placeOrder} noValidate className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-8">
          {signedIn
            ? <p className="text-sm text-stone-600">Signed in as <span className="font-medium text-ink">{account?.email}</span>. This order will show in <Link to="/account" className="underline">your account</Link>.</p>
            : <Alert tone="info">Have an account? <Link to="/account/login" state={{ from: '/checkout' }} className="font-medium underline">Sign in</Link> for a faster checkout, or carry on as a guest.</Alert>}
          <section>
            <h2 className="mb-4 text-lg font-semibold">Contact</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="c-name" error={errors.name} className="sm:col-span-2"><input id="c-name" className="input" autoComplete="name" value={customer.name} onChange={set('name')} /></Field>
              <Field label="Email" htmlFor="c-email" error={errors.email} hint="For your order confirmation"><input id="c-email" type="email" className="input" autoComplete="email" value={customer.email} onChange={set('email')} /></Field>
              <Field label="Mobile number" htmlFor="c-phone" error={errors.phone} hint="For delivery updates"><input id="c-phone" type="tel" inputMode="numeric" className="input" autoComplete="tel" value={customer.phone} onChange={set('phone')} /></Field>
            </div>
          </section>
          <section>
            <h2 className="mb-4 text-lg font-semibold">Delivery address</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="House / flat, street" htmlFor="c-address1" error={errors.address1} className="sm:col-span-2"><input id="c-address1" className="input" autoComplete="address-line1" value={customer.address1} onChange={set('address1')} /></Field>
              <Field label="Area, landmark (optional)" htmlFor="c-address2" className="sm:col-span-2"><input id="c-address2" className="input" autoComplete="address-line2" value={customer.address2} onChange={set('address2')} /></Field>
              <Field label="City" htmlFor="c-city" error={errors.city}><input id="c-city" className="input" autoComplete="address-level2" value={customer.city} onChange={set('city')} /></Field>
              <Field label="PIN code" htmlFor="c-pincode" error={errors.pincode}><input id="c-pincode" className="input" inputMode="numeric" maxLength={6} autoComplete="postal-code" value={customer.pincode} onChange={set('pincode')} /></Field>
              <Field label="State" htmlFor="c-state" error={errors.state} className="sm:col-span-2">
                <select id="c-state" className="input" autoComplete="address-level1" value={customer.state} onChange={set('state')}>
                  <option value="">Choose…</option>{STATES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </Field>
              {signedIn && (
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" className="h-4 w-4 accent-ink" checked={saveDetails} onChange={(e) => setSaveDetails(e.target.checked)} />
                  Save these details to my account
                </label>
              )}
              <Field label="Note for us (optional)" htmlFor="c-note" className="sm:col-span-2"><textarea id="c-note" rows={2} maxLength={500} className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card p-5">
            <h2 className="text-lg font-semibold">Order summary</h2>
            <ul className="mt-4 divide-y divide-stone-100">
              {(quote?.lines || []).map((l) => (
                <li key={l.variant_id} className="flex gap-3 py-3">
                  <div className="h-20 w-15 shrink-0 overflow-hidden rounded-lg bg-sand">{l.image && <img src={l.image} alt="" className="h-full w-full object-cover" />}</div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{l.name}</p>
                    <p className="text-stone-500">Size {l.size} · Qty {l.qty}</p>
                    {l.problem && <p className="font-medium text-red-700">{l.problem}</p>}
                  </div>
                  <span className="text-sm tabular-nums">{money(l.line_total)}</span>
                </li>
              ))}
            </ul>
            {!quote && !quoteError && <div className="py-6 text-center"><Spinner className="h-4 w-4 text-stone-400" /></div>}
            {quoteError && <Alert className="mt-3">{quoteError.message}</Alert>}
            {quote && (
              <dl className="mt-2 space-y-2 border-t border-stone-200 pt-4 text-sm">
                <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{money(quote.subtotal)}</dd></div>
                <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{quote.shipping ? money(quote.shipping) : 'Free'}</dd></div>
                <div className="flex justify-between border-t border-stone-200 pt-3 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(quote.total)}</dd></div>
              </dl>
            )}
            {problems.length > 0 && (
              <Alert className="mt-4">
                <p className="font-medium">Some items changed:</p>
                <ul className="mt-1 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                <p className="mt-1">Update your bag to continue.</p>
              </Alert>
            )}
            {error && !problems.length && <Alert className="mt-4">{error.message}</Alert>}
            <Button type="submit" size="lg" className="mt-5 w-full" loading={busy} disabled={!quote || problems.length > 0} icon="shield">
              Pay {quote ? money(quote.total) : ''}
            </Button>
            <p className="mt-3 text-center text-xs text-stone-500">UPI, cards and net banking via Razorpay. By paying you agree to our <Link to="/shipping-policy" className="underline">shipping</Link> and <Link to="/return-policy" className="underline">return</Link> policies.</p>
          </div>
        </aside>
      </form>
      {testPay && (
        <TestPayment amount={testPay.total}
          onPay={() => finish(testPay.token, { razorpay_order_id: testPay.payment.order_id, razorpay_payment_id: `pay_mock_${Date.now()}`, razorpay_signature: 'mock' }).catch(setError)}
          onClose={() => { const t = testPay.token; setTestPay(null); clear(); navigate(`/order/${t}`, { replace: true }) }} />
      )}
    </div>
  )
}
