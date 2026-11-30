import { mkdirSync, readFileSync } from 'node:fs'
import { createTestHarness } from 'wrangler'
import { type FakeAccess, startFakeAccess } from './fakeAccess.ts'

export interface TestApi {
  /** `as` signs an Access token for that account; without it the request has no token. */
  fetch(path: string, init?: RequestInit & { as?: string }): Promise<Response>
  db: D1Database
  close(): Promise<void>
}

/**
 * The real Worker with the real wrangler.jsonc (including run_worker_first) on a local D1 with
 * the migration applied. By default it is configured for a fake Access team; pass `vars` to
 * replace those variables.
 */
export async function startApi(vars?: Record<string, string>): Promise<TestApi> {
  mkdirSync('dist', { recursive: true })
  const access: FakeAccess = await startFakeAccess()
  const server = createTestHarness({
    workers: [
      {
        configPath: 'wrangler.jsonc',
        vars: vars ?? { ACCESS_TEAM_DOMAIN: access.teamDomain, ACCESS_AUD: access.audience },
      },
    ],
  })
  const { url } = await server.listen()
  const db = (await server.getWorker<{ DB: D1Database }>().getEnv()).DB
  // D1's exec runs one statement per line, so the migration is flattened first.
  const migration = readFileSync('migrations/0001_create_trips.sql', 'utf8').replace(/\s+/g, ' ')
  await db.exec(migration)

  return {
    db,
    async fetch(path, { as, ...init } = {}) {
      const headers = new Headers(init.headers)
      if (as !== undefined) headers.set('Cf-Access-Jwt-Assertion', await access.sign(as))
      return fetch(new URL(path, url), { ...init, headers })
    },
    async close() {
      await server.close()
      await access.close()
    },
  }
}
