import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ApiError, type ApiOptions } from './api'

interface ApiState<T> {
  data: T | null
  error: ApiError | null
  loading: boolean
}

export interface UseApi<T> extends ApiState<T> {
  reload: () => void
  setData: (data: T | null) => void
}

/** Load JSON from the API; reloads when the path or params change. No path: nothing is loaded. */
export function useApi<T = unknown>(path: string | null | undefined, params?: ApiOptions['params']): UseApi<T> {
  const key = path ? path + JSON.stringify(params || {}) : null
  const [state, setState] = useState<ApiState<T>>({ data: null, error: null, loading: !!path })
  const [tick, setTick] = useState(0)
  const paramsRef = useRef(params)
  paramsRef.current = params
  useEffect(() => {
    if (!key || !path) return
    const ctrl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: null }))
    api<T>(path, { params: paramsRef.current, signal: ctrl.signal })
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((error: ApiError) => { if (error.name !== 'AbortError') setState((s) => ({ ...s, error, loading: false })) })
    return () => ctrl.abort()
  }, [key, path, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) }
}
