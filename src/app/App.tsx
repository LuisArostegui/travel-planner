import { BrowserRouter } from 'react-router'
import type { TripRepository } from '../persistence'
import { AppRoutes } from './AppRoutes'
import { RepositoryContext } from './repositoryContext'

export function App({ repository }: { repository: TripRepository }) {
  return (
    <RepositoryContext value={repository}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </RepositoryContext>
  )
}
