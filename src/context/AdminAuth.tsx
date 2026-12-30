import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { SESSION_HINT, api, endSession, getToken, hasSessionHint, onToken, refreshSession, setToken } from '../lib/api'
import type { StaffMe, StaffRole, StaffSignedIn } from '../types'

interface AdminValue {
  token: string | null
  me: StaffMe | null
  role: StaffRole | undefined
  checking: boolean
  signIn: (email: string, password: string) => Promise<StaffSignedIn>
  signOut: () => void
  adopt: (token: string, who?: Partial<StaffMe>) => void
  setMe: (me: StaffMe | null) => void
}

const AdminContext = createContext<AdminValue | null>(null)

/** The staff sign-in for /admin: the access token (in memory only), who it is ({ email, name, role }; null while
 *  loading), and `checking` while an earlier session is picked up from its cookie when the page opens */
export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() => getToken('admin'))
  const [me, setMe] = useState<StaffMe | null>(null)
  const [checking, setChecking] = useState(() => !getToken('admin') && hasSessionHint('admin'))
  useEffect(() => onToken('admin', setTokenState), [])

  const forget = useCallback(() => { setToken('admin', null); setMe(null); setChecking(false) }, [])
  const signOut = useCallback(() => { setMe(null); setChecking(false); endSession('admin') }, [])
  useEffect(() => {
    // the server already ended this session (the access and session tokens both ran out, or were refused)
    const onSignedOut = () => forget()
    // signed out in another tab
    const onStorage = (e: StorageEvent) => { if (e.key === SESSION_HINT.admin && !e.newValue && getToken('admin')) forget() }
    window.addEventListener('admin:signed-out', onSignedOut)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener('admin:signed-out', onSignedOut); window.removeEventListener('storage', onStorage) }
  }, [forget])

  useEffect(() => {
    if (!checking) return
    let live = true
    refreshSession<StaffSignedIn>('admin')
      .then((r) => { if (live && r.role) setMe({ email: r.email, name: r.name || '', role: r.role }) })
      .catch(() => {})
      .finally(() => { if (live) setChecking(false) })
    return () => { live = false }
  }, [checking])

  useEffect(() => {
    if (!token || me || checking) return
    let live = true
    api<StaffMe>('/api/admin/me').then((m) => { if (live) setMe(m) }).catch(() => {})
    return () => { live = false }
  }, [token, me, checking])

  /** Keep a sign-in the server gave (sign in, first-time setup, a new password); its cookie is already set */
  const adopt = useCallback((t: string, who?: Partial<StaffMe>) => { setToken('admin', t); if (who?.role) setMe({ email: who.email || '', name: who.name || '', role: who.role }) }, [])
  const signIn = async (email: string, password: string) => { const r = await api<StaffSignedIn>('/api/admin/login', { method: 'POST', body: { email, password } }); adopt(r.token, r); return r }
  return <AdminContext.Provider value={{ token, me, role: me?.role, checking, signIn, signOut, adopt, setMe }}>{children}</AdminContext.Provider>
}

export function useAdmin(): AdminValue {
  const v = useContext(AdminContext)
  if (!v) throw new Error('useAdmin needs an AdminAuthProvider')
  return v
}
