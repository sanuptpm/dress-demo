/**
 * The API client: one axios instance with plain error messages and the staff or customer sign-in.
 *
 * A sign-in is two tokens. The access token (15 minutes) lives only in memory here, never in storage, and goes out
 * as a Bearer header. The session token lives in an HttpOnly cookie the server set at sign-in (scripts can't read
 * it); the browser sends it only to /api/admin/session or /api/account/session, which give a new access token.
 * When a call comes back 401, the response interceptor gets a new access token once and repeats the call.
 */
import axios, { type AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'

export type SessionKind = 'admin' | 'customer'

/** Our own options on a request: skipRefresh for the session calls, the rest set by the interceptors */
declare module 'axios' {
  interface AxiosRequestConfig {
    skipRefresh?: boolean
    sentToken?: boolean
    retried?: boolean
  }
}

export class ApiError extends Error {
  status: number
  data: any   // the error's JSON body ({ detail: string | { message, problems?, unconfirmed? } | [...] }): pages read their own fields
  constructor(message: string, status: number, data: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

const SESSION: Record<SessionKind, string> = { admin: '/api/admin/session', customer: '/api/account/session' }
const SIGNED_OUT: Record<SessionKind, string> = { admin: 'admin:signed-out', customer: 'customer:signed-out' }
/** Not a secret: only says a session cookie may be there, so the page doesn't ask the server for nothing */
export const SESSION_HINT: Record<SessionKind, string> = { admin: 'store.admin.session', customer: 'store.customer.session' }
// Long-lived tokens that earlier versions kept in localStorage
for (const old of ['store.admin.token', 'store.customer.token']) { try { localStorage.removeItem(old) } catch { /* private mode */ } }

/** Which sign-in goes with a request: staff for admin pages, the customer's for the account and checkout */
export function kindFor(path: string | undefined): SessionKind | null {
  const p = String(path || '')
  if (p.startsWith('/api/admin')) return 'admin'
  if (p.startsWith('/api/account') || p.startsWith('/api/orders')) return 'customer'
  return null
}

// ------------------------------------------------------------------ access tokens (in memory only)
type Listener = (token: string | null) => void
const tokens: Record<SessionKind, string | null> = { admin: null, customer: null }
const listeners: Record<SessionKind, Set<Listener>> = { admin: new Set(), customer: new Set() }

export const getToken = (kind: SessionKind): string | null => tokens[kind]

/** Keep (or with null, forget) an access token; the sign-in contexts follow along through onToken */
export function setToken(kind: SessionKind, token: string | null | undefined): void {
  tokens[kind] = token || null
  try {
    if (token) localStorage.setItem(SESSION_HINT[kind], '1')
    else localStorage.removeItem(SESSION_HINT[kind])
  } catch { /* private mode */ }
  for (const fn of listeners[kind]) fn(tokens[kind])
}

export function onToken(kind: SessionKind, fn: Listener): () => void {
  listeners[kind].add(fn)
  return () => { listeners[kind].delete(fn) }
}

export const hasSessionHint = (kind: SessionKind): boolean => { try { return localStorage.getItem(SESSION_HINT[kind]) === '1' } catch { return false } }

const refreshing: Record<SessionKind, Promise<unknown> | null> = { admin: null, customer: null }

/** Trade the session cookie for a new access token. Calls made meanwhile share one request. Gives the answer
 *  ({ token, ...who }); fails (and forgets the token) when the session has ended. */
export function refreshSession<T extends { token: string } = { token: string }>(kind: SessionKind): Promise<T> {
  refreshing[kind] ||= http.post<T>(SESSION[kind], null, { skipRefresh: true })
    .then(({ data }) => {
      if (!data?.token) throw new ApiError('Please sign in', 401, data)
      setToken(kind, data.token)
      return data
    })
    .catch((e) => { setToken(kind, null); throw e })
    .finally(() => { refreshing[kind] = null })
  return refreshing[kind] as Promise<T>
}

/** Sign out here and end the session cookie on the server */
export async function endSession(kind: SessionKind): Promise<void> {
  setToken(kind, null)
  try { await http.delete(SESSION[kind], { skipRefresh: true }) } catch { /* signed out here either way */ }
}

// ------------------------------------------------------------------ the client
export const http = axios.create()

/** When the access token runs out (ms since 1970), read from its payload; 0 if it can't be read */
export function expiresAt(token: string): number {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return (JSON.parse(atob(part)).exp || 0) * 1000
  } catch { return 0 }
}

http.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const kind = kindFor(config.url)
  if (kind && !config.skipRefresh) {
    // Renew a token about to run out before sending, not only after a 401: checkout quietly treats a stale
    // customer token as a guest, which would leave the order out of the account.
    const t = tokens[kind]
    if (!refreshing[kind] && t && expiresAt(t) && expiresAt(t) - Date.now() < 30_000) {
      refreshSession(kind).catch(() => window.dispatchEvent(new Event(SIGNED_OUT[kind])))
    }
    if (refreshing[kind]) await refreshing[kind].catch(() => {})   // wait for the new token
  }
  const token = kind ? tokens[kind] : null
  if (token) config.headers.Authorization = `Bearer ${token}`
  config.sentToken = Boolean(token)
  return config
})

