import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from '../../app/App'
import { createSyncStatusStore, type LocalTripImport } from '../../persistence'
import type { Trip } from '../../domain'
import { createTrip } from '../../domain'
import { lisbonTrip, testDeps } from '../../test/fixtures'
import { repositoryWith, renderAt, expandStop } from '../../test/tripScreen'

const lisbon = lisbonTrip()
const porto: Trip = createTrip({ destination: 'Oporto' }, testDeps('2026-04-01T10:00:00.000Z'))

const fireVisible = () => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}
const remoteEdit = (trip: Trip, changes: Partial<Trip>): Trip => ({
  ...trip,
  ...changes,
  updatedAt: '2026-12-01T10:00:00.000Z',
})

describe('refresh on return', () => {
  it('My trips shows a trip added elsewhere when the app becomes visible, without a loading state', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt('/', repo)
    await screen.findByRole('link', { name: /Lisboa/ })
    await repo.saveTrip(porto)
    fireVisible()
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
    expect(screen.queryByText('Cargando tus viajes…')).toBeNull()
  })

  it('My trips refreshes when the connection comes back', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt('/', repo)
    await screen.findByRole('link', { name: /Lisboa/ })
    await repo.saveTrip(porto)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(await screen.findByRole('link', { name: /Oporto/ })).toBeVisible()
  })

  it('the trip page shows a change made elsewhere when it becomes visible', async () => {
    const repo = await repositoryWith([lisbon])
    renderAt(`/trips/${lisbon.id}`, repo)
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Lisboa' })
    h1.focus()
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    expect(await screen.findByRole('heading', { level: 1, name: 'Lisboa remota' })).toBeVisible()
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus()
  })

  it('a refresh while an activity form is open keeps the loaded version and the save reports stale', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}`, repo)
    await expandStop(user, 'Oceanário')
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    const name = screen.getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Oceanario')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect(screen.getByRole('button', { name: 'Recargar el viaje' })).toBeVisible()
    expect((await repo.getTrip(lisbon.id))?.destination).toBe('Lisboa remota')
  })

  it('the edit trip form is not refreshed and its save reports stale', async () => {
    const repo = await repositoryWith([lisbon])
    const { user } = renderAt(`/trips/${lisbon.id}/edit`, repo)
    const destination = await screen.findByRole('textbox', { name: 'Destino' })
    await repo.saveTrip(remoteEdit(lisbon, { destination: 'Lisboa remota' }))
    fireVisible()
    await user.clear(destination)
    await user.type(destination, 'Oporto')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este viaje ha cambiado en otro dispositivo o pestaña',
    )
    expect((await repo.getTrip(lisbon.id))?.destination).toBe('Lisboa remota')
  })

  it('My trips shows the local import notice', async () => {
    const repo = await repositoryWith([lisbon])
    const localImport: LocalTripImport = {
      review: () => Promise.resolve({ pending: [porto], existing: [], retry: false }),
      run: () => Promise.resolve({ ok: true, written: [porto] } as never),
    }
    window.history.pushState({}, '', '/')
    render(<App repository={repo} sync={{ status: createSyncStatusStore(), localImport }} />)
    expect(
      await screen.findByRole('heading', { name: '1 viaje guardado solo en este dispositivo' }),
    ).toBeVisible()
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /Lisboa/ })).toBeVisible()
    })
  })
})
