import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RepositoryContext } from '../../app/repositoryContext'
import { createTrip, tripSchema, type Trip } from '../../domain'
import {
  createKeyValueTripRepository,
  MAX_BACKUP_BYTES,
  RepositoryError,
  serializeBackup,
  type TripRepository,
} from '../../persistence'
import { strings } from '../../shared/strings'
import { testDeps } from '../../test/fixtures'
import { memoryStore } from '../../test/memoryStore'
import { HomePage } from '../trips/HomePage'
import { ImportDialog } from './ImportDialog'
import { RecentlyDeletedProvider } from '../trips/recentlyDeleted'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 2, 12, 10, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

const deps = testDeps('2026-01-01T10:00:00.000Z')
const lisboa = createTrip(
  { destination: 'Lisboa', dates: { start: '2026-03-11', end: '2026-03-15' } },
  deps,
)
const roma = createTrip(
  { destination: 'Roma', dates: { start: '2026-04-02', end: '2026-04-05' } },
  deps,
)
const oporto = createTrip({ destination: 'Oporto', dates: null }, deps)

function backupFile(trips: Trip[]) {
  return new File([serializeBackup(trips)], 'copia.json', { type: 'application/json' })
}

function textFile(text: string) {
  return new File([text], 'copia.json', { type: 'application/json' })
}

type User = ReturnType<typeof userEvent.setup>

async function setup(stored: Trip[], override?: (repository: TripRepository) => TripRepository) {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const base = createKeyValueTripRepository(memoryStore())
  for (const trip of stored) await base.saveTrip(trip)
  const repository = override ? override(base) : base
  render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter>
          <main>
            <HomePage />
          </main>
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  await screen.findByRole('button', {
    name: stored.length === 0 ? strings.backup.importEmpty : strings.backup.importOpen,
  })
  return { user, repository: base }
}

/** The hidden input shares the button's visible text as its label. */
function fileInput(label: string = strings.backup.importOpen) {
  return screen.getByLabelText<HTMLInputElement>(label)
}

