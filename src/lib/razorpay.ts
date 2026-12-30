/** Razorpay Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/) */
import type { PaymentInfo, PaymentProof } from '../types'

/** The parts of Razorpay's Checkout script this site uses */
interface RazorpayOptions {
  key: string
  order_id: string
  amount: number
  currency: string
  name?: string
  description: string
  prefill: { name?: string; email?: string; contact?: string }
  theme: { color: string }
  handler: (r: PaymentProof) => void
  modal: { ondismiss: () => void; confirm_close: boolean }
}
interface RazorpayInstance {
  on(event: 'payment.failed', fn: (r: { error?: { description?: string } } | undefined) => void): void
  open(): void
}
declare global {
  interface Window { Razorpay?: new (options: RazorpayOptions) => RazorpayInstance }
}

/** Why the payment window closed without a payment */
export type PayFailure = { dismissed: true } | { failed: string }

export interface PayArgs {
  payment: PaymentInfo
  storeName?: string
  customer: { name?: string; email?: string; phone?: string }
  number: string
}

const SRC = 'https://checkout.razorpay.com/v1/checkout.js'
let loading: Promise<void> | null = null

export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = SRC
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => { loading = null; reject(new Error("Couldn't load the payment window. Check your connection and try again.")) }
      document.body.appendChild(s)
    })
  }
  return loading
}

/**
 * Open the payment window. Resolves with Razorpay's ids and signature when paid; rejects with
 * { dismissed: true } when the customer closes it, or { failed: message } when the payment fails.
 */
export async function pay({ payment, storeName, customer, number }: PayArgs): Promise<PaymentProof> {
  await loadRazorpay()
  const Razorpay = window.Razorpay
  if (!Razorpay) throw new Error("Couldn't load the payment window. Check your connection and try again.")
  return new Promise<PaymentProof>((resolve, reject: (why: PayFailure) => void) => {
    const rzp = new Razorpay({
      key: payment.key_id,
      order_id: payment.order_id,
      amount: payment.amount,
      currency: payment.currency,
      name: storeName,
      description: `Order #${number}`,
      prefill: { name: customer.name, email: customer.email, contact: customer.phone },
      theme: { color: '#1c1917' },
      handler: (r) => resolve(r),
      modal: { ondismiss: () => reject({ dismissed: true }), confirm_close: true },
    })
    rzp.on('payment.failed', (r) => reject({ failed: r?.error?.description || 'The payment failed' }))
    rzp.open()
  })
}
