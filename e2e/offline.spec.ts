import { addActivity, createTrip, expect, fixClock, test } from './helpers.ts'

// Airplane mode against the production build (TP-25). Chromium only: Playwright's service-worker
// support is reliable there; iPhone Safari is checked by hand on the device.
test.skip(({ browserName }) => browserName !== 'chromium', 'Service workers: Chromium only')

// While offline, every page shows the copy of the account's trips with its date (TP-27).
const OFFLINE_COPY = /^Sin conexión\. Estás viendo la copia de tus viajes del /

test('offline: after one online visit, saved trips open from My trips and a deep link', async ({
  page,
  context,
}) => {
  await fixClock(page)
  const documents: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'document') documents.push(request.url())
  })

  // The one online visit: it installs the service worker, which precaches the app. It does not
  // take over this page (prompt mode never claims clients); later navigations go through it.
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

  // Plan the trip inside the same page load (client-side navigation only).
  const id = await createTrip(
    page,
    { destination: 'Oporto', start: '2026-06-01', end: '2026-06-02' },
    { fromCurrentPage: true },
  )
  await addActivity(page, 'Día 1', { title: 'Librería Lello', time: '11:00' })
  expect(documents, 'exactly one online page load').toHaveLength(1)

  // Airplane mode, then open the app again in a new page, as from the home screen.
  await context.setOffline(true)
  await page.close()
  const offline = await context.newPage()
  await fixClock(offline)

  await offline.goto('/')
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE_COPY })).toBeVisible()
  await expect(offline.locator(`a[href="/trips/${id}"]`).first()).toContainText('Oporto')

  await offline.goto(`/trips/${id}`)
  await expect(offline.getByRole('heading', { level: 1 })).toContainText('Oporto')
  await expect(offline.getByRole('heading', { level: 3, name: 'Librería Lello' })).toBeVisible()
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE_COPY })).toBeVisible()
  // The trip is in progress (TP-28): today's next activity is shown from the saved copy.
  const next = offline.getByRole('region', { name: 'Siguiente' })
  await expect(next).toContainText('11:00')
  await expect(next).toContainText('Librería Lello')

  // Offline the trips are read-only: a task cannot be saved, and it is gone after a reload.
  const info = offline
    .getByRole('navigation', { name: 'Secciones del viaje' })
    .getByRole('button', { name: 'Info' })
  if (await info.isVisible()) await info.click()
  await offline.getByRole('textbox', { name: 'Nueva tarea' }).fill('Llevar el pasaporte')
  await offline.getByRole('button', { name: 'Añadir tarea' }).click()
  await expect(offline.getByRole('alert')).toContainText(
    'Sin conexión no se pueden guardar cambios.',
  )
  await offline.reload()
  if (await info.isVisible()) await info.click()
  await expect(offline.getByRole('checkbox', { name: 'Llevar el pasaporte' })).toHaveCount(0)

  // Back online, the notice goes away without a reload.
  await context.setOffline(false)
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE_COPY })).toBeHidden()
})

test('while offline, /api is not answered by the service worker', async ({ page, context }) => {
  await fixClock(page)
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.close()
  const offline = await context.newPage()
  await offline.goto('/')
  expect(
    await offline.evaluate(() =>
      fetch('/api/trips').then(
        () => 'answered',
        () => 'failed',
      ),
    ),
  ).toBe('failed')
})

// Behind Cloudflare Access the manifest must be fetched with the Access cookie, or the browser
// gets the sign-in page instead and does not offer to install the app (TP-18). A sign-in page or
// the app's own HTML answered with 200 must fail this test, so it checks the final URL, the type
// and the JSON itself, fetched from the page with credentials as the browser does.
test('the web app manifest is requested with credentials and is the real manifest', async ({
  page,
  baseURL,
}) => {
  await page.goto('/')
  const link = page.locator('link[rel="manifest"]')
  await expect(link).toHaveAttribute('crossorigin', 'use-credentials')
  const href = await link.getAttribute('href')
  expect(href).toBe('/manifest.webmanifest')

  const fetched = await page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'include' })
    return {
      url: response.url,
      redirected: response.redirected,
      status: response.status,
      type: response.headers.get('content-type') ?? '',
      body: await response.text(),
    }
  }, href ?? '')
  expect(fetched.url).toBe(new URL('/manifest.webmanifest', baseURL).href)
  expect(fetched.redirected).toBe(false)
  expect(fetched.status).toBe(200)
  expect(fetched.type).toMatch(/^application\/manifest\+json/)

  const manifest: unknown = JSON.parse(fetched.body)
  expect(manifest).toMatchObject({
    name: 'Travel Planner',
    short_name: 'Viajes',
    start_url: '/',
    scope: '/',
    display: 'standalone',
  })
  expect(manifest).toHaveProperty(
    'icons',
    expect.arrayContaining([
      expect.objectContaining({ src: '/icons/pwa-512.png', sizes: '512x512' }),
    ]),
  )
})
