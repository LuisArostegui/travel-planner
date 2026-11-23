import { createContext, useContext } from 'react'
import type { TripRepository } from '../persistence'

export const RepositoryContext = createContext<TripRepository | null>(null)

/** The trip repository for the current app; screens never create one themselves. */
export function useTripRepository(): TripRepository {
  const repository = useContext(RepositoryContext)
  if (!repository) throw new Error('useTripRepository must be used inside RepositoryContext')
  return repository
}
