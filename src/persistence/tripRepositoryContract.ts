import { beforeEach, describe, expect, it } from 'vitest'
import { createActivity, createTrip, type Trip } from '../domain'
import { testDeps } from '../test/fixtures'
import { RepositoryError, type TripRepository } from './TripRepository'

/**
 * Behaviour every `TripRepository` must have. Run it against each adapter, so a future
 * IndexedDB or HTTP adapter is held to the same contract as the local one.
 */
export function describeTripRepositoryContract(
  name: string,
  setup: () => { repository: TripRepository; corruptStorage?: () => void },
  options: { localDocument?: boolean } = {},
) {
  const localDocument = options.localDocument ?? true
  describe(`${name} fulfils the TripRepository contract`, () => {
    let repository: TripRepository
    let corruptStorage: (() => void) | undefined
    let lisbon: Trip
    let porto: Trip

    beforeEach(() => {
      ;({ repository, corruptStorage } = setup())
      const deps = testDeps()
      lisbon = createTrip(
        { destination: 'Lisboa', dates: { start: '2026-03-12', end: '2026-03-16' } },
        deps,
      )
      porto = createTrip({ destination: 'Oporto' }, deps)
    })

    it('lists no trips when nothing has been saved', async () => {
      await expect(repository.listTrips()).resolves.toEqual([])
      await expect(repository.getTrip(lisbon.id)).resolves.toBeUndefined()
    })

    it('reads back saved trips', async () => {
      await repository.saveTrip(lisbon)
      await repository.saveTrip(porto)

      await expect(repository.listTrips()).resolves.toEqual([lisbon, porto])
      await expect(repository.getTrip(porto.id)).resolves.toEqual(porto)
    })

    it('replaces a trip saved again with the same id', async () => {
      await repository.saveTrip(lisbon)
      const idea = createActivity({ title: 'Oceanário', date: null }, testDeps())
      const updated = { ...lisbon, activities: [idea] }

      await repository.saveTrip(updated)

      await expect(repository.listTrips()).resolves.toEqual([updated])
    })

    it('returns copies, so changing a result does not change stored data', async () => {
      await repository.saveTrip(lisbon)
      const read = await repository.getTrip(lisbon.id)
      read?.activities.push(createActivity({ title: 'X', date: null }, testDeps()))

      await expect(repository.getTrip(lisbon.id)).resolves.toEqual(lisbon)
    })

    it('deletes a trip and ignores unknown ids', async () => {
      await repository.saveTrip(lisbon)
      await repository.saveTrip(porto)

      await repository.deleteTrip(lisbon.id)
      await repository.deleteTrip('00000000-0000-4000-8000-999999999999')

      await expect(repository.listTrips()).resolves.toEqual([porto])
    })

    it('rejects an invalid trip without writing it', async () => {
      const invalid = { ...lisbon, destination: '' }

      await expect(repository.saveTrip(invalid)).rejects.toMatchObject({ code: 'invalid-trip' })
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it.runIf(localDocument)('reports corrupt stored data and refuses to overwrite it', async () => {
      corruptStorage?.()

      await expect(repository.listTrips()).rejects.toBeInstanceOf(RepositoryError)
      await expect(repository.listTrips()).rejects.toMatchObject({ code: 'corrupt-data' })
      await expect(repository.saveTrip(lisbon)).rejects.toMatchObject({ code: 'corrupt-data' })
    })

    it('a save with the stored version replaces the trip', async () => {
      await repository.saveTrip(lisbon)
      const next = {
        ...lisbon,
        destination: 'Lisboa centro',
        updatedAt: '2026-03-02T00:00:00.000Z',
      }

      await repository.saveTrip(next, { expectedUpdatedAt: lisbon.updatedAt })

      await expect(repository.getTrip(lisbon.id)).resolves.toEqual(next)
    })

    it('a save against another version rejects conflict stale and writes nothing', async () => {
      await repository.saveTrip(lisbon)

      await expect(
        repository.saveTrip(
          { ...lisbon, destination: 'Otro' },
          { expectedUpdatedAt: '2000-01-01T00:00:00.000Z' },
        ),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })
      await expect(repository.listTrips()).resolves.toEqual([lisbon])
    })

    it('a save expecting a version of a missing trip rejects conflict gone', async () => {
      await expect(
        repository.saveTrip(lisbon, { expectedUpdatedAt: lisbon.updatedAt }),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'gone' })
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it('a save expecting no trip rejects conflict exists when the id is taken', async () => {
      await repository.saveTrip(lisbon)

      await expect(
        repository.saveTrip({ ...lisbon, destination: 'Otro' }, { expectedUpdatedAt: null }),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'exists' })
      await expect(repository.listTrips()).resolves.toEqual([lisbon])

      await expect(repository.saveTrip(porto, { expectedUpdatedAt: null })).resolves.toBeUndefined()
      await expect(repository.getTrip(porto.id)).resolves.toEqual(porto)
    })

    it('a delete with the stored version removes it; with another version rejects stale; with a missing trip rejects gone', async () => {
      await repository.saveTrip(lisbon)

      await expect(
        repository.deleteTrip(lisbon.id, { expectedUpdatedAt: '2000-01-01T00:00:00.000Z' }),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })
      await expect(repository.listTrips()).resolves.toEqual([lisbon])

      await repository.deleteTrip(lisbon.id, { expectedUpdatedAt: lisbon.updatedAt })
      await expect(repository.listTrips()).resolves.toEqual([])

      await expect(
        repository.deleteTrip(lisbon.id, { expectedUpdatedAt: lisbon.updatedAt }),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'gone' })
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it('imports new trips and replaces a guarded one in one call', async () => {
      await repository.saveTrip(lisbon)
      const replaced = {
        ...lisbon,
        destination: 'Lisboa centro',
        updatedAt: '2026-03-05T00:00:00.000Z',
      }

      await repository.importTrips([
        { trip: replaced, expectedUpdatedAt: lisbon.updatedAt },
        { trip: porto, expectedUpdatedAt: null },
      ])

      await expect(repository.listTrips()).resolves.toEqual([replaced, porto])
    })

    it('an import with one stale guard rejects conflict stale and adds nothing', async () => {
      await repository.saveTrip(lisbon)
      // Its own id: fresh `testDeps()` would repeat `porto`'s id.
      const extra = { ...createTrip({ destination: 'Faro' }, testDeps()), id: crypto.randomUUID() }

      await expect(
        repository.importTrips([
          { trip: porto, expectedUpdatedAt: null },
          {
            trip: { ...lisbon, destination: 'Otro', updatedAt: '2026-03-06T00:00:00.000Z' },
            expectedUpdatedAt: '2000-01-01T00:00:00.000Z',
          },
          { trip: extra, expectedUpdatedAt: null },
        ]),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })
      await expect(repository.listTrips()).resolves.toEqual([lisbon])
    })

    it('an import with an invalid trip rejects invalid-trip and writes nothing', async () => {
      await expect(
        repository.importTrips([
          { trip: porto, expectedUpdatedAt: null },
          { trip: { ...lisbon, destination: '' }, expectedUpdatedAt: null },
        ]),
      ).rejects.toMatchObject({ code: 'invalid-trip' })
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it('an import expecting no trip rejects conflict exists for a stored id and writes nothing', async () => {
      await repository.saveTrip(lisbon)

      await expect(
        repository.importTrips([
          { trip: porto, expectedUpdatedAt: null },
          {
            trip: { ...lisbon, destination: 'Otro', updatedAt: '2026-03-06T00:00:00.000Z' },
            expectedUpdatedAt: null,
          },
        ]),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'exists' })
      await expect(repository.listTrips()).resolves.toEqual([lisbon])
    })

    it('an import with two writes for the same id rejects invalid-trip and writes nothing', async () => {
      await expect(
        repository.importTrips([
          { trip: porto, expectedUpdatedAt: null },
          { trip: { ...porto, destination: 'Oporto 2' }, expectedUpdatedAt: null },
        ]),
      ).rejects.toMatchObject({ code: 'invalid-trip' })
      await expect(repository.listTrips()).resolves.toEqual([])
    })

    it('an import repeated after it was applied succeeds and stores each trip once', async () => {
      await repository.saveTrip(lisbon)
      const replaced = {
        ...lisbon,
        destination: 'Lisboa centro',
        updatedAt: '2026-03-05T00:00:00.000Z',
      }
      const writes = [
        { trip: replaced, expectedUpdatedAt: lisbon.updatedAt },
        { trip: porto, expectedUpdatedAt: null },
      ]
      await repository.importTrips(writes)
      await expect(repository.importTrips(writes)).resolves.toBeUndefined()
      await expect(repository.listTrips()).resolves.toEqual([replaced, porto])
    })

    it('a repeated import still rejects a different version as a conflict', async () => {
      await repository.saveTrip(porto)
      await expect(
        repository.importTrips([
          { trip: { ...porto, updatedAt: '2026-05-01T00:00:00.000Z' }, expectedUpdatedAt: null },
        ]),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'exists' })
    })

    it('a second replacement of the same version with the same stamp but other content rejects conflict stale', async () => {
      await repository.saveTrip(lisbon)
      const stamp = '2026-03-05T00:00:00.000Z'
      const first = { ...lisbon, destination: 'Lisboa centro', updatedAt: stamp }
      const second = { ...lisbon, destination: 'Lisboa Belém', updatedAt: stamp }
      await repository.importTrips([{ trip: first, expectedUpdatedAt: lisbon.updatedAt }])
      await expect(
        repository.importTrips([{ trip: second, expectedUpdatedAt: lisbon.updatedAt }]),
      ).rejects.toMatchObject({ code: 'conflict', reason: 'stale' })
      await expect(repository.listTrips()).resolves.toEqual([first])
    })

    it('an import repeated with its importId succeeds without writing, even after an edit', async () => {
      const importId = '00000000-0000-4000-8000-00000000abcd'
      await repository.importTrips([{ trip: porto, expectedUpdatedAt: null }], { importId })
      const edited = {
        ...porto,
        destination: 'Oporto editado',
        updatedAt: '2026-07-01T00:00:00.000Z',
      }
      await repository.saveTrip(edited, { expectedUpdatedAt: porto.updatedAt })
      await expect(
        repository.importTrips([{ trip: porto, expectedUpdatedAt: null }], { importId }),
      ).resolves.toBeUndefined()
      await expect(repository.getTrip(porto.id)).resolves.toEqual(edited)
    })

    it('a refused import records no receipt, so its retry is checked again', async () => {
      const importId = '00000000-0000-4000-8000-00000000abce'
      await repository.saveTrip(porto)
      const writes = [
        {
          trip: { ...porto, destination: 'Otro', updatedAt: '2026-07-01T00:00:00.000Z' },
          expectedUpdatedAt: null,
        },
      ]
      await expect(repository.importTrips(writes, { importId })).rejects.toMatchObject({
        code: 'conflict',
        reason: 'exists',
      })
      await expect(repository.importTrips(writes, { importId })).rejects.toMatchObject({
        code: 'conflict',
        reason: 'exists',
      })
    })

    it('remembers the last export time', async () => {
      await expect(repository.lastExportAt()).resolves.toBeNull()

      await repository.recordExport('2026-11-27T10:00:00.000Z')

      await expect(repository.lastExportAt()).resolves.toBe('2026-11-27T10:00:00.000Z')
    })

    it.runIf(localDocument)('sets damaged data aside and starts empty', async () => {
      corruptStorage?.()

      await expect(repository.setAsideDamagedData()).resolves.toEqual({
        key: expect.any(String) as string,
      })
      await expect(repository.listTrips()).resolves.toEqual([])
      await repository.saveTrip(lisbon)
      await expect(repository.listTrips()).resolves.toEqual([lisbon])
    })

    it('setting aside does nothing when the data is readable', async () => {
      await expect(repository.setAsideDamagedData()).resolves.toBeNull()
      await repository.saveTrip(lisbon)
      await expect(repository.setAsideDamagedData()).resolves.toBeNull()
      await expect(repository.listTrips()).resolves.toEqual([lisbon])
    })
  })
}
