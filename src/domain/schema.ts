import { z } from 'zod'
import { isIsoDate, isLocalTime } from './dates'

/**
 * Domain schemas. Types are inferred from them, so the shape that is validated when data
 * is read back is exactly the shape the app works with. Optional fields are absent, never
 * `undefined` (`exactOptional`), matching `exactOptionalPropertyTypes`.
 */

const text = z.string().trim().min(1)
const id = z.uuid()

/** True when `value` is a UUID, the same rule every entity id follows. */
export function isTripId(value: string): boolean {
  return id.safeParse(value).success
}
const isoDate = z.string().refine(isIsoDate, { error: 'Expected a calendar date YYYY-MM-DD' })
const localTime = z.string().refine(isLocalTime, { error: 'Expected a time HH:mm' })
const timestamp = z.iso.datetime({ offset: true })

/** Amount in minor units (cents for EUR) of the trip currency. */
const cost = z.int().nonnegative()

export const ACTIVITY_CATEGORIES = ['transport', 'food', 'visit'] as const
export const DEFAULT_CURRENCY = 'EUR'

export const linkSchema = z.object({
  id,
  url: z.httpUrl(),
  label: text.exactOptional(),
})

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

/** Free address, coordinates or a pasted maps link; at least one of them. */
export const locationSchema = z
  .object({
    address: text.exactOptional(),
    coordinates: coordinatesSchema.exactOptional(),
    mapsUrl: z.httpUrl().exactOptional(),
  })
  .refine(
    (l) => l.address !== undefined || l.coordinates !== undefined || l.mapsUrl !== undefined,
    {
      error: 'A location needs an address, coordinates or a maps link',
    },
  )

/**
 * An activity placed on a trip day, or an idea when `date` is `null`. Moving an activity back
 * to ideas only clears `date`; every other field, including `time` and `approxTime`, is kept.
 * `approxTime` ("Hacia las") only places an untimed activity in the day's order; it is never
 * set together with `time`.
 */
export const activitySchema = z
  .object({
    id,
    date: isoDate.nullable(),
    title: text,
    time: localTime.exactOptional(),
    approxTime: localTime.exactOptional(),
    category: z.enum(ACTIVITY_CATEGORIES).exactOptional(),
    cost: cost.exactOptional(),
    location: locationSchema.exactOptional(),
    links: z.array(linkSchema),
    bookingCode: text.exactOptional(),
    note: text.exactOptional(),
    createdAt: timestamp,
  })
  .refine((a) => a.time === undefined || a.approxTime === undefined, {
    error: 'An activity has a fixed or an approximate time, not both',
    path: ['approxTime'],
  })

/** Accommodation spanning the nights from `checkIn` to the night before `checkOut`. */
export const staySchema = z
  .object({
    id,
    name: text,
    checkIn: isoDate,
    checkOut: isoDate,
    checkInTime: localTime.exactOptional(),
    checkOutTime: localTime.exactOptional(),
    location: locationSchema.exactOptional(),
    phone: text.exactOptional(),
    bookingCode: text.exactOptional(),
    links: z.array(linkSchema),
    cost: cost.exactOptional(),
    note: text.exactOptional(),
    createdAt: timestamp,
  })
  .refine((s) => s.checkOut > s.checkIn, {
    error: 'Check-out must be after check-in',
    path: ['checkOut'],
  })

/** Trip info: pinned notes and contacts. They belong to the trip, not to its dates. */
export const pinnedNoteSchema = z.object({ id, text, createdAt: timestamp })

export const contactSchema = z.object({
  id,
  name: text,
  phone: text.exactOptional(),
  email: z.email().exactOptional(),
  note: text.exactOptional(),
  createdAt: timestamp,
})

/** A task on the trip checklist. Tasks keep their order; `completed` is the saved state. */
export const checklistItemSchema = z.object({
  id,
  text,
  completed: z.boolean(),
})

export const tripDatesSchema = z
  .object({ start: isoDate, end: isoDate })
  .refine((d) => d.end >= d.start, { error: 'End date cannot be before start date', path: ['end'] })

function hasUniqueIds(items: readonly { id: string }[]): boolean {
  return new Set(items.map((item) => item.id)).size === items.length
}

export const tripSchema = z
  .object({
    id,
    destination: text,
    /** Display name; the destination is used when absent. */
    name: text.exactOptional(),
    /** `null` for an undated trip, which holds only ideas and trip info. */
    dates: tripDatesSchema.nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Expected an ISO 4217 currency code'),
    activities: z.array(activitySchema),
    stays: z.array(staySchema),
    notes: z.array(pinnedNoteSchema),
    contacts: z.array(contactSchema),
    /** Nights whose "Where are you sleeping tonight?" hint was dismissed (D-33). */
    dismissedNights: z.array(isoDate),
    /** Trip tasks in the order they were added (TP-26). */
    checklist: z.array(checklistItemSchema),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .superRefine((trip, ctx) => {
    const { dates } = trip
    const inRange = (date: string) => dates !== null && date >= dates.start && date <= dates.end

    trip.activities.forEach((activity, index) => {
      if (activity.date !== null && !inRange(activity.date)) {
        ctx.addIssue({
          code: 'custom',
          message: 'An activity date must fall within the trip dates',
          path: ['activities', index, 'date'],
        })
      }
    })
    trip.stays.forEach((stay, index) => {
      if (!inRange(stay.checkIn) || !inRange(stay.checkOut)) {
        ctx.addIssue({
          code: 'custom',
          message: 'A stay must fall within the trip dates',
          path: ['stays', index],
        })
      }
    })
    trip.dismissedNights.forEach((night, index) => {
      if (!inRange(night) || night === dates?.end) {
        ctx.addIssue({
          code: 'custom',
          message: 'A dismissed night must be a night of the trip',
          path: ['dismissedNights', index],
        })
      }
    })
    const collections = ['activities', 'stays', 'notes', 'contacts', 'checklist'] as const
    for (const key of collections) {
      if (!hasUniqueIds(trip[key])) {
        ctx.addIssue({ code: 'custom', message: `Duplicate ids in ${key}`, path: [key] })
      }
    }
  })

export type Link = z.infer<typeof linkSchema>
export type Coordinates = z.infer<typeof coordinatesSchema>
export type Location = z.infer<typeof locationSchema>
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number]
export type Activity = z.infer<typeof activitySchema>
export type Stay = z.infer<typeof staySchema>
export type PinnedNote = z.infer<typeof pinnedNoteSchema>
export type Contact = z.infer<typeof contactSchema>
export type ChecklistItem = z.infer<typeof checklistItemSchema>
export type TripDates = z.infer<typeof tripDatesSchema>
export type Trip = z.infer<typeof tripSchema>
