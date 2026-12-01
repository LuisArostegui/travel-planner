import { createApiClient } from './apiClient'
import { createHttpTripRepository } from './httpTripRepository'
import type { KeyValueStore } from './keyValueTripRepository'
import { createLocalTripImport, type LocalTripImport } from './localTripImport'
import { createSyncStatusStore, type SyncStatusStore } from './syncStatus'
import type { TripRepository } from './TripRepository'

export interface SyncSession {
  repository: TripRepository
  status: SyncStatusStore
  localImport: LocalTripImport
}

/** The one place that wires the HTTP repository, its status and the local import together. */
export function createSyncSession(deps: {
  fetch: typeof fetch
  store: KeyValueStore
  now?: () => Date
}): SyncSession {
  const status = createSyncStatusStore()
  const repository = createHttpTripRepository({
    api: createApiClient(deps.fetch),
    store: deps.store,
    status,
    ...(deps.now ? { now: deps.now } : {}),
  })
  const localImport = createLocalTripImport({
    store: deps.store,
    repository,
    accountId: () => repository.accountId(),
  })
  return { repository, status, localImport }
}
