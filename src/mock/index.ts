/** Turn the demo API on: every axios request from the site is answered in the browser. */
import { http } from '../lib/api'
import { demoAdapter } from './router'
import './handlers/shop'
import './handlers/catalogue'
import './handlers/sales'
import './handlers/admin'

export function startDemo(): void {
  http.defaults.adapter = demoAdapter
}
