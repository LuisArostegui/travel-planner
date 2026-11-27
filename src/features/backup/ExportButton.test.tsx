import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import type { Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  parseBackup,
  RepositoryError,
  type TripRepository,
} from '../../persistence'
import { lisbonTrip } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { downloadText } from './download'
import { ExportButton } from './ExportButton'

vi.mock('./download')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 12, 10, 0))
  vi.mocked(downloadText).mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

const lisbon = lisbonTrip()
const second: Trip = {
  ...lisbonTrip(),
  id: '00000000-0000-4000-8000-0000000000ff',
  destination: 'Roma',
}

async function setup(scope: { tripId: string } | 'all', wrap = (r: TripRepository) => r) {
  const repository = createKeyValueTripRepository(memoryStore())
  await repository.saveTrip(lisbon)
  await repository.saveTrip(second)
  const onExported = vi.fn()
  render(
    <RepositoryContext value={wrap(repository)}>
      <ExportButton scope={scope} onExported={onExported} />
    </RepositoryContext>,
  )
  return { repository, onExported, user: userEvent.setup() }
}

function downloaded(): { fileName: string; trips: Trip[] } {
  const [fileName, text] = vi.mocked(downloadText).mock.calls[0] ?? ['', '']
  const parsed = parseBackup(text)
  if (!parsed.ok) throw new Error('the downloaded text is not a backup')
  return { fileName, trips: parsed.trips }
}

describe('ExportButton for one trip', () => {
  it('downloads that trip, says so, and does not record a backup', async () => {
    const { user, repository, onExported } = await setup({ tripId: lisbon.id })

    await user.click(screen.getByRole('button', { name: 'Exportar copia' }))

    const { fileName, trips } = downloaded()
    expect(fileName).toBe('travel-planner-lisboa-2026-03-12.json')
    expect(trips).toEqual([lisbon])
    expect(await screen.findByRole('status')).toHaveTextContent('Copia descargada')
    expect(await repository.lastExportAt()).toBeNull()
    expect(onExported).not.toHaveBeenCalled()
  })

  it('shows an alert and downloads nothing when the trip no longer exists', async () => {
    const { user } = await setup({ tripId: '00000000-0000-4000-8000-0000000000aa' })

    await user.click(screen.getByRole('button', { name: 'Exportar copia' }))

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(downloadText).not.toHaveBeenCalled()
    expect(screen.queryByText('Copia descargada')).not.toBeInTheDocument()
  })
})

describe('ExportButton for every trip', () => {
  it('downloads all trips, records the time and tells the parent', async () => {
    const { user, repository, onExported } = await setup('all')

    await user.click(screen.getByRole('button', { name: 'Exportar todo' }))

    const { fileName, trips } = downloaded()
    expect(fileName).toBe('travel-planner-todos-2026-03-12.json')
    expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Roma'])
    expect(await screen.findByRole('status')).toHaveTextContent('Copia descargada')
    expect(await repository.lastExportAt()).toBe(new Date(2026, 2, 12, 10, 0).toISOString())
    expect(onExported).toHaveBeenCalledTimes(1)
  })

  it('shows the blocked-storage text and downloads nothing when reading fails', async () => {
    const { user, repository, onExported } = await setup('all', (r) => ({
      ...r,
      listTrips: () => Promise.reject(new RepositoryError('unavailable', 'blocked')),
    }))

    await user.click(screen.getByRole('button', { name: 'Exportar todo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El navegador no deja guardar datos de esta web',
    )
    expect(downloadText).not.toHaveBeenCalled()
    expect(await repository.lastExportAt()).toBeNull()
    expect(onExported).not.toHaveBeenCalled()
  })

  it('downloads and records nothing when there are no trips left', async () => {
    const { user, repository, onExported } = await setup('all', (r) => ({
      ...r,
      listTrips: () => Promise.resolve([]),
    }))

    await user.click(screen.getByRole('button', { name: 'Exportar todo' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('No hay viajes que exportar.')
    expect(downloadText).not.toHaveBeenCalled()
    expect(screen.queryByText('Copia descargada')).not.toBeInTheDocument()
    expect(await repository.lastExportAt()).toBeNull()
    expect(onExported).not.toHaveBeenCalled()
  })
})
