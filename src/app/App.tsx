import { BrowserRouter } from 'react-router'
import { RecentlyDeletedProvider } from '../features/trips/recentlyDeleted'
import type { TripRepository } from '../persistence'
import { AppRoutes } from './AppRoutes'
import { RepositoryContext } from './repositoryContext'

export function App({ repository }: { repository: TripRepository }) {
  return (
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>
  )
}
