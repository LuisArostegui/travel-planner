import { tripSchema, type CreateDeps, type Trip } from '../domain'

/** The shape a version 1 trip had: the same trip without the `checklist` field. */
export function withoutChecklist(trip: Trip): Omit<Trip, 'checklist'> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { checklist, ...rest } = trip
  return rest
}

/** Deterministic ids and clock for domain tests. */
export function testDeps(start = '2026-03-01T10:00:00.000Z'): Required<CreateDeps> {
  let counter = 0
  let ms = Date.parse(start)
  return {
    createId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`,
    now: () => new Date((ms += 1000)),
  }
}

/**
 * Lisbon, 12 to 16 March 2026, with four dated activities, one idea, a note and a contact.
 * `stays: true` adds two stays (12 to 15 and 15 to 16 March).
 */
export function lisbonTrip(options: { stays?: boolean } = {}): Trip {
  const { createId, now } = testDeps()
  const stamp = () => now().toISOString()
  const activity = (title: string, date: string | null, extra: Record<string, unknown> = {}) => ({
    id: createId(),
    title,
    date,
    links: [],
    createdAt: stamp(),
    ...extra,
  })
  const stay = (name: string, checkIn: string, checkOut: string) => ({
    id: createId(),
    name,
    checkIn,
    checkOut,
    links: [],
    createdAt: stamp(),
  })
  const createdAt = stamp()
  return tripSchema.parse({
    id: createId(),
    destination: 'Lisboa',
    dates: { start: '2026-03-12', end: '2026-03-16' },
    currency: 'EUR',
    activities: [
      activity('Castillo de San Jorge', '2026-03-12', { time: '09:00' }),
      activity('Tranvía 28', '2026-03-12'),
      activity('Oceanário', '2026-03-14'),
      activity('Cena de despedida', '2026-03-16', {
        time: '21:00',
        category: 'food',
        cost: 4500,
        bookingCode: 'AB12',
        note: 'Mesa junto a la ventana',
        location: { address: 'Rua da Rosa 1, Lisboa' },
        links: [{ id: createId(), url: 'https://example.com/reserva', label: 'Reserva' }],
      }),
      activity('Sintra', null),
    ],
    stays: options.stays
      ? [
          stay('Hotel Alfama', '2026-03-12', '2026-03-15'),
          stay('Apartamento Belém', '2026-03-15', '2026-03-16'),
        ]
      : [],
    notes: [{ id: createId(), text: 'Llevar adaptador', createdAt: stamp() }],
    contacts: [{ id: createId(), name: 'Ana', phone: '+351 600 000 000', createdAt: stamp() }],
    dismissedNights: ['2026-03-12', '2026-03-13', '2026-03-15'],
    checklist: [],
    createdAt,
    updatedAt: createdAt,
  })
}
