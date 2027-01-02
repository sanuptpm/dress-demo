import { useEffect, useRef, useState, type AnchorHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { money } from '../lib/format'
import type { Banner, Department, ProductCard } from '../types'
import Icon from './Icon'

/** What a slide shows of a banner or a featured piece */
export type SlideBanner = Pick<Banner, 'id' | 'image' | 'title' | 'subtitle' | 'button_label' | 'link'>
export type SlideProduct = Pick<ProductCard, 'id' | 'slug' | 'name' | 'category' | 'price' | 'images'>

export const SLIDE_MS = 6000

/** Next slide index, wrapping round both ways */
export const wrap = (i: number, n: number): number => ((i % n) + n) % n

/** "01 / 04" */
export const counter = (i: number, n: number): string => `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`

/** A link to a page of this store, or to another site in a new tab */
interface SmartLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to?: string
}

function SmartLink({ to, className, children, ...rest }: SmartLinkProps) {
  if (!to) return <span className={className}>{children}</span>
  if (to.startsWith('/')) return <Link to={to} className={className} {...rest}>{children}</Link>
  return <a href={to} target="_blank" rel="noopener noreferrer" className={className} {...rest}>{children}</a>
}

const CTA = 'inline-flex h-12 items-center gap-2 rounded-full px-7 text-sm font-medium transition-colors'

function Heading({ first, children }: { first: boolean; children: ReactNode }) {
  const cls = 'font-display text-[1.875rem] font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl'
  return first ? <h1 className={cls}>{children}</h1> : <h2 className={cls}>{children}</h2>
}

const COLLECTION: Record<Department, string> = { men: 'Menswear', women: 'Womenswear', kids: 'For little ones' }
/** A small label over the title, from where the banner leads: "Womenswear · New season" */
export function eyebrow(link: string | null | undefined): string {
  const dep = /department=(men|women|kids)/.exec(link || '')?.[1] as Department | undefined
  return dep ? `${COLLECTION[dep]} · New season` : ''
}

/** A banner from Admin > Banners: the picture fills the slider, the words sit over it */
function BannerSlide({ s, first, active }: { s: SlideBanner; first: boolean; active: boolean }) {
  return (
    <>
      {/* Banners are wide with the subject on the right. Narrow screens show that side in the top part, clear of the words */}
      <div className="absolute inset-x-0 top-0 h-[56%] overflow-hidden max-lg:[mask-image:linear-gradient(to_bottom,black_70%,transparent)] lg:h-full">
        <img src={s.image} alt="" className={`h-full w-full object-cover object-[96%_50%] ${active ? 'slider-zoom' : ''}`} loading={first ? 'eager' : 'lazy'} />
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10" />
      <div className="absolute inset-0 hidden bg-gradient-to-r from-black/50 via-transparent to-transparent lg:block" />
      <div className="container-x relative flex h-full flex-col justify-end pb-24 sm:pb-32">
        <div className={`max-w-2xl ${active ? 'slider-rise' : ''}`}>
          {eyebrow(s.link) && <p className="mb-3 flex items-center gap-3 text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-white/75 sm:mb-5 sm:text-xs sm:tracking-[0.3em]"><span className="h-px w-6 shrink-0 bg-white/60 sm:w-10" />{eyebrow(s.link)}</p>}
          {s.title && <Heading first={first}>{s.title}</Heading>}
          {s.subtitle && <p className="mt-3 max-w-lg text-[0.9375rem] leading-snug text-white/85 sm:mt-5 sm:text-lg">{s.subtitle}</p>}
          {s.button_label && s.link && (
            <SmartLink to={s.link} className={`${CTA} mt-5 bg-white text-ink sm:mt-8 hover:bg-stone-200`}>{s.button_label}<Icon name="arrowRight" className="h-4 w-4" /></SmartLink>
          )}
        </div>
      </div>
      {!s.button_label && s.link && <SmartLink to={s.link} className="absolute inset-0" aria-label={s.title || 'Open'} />}
    </>
  )
}