export function errorMessage(data: unknown, status: number): string {
  const d = (data as { detail?: unknown } | null)?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d) && typeof d[0]?.msg === 'string') return d[0].msg   // FastAPI's field errors
  if (d && typeof (d as { message?: unknown }).message === 'string') return (d as { message: string }).message
  if (status === 413) return 'That file is too big'
  if (status >= 500) return 'Something went wrong on our side. Please try again.'
  return 'Something went wrong. Please try again.'
}

async function readData(data: unknown): Promise<unknown> {
  if (typeof Blob !== 'undefined' && data instanceof Blob) { try { return JSON.parse(await data.text()) } catch { return null } }
  return data ?? null
}

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  if (axios.isCancel(error)) throw Object.assign(error as Error, { name: 'AbortError' })   // callers ignore these, as with fetch
  const { config, response } = error
  if (!config) throw error
  if (!response) throw new ApiError("Can't reach the store. Check your internet connection.", 0, null)
  const kind = kindFor(config?.url)
  if (response.status === 401 && kind && config.sentToken && !config.skipRefresh) {
    if (!config.retried) {
      try {
        await refreshSession(kind)
        return http({ ...config, retried: true })
      } catch { /* the session has ended too */ }
    }
    window.dispatchEvent(new Event(SIGNED_OUT[kind]))
  }
  const data = await readData(response.data)
  throw new ApiError(errorMessage(data, response.status), response.status, data)
})

type Params = Record<string, string | number | boolean | null | undefined>
const cleanParams = (params?: Params) => Object.fromEntries(Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''))

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  params?: Params
  signal?: AbortSignal
  form?: FormData
}

/** JSON in, the answer's data out (typed by the caller: api<Order>(...)); 204 gives null */
export async function api<T = any>(path: string, { method = 'GET', body, params, signal, form }: ApiOptions = {}): Promise<T> {
  const res: AxiosResponse<T> = await http.request<T>({ url: path, method, params: cleanParams(params), data: form ?? body, signal })
  return (res.status === 204 || (res.data as unknown) === '' ? null : res.data) as T
}

/** Download a file from the API (with the sign-in), saving it under the name the server gives */
export async function download(path: string, params?: Params, fallbackName = 'download'): Promise<void> {
  const res = await http.get<Blob>(path, { params: cleanParams(params), responseType: 'blob' })
  const name = /filename="([^"]+)"/.exec(String(res.headers['content-disposition'] || ''))?.[1] || fallbackName
  const href = URL.createObjectURL(res.data)
  const a = Object.assign(document.createElement('a'), { href, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
