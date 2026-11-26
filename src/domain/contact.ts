import { z } from 'zod'

/**
 * Phones and emails of stays (TP-23) and contacts (TP-24). A phone is stored as typed (trimmed),
 * so it reads as the person wrote it; links are built from its digits.
 */
export type PhoneInputResult = { ok: true; phone?: string } | { ok: false; error: 'phoneInvalid' }
export type EmailInputResult = { ok: true; email?: string } | { ok: false; error: 'emailInvalid' }

/** Digits, spaces, dots, dashes and parentheses, with an optional leading +; 6 to 15 digits. */
export function parsePhone(raw: string): PhoneInputResult {
  const phone = raw.trim().replace(/\s+/g, ' ')
  if (phone === '') return { ok: true }
  if (!/^\+?[\d\s().-]+$/.test(phone)) return { ok: false, error: 'phoneInvalid' }
  const digits = phone.replace(/\D/g, '')
  // Country codes never start with 0: "+0034" would build broken tel: and wa.me links.
  if (phone.startsWith('+') && digits.startsWith('0')) return { ok: false, error: 'phoneInvalid' }
  const significant = digits.startsWith('00') ? digits.slice(2) : digits
  if (significant.length < 6 || significant.length > 15) return { ok: false, error: 'phoneInvalid' }
  return { ok: true, phone }
}

export interface PhoneLinks {
  /** `tel:` with only digits and, for an international number, a leading +. */
  tel: string
  /** `https://wa.me/<digits>`; WhatsApp needs the country code, so null without + or 00. */
  whatsApp: string | null
}

export function phoneLinks(phone: string): PhoneLinks {
  const digits = phone.replace(/\D/g, '')
  const trimmed = phone.trim()
  const international = trimmed.startsWith('+')
    ? digits
    : digits.startsWith('00')
      ? digits.slice(2)
      : null
  if (international === null) return { tel: `tel:${digits}`, whatsApp: null }
  return { tel: `tel:+${international}`, whatsApp: `https://wa.me/${international}` }
}

const email = z.email()

export function parseEmail(raw: string): EmailInputResult {
  const value = raw.trim()
  if (value === '') return { ok: true }
  return email.safeParse(value).success
    ? { ok: true, email: value }
    : { ok: false, error: 'emailInvalid' }
}

/** `mailto:` with the local part encoded, so a `+` or `?` in it cannot change the link. */
export function emailHref(address: string): string {
  const at = address.lastIndexOf('@')
  return `mailto:${encodeURIComponent(address.slice(0, at))}${address.slice(at)}`
}
