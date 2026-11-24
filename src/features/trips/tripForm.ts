import { z } from 'zod'
import { isIsoDate, type TripDates } from '../../domain'

export const TRIP_CURRENCIES = ['EUR', 'USD', 'JPY', 'GBP'] as const // canvas order
export type TripCurrency = (typeof TRIP_CURRENCIES)[number]

export function isTripCurrency(code: string): code is TripCurrency {
  return (TRIP_CURRENCIES as readonly string[]).includes(code)
}

/** The list, plus `stored` last when it is not in it. */
export function currencyOptions(stored?: string): readonly string[] {
  return stored && !isTripCurrency(stored) ? [...TRIP_CURRENCIES, stored] : TRIP_CURRENCIES
}

export interface TripFormValues {
  destination: string
  name: string
  start: string // '' or YYYY-MM-DD, as <input type="date"> gives it
  end: string
  currency: string
}

export type TripField = 'destination' | 'start' | 'end'
export type TripFormErrorCode =
  'destinationRequired' | 'startMissing' | 'endMissing' | 'endBeforeStart' | 'dateInvalid'
export type TripFormErrors = Partial<Record<TripField, TripFormErrorCode>>
export type BadInput = Partial<Record<'start' | 'end', boolean>>

export interface TripFormInput {
  destination: string
  name?: string
  dates: TripDates | null
  currency: string
}

const ERROR_CODES: readonly TripFormErrorCode[] = [
  'destinationRequired',
  'startMissing',
  'endMissing',
  'endBeforeStart',
  'dateInvalid',
]

function isErrorCode(message: string): message is TripFormErrorCode {
  return (ERROR_CODES as readonly string[]).includes(message)
}

const tripFormSchema = z
  .object({
    destination: z.string().trim().min(1, { error: 'destinationRequired' }),
    name: z.string().trim(),
    start: z.string(),
    end: z.string(),
    currency: z.string().regex(/^[A-Z]{3}$/),
  })
  .superRefine((values, ctx) => {
    const { start, end } = values
    if (start && !end) {
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'endMissing', input: values })
    } else if (end && !start) {
      ctx.addIssue({ code: 'custom', path: ['start'], message: 'startMissing', input: values })
    } else if (start && end && end < start) {
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'endBeforeStart', input: values })
    }
  })

/**
 * `incomplete` flags date controls the browser reports as half-typed (`validity.badInput`):
 * their value is '' but they are not empty, so they are invalid rather than "no date".
 */
export function validateTripForm(
  values: TripFormValues,
  incomplete: BadInput = {},
): { ok: true; input: TripFormInput } | { ok: false; errors: TripFormErrors } {
  const parsed = tripFormSchema.safeParse(values)
  const invalidDates = (['start', 'end'] as const).filter(
    (field) => incomplete[field] === true || (values[field] !== '' && !isIsoDate(values[field])),
  )
  if (!parsed.success || invalidDates.length > 0) {
    const errors: TripFormErrors = {}
    const issues = parsed.success ? [] : parsed.error.issues
    for (const issue of issues) {
      const field = issue.path[0]
      if (
        (field === 'destination' || field === 'start' || field === 'end') &&
        isErrorCode(issue.message)
      ) {
        errors[field] ??= issue.message
      }
    }
    if (invalidDates.length > 0) {
      // A date that is not a real calendar date makes the pair rules meaningless.
      delete errors.start
      delete errors.end
      for (const field of invalidDates) errors[field] = 'dateInvalid'
    }
    return { ok: false, errors }
  }

  const { destination, name, start, end, currency } = parsed.data
  return {
    ok: true,
    input: {
      destination,
      ...(name ? { name } : {}),
      dates: start && end ? { start, end } : null,
      currency,
    },
  }
}
