import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import axios, { AxiosError } from 'axios'
import { afterEach } from 'vitest'
import { http, setToken } from '../lib/api'

afterEach(() => { cleanup(); setToken('admin', null); setToken('customer', null) })

// In tests, axios hands each request to fetch(url, { method, headers, body }), so a test mocks the API by mocking
// globalThis.fetch with plain Responses. The interceptors (tokens, refresh, errors) still run as in the browser.
http.defaults.adapter = async (config) => {
  const url = new URL(axios.getUri(config), window.location.origin)
  const headers = Object.fromEntries(Object.entries(config.headers?.toJSON?.() || {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
  let res
  try {
    res = await fetch(url, { method: (config.method || 'get').toUpperCase(), headers, body: config.data, signal: config.signal as AbortSignal | undefined })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw new axios.CanceledError(undefined, undefined, config)
    throw new AxiosError((e as Error).message, AxiosError.ERR_NETWORK, config)
  }
  const response = {
    data: config.responseType === 'blob' ? await res.blob() : await res.text().catch(() => ''),   // a reused mock Response has no body left
    status: res.status, statusText: res.statusText, headers: Object.fromEntries(res.headers), config, request: {},
  }
  if (config.validateStatus && !config.validateStatus(res.status)) {
    throw new AxiosError(`Request failed with status code ${res.status}`, AxiosError.ERR_BAD_RESPONSE, config, {}, response)
  }
  return response
}
