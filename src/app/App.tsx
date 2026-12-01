import { BrowserRouter } from 'react-router'
import { RecentlyDeletedProvider } from '../features/trips/recentlyDeleted'
import type { TripRepository } from '../persistence'
import { AppRoutes } from './AppRoutes'
import { RepositoryContext } from './repositoryContext'
import { SyncContext } from './syncContext'
import type { SyncContextValue } from './syncContext'

export function App({ repository, sync }: { repository: TripRepository; sync?: SyncContextValue }) {
  const routes = (
    <RepositoryContext value={repository}>
      <RecentlyDeletedProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </RecentlyDeletedProvider>
    </RepositoryContext>
  )
  return sync ? <SyncContext value={sync}>{routes}</SyncContext> : routes
}
