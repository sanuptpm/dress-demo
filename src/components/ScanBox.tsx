import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import Icon from './Icon'
import { Button } from './ui'

const FORMATS = ['code_128', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_39', 'qr_code']
/** The browser's BarcodeDetector (not in TypeScript's DOM types yet) */
interface Detector { detect: (source: HTMLVideoElement) => Promise<{ rawValue?: string }[]> }
interface DetectorClass {
  new (options: { formats: string[] }): Detector
  getSupportedFormats?: () => Promise<string[]>
}

export const cameraScanning = () => typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia

/** Reads codes with the phone or laptop camera (Chrome and Edge on Android, Mac and Windows have it) */
function Camera({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const found = useRef(onCode)
  found.current = onCode
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout> | undefined, stopped = false
    const start = async () => {
      try {
        const BarcodeDetector = (window as unknown as { BarcodeDetector: DetectorClass }).BarcodeDetector
        const supported = await BarcodeDetector.getSupportedFormats?.() || FORMATS
        const detector = new BarcodeDetector({ formats: FORMATS.filter((f) => supported.includes(f)) })
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stopped || !video.current) return
        video.current.srcObject = stream
        await video.current.play()
        const look = async () => {
          if (stopped) return
          try {
            const [hit] = await detector.detect(video.current!)
            if (hit?.rawValue) { found.current(hit.rawValue); return }
          } catch { /* a frame that couldn't be read */ }
          timer = setTimeout(look, 150)
        }
        look()
      } catch (e) {
        setError((e as Error)?.name === 'NotAllowedError' ? 'Allow the camera in your browser to scan with it.' : "The camera couldn't start.")
      }
    }
    start()
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Scan with camera">
      <div className="w-full max-w-md rounded-2xl bg-white p-4">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
          <video ref={video} className="h-full w-full object-cover" muted playsInline />
          <span className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80" />
        </div>
        <p className="mt-3 text-center text-sm text-stone-600">{error || 'Hold the barcode inside the frame.'}</p>
        <Button variant="secondary" className="mt-3 w-full" onClick={onClose}>Close</Button>
      </div>
    </div>
  )
}

/**
 * The scan field. A USB or Bluetooth scanner types the code and presses Enter, so this simply waits for Enter;
 * codes can be typed by hand too. With a camera-capable browser, the camera button scans as well.
 */
export interface ScanBoxHandle { focus: () => void }

interface ScanBoxProps {
  onScan: (code: string) => void
  placeholder?: string
  autoFocus?: boolean
  busy?: boolean
  className?: string
}

const ScanBox = forwardRef<ScanBoxHandle, ScanBoxProps>(function ScanBox({ onScan, placeholder = 'Scan or type a barcode', autoFocus = true, busy = false, className = '' }, ref) {
  const input = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  const [camera, setCamera] = useState(false)
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }))
  const submit = (code: string) => {
    const c = String(code || '').trim()
    if (!c) return
    setValue('')
    onScan(c)
    input.current?.focus()
  }
  return (
    <div className={`flex gap-2 ${className}`}>
      <div className="relative flex-1">
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input ref={input} className="input pl-9 font-mono" placeholder={placeholder} value={value} autoFocus={autoFocus} autoComplete="off" spellCheck={false}
          aria-label="Barcode" disabled={busy} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(value) } }} />
      </div>
      {cameraScanning() && <Button variant="secondary" icon="image" onClick={() => setCamera(true)} aria-label="Scan with camera">Camera</Button>}
      {camera && <Camera onCode={(c) => { setCamera(false); submit(c) }} onClose={() => setCamera(false)} />}
    </div>
  )
})
export default ScanBox
