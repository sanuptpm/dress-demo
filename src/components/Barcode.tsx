import type { ReactElement } from 'react'
import { code128Widths } from '../lib/barcode'

/** A Code 128 barcode as a crisp SVG (prints sharp at any size). Quiet zones of 10 modules on both sides. */
interface BarcodeProps {
  value: string
  height?: number
  showText?: boolean
  className?: string
}

export default function Barcode({ value, height = 40, showText = true, className = '' }: BarcodeProps) {
  let widths: number[]
  try { widths = code128Widths(value) } catch { return <span className="text-xs text-red-700">Can't draw “{value}”</span> }
  const quiet = 10
  const total = widths.reduce((a, b) => a + b, 0) + quiet * 2
  let x = quiet
  const bars: ReactElement[] = []
  widths.forEach((w, i) => { if (i % 2 === 0) bars.push(<rect key={i} x={x} y="0" width={w} height={height} />); x += w })
  return (
    <span className={`inline-flex flex-col items-center ${className}`}>
      <svg viewBox={`0 0 ${total} ${height}`} preserveAspectRatio="none" className="block h-full w-full" shapeRendering="crispEdges" role="img" aria-label={`Barcode ${value}`}>
        <rect width={total} height={height} fill="#fff" />
        <g fill="#000">{bars}</g>
      </svg>
      {showText && <span className="mt-0.5 font-mono text-[10px] leading-none tracking-[0.2em] text-black">{value}</span>}
    </span>
  )
}
