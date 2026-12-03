import { devices, type BrowserContext, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { createTrip, expect, joinAccount, test } from './helpers.ts'

// TP-27 acceptance: one account, two devices (a phone and a computer), against `wrangler dev`
// with a local D1 (npm run preview:e2e). Each test has its own account; both contexts join it.
test.skip(!!process.env.BASE_URL, 'Needs the local dev account')

// The clock is not fixed here: every edit stamps a new updatedAt, which is what a conflict compares.

// Service workers are blocked: they are not part of syncing, and Playwright's page.route does not
// see requests of pages a service worker controls in WebKit (offline.spec.ts covers the worker).

// The phone profile without its default browser, so it runs in whichever engine the project uses.
const phone = Object.fromEntries(
  Object.entries(devices['iPhone 13']).filter(([key]) => key !== 'defaultBrowserType'),
)

// Raw API writes must send the current schema version (SCHEMA_VERSION in src/domain/sync.ts).
const SCHEMA_VERSION_HEADER = { 'x-schema-version': '3' }

const TRIP = { destination: 'Oporto', start: '2026-06-10', end: '2026-06-11' }

let phoneContext: BrowserContext
let desktopContext: BrowserContext
let phonePage: Page
let desktopPage: Page

test.beforeEach(async ({ browser, account }) => {
  phoneContext = await browser.newContext({ ...phone, serviceWorkers: 'block' })
  desktopContext = await browser.newContext({
    ...devices['Desktop Chrome'],
    serviceWorkers: 'block',
  })
  await joinAccount(phoneContext, account)
  await joinAccount(desktopContext, account)
  phonePage = await phoneContext.newPage()
  desktopPage = await desktopContext.newPage()
})

test.afterEach(async () => {
  await phoneContext.close()
  await desktopContext.close()
})

test('phone → computer: a trip created on the phone appears on the computer', async () => {
  await createTrip(phonePage, TRIP)
  await desktopPage.goto('/')
  await expect(desktopPage.getByRole('link', { name: /^Oporto/ }).first()).toBeVisible()
})

test('computer → phone: an edit on the computer shows on the phone when it becomes visible', async () => {
  const id = await createTrip(phonePage, TRIP)
  await desktopPage.goto(`/trips/${id}/edit`)
  await desktopPage.getByLabel('Destino').fill('Oporto y Braga')
  await desktopPage.getByRole('button', { name: 'Guardar cambios' }).click()
  await desktopPage.waitForURL(`**/trips/${id}`)
  await expect(desktopPage.getByRole('heading', { level: 1 })).toContainText('Oporto y Braga')

  await phonePage.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(phonePage.getByRole('heading', { level: 1 })).toContainText('Oporto y Braga')
})

test('computer → phone: focus stays on screen when the focused pending night is dismissed', async () => {
  const id = await createTrip(phonePage, {
    destination: 'Japón',
    start: '2026-06-01',
    end: '2026-07-31',
  })
  await phonePage.getByRole('button', { name: /^Faltan 60 noches por cubrir/ }).click()
  const night = phonePage
    .getByRole('list', { name: 'Noches por cubrir' })
    .getByRole('button', { name: /Día 50$/ })
  await night.focus()
  await expect(night).toBeInViewport()

  await desktopPage.goto(`/trips/${id}`)
  await desktopPage
    .getByRole('region', { name: /^Día 50\b/ })
    .getByRole('button', { name: /^No hace falta/ })
    .click()
  await expect(
    desktopPage.getByRole('button', { name: /^Faltan 59 noches por cubrir/ }),
  ).toBeVisible()

  await phonePage.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const counter = phonePage.getByRole('button', { name: /^Faltan 59 noches por cubrir/ })
  await expect(counter).toBeFocused()
  await expect(counter).toBeInViewport()
})

test('computer → phone with the service worker active: /api is never served from its cache', async ({
  browser,
  account,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Service workers: Chromium only')
  const swContext = await browser.newContext({ ...devices['Desktop Chrome'] })
  try {
    await joinAccount(swContext, account)
    const swPage = await swContext.newPage()
    await swPage.goto('/')
    await swPage.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    // Prompt mode never claims the first page: after a reload the worker controls it.
    await swPage.reload()
    await expect
      .poll(() => swPage.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true)

    const id = await createTrip(desktopPage, TRIP)
    await swPage.goto(`/trips/${id}`)
    await expect(swPage.getByRole('heading', { level: 1 })).toContainText('Oporto')

    await desktopPage.goto(`/trips/${id}/edit`)
    await desktopPage.getByLabel('Destino').fill('Oporto y Braga')
    await desktopPage.getByRole('button', { name: 'Guardar cambios' }).click()
    await desktopPage.waitForURL(`**/trips/${id}`)

    await swPage.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(swPage.getByRole('heading', { level: 1 })).toContainText('Oporto y Braga')
  } finally {
    await swContext.close()
  }
})

test('concurrent change: the second save says it changed elsewhere and keeps the first', async () => {
  const id = await createTrip(phonePage, TRIP)
  await phonePage.goto(`/trips/${id}/edit`)
  await desktopPage.goto(`/trips/${id}/edit`)
  await expect(phonePage.getByLabel('Destino')).toHaveValue('Oporto')
  await expect(desktopPage.getByLabel('Destino')).toHaveValue('Oporto')

  await desktopPage.getByLabel('Destino').fill('A')
  await desktopPage.getByRole('button', { name: 'Guardar cambios' }).click()
  await desktopPage.waitForURL(`**/trips/${id}`)

  await phonePage.getByLabel('Destino').fill('B')
  await phonePage.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(phonePage.getByRole('alert')).toContainText(
    'Este viaje ha cambiado en otro dispositivo o pestaña',
  )
  await phonePage.getByRole('button', { name: 'Recargar el viaje' }).click()
  await expect(phonePage.getByLabel('Destino')).toHaveValue('A')
})

test('deleted elsewhere: saving says the trip no longer exists', async () => {
  const id = await createTrip(phonePage, TRIP)
  await phonePage.goto(`/trips/${id}/edit`)
  await desktopPage.goto(`/trips/${id}/edit`)
  await expect(desktopPage.getByLabel('Destino')).toHaveValue('Oporto')

  await desktopPage.getByRole('button', { name: 'Borrar viaje…' }).click()
  await desktopPage.getByRole('dialog').getByRole('button', { name: 'Borrar viaje' }).click()
  await desktopPage.waitForURL((url) => url.pathname === '/')

  await phonePage.getByLabel('Destino').fill('Nunca')
  await phonePage.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(phonePage.getByRole('alert')).toContainText('Este viaje ya no existe')
})

test('failed save: the API refuses, the form keeps its values and nothing is saved', async () => {
  const id = await createTrip(phonePage, TRIP)
  await phonePage.goto(`/trips/${id}/edit`)
  await phonePage.route('**/api/trips/*', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500 }) : route.fallback(),
  )
  await phonePage.getByLabel('Destino').fill('Nunca')
  await phonePage.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(phonePage.getByRole('alert')).toContainText('Tu cuenta no ha podido guardarlo.')
  await expect(phonePage.getByLabel('Destino')).toHaveValue('Nunca')

  await phonePage.unroute('**/api/trips/*')
  await phonePage.goto(`/trips/${id}`)
  await expect(phonePage.getByRole('heading', { level: 1 })).toContainText('Oporto')
})

