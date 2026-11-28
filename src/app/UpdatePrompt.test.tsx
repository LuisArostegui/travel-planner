import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { strings } from '../shared/strings'
import { pwaStub } from '../test/pwaRegisterStub'
import { UpdatePrompt } from './UpdatePrompt'

describe('UpdatePrompt', () => {
  beforeEach(() => {
    pwaStub.needRefresh = false
    pwaStub.registration = undefined
    pwaStub.updateServiceWorker.mockClear()
  })

  it('keeps an empty live region when there is no new version', () => {
    render(<UpdatePrompt />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('checks for a new version on return to the app, only when online', () => {
    const update = vi.fn().mockResolvedValue(undefined)
    pwaStub.registration = { update } as unknown as ServiceWorkerRegistration
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<UpdatePrompt />)

    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).not.toHaveBeenCalled()

    onLine.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('offers the update when a new version is waiting', () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    expect(screen.getByRole('button', { name: strings.update.apply })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: strings.update.later })).toBeInTheDocument()
  })

  it('applies the update only when asked', async () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(pwaStub.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('hides on "Más tarde" without updating', async () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
  })
})
