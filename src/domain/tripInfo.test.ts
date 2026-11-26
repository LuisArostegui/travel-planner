import { describe, expect, it } from 'vitest'
import { lisbonTrip, testDeps } from '../test/fixtures'
import { planTripEdit } from './tripEdit'
import {
  addContact,
  addNote,
  removeContact,
  removeNote,
  restoreContact,
  restoreNote,
  updateContact,
  updateNote,
} from './tripInfo'

const STAMP = '2026-04-01T08:00:00.000Z'

describe('trip info (TP-24)', () => {
  it('adds, updates, removes and restores pinned notes', () => {
    const trip = lisbonTrip() // one note: "Llevar adaptador"
    const added = addNote(trip, ' Seguro: póliza 123 ', testDeps(STAMP))
    expect(added.notes.map((n) => n.text)).toEqual(['Llevar adaptador', 'Seguro: póliza 123'])
    expect(added.updatedAt > trip.updatedAt).toBe(true)
    const note = added.notes[1]
    if (!note) throw new Error('note')
    const updated = updateNote(added, note.id, 'Seguro: póliza 456')
    expect(updated.notes[1]).toEqual({ ...note, text: 'Seguro: póliza 456' })
    const removed = removeNote(updated, note.id)
    expect(removed.notes).toHaveLength(1)
    expect(restoreNote(removed, note, 1).notes[1]).toEqual(note)
    expect(() => addNote(trip, '   ')).toThrow()
  })

  it('adds, updates, removes and restores contacts, dropping empty fields', () => {
    const trip = lisbonTrip() // one contact: Ana
    const added = addContact(
      trip,
      {
        name: 'Seguro de viaje',
        phone: '+34 900 000 000',
        email: 'ayuda@seguro.example',
        note: 'Póliza 123',
      },
      testDeps(STAMP),
    )
    const contact = added.contacts[1]
    if (!contact) throw new Error('contact')
    expect(contact).toMatchObject({ name: 'Seguro de viaje', email: 'ayuda@seguro.example' })
    const updated = updateContact(added, contact.id, { name: 'Seguro' })
    expect(updated.contacts[1]).toEqual({
      id: contact.id,
      name: 'Seguro',
      createdAt: contact.createdAt,
    })
    const removed = removeContact(updated, contact.id)
    expect(removed.contacts.map((c) => c.name)).toEqual(['Ana'])
    expect(restoreContact(removed, contact, 0).contacts.map((c) => c.name)).toEqual([
      'Seguro de viaje',
      'Ana',
    ])
    expect(() => addContact(trip, { name: 'X', email: 'no-email' })).toThrow()
  })

  it('keeps notes and contacts when the dates change or are removed (D-40)', () => {
    const trip = lisbonTrip()
    const plan = planTripEdit(trip, {
      destination: trip.destination,
      dates: null,
      currency: trip.currency,
    })
    expect(plan.trip?.notes).toEqual(trip.notes)
    expect(plan.trip?.contacts).toEqual(trip.contacts)
  })
})
