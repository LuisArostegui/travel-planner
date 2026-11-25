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

const activityFormSchema = z.object({
  title: z.string().trim().min(1, { error: 'titleRequired' }),
  time: z.string().refine((value) => value === '' || isLocalTime(value), { error: 'timeInvalid' }),
  category: z.union([z.literal(''), z.enum(ACTIVITY_CATEGORIES)]),
  bookingCode: z.string().trim(),
})

/**
 * `incomplete.time` flags a time control the browser reports as half-typed
 * (`validity.badInput`): its value is '' but it is not empty, so it is invalid.
 */
export function validateActivityForm(
  values: ActivityFormValues,
  incomplete: { time?: boolean } = {},
): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors } {
  const parsed = activityFormSchema.safeParse(values)
  if (!parsed.success || incomplete.time === true) {
    const errors: ActivityFormErrors = {}
    const issues = parsed.success ? [] : parsed.error.issues
    for (const issue of issues) {
      const field = issue.path[0]
      if (field === 'title' && issue.message === 'titleRequired') errors.title ??= 'titleRequired'
      if (field === 'time' && issue.message === 'timeInvalid') errors.time ??= 'timeInvalid'
    }
    if (incomplete.time === true) errors.time = 'timeInvalid'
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
