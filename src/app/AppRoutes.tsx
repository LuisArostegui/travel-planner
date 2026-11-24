import { Route, Routes } from 'react-router'
import { EditTripPage } from '../features/trips/EditTripPage'
import { HomePage } from '../features/trips/HomePage'
import { NewTripPage } from '../features/trips/NewTripPage'
import { TripPage } from '../features/trips/TripPage'
import { AppLayout } from './AppLayout'
import { NotFoundPage } from './NotFoundPage'

/** Declarative routes from the information architecture (docs/user-journeys.md). */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="trips/new" element={<NewTripPage />} />
        <Route path="trips/:tripId/edit" element={<EditTripPage />} />
        <Route path="trips/:tripId" element={<TripPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