const LEGACY_KEY = 'travel-planner:data'

function localTrip(id: string, destination: string) {
  return {
    id,
    destination,
    dates: null,
    currency: 'EUR',
    activities: [],
    stays: [],
    notes: [],
    contacts: [],
    checklist: [],
    dismissedNights: [],
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
  }
}

async function seedLocalTrips(page: Page, trips: ReturnType<typeof localTrip>[]) {
  await page.addInitScript(
    ([key, value]) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
    },
    [LEGACY_KEY, JSON.stringify({ schemaVersion: 2, trips })] as const,
  )
}

test('local trips: import adds them once, a retry after a lost response leaves each once', async () => {
  await seedLocalTrips(phonePage, [
    localTrip(randomUUID(), 'Lisboa'),
    localTrip(randomUUID(), 'Sevilla'),
  ])
  // The first import is applied by the Worker but its response is lost.
  let imports = 0
  await phonePage.route('**/api/import', async (route) => {
    imports += 1
    if (imports === 1) {
      await route.fetch()
      await route.abort()
    } else await route.fallback()
  })

  await phonePage.goto('/')
  await phonePage.getByRole('button', { name: 'Añadir a mi cuenta' }).click()
  await expect(phonePage.getByRole('alert')).toBeVisible()
  // The account already holds both trips, although the phone never heard back.
  const afterLoss = await phoneContext.request.get('/api/trips')
  expect(((await afterLoss.json()) as { trips: unknown[] }).trips).toHaveLength(2)

  await phonePage.getByRole('button', { name: 'Volver a intentarlo' }).click()
  await expect(
    phonePage.getByRole('status').filter({ hasText: '2 viajes añadidos a tu cuenta' }),
  ).toBeVisible()
  expect(imports).toBe(2)

  const response = await phoneContext.request.get('/api/trips')
  const { trips } = (await response.json()) as { trips: { id: string; destination: string }[] }
  expect(trips.map((t) => t.destination).sort()).toEqual(['Lisboa', 'Sevilla'])
  expect(new Set(trips.map((t) => t.id)).size).toBe(2)
})