describe('rejections', () => {
  const cases: [string, string, string][] = [
    ['not JSON', 'esto no es json', strings.backup.notABackup],
    [
      'a newer version',
      JSON.stringify({ schemaVersion: 999, trips: [] }),
      strings.backup.newerVersion,
    ],
    [
      'invalid data',
      JSON.stringify({
        schemaVersion: 1,
        trips: [{ id: 'x', destination: 'Lisboa' }],
      }),
      `${strings.backup.invalid} ${strings.backup.invalidTrip('Lisboa')}`,
    ],
    ['no trips', serializeBackup([]), strings.backup.empty],
  ]

  it.each(cases)(
    'shows an alert, focuses it and writes nothing for %s',
    async (_name, text, message) => {
      const { user, repository } = await setup([lisboa])

      await user.upload(fileInput(), textFile(text))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(message)
      expect(alert).toHaveFocus()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(await repository.listTrips()).toEqual([lisboa])
    },
  )

  it('rejects a file over the size limit without reading it', async () => {
    const { user, repository } = await setup([lisboa])
    const file = textFile('{}')
    Object.defineProperty(file, 'size', { value: MAX_BACKUP_BYTES + 1 })
    const read = vi.spyOn(file, 'text')

    await user.upload(fileInput(), file)

    expect(await screen.findByRole('alert')).toHaveTextContent(strings.backup.tooLarge)
    expect(read).not.toHaveBeenCalled()
    expect(await repository.listTrips()).toEqual([lisboa])
  })

  it('fires again when the same file is picked after an error', async () => {
    const { user } = await setup([lisboa])
    const file = textFile('esto no es json')
    const input = fileInput()

    await user.upload(input, file)
    await screen.findByRole('alert')
    expect(input.value).toBe('')
    const onChange = vi.fn()
    input.addEventListener('change', onChange)
    await user.upload(input, file)

    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('importing', () => {
  it('imports new trips, closes, announces them and focuses the first one', async () => {
    const { user, repository } = await setup([lisboa])

    await user.upload(fileInput(), backupFile([roma, oporto]))

    const dialog = await screen.findByRole('dialog', { name: strings.backup.dialogTitle })
    expect(dialog).toHaveTextContent('2 viajes')
    expect(within(dialog).queryByRole('group')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('2 viajes importados')).toBeInTheDocument()
    expect(await repository.listTrips()).toHaveLength(3)
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Roma/ })).toHaveFocus()
    })
  })

  it('shows the result visibly under the actions and announces it once', async () => {
    const { user } = await setup([lisboa])

    await user.upload(fileInput(), backupFile([roma]))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: strings.backup.confirm,
      }),
    )

    const message = await screen.findByText('1 viaje importado')
    expect(message).toHaveAttribute('role', 'status')
    expect(message).not.toHaveClass('sr-only')
    expect(screen.getAllByText('1 viaje importado')).toHaveLength(1)
  })

  it('announces each import, even when the count is the same', async () => {
    const { user } = await setup([lisboa])

    await user.upload(fileInput(), backupFile([roma]))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: strings.backup.confirm,
      }),
    )
    const status = (await screen.findByText('1 viaje importado')).closest('[role="status"]')
    if (!status) throw new Error('Status region missing')

    const texts: string[] = []
    const observer = new MutationObserver(() => texts.push(status.textContent))
    observer.observe(status, { childList: true, characterData: true, subtree: true })

    await user.upload(fileInput(), backupFile([oporto]))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: strings.backup.confirm,
      }),
    )
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Oporto/ })).toBeInTheDocument()
    })
    observer.disconnect()
    expect(texts).toContain('1 viaje importado')
  })

  it('does not pull focus back to the imported trip when the list reloads later', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const repository = createKeyValueTripRepository(memoryStore())
    await repository.saveTrip(lisboa)
    render(
      <RepositoryContext value={repository}>
        <RecentlyDeletedProvider>
          <MemoryRouter>
            <Link to="/">Inicio</Link>
            <main>
              <HomePage />
            </main>
          </MemoryRouter>
        </RecentlyDeletedProvider>
      </RepositoryContext>,
    )
    await screen.findByRole('button', { name: strings.backup.importOpen })

    await user.upload(fileInput(), backupFile([roma]))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: strings.backup.confirm,
      }),
    )
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Roma/ })).toHaveFocus()
    })

    const home = screen.getByRole('link', { name: 'Inicio' })
    await user.click(home)
    await screen.findByRole('link', { name: /Roma/ })
    expect(home).toHaveFocus()
  })

  it('imports a repeated trip as a copy by default and keeps the original', async () => {
    const { user, repository } = await setup([lisboa])

    await user.upload(fileInput(), backupFile([lisboa]))

    const dialog = await screen.findByRole('dialog')
    const group = within(dialog).getByRole('group', { name: /Lisboa/ })
    expect(within(group).getByRole('radio', { name: strings.backup.asCopy })).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    expect(await screen.findByRole('heading', { name: 'Lisboa (copia)' })).toBeInTheDocument()
    const stored = await repository.listTrips()
    expect(stored).toHaveLength(2)
    expect(stored.find((trip) => trip.id === lisboa.id)).toEqual(lisboa)
  })

  it('replaces the current trip after showing what is lost', async () => {
    const { user, repository } = await setup([lisboa])
    const edited = tripSchema.parse({
      ...lisboa,
      destination: 'Lisboa y Sintra',
      updatedAt: '2026-02-01T10:00:00.000Z',
    })

    await user.upload(fileInput(), backupFile([edited]))

    const dialog = await screen.findByRole('dialog')
    const warning = strings.backup.replaceWarning('Lisboa')
    expect(within(dialog).queryByText(warning)).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: strings.backup.replace }))
    expect(within(dialog).getByText(warning)).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // A replacement gets a fresh `updatedAt`; everything else is the file's.
    expect(await repository.listTrips()).toEqual([
      { ...edited, updatedAt: new Date(2026, 2, 12, 10, 0).toISOString() },
    ])
  })

  it.each([
    [
      'Cancelar',
      async (user: User) => {
        await user.click(screen.getByRole('button', { name: strings.backup.cancel }))
      },
    ],
    [
      'Escape',
      async (user: User) => {
        await user.keyboard('{Escape}')
      },
    ],
  ])('writes nothing and returns focus to the button on %s', async (_name, dismiss) => {
    const { user, repository } = await setup([lisboa])

    await user.upload(fileInput(), backupFile([roma]))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: strings.backup.dialogTitle })).toHaveFocus()
    await dismiss(user)

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: strings.backup.importOpen })).toHaveFocus()
    expect(await repository.listTrips()).toEqual([lisboa])
  })

  it('shows the conflict inside the dialog when a replaced trip changed meanwhile', async () => {
    const { user, repository } = await setup([lisboa])
    await user.upload(fileInput(), backupFile([lisboa, roma]))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: strings.backup.replace }))
    // Another tab saves the trip after the dialog opened.
    const other = tripSchema.parse({
      ...lisboa,
      destination: 'Lisboa otra pestaña',
      updatedAt: '2026-02-02T10:00:00.000Z',
    })
    await repository.saveTrip(other)

    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.backup.conflict)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await repository.listTrips()).toEqual([other])
  })

  it('shows the storage-full text inside the dialog when the write fails', async () => {
    const { user } = await setup([lisboa], (repository) => ({
      ...repository,
      importTrips: () =>
        Promise.reject(new RepositoryError('write-failed', 'full', { reason: 'quota' })),
    }))
    await user.upload(fileInput(), backupFile([roma]))
    const dialog = await screen.findByRole('dialog')

    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      strings.storage.writeFailure.full,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('opens the same flow from the empty state', async () => {
    const { user, repository } = await setup([])

    await user.upload(fileInput(strings.backup.importEmpty), backupFile([roma]))
    const dialog = await screen.findByRole('dialog', { name: strings.backup.dialogTitle })
    await user.click(within(dialog).getByRole('button', { name: strings.backup.confirm }))

    expect(await screen.findByText('1 viaje importado')).toBeInTheDocument()
    expect(await repository.listTrips()).toEqual([roma])
  })
})

