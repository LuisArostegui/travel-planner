import type { APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { createTrip, expect, fixClock, test } from './helpers.ts'

// Behind Cloudflare Access (TP-18) the installed app keeps opening from the service worker's cache
// after the Access session expires, so the only symptom is that the update check fails. These
// tests run against e2e/fake-access.ts, which redirects every request to a sign-in page on
// another origin while "expired", as Access does. Chromium only: service workers.
test.skip(({ browserName }) => browserName !== 'chromium', 'Service workers: Chromium only')
test.skip(!!process.env.BASE_URL, 'Needs the local fake Access server')

// The ports e2e/fake-access.ts listens on (started by playwright.config.ts).
const APP = 'http://localhost:4174'
const LOGIN = 'http://localhost:4175'
test.use({ baseURL: APP })

const CHECK_FAILED =
  'Tu sesión ha caducado: no podemos cargar ni guardar tus viajes. Copia antes lo que estés editando y vuelve a iniciar sesión.'
const SAVE_EXPIRED =
  'Tu sesión ha caducado y no hemos guardado nada. Copia lo que quieras conservar y vuelve a iniciar sesión.'
const NEW_VERSION = 'Hay una versión nueva de Travel Planner.'

// Each test's browser context carries its own fake Access session, so parallel tests never share it.
let session = ''

async function access(request: APIRequestContext, action: 'expire' | 'deploy' | 'reset') {
  expect((await request.get(`${APP}/__access/${action}?session=${session}`)).ok()).toBe(true)
}

test.beforeEach(async ({ context }) => {
  session = randomUUID()
  await context.addCookies([
    { name: 'fake-access', value: session, domain: 'localhost', path: '/' },
  ])
})

test.afterEach(async ({ request }) => {
  await access(request, 'reset')
})

test('expired session: signing in again from the app offers the update and keeps the trips', async ({
  page,
  request,
}) => {
  await fixClock(page)

  // One online visit installs the service worker; the trip is saved on this device.
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  const id = await createTrip(page, {
    destination: 'Oporto',
    start: '2026-06-10',
    end: '2026-06-11',
  })
  expect(id).not.toBe('')
  const trip = page.getByRole('link', { name: /^Oporto/ }).first()

  // The Access session expires and a new version is deployed.
  await access(request, 'expire')
  await access(request, 'deploy')

  // The app still opens from the cache, but the update check is redirected and fails.
  await page.goto('/')
  await expect(trip).toContainText('Oporto')
  const status = page.getByRole('status').filter({ hasText: CHECK_FAILED })
  await expect(status).toBeVisible()
  await expect(page.getByText(NEW_VERSION)).toBeHidden()

  // "Iniciar sesión de nuevo" goes to the network, so Access asks to sign in.
  await status.getByRole('link', { name: 'Iniciar sesión de nuevo' }).click()
  await page.waitForURL(`${LOGIN}/login**`)
  await page.getByRole('link', { name: 'Sign in' }).click()

  // Back in the app: the update is offered, nothing reloads on its own, the trip is still there.
  await page.waitForURL(`${APP}/`)
  await expect(page.getByRole('status').filter({ hasText: NEW_VERSION })).toBeVisible()
  await expect(page.getByText(CHECK_FAILED)).toBeHidden()
  await expect(trip).toContainText('Oporto')

  // "Actualizar" stays the only way to the new version: it reloads this tab once the new version
  // controls it, and the trip survives it.
  const waitingURL = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    ;(window as unknown as { beforeUpdate?: boolean }).beforeUpdate = true
    return registration?.waiting?.scriptURL
  })
  expect(waitingURL).toBe(`${APP}/sw.js`)
  const reloaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Actualizar' }).click()
  await reloaded
  expect(
    await page.evaluate(() => (window as unknown as { beforeUpdate?: boolean }).beforeUpdate),
  ).toBeUndefined()
  expect(
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      return {
        waiting: registration?.waiting ?? null,
        controlledByActive: navigator.serviceWorker.controller === registration?.active,
      }
    }),
  ).toEqual({ waiting: null, controlledByActive: true })
  await expect(page.getByText(NEW_VERSION)).toBeHidden()
  await expect(trip).toContainText('Oporto')
})

test('offline, a failed update check shows no sign-in notice', async ({ page, context }) => {
  await fixClock(page)
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión.' })).toBeVisible()
  await expect(page.getByText(CHECK_FAILED)).toBeHidden()
})

test('expired session on save: the API redirect shows the sign-in option and saves nothing', async ({
  page,
  request,
}) => {
  await fixClock(page)
  const id = await createTrip(page, {
    destination: 'Oporto',
    start: '2026-06-10',
    end: '2026-06-11',
  })

  await page.goto(`/trips/${id}/edit`)
  await page.getByLabel('Destino').fill('Nunca')
  await access(request, 'expire')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page.getByRole('alert')).toContainText(SAVE_EXPIRED)
  const status = page.getByRole('status').filter({ hasText: CHECK_FAILED })
  await expect(status).toBeVisible()
  const signIn = status.getByRole('link', { name: 'Iniciar sesión de nuevo' })
  await expect(signIn).toHaveAttribute('href', '/sign-in')
  await expect(page.getByLabel('Destino')).toHaveValue('Nunca')

  // Signing in again goes through Access; the trip still has its old destination.
  await signIn.click()
  await page.waitForURL(`${LOGIN}/login**`)
  await page.getByRole('link', { name: 'Sign in' }).click()
  await page.waitForURL(`${APP}/`)
  await page.goto(`/trips/${id}`)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Oporto')
})
