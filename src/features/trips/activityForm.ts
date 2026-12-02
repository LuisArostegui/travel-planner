import { z } from 'zod'
import {
  ACTIVITY_CATEGORIES,
  isLocalTime,
  type Activity,
  type ActivityCategory,
  type ActivityDetails,
  createId,
  currencyFractionDigits,
  locationInputValue,
  parseLinkUrl,
  parseLocationInput,
  type Link,
  type LinkUrlError,
  type Location,
  type LocationInputError,
  type LocationInputResult,
} from '../../domain'
import { costInputValue, parseCostInput, type CostInputError } from './costInput'

export interface ActivityFormValues {
  title: string
  time: string // '' or HH:mm, as <input type="time"> gives it
  /** "Hacia las": '' or HH:mm, read like `time`; never together with a fixed time. */
  approxTime: string
  /** As typed; read with `parseCostInput` in the trip currency. Empty means no cost. */
  cost: string
  category: '' | ActivityCategory
  /** Address, coordinates or a Google Maps link, read with `parseLocationInput`. */
  location: string
  bookingCode: string
  /** Rows of the link editor, in order; `id` is the stored link's, or a new one. */
  links: readonly LinkDraft[]
}

export interface LinkDraft {
  id: string
  url: string
  label: string
}

export type LinkFormError = LinkUrlError | 'linkRequired'

/** What is stored for the activity being edited, kept when its fields are untouched. */
export interface SavedDetails {
  cost?: number
  location?: Location
  links?: readonly Link[]
}

export type ActivityField = 'title' | 'time' | 'approxTime' | 'cost' | 'location'
export interface ActivityFormErrors {
  title?: 'titleRequired'
  time?: 'timeInvalid'
  approxTime?: 'timeInvalid' | 'timeAndApprox'
  cost?: CostInputError
  location?: LocationInputError
  /** By link id; only rows with a problem appear. */
  links?: Readonly<Record<string, LinkFormError>>
}
export type ActivityFormErrorCode = NonNullable<ActivityFormErrors[ActivityField]>

export const emptyActivityValues: ActivityFormValues = {
  title: '',
  time: '',
  approxTime: '',
  cost: '',
  category: '',
  location: '',
  bookingCode: '',
  links: [],
}

export function activityValues(activity: Activity, currency: string): ActivityFormValues {
  return {
    title: activity.title,
    time: activity.time ?? '',
    approxTime: activity.approxTime ?? '',
    cost: costInputValue(activity.cost, currencyFractionDigits(currency)),
    category: activity.category ?? '',
    location: locationInputValue(activity.location),
    bookingCode: activity.bookingCode ?? '',
    links: linkDraftRows(activity.links),
  }
}

/**
 * Editor rows for stored links. Schema v1 does not forbid two links with the same id, so a
 * repeated id gets a fresh one: every row must have its own identity, or moving, editing or
 * removing one row would touch its twin. The new id is stored on the next save.
 */
export function linkDraftRows(links: readonly Link[]): LinkDraft[] {
  const seen = new Set<string>()
  return links.map((link) => {
    const id = seen.has(link.id) ? createId() : link.id
    seen.add(id)
    return { id, url: link.url, label: link.label ?? '' }
  })
}

/**
 * Link rows: a row left completely empty is dropped; a label without an address is an error;
 * the address must be http(s) (TP-22). Labels are trimmed and an empty label is absent.
 */