describe('overlapping picks', () => {
  it('ignores the result of a superseded pick', async () => {
    const { user } = await setup([lisboa])
    const slow = backupFile([roma, oporto])
    let release: (text: string) => void = () => undefined
    const original = serializeBackup([roma, oporto])
    slow.text = () =>
      new Promise<string>((resolve) => {
        release = resolve
      })

    await user.upload(fileInput(), slow)
    await user.upload(fileInput(), backupFile([roma]))
    const dialog = await screen.findByRole('dialog', { name: strings.backup.dialogTitle })
    expect(dialog).toHaveTextContent('1 viaje')

    await act(async () => {
      release(original)
      await Promise.resolve()
    })

    expect(screen.getByRole('dialog', { name: strings.backup.dialogTitle })).toHaveTextContent(
      '1 viaje',
    )
    expect(screen.getByRole('dialog')).not.toHaveTextContent('2 viajes')
  })
})

describe('custom submit', () => {
  it('uses a custom submit, title and conflict text', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const submit = vi
      .fn<(choices: Record<string, string>) => Promise<Trip[]>>()
      .mockRejectedValueOnce(new RepositoryError('conflict', 'stale', { reason: 'stale' }))
      .mockResolvedValueOnce([lisboa])
    const onImported = vi.fn()
    const repository = createKeyValueTripRepository(memoryStore())
    const importTrips = vi.spyOn(repository, 'importTrips')
    render(
      <RepositoryContext value={repository}>
        <ImportDialog
          trips={[lisboa]}
          existing={[lisboa]}
          title={strings.sync.import.dialogTitle}
          confirmLabel={strings.sync.import.confirm}
          conflictText={strings.sync.import.changed}
          submit={submit}
          onClose={() => {}}
          onImported={onImported}
        />
      </RepositoryContext>,
    )

    const dialog = await screen.findByRole('dialog', { name: 'Añadir a mi cuenta' })
    await user.click(within(dialog).getByRole('radio', { name: strings.backup.replace }))
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(strings.sync.import.changed)
    expect(submit).toHaveBeenCalledWith({ [lisboa.id]: 'replace' })
    await user.click(within(dialog).getByRole('button', { name: 'Añadir' }))
    await waitFor(() => {
      expect(onImported).toHaveBeenCalledWith([lisboa])
    })
    expect(importTrips).not.toHaveBeenCalled()
  })
})
