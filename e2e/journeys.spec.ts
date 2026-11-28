import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { addActivity, createTrip, exportTrip, fixClock } from './helpers.ts'

const TRIP = { destination: 'Lisboa', start: '2026-06-10', end: '2026-06-12' }

const DAYS = [
  {
    heading: 'Día 1',
    activities: [
      { title: 'Castillo de San Jorge', time: '10:00' },
      { title: 'Cena en Alfama', time: '20:30' },
    ],
  },
  {
    heading: 'Día 2',
    activities: [{ title: 'Tranvía 28', time: '09:15' }, { title: 'Museo del Azulejo' }],
  },
  { heading: 'Día 3', activities: [{ title: 'Belém', time: '11:00' }] },
]

/** Adds the activities in an order that is not the expected one, so sorting is what is tested. */
async function planLisbon(page: Page): Promise<string> {
  const id = await createTrip(page, TRIP)
  for (const day of DAYS) {
    for (const activity of [...day.activities].reverse()) {
      await addActivity(page, day.heading, activity)
    }
  }
  return id
}

async function expectItinerary(page: Page): Promise<void> {
  for (const day of DAYS) {
    const region = page.getByRole('region', { name: new RegExp(`^${day.heading}\\b`) })
    await expect(region.getByRole('heading', { level: 3 })).toHaveText(
      day.activities.map((activity) => activity.title),
    )
  }
}

test.beforeEach(async ({ page }) => {
  await fixClock(page)
})

test('first trip: three days with five activities in time order', async ({ page }) => {
  await planLisbon(page)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Lisboa')
  await expectItinerary(page)
})

test('persistence: trip and activities survive a reload', async ({ page }) => {
  const id = await planLisbon(page)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Lisboa')
  await expectItinerary(page)

  await page.goto('/')
  await expect(page.getByRole('heading', { level: 2, name: 'Próximos' })).toBeVisible()
  await expect(page.locator(`a[href="/trips/${id}"]`)).toContainText('Lisboa')
  await page.reload()
  await expect(page.locator(`a[href="/trips/${id}"]`)).toContainText('Lisboa')
})

test('backup: export then import into clean storage reproduces the trip', async ({
  page,
  browser,
}) => {
  const id = await planLisbon(page)
  const before = await readFile(await exportTrip(page), 'utf8')

  // A new context starts with empty storage, as a second device or a cleared browser would.
  const fresh = await browser.newContext(test.info().project.use)
  try {
    const other = await fresh.newPage()
    await fixClock(other)
    await other.goto('/')
    await expect(
      other.getByRole('heading', { level: 2, name: 'Tu primera ruta empieza aquí' }),
    ).toBeVisible()
    await other.getByLabel('Importar una copia').setInputFiles({
      name: 'lisboa.json',
      mimeType: 'application/json',
      buffer: Buffer.from(before),
    })
    const dialog = other.getByRole('dialog', { name: 'Importar copia' })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Importar', exact: true }).click()
    await expect(other.getByRole('status').filter({ hasText: '1 viaje importado' })).toBeVisible()

    await other.locator(`a[href="/trips/${id}"]`).click()
    await expect(other.getByRole('heading', { level: 1 })).toContainText('Lisboa')
    const after = await readFile(await exportTrip(other), 'utf8')

    // With no existing trip the import keeps ids, order and timestamps, so nothing is excluded.
    const trips = (text: string) => (JSON.parse(text) as { trips: unknown[] }).trips
    expect(trips(after)).toEqual(trips(before))
  } finally {
    await fresh.close()
  }
})

test('backup: an invalid file is rejected and changes nothing', async ({ page }) => {
  await createTrip(page, TRIP)
  await page.goto('/')
  const card = page.getByRole('link', { name: /Lisboa/ })
  await expect(card).toBeVisible()

  await page.getByLabel('Importar copia', { exact: true }).setInputFiles({
    name: 'roto.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"foo":1}'),
  })

  await expect(page.getByRole('alert')).toContainText(
    'Este archivo no es una copia de Travel Planner.',
  )
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Lisboa/ })).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole('link', { name: /Lisboa/ })).toHaveCount(1)
})
