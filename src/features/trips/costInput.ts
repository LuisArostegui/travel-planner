export type CostInputError = 'costInvalid' | 'costNegative' | 'costDecimals' | 'costTooHigh'

/** At most 10 whole digits, so every total stays far below Number.MAX_SAFE_INTEGER. */
const MAX_WHOLE_DIGITS = 10

/**
 * Reads a typed amount into minor units of a currency with `fractionDigits` decimals.
 * Empty means "no cost" (`undefined`), which is not 0. Accepts a decimal comma or point
 * ("12,50", "12.50"), dots or spaces between groups of three ("1.234,56", "12 345"), and a single
 * dot followed by exactly three digits as thousands ("1.234"), as written in Spain.
 */
export function parseCostInput(
  text: string,
  fractionDigits: number,
): { ok: true; cost: number | undefined } | { ok: false; error: CostInputError } {
  const trimmed = text.replace(/\s/g, ' ').trim()
  if (trimmed === '') return { ok: true, cost: undefined }
  if (/^[-−]/.test(trimmed)) return { ok: false, error: 'costNegative' }
  // Spaces only between groups of three ("12 345,50"), so "12 50" is not read as 1250.
  if (trimmed.includes(' ') && !/^\d{1,3}(?: \d{3})+(?:,\d+)?$/.test(trimmed)) {
    return { ok: false, error: 'costInvalid' }
  }
  const compact = trimmed.replaceAll(' ', '')

  let whole: string
  let fraction: string
  const grouped = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d+))?$/.exec(compact)
  const plain = /^(\d+)(?:[.,](\d+))?$/.exec(compact)
  if (grouped?.[1]) {
    whole = grouped[1].replaceAll('.', '')
    fraction = grouped[2] ?? ''
  } else if (plain?.[1]) {
    whole = plain[1]
    fraction = plain[2] ?? ''
  } else {
    return { ok: false, error: 'costInvalid' }
  }

  if (fraction.length > fractionDigits) return { ok: false, error: 'costDecimals' }
  const digits = whole.replace(/^0+(?=\d)/, '')
  if (digits.length > MAX_WHOLE_DIGITS) return { ok: false, error: 'costTooHigh' }
  return { ok: true, cost: Number(digits + fraction.padEnd(fractionDigits, '0')) }
}

/** Minor units back to the field: "12,50", "12" for a whole amount, "" for no cost. */
export function costInputValue(cost: number | undefined, fractionDigits: number): string {
  if (cost === undefined) return ''
  const factor = 10 ** fractionDigits
  const whole = Math.trunc(cost / factor)
  const rest = cost % factor
  return rest === 0
    ? String(whole)
    : `${String(whole)},${String(rest).padStart(fractionDigits, '0')}`
}
