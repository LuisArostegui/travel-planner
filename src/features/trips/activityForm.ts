import { z } from 'zod'
import {
  ACTIVITY_CATEGORIES,
  isLocalTime,
  type Activity,
  type ActivityCategory,
  type ActivityDetails,
  currencyFractionDigits,
  locationInputValue,
  parseLocationInput,
  type LocationInputError,
} from '../../domain'
import { costInputValue, parseCostInput, type CostInputError } from './costInput'

export interface ActivityFormValues {
  title: string
  time: string // '' or HH:mm, as <input type="time"> gives it
  /** As typed; read with `parseCostInput` in the trip currency. Empty means no cost. */
  cost: string
  category: '' | ActivityCategory
  /** Address, coordinates or a Google Maps link, read with `parseLocationInput`. */
  location: string
  bookingCode: string
}

export type ActivityField = 'title' | 'time' | 'cost' | 'location'
export interface ActivityFormErrors {
  title?: 'titleRequired'
  time?: 'timeInvalid'
  cost?: CostInputError
  location?: LocationInputError
}
export type ActivityFormErrorCode = NonNullable<ActivityFormErrors[ActivityField]>

export const emptyActivityValues: ActivityFormValues = {
  title: '',
  time: '',
  cost: '',
  category: '',
  location: '',
  bookingCode: '',
}

export function activityValues(activity: Activity, currency: string): ActivityFormValues {
  return {
    title: activity.title,
    time: activity.time ?? '',
    cost: costInputValue(activity.cost, currencyFractionDigits(currency)),
    category: activity.category ?? '',
    location: locationInputValue(activity.location),
    bookingCode: activity.bookingCode ?? '',
  }
}

/**
 * "9:30" becomes "09:30"; 3 or 4 digits ("930", "1430") become hh:mm, because the phone number
 * keypad has no colon. Anything else is left as typed for the check.
 */
function normalizeTime(value: string): string {
  const trimmed = value.trim()
  if (/^\d:\d\d$/.test(trimmed)) return `0${trimmed}`
  const digits = /^(\d{1,2})(\d\d)$/.exec(trimmed)
  if (digits?.[1] && digits[2]) return `${digits[1].padStart(2, '0')}:${digits[2]}`
  return trimmed
}

const activityFormSchema = z.object({
  title: z.string().trim().min(1, { error: 'titleRequired' }),
  time: z
    .string()
    .transform(normalizeTime)
    .refine((value) => value === '' || (/^\d\d:\d\d$/.test(value) && isLocalTime(value)), {
      error: 'timeInvalid',
    }),
  cost: z.string(),
  location: z.string(),
  category: z.union([z.literal(''), z.enum(ACTIVITY_CATEGORIES)]),
  bookingCode: z.string().trim(),
})

/** Validates the form; `currency` (the trip's) sets how many decimals a cost may have. */
export function validateActivityForm(
  values: ActivityFormValues,
  currency = 'EUR',
): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors } {
  const parsed = activityFormSchema.safeParse(values)
  const cost = parseCostInput(values.cost, currencyFractionDigits(currency))
  const location = parseLocationInput(values.location)
  if (!parsed.success || !cost.ok || !location.ok) {
    const errors: ActivityFormErrors = {}
    for (const issue of parsed.success ? [] : parsed.error.issues) {
      const field = issue.path[0]
      if (field === 'title' && issue.message === 'titleRequired') errors.title ??= 'titleRequired'
      if (field === 'time' && issue.message === 'timeInvalid') errors.time ??= 'timeInvalid'
    }
    if (!cost.ok) errors.cost = cost.error
    if (!location.ok) errors.location = location.error
    return { ok: false, errors }
  }

  const { title, time, category, bookingCode } = parsed.data
  return {
    ok: true,
    details: {
      title,
      ...(time ? { time } : {}),
      ...(cost.cost !== undefined ? { cost: cost.cost } : {}),
      ...(category ? { category } : {}),
      ...(location.location ? { location: location.location } : {}),
      ...(bookingCode ? { bookingCode } : {}),
    },
  }
}