/** Before any banner is set up: a featured piece, on a soft blur of its own picture */
function ProductSlide({ p, tagline, first, active }: { p: SlideProduct; tagline?: string; first: boolean; active: boolean }) {
  const img = p.images?.[0]
  return (
    <>
      {img && <img src={img} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-70 blur-3xl" />}
      <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/30" />
      <div className="container-x relative grid h-full items-center gap-8 pb-24 pt-10 md:grid-cols-[1.1fr_1fr] md:pb-28">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/70">{first ? 'New season' : [p.category, 'Featured'].filter(Boolean).join(' · ')}</p>
          <div className="mt-4"><Heading first={first}>{first ? tagline || 'Thoughtfully made clothing.' : p.name}</Heading></div>
          <p className="mt-5 max-w-md text-white/80 sm:text-lg">{first ? 'Every piece is carefully crafted and checked by hand before it leaves our studio.' : `${money(p.price)} · made in small batches and checked by hand.`}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to={first ? '/shop' : `/product/${p.slug}`} className={`${CTA} bg-white text-ink hover:bg-stone-200`}>{first ? 'Shop the collection' : 'View this piece'}<Icon name="arrowRight" className="h-4 w-4" /></Link>
            {first && <Link to="/contact" className={`${CTA} border border-white/40 text-white hover:bg-white/10`}>Talk to us</Link>}
          </div>
        </div>
        {img && (
          <Link to={`/product/${p.slug}`} className="relative mx-auto hidden aspect-[4/5] h-[78%] max-h-[32rem] overflow-hidden rounded-[2rem] shadow-2xl ring-1 ring-white/20 md:block">
            <img src={img} alt={p.name} className={`h-full w-full object-cover ${active ? 'slider-zoom' : ''}`} loading={first ? 'eager' : 'lazy'} />
            <span className="absolute bottom-4 left-4 rounded-full bg-white/90 px-4 py-2 text-sm font-medium text-ink backdrop-blur">{p.name} · {money(p.price)}</span>
          </Link>
        )}
      </div>
    </>
  )
}

/**
 * The home page slider: edge to edge, the banners from Admin > Banners (or else the featured pieces).
 * It moves on by itself every few seconds; a bar under each slide fills up until the next one. It holds still
 * while a keyboard user is inside it, while the tab is hidden, and for people who prefer less motion.
 */
interface HeroSliderProps {
  banners?: SlideBanner[] | null
  products?: SlideProduct[] | null
  tagline?: string
}

interface Slide {
  key: string
  node: (first: boolean, active: boolean) => ReactNode
}

export default function HeroSlider({ banners, products, tagline }: HeroSliderProps) {
  const slides: Slide[] = banners?.length
    ? banners.map((b) => ({ key: `b${b.id}`, node: (first, active) => <BannerSlide s={b} first={first} active={active} /> }))
    : (products || []).slice(0, 4).map((p) => ({ key: `p${p.id}`, node: (first, active) => <ProductSlide p={p} tagline={tagline} first={first} active={active} /> }))
  const n = slides.length
  const [index, setIndex] = useState(0)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(false)
  const touchX = useRef<number | null>(null)
  const current = n ? wrap(index, n) : 0
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const playing = n > 1 && !focused && !hidden && !reduced
  const go = (i: number) => setIndex(wrap(i, n))

  useEffect(() => {
    const onVis = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  // One timer per slide, so moving by hand restarts the count (and the progress bar) from zero
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIndex((i) => wrap(i + 1, n)), SLIDE_MS)
    return () => clearTimeout(t)
  }, [current, playing, n])

  if (!n) return null
  const glass = 'flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur-md transition-colors hover:bg-white/25'
  return (
    <section className="relative isolate h-[72vh] min-h-[28rem] max-h-[46rem] overflow-hidden bg-stone-900 text-white" aria-roledescription="carousel" aria-label="Highlights"
      onFocus={(e) => { if ((e.target as Element).matches(':focus-visible')) setFocused(true) }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false) }}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        if (Math.abs(dx) > 50) go(current + (dx < 0 ? 1 : -1))
        touchX.current = null
      }}>
      {slides.map((s, i) => (
        <div key={s.key} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`} aria-hidden={i !== current} inert={i !== current}
          className={`absolute inset-0 transition-opacity duration-1000 ease-out motion-reduce:transition-none ${i === current ? 'z-10 opacity-100' : 'z-0 opacity-0'}`}>
          {s.node(i === 0, i === current)}
        </div>
      ))}

      {n > 1 && (
        <div className="container-x absolute inset-x-0 bottom-0 z-20 flex items-center gap-5 pb-7 sm:pb-9">
          <div className="flex flex-1 gap-2 sm:max-w-md">
            {slides.map((s, i) => (
              <button key={s.key} type="button" onClick={() => go(i)} aria-label={`Go to slide ${i + 1}`} aria-current={i === current} className="group flex-1 py-3">
                <span className="block h-[3px] overflow-hidden rounded-full bg-white/30 group-hover:bg-white/50">
                  {i === current
                    ? <span key={`${current}-${playing}`} className={`block h-full rounded-full bg-white ${playing ? 'slider-progress' : ''}`} style={{ '--slide-ms': `${SLIDE_MS}ms` } as CSSProperties} />
                    : i < current && <span className="block h-full rounded-full bg-white/70" />}
                </span>
              </button>
            ))}
          </div>
          <span className="hidden font-mono text-sm tabular-nums text-white/80 sm:block" aria-live="polite">{counter(current, n)}</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => go(current - 1)} aria-label="Previous slide" className={glass}><Icon name="chevronLeft" /></button>
            <button type="button" onClick={() => go(current + 1)} aria-label="Next slide" className={glass}><Icon name="chevronRight" /></button>
          </div>
        </div>
      )}
    </section>
  )
}
