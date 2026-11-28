import { expect, type Page } from '@playwright/test'

/** Every test runs at this local time: the trip is 10-12 June, so it is "upcoming". */
export const FIXED_NOW = new Date('2026-06-01T10:00:00')

/** Call before the first `goto`, so grouping by "today" is deterministic. */
export async function fixClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW)
}

/** Fills "Nuevo viaje" from My trips and returns the trip id taken from the URL. */
export async function createTrip(
  page: Page,
  trip: { destination: string; start?: string; end?: string },
): Promise<string> {
  await page.goto('/')
  await page.getByRole('link', { name: 'Nuevo viaje' }).filter({ visible: true }).first().click()
  await page.getByLabel('Destino').fill(trip.destination)
  if (trip.start) await page.getByLabel('Ida').fill(trip.start)
  if (trip.end) await page.getByLabel('Vuelta').fill(trip.end)
  await page.getByRole('button', { name: 'Crear viaje' }).click()
  await page.waitForURL(/\/trips\/[^/]+$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(trip.destination)
  const id = new URL(page.url()).pathname.split('/').pop()
  if (!id) throw new Error('The trip page URL has no id')
  return id
}

/** Adds an activity to the day whose heading starts with `dayHeading` (for example "Día 1"). */
export async function addActivity(
  page: Page,
  dayHeading: string,
  activity: { title: string; time?: string },
): Promise<void> {
  const day = page.getByRole('region', { name: new RegExp(`^${dayHeading}\\b`) })
  const name = day.getByRole('textbox', { name: 'Nombre', exact: true })
  await day.getByRole('button', { name: /^Añadir (la primera )?actividad$/ }).click()
  await name.fill(activity.title)
  if (activity.time) await day.getByRole('textbox', { name: /^Hora/ }).fill(activity.time)
  await day.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(day.getByRole('heading', { level: 3, name: activity.title })).toBeVisible()
  // Escape closes the panel. Clicking "Cerrar" or another day's button with a mouse right after a
  // save fails: the empty, focused name field blurs, its error appears and shifts the layout
  // under the pointer, so the click is lost (see the report; a real app bug).
  await name.press('Escape')
  await expect(name).toBeHidden()
}

/** Clicks "Exportar copia" on the trip page and returns the path of the downloaded file. */
export async function exportTrip(page: Page): Promise<string> {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar copia' }).click()
  return (await download).path()
}
