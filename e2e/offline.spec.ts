import { expect, test } from '@playwright/test'
import { addActivity, createTrip, fixClock } from './helpers.ts'

// Airplane mode against the production build (TP-25). Chromium only: Playwright's service-worker
// support is reliable there; iPhone Safari is checked by hand on the device.
test.skip(({ browserName }) => browserName !== 'chromium', 'Service workers: Chromium only')

const OFFLINE =
  'Sin conexión. Tus viajes están disponibles; los enlaces y mapas necesitan conexión.'

test('offline: saved trips open from My trips and from a deep link', async ({ page, context }) => {
  await fixClock(page)
  await page.goto('/')
  // The first visit online installs the service worker and precaches the app. It does not take
  // over this page (prompt mode never claims clients), but every later navigation goes through it.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })

  const id = await createTrip(page, {
    destination: 'Oporto',
    start: '2026-06-10',
    end: '2026-06-11',
  })
  await addActivity(page, 'Día 1', { title: 'Librería Lello', time: '10:00' })

  await context.setOffline(true)

  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible()
  await expect(page.locator(`a[href="/trips/${id}"]`).first()).toContainText('Oporto')

  await page.goto(`/trips/${id}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
  await expect(page.getByRole('heading', { level: 3, name: 'Librería Lello' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: OFFLINE })).toBeVisible()

  // Back online, the notice goes away without a reload.
  await context.setOffline(false)
  await expect(page.getByRole('status').filter({ hasText: OFFLINE })).toBeHidden()
})
