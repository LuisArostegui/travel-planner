import { describe, expect, it } from 'vitest'
import { testDeps } from '../test/fixtures'
import { createTrip } from './trip'
import {
  acceptsClientVersion,
  alreadyApplied,
  guardFailure,
  localFingerprint,
  pendingLocalTrips,
} from './sync'

const deps = testDeps()
const lisbon = createTrip({ destination: 'Lisboa' }, deps)
const porto = createTrip({ destination: 'Oporto' }, deps)
const faro = createTrip({ destination: 'Faro' }, deps)

describe('trip sync rules', () => {
  it('guardFailure follows the WriteOptions rules', () => {
    expect(guardFailure(undefined, undefined)).toBeNull()
    expect(guardFailure({ updatedAt: 'a' }, null)).toBe('exists')
    expect(guardFailure(undefined, 'a')).toBe('gone')
    expect(guardFailure({ updatedAt: 'b' }, 'a')).toBe('stale')
    expect(guardFailure({ updatedAt: 'a' }, 'a')).toBeNull()
  })

  it('an import write is already applied only when the stored trip has its exact content', () => {
    expect(alreadyApplied(lisbon, { trip: lisbon, expectedUpdatedAt: null })).toBe(true)
    // A structural copy with another key order is the same stored trip.
    const { destination, ...rest } = lisbon
    expect(
      alreadyApplied({ ...rest, destination }, { trip: lisbon, expectedUpdatedAt: null }),
    ).toBe(true)
    expect(
      alreadyApplied(
        { ...lisbon, updatedAt: '2000-01-01T00:00:00.000Z' },
        { trip: lisbon, expectedUpdatedAt: null },
      ),
    ).toBe(false)
    // Two devices replacing one version can stamp the same updatedAt with different content.
    expect(
      alreadyApplied(
        { ...lisbon, destination: 'Lisboa (otro dispositivo)' },
        { trip: lisbon, expectedUpdatedAt: null },
      ),
    ).toBe(false)
    expect(alreadyApplied(undefined, { trip: lisbon, expectedUpdatedAt: null })).toBe(false)
  })

  it('a local trip is pending unless recorded or stored in the account with the same version', () => {
    expect(
      pendingLocalTrips(
        [lisbon, porto, faro],
        [lisbon],
        [{ id: porto.id, updatedAt: porto.updatedAt }],
      ),
    ).toEqual([faro])
    expect(
      pendingLocalTrips([lisbon], [{ ...lisbon, updatedAt: '2026-04-01T00:00:00.000Z' }], []),
    ).toEqual([lisbon])
  })

  it('localFingerprint ignores order and changes with any version', () => {
    expect(localFingerprint([lisbon, porto])).toBe(localFingerprint([porto, lisbon]))
    expect(localFingerprint([lisbon])).not.toBe(
      localFingerprint([{ ...lisbon, updatedAt: '2026-04-01T00:00:00.000Z' }]),
    )
  })
})

describe('acceptsClientVersion', () => {
  it('refuses a missing, malformed or older version', () => {
    for (const header of [null, '', '2', '3.0', ' 3', 'abc']) {
      expect(acceptsClientVersion(header)).toBe(false)
    }
    expect(acceptsClientVersion('3')).toBe(true)
    expect(acceptsClientVersion('4')).toBe(true)
  })
})
