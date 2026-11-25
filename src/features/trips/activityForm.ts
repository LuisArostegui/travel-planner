import { z } from 'zod'
import {
  ACTIVITY_CATEGORIES,
  isLocalTime,
  type Activity,
  type ActivityCategory,
  type ActivityDetails,
} from '../../domain'

export interface ActivityFormValues {
  title: string
  time: string // '' or HH:mm, as <input type="time"> gives it
  category: '' | ActivityCategory
  bookingCode: string
}

export type ActivityField = 'title' | 'time'
export type ActivityFormErrorCode = 'titleRequired' | 'timeInvalid'
export type ActivityFormErrors = Partial<Record<ActivityField, ActivityFormErrorCode>>

export const emptyActivityValues: ActivityFormValues = {
  title: '',
  time: '',
  category: '',
  bookingCode: '',
}

export function activityValues(activity: Activity): ActivityFormValues {
  return {
    title: activity.title,
    time: activity.time ?? '',
    category: activity.category ?? '',
    bookingCode: activity.bookingCode ?? '',
  }
}

/** "9:30" becomes "09:30" (a single-digit hour only); anything else is left for the check. */
function normalizeTime(value: string): string {
  const trimmed = value.trim()
  return /^\d:\d\d$/.test(trimmed) ? `0${trimmed}` : trimmed
}

const activityFormSchema = z.object({
  title: z.string().trim().min(1, { error: 'titleRequired' }),
  time: z
    .string()
    .transform(normalizeTime)
    .refine((value) => value === '' || (/^\d\d:\d\d$/.test(value) && isLocalTime(value)), {
      error: 'timeInvalid',
    }),
  category: z.union([z.literal(''), z.enum(ACTIVITY_CATEGORIES)]),
  bookingCode: z.string().trim(),
})

export function validateActivityForm(
  values: ActivityFormValues,
): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors } {
  const parsed = activityFormSchema.safeParse(values)
  if (!parsed.success) {
    const errors: ActivityFormErrors = {}
    for (const issue of parsed.error.issues) {
      const field = issue.path[0]
      if (field === 'title' && issue.message === 'titleRequired') errors.title ??= 'titleRequired'
      if (field === 'time' && issue.message === 'timeInvalid') errors.time ??= 'timeInvalid'
    }
    return { ok: false, errors }
  }

  const { title, time, category, bookingCode } = parsed.data
  return {
    ok: true,
    details: {
      title,
      ...(time ? { time } : {}),
      ...(category ? { category } : {}),
      ...(bookingCode ? { bookingCode } : {}),
    },
  }
}
