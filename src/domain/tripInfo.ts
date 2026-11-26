import { createId as defaultCreateId, type Id } from './ids'
import { tripSchema, type Contact, type PinnedNote, type Trip } from './schema'
import type { CreateDeps } from './trip'

/**
 * Trip info (TP-24): pinned notes and contacts. They belong to the trip, not to its dates, so
 * no date change touches them (D-40). Every use case parses the result with `tripSchema`.
 */
export interface ContactDetails {
  name: string
  phone?: string
  email?: string
  note?: string
}

/** Now, but always strictly later than `previous`, so the trip's version moves on every write. */
function stampNow(deps: CreateDeps, previous: string): string {
  const now = (deps.now ?? (() => new Date()))().getTime()
  return new Date(Math.max(now, Date.parse(previous) + 1)).toISOString()
}

function save(trip: Trip, change: Partial<Pick<Trip, 'notes' | 'contacts'>>, stamp: string): Trip {
  return tripSchema.parse({ ...trip, ...change, updatedAt: stamp })
}

function insertAt<T>(items: readonly T[], item: T, index: number): T[] {
  const next = [...items]
  next.splice(Math.min(Math.max(index, 0), next.length), 0, item)
  return next
}

export function addNote(trip: Trip, text: string, deps: CreateDeps = {}): Trip {
  const stamp = stampNow(deps, trip.updatedAt)
  const note = { id: (deps.createId ?? defaultCreateId)(), text, createdAt: stamp }
  return save(trip, { notes: [...trip.notes, note] }, stamp)
}

export function updateNote(trip: Trip, id: Id, text: string, deps: CreateDeps = {}): Trip {
  if (!trip.notes.some((n) => n.id === id)) throw new Error(`Note not found: ${id}`)
  return save(
    trip,
    { notes: trip.notes.map((n) => (n.id === id ? { ...n, text } : n)) },
    stampNow(deps, trip.updatedAt),
  )
}

export function removeNote(trip: Trip, id: Id, deps: CreateDeps = {}): Trip {
  return save(
    trip,
    { notes: trip.notes.filter((n) => n.id !== id) },
    stampNow(deps, trip.updatedAt),
  )
}

/** Undo: puts a deleted note back at its old position. */
export function restoreNote(
  trip: Trip,
  note: PinnedNote,
  index: number,
  deps: CreateDeps = {},
): Trip {
  const notes = insertAt(
    trip.notes.filter((n) => n.id !== note.id),
    note,
    index,
  )
  return save(trip, { notes }, stampNow(deps, trip.updatedAt))
}

export function addContact(trip: Trip, details: ContactDetails, deps: CreateDeps = {}): Trip {
  const stamp = stampNow(deps, trip.updatedAt)
  const contact = { id: (deps.createId ?? defaultCreateId)(), ...details, createdAt: stamp }
  return save(trip, { contacts: [...trip.contacts, contact] }, stamp)
}

/** Replaces the contact's fields; absent optional fields are removed. */
export function updateContact(
  trip: Trip,
  id: Id,
  details: ContactDetails,
  deps: CreateDeps = {},
): Trip {
  const current = trip.contacts.find((c) => c.id === id)
  if (!current) throw new Error(`Contact not found: ${id}`)
  const updated = { id, ...details, createdAt: current.createdAt }
  return save(
    trip,
    { contacts: trip.contacts.map((c) => (c.id === id ? updated : c)) },
    stampNow(deps, trip.updatedAt),
  )
}

export function removeContact(trip: Trip, id: Id, deps: CreateDeps = {}): Trip {
  return save(
    trip,
    { contacts: trip.contacts.filter((c) => c.id !== id) },
    stampNow(deps, trip.updatedAt),
  )
}

/** Undo: puts a deleted contact back at its old position. */
export function restoreContact(
  trip: Trip,
  contact: Contact,
  index: number,
  deps: CreateDeps = {},
): Trip {
  const contacts = insertAt(
    trip.contacts.filter((c) => c.id !== contact.id),
    contact,
    index,
  )
  return save(trip, { contacts }, stampNow(deps, trip.updatedAt))
}