export function validateLinks(
  drafts: readonly LinkDraft[],
  saved: readonly Link[] = [],
): { links: Link[]; errors: Record<string, LinkFormError> } {
  const links: Link[] = []
  const errors: Record<string, LinkFormError> = {}
  const savedUrls = new Set(saved.map((link) => link.url))
  for (const draft of drafts) {
    const label = draft.label.trim()
    // An untouched saved address is kept as stored, even if a newer rule would refuse it.
    if (draft.url !== '' && savedUrls.has(draft.url)) {
      links.push({ id: draft.id, url: draft.url, ...(label ? { label } : {}) })
      continue
    }
    if (draft.url.trim() === '') {
      if (label !== '') errors[draft.id] = 'linkRequired'
      continue
    }
    const parsed = parseLinkUrl(draft.url)
    if (!parsed.ok) {
      errors[draft.id] = parsed.error
      continue
    }
    links.push({ id: draft.id, url: parsed.url, ...(label ? { label } : {}) })
  }
  return { links, errors }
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

/** A typed time: `''` for none, `HH:mm` when valid (also from "930" or "9:30"), else `null`. */
export function readTimeInput(value: string): string | null {
  const time = normalizeTime(value)
  return time === '' || (/^\d\d:\d\d$/.test(time) && isLocalTime(time)) ? time : null
}

const timeField = z
  .string()
  .transform(normalizeTime)
  .refine((value) => value === '' || (/^\d\d:\d\d$/.test(value) && isLocalTime(value)), {
    error: 'timeInvalid',
  })

const activityFormSchema = z
  .object({
    title: z.string().trim().min(1, { error: 'titleRequired' }),
    time: timeField,
    approxTime: timeField,
    cost: z.string(),
    location: z.string(),
    category: z.union([z.literal(''), z.enum(ACTIVITY_CATEGORIES)]),
    bookingCode: z.string().trim(),
  })
  .check((ctx) => {
    // Only once both are valid, so an invalid fixed time is reported alone.
    const { time, approxTime } = ctx.value
    if (readTimeInput(time) && readTimeInput(approxTime)) {
      ctx.issues.push({
        code: 'custom',
        message: 'timeAndApprox',
        path: ['approxTime'],
        input: ctx.value,
      })
    }
  })

/**
 * Validates the form; `currency` (the trip's) sets how many decimals a cost may have. `saved`
 * is the activity as stored: while the location field still shows the saved location, it is
 * kept whole (the field shows one form of it, and reading that text back could drop an address
 * stored next to coordinates or refuse a link saved under older rules); an untouched saved cost
 * and untouched saved link addresses are kept the same way.
 */
export function validateActivityForm(
  values: ActivityFormValues,
  currency = 'EUR',
  saved: SavedDetails = {},
): { ok: true; details: ActivityDetails } | { ok: false; errors: ActivityFormErrors } {
  const savedLocation = saved.location
  const parsed = activityFormSchema.safeParse(values)
  const digits = currencyFractionDigits(currency)
  // An untouched saved cost is kept as stored, even above the input limit (schema v1 has none).
  const cost: ReturnType<typeof parseCostInput> =
    saved.cost !== undefined && values.cost === costInputValue(saved.cost, digits)
      ? { ok: true, cost: saved.cost }
      : parseCostInput(values.cost, digits)
  const location: LocationInputResult =
    savedLocation && values.location === locationInputValue(savedLocation)
      ? { ok: true, location: savedLocation }
      : parseLocationInput(values.location)
  const links = validateLinks(values.links, saved.links)
  const linksOk = Object.keys(links.errors).length === 0
  if (!parsed.success || !cost.ok || !location.ok || !linksOk) {
    const errors: ActivityFormErrors = {}
    for (const issue of parsed.success ? [] : parsed.error.issues) {
      const field = issue.path[0]
      if (field === 'title' && issue.message === 'titleRequired') errors.title ??= 'titleRequired'
      if (field === 'time' && issue.message === 'timeInvalid') errors.time ??= 'timeInvalid'
      if (field === 'approxTime' && issue.message === 'timeInvalid')
        errors.approxTime ??= 'timeInvalid'
      if (field === 'approxTime' && issue.message === 'timeAndApprox')
        errors.approxTime ??= 'timeAndApprox'
    }
    if (!cost.ok) errors.cost = cost.error
    if (!location.ok) errors.location = location.error
    if (!linksOk) errors.links = links.errors
    return { ok: false, errors }
  }

  const { title, time, approxTime, category, bookingCode } = parsed.data
  return {
    ok: true,
    details: {
      title,
      ...(time ? { time } : {}),
      ...(approxTime ? { approxTime } : {}),
      ...(cost.cost !== undefined ? { cost: cost.cost } : {}),
      ...(category ? { category } : {}),
      ...(location.location ? { location: location.location } : {}),
      ...(bookingCode ? { bookingCode } : {}),
      links: links.links,
    },
  }
}
