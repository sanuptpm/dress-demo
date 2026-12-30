/**
 * The demo's API: handlers registered by method and path ("/api/products/:slug"), and an axios adapter that sends
 * the site's requests to them instead of the network. Everything else in the site (interceptors, token refresh,
 * error messages) runs exactly as against the real server.
 */
import axios, { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { save } from './db'
import { HttpError, Reply } from './http'

export interface Ctx {
  method: string
  path: string
  params: Record<string, string>
  query: URLSearchParams
  /** Parsed JSON body (cast it to the shape the handler expects) */
  body: unknown
  /** Multipart uploads */
  form: FormData | null
  headers: Record<string, string>
}

type Handler = (ctx: Ctx) => unknown | Promise<unknown>
interface Route { method: string; parts: string[]; handler: Handler }
const routes: Route[] = []

export function route(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, handler: Handler): void {
  routes.push({ method, parts: path.split('/').filter(Boolean), handler })
}

function match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  // exact segments win over :params (e.g. /api/products/categories before /api/products/:slug)
  let best: { handler: Handler; params: Record<string, string>; score: number } | null = null
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== parts.length) continue
    const params: Record<string, string> = {}
    let score = 0
    const ok = r.parts.every((p, i) => {
      if (p.startsWith(':')) { params[p.slice(1)] = parts[i]; return true }
      score++
      return p === parts[i]
    })
    if (ok && (!best || score > best.score)) best = { handler: r.handler, params, score }
  }
  return best
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Answer one request: { status, data, headers } */
export async function handle(method: string, url: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; data: unknown; headers: Record<string, string> }> {
  const u = new URL(url, window.location.origin)
  const m = match(method, u.pathname)
  if (!m) return { status: 404, data: { detail: 'Not found' }, headers: {} }
  const ctx: Ctx = {
    method, path: u.pathname, params: m.params, query: u.searchParams, headers,
    form: body instanceof FormData ? body : null,
    body: typeof body === 'string' && body ? JSON.parse(body) : body instanceof FormData ? null : body ?? null,
  }
  try {
    const out = await m.handler(ctx)
    if (method !== 'GET') save()
    if (out instanceof Reply) return { status: out.status, data: out.data, headers: out.headers }
    if (out === undefined || out === null) return { status: method === 'DELETE' ? 204 : 200, data: method === 'DELETE' ? '' : out ?? null, headers: {} }
    return { status: 200, data: out, headers: {} }
  } catch (e) {
    if (e instanceof HttpError) { if (method !== 'GET') save(); return { status: e.status, data: { detail: e.detail }, headers: {} } }
    console.error('Demo API error', method, u.pathname, e)
    return { status: 500, data: { detail: 'Something went wrong in the demo.' }, headers: {} }
  }
}

/** The axios adapter: a short delay so loading states show, then the handler's answer */
export const demoAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
  await sleep(90 + Math.random() * 120)
  const url = axios.getUri(config)
  const headers = Object.fromEntries(Object.entries(config.headers?.toJSON?.() || {}).map(([k, v]) => [k.toLowerCase(), String(v)]))
  const res = await handle((config.method || 'get').toUpperCase(), url, config.data, headers)
  let data = res.data
  if (config.responseType === 'blob' && !(data instanceof Blob)) data = new Blob([JSON.stringify(data)], { type: 'application/json' })
  else if (config.responseType !== 'blob' && !(data instanceof Blob)) data = data === '' ? '' : JSON.stringify(data)
  const response: AxiosResponse = { data, status: res.status, statusText: String(res.status), headers: new AxiosHeaders(res.headers), config, request: {} }
  if (res.status >= 400) {
    throw new AxiosError(`Request failed with status code ${res.status}`, res.status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST, config, {}, response)
  }
  return response
}
