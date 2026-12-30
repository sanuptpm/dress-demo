// QR codes, drawn by the site itself (no library), as for the Code 128 barcodes in barcode.js.
// Byte mode, error correction level M (15% damage), versions 1–10 (up to 213 bytes): plenty for a UPI payment link.
// The layout follows ISO/IEC 18004; the steps mirror Project Nayuki's reference encoder.

// Per version (1–10), level M: [EC codewords per block, [blocks, data codewords each], ...]
type VersionBlocks = [number, ...[number, number][]]
const BLOCKS: (VersionBlocks | null)[] = [null,
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]]
const ALIGN: (number[] | null)[] = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
const EC_LEVEL_M = 0   // the two format bits for level M

const groupsOf = (version: number) => { const [, ...groups] = BLOCKS[version]!; return groups }
export const dataCapacity = (version: number): number => groupsOf(version).reduce((n, [count, len]) => n + count * len, 0)

// ---- Reed–Solomon over GF(256), polynomial 0x11D
const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 0x80 ? 0x11d : 0) }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
const mul = (a: number, b: number): number => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

function generator(degree: number): number[] {
  let g = [1]
  for (let i = 0; i < degree; i++) {
    const next: number[] = new Array(g.length + 1).fill(0)
    g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, EXP[i]) })
    g = next
  }
  return g.slice(1)
}

export function reedSolomon(data: number[], degree: number): number[] {
  const g = generator(degree)
  const rem: number[] = new Array(degree).fill(0)
  for (const b of data) {
    const factor = b ^ rem.shift()!
    rem.push(0)
    g.forEach((c, i) => { rem[i] ^= mul(c, factor) })
  }
  return rem
}

// ---- format and version information (BCH codes)
export function formatBits(mask: number): number {
  const data = (EC_LEVEL_M << 3) | mask
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}

export function versionBits(version: number): number {
  let rem = version
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  return (version << 12) | rem
}

// ---- the codewords: mode, length, bytes, padding, then error correction, interleaved
function codewords(bytes: number[], version: number): number[] {
  const bits: number[] = []
  const put = (value: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  const capacity = dataCapacity(version) * 8
  put(0b0100, 4)
  put(bytes.length, version < 10 ? 8 : 16)
  bytes.forEach((b) => put(b, 8))
  put(0, Math.min(4, capacity - bits.length))
  put(0, (8 - (bits.length % 8)) % 8)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0))

  const [ecLen, ...groups] = BLOCKS[version]!
  const blocks: number[][] = []
  let at = 0
  for (const [count, len] of groups) for (let i = 0; i < count; i++) { blocks.push(data.slice(at, at + len)); at += len }
  const ecs = blocks.map((b) => reedSolomon(b, ecLen))
  const out: number[] = []
  const longest = Math.max(...blocks.map((b) => b.length))
  for (let i = 0; i < longest; i++) blocks.forEach((b) => { if (i < b.length) out.push(b[i]) })
  for (let i = 0; i < ecLen; i++) ecs.forEach((e) => out.push(e[i]))
  return out
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** How hard a symbol is to read (lower is better): long runs, 2×2 blocks, finder look-alikes, unbalanced dark/light */
export function penalty(m: boolean[][]): number {
  const n = m.length
  let score = 0
  const lines: boolean[][] = []
  for (let i = 0; i < n; i++) { lines.push(m[i]); lines.push(m.map((row) => row[i])) }
  for (const line of lines) {
    let run = 1
    for (let i = 1; i <= n; i++) {
      if (i < n && line[i] === line[i - 1]) run++
      else { if (run >= 5) score += run - 2; run = 1 }
    }
    const s = line.map((v) => (v ? 1 : 0)).join('')
    for (const pat of ['10111010000', '00001011101']) for (let i = s.indexOf(pat); i !== -1; i = s.indexOf(pat, i + 1)) score += 40
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
    const v = m[y][x]
    if (m[y][x + 1] === v && m[y + 1][x] === v && m[y + 1][x + 1] === v) score += 3
  }
  const dark = m.reduce((a, row) => a + row.filter(Boolean).length, 0)
  score += (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1) * 10
  return score
}

/**
 * The QR code for a text, as rows of booleans (true = dark), without the quiet zone.
 * Throws if the text is too long (over 213 bytes once UTF-8 encoded).
 */
export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)]
  let version = 1
  while (version <= 10 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > dataCapacity(version) * 8) version++
  if (version > 10) throw new Error('Too long for a QR code here')
  const size = version * 4 + 17
  const grid: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false))
  const set = (x: number, y: number, dark: boolean) => { grid[y][x] = dark; fixed[y][x] = true }

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }   // timing
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {                     // finders + separators
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy
      const d = Math.max(Math.abs(dx), Math.abs(dy))
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4)
    }
  }
  const al = ALIGN[version]!
  al.forEach((ay, i) => al.forEach((ax, j) => {                                         // alignment
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }))
  const drawFormat = (mask: number) => {
    const bits = formatBits(mask)
    const bit = (i: number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  drawFormat(0)   // reserves the format areas; redrawn with the chosen mask
  if (version >= 7) {
    const bits = versionBits(version)
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1
      const a = size - 11 + (i % 3), b = Math.floor(i / 3)
      set(a, b, dark); set(b, a, dark)
    }
  }

  const data = codewords(bytes, version)
  let i = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    const upward = ((right + 1) & 2) === 0
    for (let v = 0; v < size; v++) {
      const y = upward ? size - 1 - v : v
      for (let j = 0; j < 2; j++) {
        const x = right - j
        if (!fixed[y][x] && i < data.length * 8) { grid[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++ }
      }
    }
  }

  let best: { score: number; matrix: boolean[][] } | null = null
  for (let mask = 0; mask < 8; mask++) {
    const m = grid.map((row, y) => row.map((v, x) => (fixed[y][x] ? v : v !== MASKS[mask](x, y))))
    const saved = grid.map((r) => r.slice())
    for (let y = 0; y < size; y++) grid[y] = m[y]
    drawFormat(mask)
    const candidate = grid.map((r) => r.slice())
    for (let y = 0; y < size; y++) grid[y] = saved[y]
    const score = penalty(candidate)
    if (!best || score < best.score) best = { score, matrix: candidate }
  }
  return best!.matrix
}

/** An SVG path (one unit per module, `quiet` modules of margin) and the viewBox size */
export function qrPath(text: string, quiet = 4): { d: string; size: number } {
  const m = qrMatrix(text)
  let d = ''
  m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z` }))
  return { d, size: m.length + quiet * 2 }
}
