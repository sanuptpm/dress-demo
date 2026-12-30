import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, type ApiError } from '../lib/api'
import type { Store } from '../types'

interface StoreValue {
  store: Store | null
  error: ApiError | null
  reload: () => void
}

// Outside the provider (some tests): no store yet
const StoreContext = createContext<StoreValue>({ store: null, error: null, reload: () => {} })

/** The store's name, contact details, shipping charges and policies (from Admin > Settings) */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const load = useCallback(() => {
    api<Store>('/api/store').then((s) => { setStore(s); setError(null) }).catch(setError)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (store?.store_name) document.title = store.store_name }, [store?.store_name])
  return <StoreContext.Provider value={{ store, error, reload: load }}>{children}</StoreContext.Provider>
}

export const useStore = () => useContext(StoreContext)
