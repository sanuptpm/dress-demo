/**
 * The demo's database: the tables in memory, saved to localStorage after every change. It starts from seed.json
 * (the store's real demo data), with every date moved forward so the history always ends today.
 */
import seedText from './seed.json?raw'   // raw text: a typed 0.5 MB JSON import would slow the type check
import type { Tables } from './tables'

export interface State extends Tables {
  /** Pictures uploaded in the demo, by URL ("demo-upload:<n>" -> data: URL) */
  uploads: Record<string, string>
  /** Snapshots made by Admin > Settings > Backups (name -> JSON of the tables) */
  backups: { name: string; created_at: string; size: number; data: string }[]
  /** One-time setup code for /admin/setup when there's no staff account */
  setup_code: string
  /** The emulated HttpOnly session cookies: who is signed in, with a stamp of their password */
  sessions: { staff: { id: number; pw: string } | null; customer: { id: number; pw: string } | null }
}

const KEY = 'studio-loom-demo.v2'   // bump when seed.json changes, so browsers load the new data
const DAY = 86_400_000
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

type SeedFile = Tables & { _generated_at: string }

/** Move every date in the seed by whole days, so the newest order lands on today */
function shifted(): Tables {
  const s = JSON.parse(seedText) as SeedFile
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(s._generated_at)) / DAY))
  const tables: Partial<Tables> = {}
  for (const [name, rows] of Object.entries(s)) {
    if (name.startsWith('_')) continue
    for (const row of rows as Record<string, unknown>[]) {
      for (const [k, v] of Object.entries(row)) {
        if (typeof v !== 'string' || !days) continue
        if (ISO_TIME.test(v)) row[k] = new Date(Date.parse(v) + days * DAY).toISOString()
        else if (ISO_DATE.test(v)) row[k] = new Date(Date.parse(v + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10)
      }
    }
    ;(tables as Record<string, unknown>)[name] = rows
  }
  return relativePictures(tables as Tables)
}

/** "/uploads/x.webp" -> "uploads/x.webp": relative to index.html, so pictures load at a domain's root or under a
 *  sub-path (Zoho Catalyst web client hosting serves the site under /app/) */
export function relativePictures<T>(value: T): T {
  if (typeof value === 'string') return (value.startsWith('/uploads/') ? value.slice(1) : value) as T
  if (Array.isArray(value)) return value.map(relativePictures) as T
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) (value as Record<string, unknown>)[k] = relativePictures(v)
  }
  return value
}

function fresh(): State {
  return { ...shifted(), uploads: {}, backups: [], setup_code: randomCode(), sessions: { staff: null, customer: null } }
}

export function randomCode(len = 8): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => abc[b % abc.length]).join('')
}

let state: State = load()

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return migrate(JSON.parse(raw) as State)
  } catch { /* corrupted or private mode: start again */ }
  return fresh()
}

/** Small seed changes carried into data a browser already has, without resetting it */
function migrate(s: State): State {
  const st = s.store_settings[0]
  if (st && st.instagram === 'studioloom.kochi') st.instagram = ''   // the Instagram link was removed
  for (const k of Object.keys(tablesOf(s)) as (keyof Tables)[]) relativePictures(s[k])   // pictures became relative
  return s
}

/** The live tables */
export const db = (): State => state

export function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch (e) {
    console.warn('Demo data could not be saved (storage full?)', e)
  }
}

/** Back to the original demo data (the Reset demo button) */
export function resetDemo(): void {
  state = fresh()
  save()
}

/** Replace the tables (restore a backup); uploads, backups and sessions stay */
export function replaceTables(t: Tables): void {
  state = { ...state, ...t }
}

export function tablesOf(s: State = state): Tables {
  const { uploads: _u, backups: _b, setup_code: _c, sessions: _s, ...t } = s
  return t
}

/** The next id for a table (max + 1) */
export function nextId<K extends keyof Tables>(table: K): number {
  return (state[table] as { id?: number }[]).reduce((m, r) => Math.max(m, r.id ?? 0), 0) + 1
}

export const nowIso = (): string => new Date().toISOString()
