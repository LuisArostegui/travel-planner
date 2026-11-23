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
  setup: () => { repository: TripRepository; corruptStorage: () => void },
) {
  describe(`${name} fulfils the TripRepository contract`, () => {
    let repository: TripRepository
    let corruptStorage: () => void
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

    it('reports corrupt stored data and refuses to overwrite it', async () => {
      corruptStorage()

      await expect(repository.listTrips()).rejects.toBeInstanceOf(RepositoryError)
      await expect(repository.listTrips()).rejects.toMatchObject({ code: 'corrupt-data' })
      await expect(repository.saveTrip(lisbon)).rejects.toMatchObject({ code: 'corrupt-data' })
    })
  })
}
