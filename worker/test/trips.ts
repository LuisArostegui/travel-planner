import { createTrip, type Trip } from '../../src/domain/index.ts'

export const lisbon: Trip = createTrip(
  { destination: 'Lisboa' },
  {
    createId: () => '11111111-1111-4111-8111-111111111111',
    now: () => new Date('2026-05-01T10:00:00.000Z'),
  },
)

export const porto: Trip = createTrip(
  { destination: 'Oporto' },
  {
    createId: () => '22222222-2222-4222-8222-222222222222',
    now: () => new Date('2026-05-02T10:00:00.000Z'),
  },
)
