import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { SESSION_HINT, api, endSession, getToken, hasSessionHint, onToken, refreshSession, setToken, type ApiError } from '../lib/api'
import type { Account, RegisterResult, SignedIn } from '../types'

interface CustomerValue {
  token: string | null
  customer: Account | null
  loading: boolean
  signedIn: boolean
  signIn: (email: string, password: string) => Promise<void>
  register: (body: { name: string; email: string; password: string }) => Promise<RegisterResult>
  signOut: () => void
  /** Keep a sign-in the server gave (its cookie is already set) */
  keep: (r: SignedIn) => void
  setCustomer: (c: Account | null) => void
}

const CustomerContext = createContext<CustomerValue | null>(null)

/** The shopper's sign-in: the access token (in memory only; the session itself is an HttpOnly cookie) and their
 *  account details (null when signed out). `loading` while an earlier session is picked up when the page opens. */
export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken('customer'))
  const [customer, setCustomer] = useState<Account | null>(null)
  const [loading, setLoading] = useState(() => Boolean(getToken('customer')) || hasSessionHint('customer'))
  useEffect(() => onToken('customer', setTokenState), [])

  const forget = useCallback(() => { setToken('customer', null); setCustomer(null); setLoading(false) }, [])
  const signOut = useCallback(() => { setCustomer(null); setLoading(false); endSession('customer') }, [])
  const keep = useCallback((r: SignedIn) => {
    setToken('customer', r.token)
    setCustomer(r.customer); setLoading(false)
  }, [])

  useEffect(() => {
    const onSignedOut = () => forget()
    const onStorage = (e: StorageEvent) => { if (e.key === SESSION_HINT.customer && !e.newValue && getToken('customer')) forget() }
    window.addEventListener('customer:signed-out', onSignedOut)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener('customer:signed-out', onSignedOut); window.removeEventListener('storage', onStorage) }
  }, [forget])

  useEffect(() => {   // when the page opens: pick up the session from its cookie, or the token already in memory
    if (customer) return
    let live = true
    const load = getToken('customer') ? api<Account>('/api/account/me') : hasSessionHint('customer') ? refreshSession<SignedIn>('customer').then((r) => r.customer) : null
    if (!load) { setLoading(false); return }
    setLoading(true)
    load
      .then((c) => { if (live) setCustomer(c) })
      .catch((e: ApiError) => { if (live && e.status === 401) forget() })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [])

  const signIn = async (email: string, password: string) => keep(await api<SignedIn>('/api/account/login', { method: 'POST', body: { email, password } }))
  /** Signed in at once, or (when the store sends email) { confirm_sent: true, email } until the link is clicked */
  const register: CustomerValue['register'] = async (body) => {
    const r = await api<RegisterResult>('/api/account/register', { method: 'POST', body })
    if (r.token && r.customer) keep({ token: r.token, customer: r.customer })
    return r
  }

  return (
    <CustomerContext.Provider value={{ token, customer, loading, signedIn: Boolean(token && customer), signIn, register, signOut, keep, setCustomer }}>
      {children}
    </CustomerContext.Provider>
  )
}

export function useCustomer(): CustomerValue {
  const v = useContext(CustomerContext)
  if (!v) throw new Error('useCustomer needs a CustomerAuthProvider')
  return v
}
