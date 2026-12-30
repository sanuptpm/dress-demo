import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent } from 'react'
import { Alert, Button } from '../components/ui'
import { api } from '../lib/api'
import { clampPan, drawEdited, SHAPES, START, type Edit } from '../lib/imageEdit'

interface SliderProps { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show: (v: number) => string }

function Slider({ label, value, min, max, step = 1, onChange, show }: SliderProps) {
  const id = `ie-${label}`
  return (
    <div>
      <div className="flex justify-between text-xs"><label htmlFor={id} className="font-medium text-stone-700">{label}</label><span className="tabular-nums text-stone-500">{show(value)}</span></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-ink" />
    </div>
  )
}

/**
 * Crop a picture to a shape (SHAPES: the shop's 3:4 portrait, or a wide home page banner), zoom, drag to place,
 * turn, straighten, and lighten it. Saves a new picture and gives back its address; the original stays untouched.
 */
interface ImageEditorProps { src: string; onSave: (url: string) => void; onClose: () => void; shape?: keyof typeof SHAPES }

export default function ImageEditor({ src, onSave, onClose, shape = 'portrait' }: ImageEditorProps) {
  const out = SHAPES[shape]
  const wide = out.w > out.h
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [e, setE] = useState<Edit>(START)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const i = new Image()
    i.onload = () => setImg(i)
    i.onerror = () => setError("This picture couldn't be opened")
    i.src = src
  }, [src])
  useEffect(() => {
    const c = canvas.current
    if (!img || !c) return
    const ratio = window.devicePixelRatio || 1
    c.width = c.clientWidth * ratio
    c.height = c.clientHeight * ratio
    drawEdited(c.getContext('2d') as CanvasRenderingContext2D, img, c.width, c.height, e)
  }, [img, e])
  useEffect(() => {
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const update = (patch: Partial<Edit>) => setE((x) => (img ? clampPan({ ...x, ...patch }, img.naturalWidth, img.naturalHeight, out) : { ...x, ...patch }))
  const onDown = (ev: PointerEvent<HTMLCanvasElement>) => { ev.currentTarget.setPointerCapture(ev.pointerId); drag.current = { x: ev.clientX, y: ev.clientY, panX: e.panX, panY: e.panY } }
  const onMove = (ev: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d) return
    const r = ev.currentTarget.getBoundingClientRect()
    update({ panX: d.panX + (ev.clientX - d.x) / r.width, panY: d.panY + (ev.clientY - d.y) / r.height })
  }
  const onKey = (ev: ReactKeyboardEvent<HTMLCanvasElement>) => {   // arrow keys move it, for keyboard users
    const step = 0.02, m = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[ev.key]
    if (m) { ev.preventDefault(); update({ panX: e.panX + m[0], panY: e.panY + m[1] }) }
  }
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const c = document.createElement('canvas')
      c.width = out.w; c.height = out.h
      drawEdited(c.getContext('2d') as CanvasRenderingContext2D, img as HTMLImageElement, out.w, out.h, e)
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.92))
      const form = new FormData()
      form.append('file', blob as Blob, 'edited.jpg')
      onSave((await api<{ url: string }>('/api/admin/uploads', { method: 'POST', form })).url)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Edit picture">
      <div className={`grid w-full gap-5 rounded-2xl bg-white p-5 ${wide ? 'max-w-4xl md:grid-cols-2' : 'max-w-3xl md:grid-cols-[minmax(0,20rem)_1fr]'}`}>
        <div className={wide ? 'md:col-span-2' : ''}>
          <div className={`relative mx-auto w-full overflow-hidden rounded-xl bg-stone-100 ${wide ? '' : 'max-w-xs'}`} style={{ aspectRatio: `${out.w} / ${out.h}` }}>
            <canvas ref={canvas} className="h-full w-full cursor-grab touch-none active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              tabIndex={0} aria-label="Picture: drag or use the arrow keys to move it"
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null }} onKeyDown={onKey} />
            {/* Rule-of-thirds guides */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">{Array.from({ length: 9 }, (_, i) => <span key={i} className="border border-white/25" />)}</div>
          </div>
          <p className="mt-2 text-center text-xs text-stone-500">Drag to place it · saved as {out.label}{wide && ': phones show the middle part, so keep faces and words near the centre'}</p>
        </div>
        <div className={wide ? 'grid content-start gap-4 md:col-span-2 md:grid-cols-2 md:gap-x-8' : 'flex flex-col gap-4'}>
          <h2 className={`text-lg font-semibold ${wide ? 'md:col-span-2' : ''}`}>{wide ? 'Edit banner picture' : 'Edit picture'}</h2>
          <Slider label="Zoom" value={e.zoom} min={1} max={3} step={0.01} onChange={(zoom) => update({ zoom })} show={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Straighten" value={e.straighten} min={-15} max={15} step={0.5} onChange={(straighten) => update({ straighten })} show={(v) => `${v > 0 ? '+' : ''}${v}°`} />
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" icon="rotate" onClick={() => update({ rotate: (e.rotate + 270) % 360 })}>Turn left</Button>
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => update({ rotate: (e.rotate + 90) % 360 })}>Turn right</Button>
          </div>
          <Slider label="Brightness" value={e.brightness} min={60} max={140} onChange={(brightness) => update({ brightness })} show={(v) => `${v - 100 > 0 ? '+' : ''}${v - 100}`} />
          <Slider label="Contrast" value={e.contrast} min={60} max={140} onChange={(contrast) => update({ contrast })} show={(v) => `${v - 100 > 0 ? '+' : ''}${v - 100}`} />
          <button type="button" onClick={() => setE(START)} className="self-start text-sm text-stone-500 underline">Start over</button>
          {error && <Alert className={wide ? 'md:col-span-2' : ''}>{error}</Alert>}
          <div className={`mt-auto flex justify-end gap-2 pt-2 ${wide ? 'md:col-span-2' : ''}`}>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button icon="check" loading={busy} disabled={!img} onClick={save}>Use this picture</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
