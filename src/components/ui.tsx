import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import Icon, { type IconName } from './Icon'

const VARIANTS = {
  primary: 'bg-ink text-white hover:bg-stone-800 disabled:bg-stone-400',
  accent: 'bg-clay-600 text-white hover:bg-clay-700 disabled:bg-clay-500/60',
  secondary: 'border border-stone-300 bg-white text-ink hover:border-ink disabled:text-stone-400',
  ghost: 'text-stone-700 hover:bg-stone-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
  dangerGhost: 'text-red-700 hover:bg-red-50',
}
const SIZES = { sm: 'h-9 px-3 text-sm', md: 'h-11 px-5 text-sm', lg: 'h-13 px-6 text-base', icon: 'h-10 w-10' }

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  icon?: IconName
  loading?: boolean
  /** A link that looks like a button */
  to?: string
  state?: unknown
}

export function Button({ variant = 'primary', size = 'md', icon, loading, children, className = '', to, state, type = 'button', ...rest }: ButtonProps) {
  const cls = `inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]} ${className}`
  const inner = <>{loading ? <Spinner className="h-4 w-4" /> : icon && <Icon name={icon} className="h-4 w-4" />}{children}</>
  if (to) return <Link to={to} state={state} className={cls} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>{inner}</Link>
  return <button type={type} className={cls} disabled={loading || rest.disabled} {...rest}>{inner}</button>
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} role="status" aria-label="Loading" />
}

interface FieldProps {
  label?: ReactNode
  error?: ReactNode
  hint?: ReactNode
  children?: ReactNode
  htmlFor?: string
  className?: string
}

export function Field({ label, error, hint, children, htmlFor, className = '' }: FieldProps) {
  return (
    <div className={className}>
      {label && <label className="label" htmlFor={htmlFor}>{label}</label>}
      {children}
      {error ? <p className="mt-1 text-xs text-red-700" role="alert">{error}</p> : hint ? <p className="mt-1 text-xs text-stone-500">{hint}</p> : null}
    </div>
  )
}

const TONES = { error: 'bg-red-50 text-red-800 border-red-200', info: 'bg-sand/60 text-stone-800 border-stone-200', ok: 'bg-emerald-50 text-emerald-800 border-emerald-200', warn: 'bg-amber-50 text-amber-900 border-amber-200' }

export function Alert({ tone = 'error', children, className = '' }: { tone?: keyof typeof TONES; children?: ReactNode; className?: string }) {
  return <div className={`rounded-lg border px-4 py-3 text-sm ${TONES[tone]} ${className}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-20 text-sm text-stone-500"><Spinner className="h-4 w-4" /> {label}</div>
}

export function Empty({ icon = 'box', title, children, className = '' }: { icon?: IconName; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col items-center px-4 py-16 text-center ${className}`}>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sand text-stone-600"><Icon name={icon} /></span>
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-stone-500">{children}</div>}
    </div>
  )
}

/** A price with the MRP struck through. `from`: sizes are priced differently, so this is the lowest. */
export function Price({ price, mrp, from = false, className = '' }: { price: number; mrp?: number | null; from?: boolean; className?: string }) {
  const off = mrp && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0
  const fmt = (p: number) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
  return (
    <span className={`inline-flex flex-wrap items-baseline gap-x-2 ${className}`}>
      <span className="font-semibold tabular-nums">{from && <span className="font-normal text-stone-500">From </span>}{fmt(price)}</span>
      {off > 0 && mrp && <><span className="text-sm text-stone-400 line-through tabular-nums">{fmt(mrp)}</span><span className="text-sm font-medium text-clay-600">{off}% off</span></>}
    </span>
  )
}