test('local trips: a conflicting id follows the copy choice', async () => {
  const id = randomUUID()
  await createTripWithId(id)
  await seedLocalTrips(phonePage, [{ ...localTrip(id, 'Lisboa'), destination: 'Lisboa' }])

  await phonePage.goto('/')
  await phonePage.getByRole('button', { name: 'Añadir a mi cuenta' }).click()
  const dialog = phonePage.getByRole('dialog', { name: 'Añadir a mi cuenta' })
  await expect(dialog.getByRole('radio', { name: 'Importar como copia' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Añadir', exact: true }).click()

  await expect(phonePage.getByRole('link', { name: /^Lisboa \(copia\)/ }).first()).toBeVisible()
  await expect(phonePage.getByRole('link', { name: /^Lisboa(?! \(copia\))/ }).first()).toBeVisible()
})

/** The account already has a trip with this id (an earlier import from another device). */
async function createTripWithId(id: string) {
  const response = await desktopContext.request.put(`/api/trips/${id}`, {
    headers: SCHEMA_VERSION_HEADER,
    data: {
      trip: { ...localTrip(id, 'Lisboa'), updatedAt: '2026-05-02T10:00:00.000Z' },
      expectedUpdatedAt: null,
    },
  })
  expect(response.status()).toBe(204)
}

test('a write without the schema version is refused and changes nothing', async () => {
  const id = randomUUID()
  await createTripWithId(id)

  const response = await desktopContext.request.put(`/api/trips/${id}`, {
    data: {
      trip: { ...localTrip(id, 'Cambiado'), updatedAt: '2026-05-03T10:00:00.000Z' },
      expectedUpdatedAt: '2026-05-02T10:00:00.000Z',
    },
  })
  expect(response.status()).toBe(426)
  expect(await response.json()).toEqual({ error: 'outdated-client' })

  const list = await desktopContext.request.get('/api/trips')
  const { trips } = (await list.json()) as { trips: { id: string; destination: string }[] }
  expect(trips.filter((t) => t.id === id).map((t) => t.destination)).toEqual(['Lisboa'])
})

test('local trips: choosing to replace keeps one trip with the local version', async () => {
  const id = randomUUID()
  await createTripWithId(id)
  await seedLocalTrips(phonePage, [localTrip(id, 'Lisboa local')])

  await phonePage.goto('/')
  await phonePage.getByRole('button', { name: 'Añadir a mi cuenta' }).click()
  const dialog = phonePage.getByRole('dialog', { name: 'Añadir a mi cuenta' })
  await dialog.getByRole('radio', { name: 'Reemplazar el actual' }).check()
  await expect(dialog.getByRole('status')).toContainText('Se perderán los datos actuales')
  await dialog.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(
    phonePage.getByRole('status').filter({ hasText: '1 viaje añadido a tu cuenta' }),
  ).toBeVisible()

  const response = await desktopContext.request.get('/api/trips')
  const { trips } = (await response.json()) as { trips: { id: string; destination: string }[] }
  expect(trips.filter((t) => t.id === id)).toHaveLength(1)
  expect(trips).toHaveLength(1)
  expect(trips[0]?.destination).toBe('Lisboa local')
})
