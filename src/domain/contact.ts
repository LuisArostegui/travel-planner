import { z } from 'zod'

/**
 * Phones and emails of stays (TP-23) and contacts (TP-24). A phone is stored as typed (trimmed),
 * so it reads as the person wrote it; links are built from its digits.
 */
export type PhoneInputResult = { ok: true; phone?: string } | { ok: false; error: 'phoneInvalid' }
export type EmailInputResult = { ok: true; email?: string } | { ok: false; error: 'emailInvalid' }

/**
 * How a phone reads for links, following E.164 (ITU-T): an international number starts with `+`
 * or the `00` exit code, then a country code that never starts with 0; a national trunk zero
 * written as `(0)` after it (`+44 (0)20 …`) is not dialled from abroad, so it is dropped.
 * Returns the digits to dial, international or not, or `null` when the number cannot be dialled.
 */
function dialDigits(phone: string): { digits: string; international: boolean } | null {
  const trimmed = phone.trim()
  const all = trimmed.replace(/\D/g, '')
  const exitCode = !trimmed.startsWith('+') && all.startsWith('00')
  if (!trimmed.startsWith('+') && !exitCode) return { digits: all, international: false }
  const digits = trimmed
    .replace(/\(0\)/g, '')
    .replace(/\D/g, '')
    .slice(exitCode ? 2 : 0)
  if (digits.startsWith('0')) return null
  return { digits, international: true }
}

/**
 * Digits, spaces, dots, dashes and parentheses, with an optional leading `+`; 6 to 15 digits to
 * dial (E.164 allows at most 15). Stored as typed; links come from `dialDigits`, so a number
 * that passes here always builds valid `tel:` and `wa.me` links.
 */
export function parsePhone(raw: string): PhoneInputResult {
  const phone = raw.trim().replace(/\s+/g, ' ')
  if (phone === '') return { ok: true }
  if (!/^\+?[\d\s().-]+$/.test(phone)) return { ok: false, error: 'phoneInvalid' }
  const dial = dialDigits(phone)
  if (!dial || dial.digits.length < 6 || dial.digits.length > 15) {
    return { ok: false, error: 'phoneInvalid' }
  }
  return { ok: true, phone }
}

export interface PhoneLinks {
  /** `tel:` with only digits and, for an international number, a leading +. */
  tel: string
  /** `https://wa.me/<digits>`; WhatsApp needs the country code, so null without + or 00. */
  whatsApp: string | null
}

/** Links for a phone accepted by `parsePhone`. */
export function phoneLinks(phone: string): PhoneLinks {
  const dial = dialDigits(phone) ?? { digits: phone.replace(/\D/g, ''), international: false }
  if (!dial.international) return { tel: `tel:${dial.digits}`, whatsApp: null }
  return { tel: `tel:+${dial.digits}`, whatsApp: `https://wa.me/${dial.digits}` }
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
