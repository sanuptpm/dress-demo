/** Maths for the picture editor. Product photos come out as a 3:4 portrait, home page banners wide (16:7). */
export interface Shape { w: number; h: number; label: string }
export const SHAPES: { portrait: Shape; banner: Shape } = {
  portrait: { w: 1200, h: 1600, label: 'a 3:4 portrait' },
  banner: { w: 1920, h: 840, label: 'a wide 16:7 banner' },
}

/**
 * The smallest scale at which a picture (iw × ih), turned by `angle` radians, still covers a W × H frame
 * with no empty corners.
 */
export function coverScale(iw: number, ih: number, W: number, H: number, angle: number): number {
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle))
  return Math.max((W * c + H * s) / iw, (W * s + H * c) / ih)
}

/** The editor's settings: zoom (1 = just covering), rotate in quarter turns and straighten in degrees, pan as shares of the frame, brightness and contrast in % */
export interface Edit { zoom: number; rotate: number; straighten: number; panX: number; panY: number; brightness: number; contrast: number }

export const radians = (e: Pick<Edit, 'rotate' | 'straighten'>): number => ((e.rotate + e.straighten) * Math.PI) / 180
export const START: Edit = { zoom: 1, rotate: 0, straighten: 0, panX: 0, panY: 0, brightness: 100, contrast: 100 }

/** Draw the picture as edited into a W × H canvas context (the preview and the saved file share this). */
export function drawEdited(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number, e: Edit): void {
  const a = radians(e)
  const k = coverScale(img.naturalWidth || img.width, img.naturalHeight || img.height, W, H, a) * e.zoom
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, H)
  if ('filter' in ctx) ctx.filter = `brightness(${e.brightness}%) contrast(${e.contrast}%)`
  ctx.translate(W / 2 + e.panX * W, H / 2 + e.panY * H)
  ctx.rotate(a)
  ctx.scale(k, k)
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height
  ctx.drawImage(img, -iw / 2, -ih / 2)
  ctx.restore()
}

/**
 * Keep the picture covering the frame when it's moved. panX and panY are shares of the frame's width and height.
 * Square to the frame (turned by whole quarter turns), the exact room is used, so a landscape photo can slide
 * sideways; once straightened, a safe bound: the zoomed frame still sits inside the picture.
 */
export function clampPan(e: Edit, iw: number, ih: number, shape: Shape = SHAPES.portrait): Edit {
  const W = 1, H = shape.h / shape.w
  let mx = (e.zoom - 1) / 2, my = (e.zoom - 1) / 2
  if (e.straighten === 0) {
    const turned = (((e.rotate % 180) + 180) % 180) === 90
    const [w, h] = turned ? [ih, iw] : [iw, ih]
    const k = coverScale(iw, ih, W, H, radians(e)) * e.zoom
    mx = (w * k - W) / 2 / W
    my = (h * k - H) / 2 / H
  }
  const lim = (v: number, m: number) => Math.min(Math.max(v, -Math.max(m, 0)), Math.max(m, 0))
  return { ...e, panX: lim(e.panX, mx), panY: lim(e.panY, my) }
}
