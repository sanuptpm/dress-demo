import { describe, expect, it } from 'vitest'
import { returnLink, returnMessage, timeLeft } from './returns'

const order = { number: '1024', delivered_at: null }
const request = { reason: 'defect', description: 'Seam coming apart on the sleeve', items: [{ name: 'Linen Shirt', size: 'M', qty: 1 }] }

describe('returns', () => {
  it('writes the message with the order, reason and items', () => {
    const m = returnMessage(order, request)
    expect(m).toContain('order #1024')
    expect(m).toContain('Reason: Manufacturing defect')
    expect(m).toContain('- Linen Shirt (size M, qty 1)')
    expect(m).toContain('unboxing video')
  })
  it('opens WhatsApp with the message typed in, or falls back to email', () => {
    const wa = returnLink({ whatsapp: '919876543210', email: 'a@b.in' }, order, request)
    expect(wa?.kind).toBe('whatsapp')
    expect(wa?.href).toMatch(/^https:\/\/wa\.me\/919876543210\?text=Hello%2C/)
    expect(returnLink({ whatsapp: '', email: 'a@b.in' }, order, request)?.href).toMatch(/^mailto:a@b\.in\?subject=Problem%20with%20order%20%231024/)
    expect(returnLink({}, order, request)).toBe(null)
  })
  it('says how long is left', () => {
    const now = Date.parse('2026-12-01T10:00:00Z')
    expect(timeLeft('2026-12-01T15:20:00Z', now)).toBe('5 h 20 min')
    expect(timeLeft('2026-12-01T10:45:00Z', now)).toBe('45 min')
    expect(timeLeft('2026-12-01T09:00:00Z', now)).toBe('0 min')
  })
})
