import { describe, expect, it } from 'vitest'
import { emailHref, parseEmail, parsePhone, phoneLinks } from './contact'

describe('phones and emails (TP-23, TP-24)', () => {
  it('accepts phones with separators and a leading + or 00', () => {
    expect(parsePhone(' +351 210 000 000 ')).toEqual({ ok: true, phone: '+351 210 000 000' })
    expect(parsePhone('(91) 123-45-67')).toEqual({ ok: true, phone: '(91) 123-45-67' })
    expect(parsePhone('0034 600 11 22 33')).toEqual({ ok: true, phone: '0034 600 11 22 33' })
    expect(parsePhone('')).toEqual({ ok: true })
  })

  it('rejects letters, a + in the middle, and too few or too many digits', () => {
    for (const bad of ['600abc', '600+123', '12345', '+1234567890123456', '++34 600']) {
      expect(parsePhone(bad)).toEqual({ ok: false, error: 'phoneInvalid' })
    }
  })

  it('builds tel: and wa.me links; WhatsApp needs the international prefix', () => {
    expect(phoneLinks('+351 210 000 000')).toEqual({
      tel: 'tel:+351210000000',
      whatsApp: 'https://wa.me/351210000000',
    })
    expect(phoneLinks('0034 600 11 22 33')).toEqual({
      tel: 'tel:+34600112233',
      whatsApp: 'https://wa.me/34600112233',
    })
    expect(phoneLinks('(91) 123-45-67')).toEqual({ tel: 'tel:911234567', whatsApp: null })
  })

  it('validates emails and builds mailto: links', () => {
    expect(parseEmail(' ana@example.com ')).toEqual({ ok: true, email: 'ana@example.com' })
    expect(parseEmail('')).toEqual({ ok: true })
    expect(parseEmail('ana@')).toEqual({ ok: false, error: 'emailInvalid' })
    expect(parseEmail('ana example@x.com')).toEqual({ ok: false, error: 'emailInvalid' })
    expect(emailHref('ana+viajes@example.com')).toBe('mailto:ana%2Bviajes@example.com')
  })

  it('rejects a + followed by 00, so validation and links agree (PR review)', () => {
    expect(parsePhone('+0034 600 11 22 33')).toEqual({ ok: false, error: 'phoneInvalid' })
    expect(parsePhone('+034 600 11 22 33')).toEqual({ ok: false, error: 'phoneInvalid' })
  })
})
