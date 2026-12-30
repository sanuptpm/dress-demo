import { useMemo } from 'react'
import { qrPath } from '../lib/qr'

/** A QR code as crisp SVG (scales to any size, prints sharp). */
export default function QrCode({ text, label, className = '' }: { text: string; label?: string; className?: string }) {
  const qr = useMemo(() => qrPath(text), [text])
  return (
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={label} className={`bg-white ${className}`} shapeRendering="crispEdges" data-qr={text}>
      <path d={qr.d} fill="#000" />
    </svg>
  )
}
