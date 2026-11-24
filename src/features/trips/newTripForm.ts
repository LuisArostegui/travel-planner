import { z } from 'zod'
import { isIsoDate, type NewTripInput } from '../../domain'

export const TRIP_CURRENCIES = ['EUR', 'USD', 'JPY', 'GBP'] as const // canvas order
export type TripCurrency = (typeof TRIP_CURRENCIES)[number]

export interface NewTripFormValues {
  destination: string
  name: string
  start: string // '' or YYYY-MM-DD, as <input type="date"> gives it
  end: string
  currency: TripCurrency
}

export type NewTripField = 'destination' | 'start' | 'end'
export type NewTripErrorCode =
  'destinationRequired' | 'startMissing' | 'endMissing' | 'endBeforeStart' | 'dateInvalid'
export type NewTripErrors = Partial<Record<NewTripField, NewTripErrorCode>>

const ERROR_CODES: readonly NewTripErrorCode[] = [
  'destinationRequired',
  'startMissing',
  'endMissing',
  'endBeforeStart',
  'dateInvalid',
]

function isErrorCode(message: string): message is NewTripErrorCode {
  return (ERROR_CODES as readonly string[]).includes(message)
}

const newTripFormSchema = z
  .object({
    destination: z.string().trim().min(1, { error: 'destinationRequired' }),
    name: z.string().trim(),
    start: z.string(),
    end: z.string(),
    currency: z.enum(TRIP_CURRENCIES),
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
export function validateNewTrip(
  values: NewTripFormValues,
  incomplete: Partial<Record<'start' | 'end', boolean>> = {},
): { ok: true; input: NewTripInput } | { ok: false; errors: NewTripErrors } {
  const parsed = newTripFormSchema.safeParse(values)
  const invalidDates = (['start', 'end'] as const).filter(
    (field) => incomplete[field] === true || (values[field] !== '' && !isIsoDate(values[field])),
  )
  if (!parsed.success || invalidDates.length > 0) {
    const errors: NewTripErrors = {}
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
