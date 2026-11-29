import { expect, test } from '@playwright/test'
import { addActivity, createTrip, fixClock } from './helpers.ts'

// Airplane mode against the production build (TP-25). Chromium only: Playwright's service-worker
// support is reliable there; iPhone Safari is checked by hand on the device.
test.skip(({ browserName }) => browserName !== 'chromium', 'Service workers: Chromium only')

const OFFLINE =
  'Sin conexión. Tus viajes están disponibles; los enlaces y mapas necesitan conexión.'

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
    { destination: 'Oporto', start: '2026-06-10', end: '2026-06-11' },
    { fromCurrentPage: true },
  )
  await addActivity(page, 'Día 1', { title: 'Librería Lello', time: '10:00' })
  expect(documents, 'exactly one online page load').toHaveLength(1)

  // Airplane mode, then open the app again in a new page, as from the home screen.
  await context.setOffline(true)
  await page.close()
  const offline = await context.newPage()
  await fixClock(offline)

  await offline.goto('/')
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible()
  await expect(offline.locator(`a[href="/trips/${id}"]`).first()).toContainText('Oporto')

  await offline.goto(`/trips/${id}`)
  await expect(offline.getByRole('heading', { level: 1 })).toContainText('Oporto')
  await expect(offline.getByRole('heading', { level: 3, name: 'Librería Lello' })).toBeVisible()
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible()

  // Back online, the notice goes away without a reload.
  await context.setOffline(false)
  await expect(offline.getByRole('status').filter({ hasText: OFFLINE })).toBeHidden()
})

// Behind Cloudflare Access the manifest must be fetched with the Access cookie, or the browser
// gets the sign-in page instead and does not offer to install the app (TP-18).
test('the web app manifest is requested with credentials', async ({ page, request }) => {
  await page.goto('/')
  const manifest = page.locator('link[rel="manifest"]')
  await expect(manifest).toHaveAttribute('crossorigin', 'use-credentials')
  const response = await request.get((await manifest.getAttribute('href')) ?? '')
  expect(response.ok()).toBe(true)
})
