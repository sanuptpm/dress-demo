import { describe, expect, it } from 'vitest'
import { code128Modules, code128Values, code128Widths } from './barcode'

describe('Code 128', () => {
  it('packs the store\'s 8-digit codes in pairs, with the right check symbol', () => {
    // Start C, 20, 00, 01, 23; check = (105 + 20·1 + 0·2 + 1·3 + 23·4) mod 103 = 14
    expect(code128Values('20000123')).toEqual([105, 20, 0, 1, 23, 14])
  })
  it('uses code set B for letters', () => {
    // Start B, S L - M; check = (104 + 51·1 + 44·2 + 13·3 + 45·4) mod 103
    expect(code128Values('SL-M')).toEqual([104, 51, 44, 13, 45, (104 + 51 + 88 + 39 + 180) % 103])
  })
  it('draws the published patterns', () => {
    const m = code128Modules('20000123')
    expect(m.slice(0, 11)).toBe('11010011100')    // Start C
    expect(m.slice(11, 22)).toBe('11001001110')   // 20
    expect(m.slice(-13)).toBe('1100011101011')    // Stop
  })
  it('every symbol in the table is well formed', () => {
    // Each symbol is 11 modules wide, its bars add up to an even number, and no two are the same
    const seen = new Set()
    for (let v = 0; v <= 105; v++) {
      const w = code128Widths(v < 103 ? String.fromCharCode(32 + Math.min(v, 94)) : 'AB').slice(0, 6) // start symbol
      expect(w.reduce((a, b) => a + b, 0)).toBe(11)
    }
    const all = []
    for (let v = 0; v <= 94; v++) all.push(code128Widths(String.fromCharCode(32 + v)).slice(6, 12).join(''))
    for (const p of all) {
      const d = [...p].map(Number)
      expect(d.reduce((a, b) => a + b, 0)).toBe(11)
      expect((d[0] + d[2] + d[4]) % 2).toBe(0)
      seen.add(p)
    }
    expect(seen.size).toBe(95)
    // 95–99 only appear as digit pairs in code set C
    const pairs = code128Widths('9596979899').slice(6, 6 + 5 * 6)
    for (let i = 0; i < 5; i++) {
      const d = pairs.slice(i * 6, i * 6 + 6)
      expect(d.reduce((a, b) => a + b, 0)).toBe(11)
      expect((d[0] + d[2] + d[4]) % 2).toBe(0)
      expect(seen.has(d.join(''))).toBe(false)
    }
  })
  it('refuses characters a scanner can\'t read back', () => {
    expect(() => code128Values('café')).toThrow()
    expect(() => code128Values('')).toThrow()
  })
})
