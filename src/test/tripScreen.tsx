import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AppRoutes } from '../app/AppRoutes'
import { RepositoryContext } from '../app/repositoryContext'
import type { Trip } from '../domain'
import { RecentlyDeletedProvider } from '../features/trips/recentlyDeleted'
import { createKeyValueTripRepository, type TripRepository } from '../persistence'
import { memoryStore } from './memoryStore'

/** Screen-test helpers for the trip page, backed by the real key-value adapter. */
export async function repositoryWith(trips: Trip[]): Promise<TripRepository> {
  const repository = createKeyValueTripRepository(memoryStore())
  for (const t of trips) await repository.saveTrip(t)
  return repository
}

export function renderAt(path: string, repository: TripRepository) {
  const view = render(
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>,
  )
  return { user: userEvent.setup(), ...view }
}

export type User = ReturnType<typeof userEvent.setup>

export const dayRegion = (n: number) =>
  screen.findByRole('region', { name: new RegExp(`^Día ${String(n)} `) })

export const statusTexts = () => screen.getAllByRole('status').map((el) => el.textContent)

/** Opens an activity's edit form from its card button (matched by its accessible name). */
export async function expandStop(user: User, name: string | RegExp) {
  const toggle = await screen.findByRole('button', { name })
  await user.click(toggle)
  return toggle
}

/** Intl puts a no-break space between amount and symbol; tests compare plain spaces. */
export const plain = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ')
