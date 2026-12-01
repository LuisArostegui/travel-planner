import { z } from 'zod'
import {
  importWriteSchema,
  localFingerprint,
  pendingLocalTrips,
  planImport,
  tripVersionSchema,
  type CreateDeps,
  type Id,
  type ImportChoice,
  type Trip,
  type TripVersion,
} from '../domain'
import { DEFAULT_STORAGE_KEY, type KeyValueStore } from './keyValueTripRepository'
import { parseStoredData } from './storedData'
import { RepositoryError, type TripRepository } from './TripRepository'

export interface LocalImportReview {
  /** Local trips not yet in the account. */
  pending: Trip[]
  /** The trips the account already has, to detect conflicts by id. */
  existing: Trip[]
  /** A previous attempt failed and its saved plan will be resent as it is. */
  retry: boolean
}

export type LocalImportResult =
  { status: 'done'; written: Trip[] } | { status: 'replan'; review: LocalImportReview }

export interface LocalTripImport {
  review(): Promise<LocalImportReview>
  run(
    choices: Readonly<Record<Id, ImportChoice>>,
    copyName: (name: string) => string,
    /** The account trips the person reviewed: a replaced trip must still be at that version. */
    reviewedExisting?: readonly Trip[],
  ): Promise<LocalImportResult>
}

export const importedKey = (accountId: string) => `travel-planner:imported:${accountId}`
export const importPlanKey = (accountId: string) => `travel-planner:import-plan:${accountId}`

const importedSchema = z.array(tripVersionSchema)
const planSchema = z.object({
  /** The import receipt: the server answers a retry from it, even after the copies were edited. */
  importId: z.uuid(),
  fingerprint: z.string(),
  writes: z.array(importWriteSchema),
  sources: z.array(tripVersionSchema),
})
type SavedPlan = z.infer<typeof planSchema>

export interface LocalTripImportDeps {
  store: KeyValueStore
  repository: TripRepository
  accountId: () => Promise<string>
  createDeps?: Required<CreateDeps>
}

/** True when a trip chosen to be replaced is not at the version the person reviewed. */
function replacedSinceReview(
  pending: readonly Trip[],
  choices: Readonly<Record<Id, ImportChoice>>,
  reviewed: readonly Trip[],
  current: readonly Trip[],
): boolean {
  return pending.some((trip) => {
    if (choices[trip.id] !== 'replace') return false
    const seen = reviewed.find((t) => t.id === trip.id)
    const now = current.find((t) => t.id === trip.id)
    return seen?.updatedAt !== now?.updatedAt
  })
}

function readJson(store: KeyValueStore, key: string): unknown {
  try {
    const raw = store.getItem(key)
    return raw === null || raw === '' ? undefined : (JSON.parse(raw) as unknown)
  } catch {
    return undefined
  }
}

/**
 * Imports the trips stored only in this browser (`travel-planner:data`, never written here) into
 * the account. The plan, with its copy ids and import id, is saved before it is sent, so a retry
 * after a lost response or a failure resends exactly the same writes and no trip is duplicated,
 * even when the stored copies were edited elsewhere before the retry.
 */
export function createLocalTripImport(deps: LocalTripImportDeps): LocalTripImport {
  const { store, repository, accountId } = deps
  const createDeps: Required<CreateDeps> = deps.createDeps ?? {
    createId: () => crypto.randomUUID(),
    now: () => new Date(),
  }

  let inFlight: Promise<LocalImportResult> | null = null

  function readLegacy(): Trip[] {
    try {
      const result = parseStoredData(store.getItem(DEFAULT_STORAGE_KEY))
      return result.ok ? result.data.trips : []
    } catch {
      return []
    }
  }

  function readImported(account: string): TripVersion[] {
    const parsed = importedSchema.safeParse(readJson(store, importedKey(account)))
    return parsed.success ? parsed.data : []
  }

  function readPlan(account: string): SavedPlan | null {
    const parsed = planSchema.safeParse(readJson(store, importPlanKey(account)))
    return parsed.success ? parsed.data : null
  }

  function dropPlan(account: string): void {
    store.setItem(importPlanKey(account), '')
  }

  function versionKey(version: TripVersion): string {
    return `${version.id}@${version.updatedAt}`
  }

  async function reviewFor(account: string, legacy: Trip[]): Promise<LocalImportReview> {
    const existing = await repository.listTrips()
    const plan = readPlan(account)
    if (plan !== null && plan.fingerprint === localFingerprint(legacy)) {
      const sources = new Set(plan.sources.map(versionKey))
      return { pending: legacy.filter((t) => sources.has(versionKey(t))), existing, retry: true }
    }
    const pending = pendingLocalTrips(legacy, existing, readImported(account))
    return { pending, existing, retry: false }
  }

  return {
    async review() {
      const account = await accountId()
      return reviewFor(account, readLegacy())
    },

    run(choices, copyName, reviewedExisting) {
      // A double click shares the run in flight instead of planning a second set of copies.
      inFlight ??= runOnce(choices, copyName, reviewedExisting).finally(() => {
        inFlight = null
      })
      return inFlight
    },
  }

  async function runOnce(
    choices: Readonly<Record<Id, ImportChoice>>,
    copyName: (name: string) => string,
    reviewedExisting?: readonly Trip[],
  ): Promise<LocalImportResult> {
    const account = await accountId()
    const legacy = readLegacy()
    let plan = readPlan(account)

    if (plan !== null && plan.fingerprint !== localFingerprint(legacy)) {
      dropPlan(account)
      return { status: 'replan', review: await reviewFor(account, legacy) }
    }

    if (plan === null) {
      const existing = await repository.listTrips()
      // Another tab may have saved its plan while the list was loading: resend that one.
      const concurrent = readPlan(account)
      if (concurrent !== null && concurrent.fingerprint === localFingerprint(legacy)) {
        plan = concurrent
      } else {
        const pending = pendingLocalTrips(legacy, existing, readImported(account))
        if (reviewedExisting && replacedSinceReview(pending, choices, reviewedExisting, existing)) {
          // Nothing is saved or sent: the person answers again against what the account has now.
          return { status: 'replan', review: await reviewFor(account, legacy) }
        }
        const writes = planImport(existing, pending, choices, createDeps, copyName)
        plan = {
          importId: createDeps.createId(),
          fingerprint: localFingerprint(legacy),
          writes,
          sources: pending.map(({ id, updatedAt }) => ({ id, updatedAt })),
        }
        store.setItem(importPlanKey(account), JSON.stringify(plan))
      }
    }

    try {
      await repository.importTrips(plan.writes, { importId: plan.importId })
    } catch (error) {
      if (error instanceof RepositoryError && error.code === 'conflict') {
        dropPlan(account)
        return { status: 'replan', review: await reviewFor(account, legacy) }
      }
      throw error
    }

    const imported = [...readImported(account), ...plan.sources]
    store.setItem(importedKey(account), JSON.stringify(imported))
    dropPlan(account)
    return { status: 'done', written: plan.writes.map((write) => write.trip) }
  }
}
