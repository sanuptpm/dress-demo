import { describe, expect, it } from 'vitest'
import { dataCapacity, formatBits, qrMatrix, reedSolomon, versionBits } from './qr'

describe('QR code', () => {
  it('uses the standard format and version words', () => {
    expect(formatBits(0).toString(2).padStart(15, '0')).toBe('101010000010010')   // level M, mask 0
    expect(formatBits(5).toString(2).padStart(15, '0')).toBe('100000011001110')   // level M, mask 5
    expect(versionBits(7).toString(2).padStart(18, '0')).toBe('000111110010010100')
  })

  it('computes Reed–Solomon error correction like the standard example', () => {
    // ISO/IEC 18004 annex: "01234567" in version 1-M
    const data = [16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17]
    expect(reedSolomon(data, 10)).toEqual([165, 36, 212, 193, 237, 54, 199, 135, 44, 85])
  })

  it('picks the smallest version that fits and draws the finder patterns', () => {
    expect(dataCapacity(1)).toBe(16)
    expect(dataCapacity(10)).toBe(216)
    expect(qrMatrix('hello')).toHaveLength(21)
    const m = qrMatrix('upi://pay?pa=loomshop@okaxis&pn=Loom%20Textiles%20LLP&am=2800.00&cu=INR&tn=Bill%20at%20Loom')
    expect(m.length).toBeGreaterThan(21)
    const n = m.length
    for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      expect(m[y][x] && m[y + 6][x + 6] && m[y + 3][x + 3]).toBe(true)   // dark ring and centre
      expect(m[y + 1][x + 1]).toBe(false)                                // light ring
    }
    expect(m[n - 8][8]).toBe(true)                                       // the dark module
  })

  it('refuses text that is too long', () => {
    expect(() => qrMatrix('x'.repeat(300))).toThrow()
  })
})
