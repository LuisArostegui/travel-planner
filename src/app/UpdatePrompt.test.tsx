import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { strings } from '../shared/strings'
import { pwaStub } from '../test/pwaRegisterStub'
import { UpdatePrompt } from './UpdatePrompt'

/** A registration whose `waiting` worker the test can swap, as a new deployment would. */
function fakeRegistration(waiting: object | null = {}) {
  const registration = {
    waiting,
    update: vi.fn(() => Promise.resolve()),
  }
  pwaStub.registration = registration as unknown as ServiceWorkerRegistration
  return registration
}

describe('UpdatePrompt', () => {
  beforeEach(() => {
    pwaStub.reset()
  })

  it('keeps an empty live region when there is no new version', () => {
    render(<UpdatePrompt />)
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('checks for a new version on return to the app, only when online', () => {
    const registration = fakeRegistration(null)
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<UpdatePrompt />)

    document.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).not.toHaveBeenCalled()

    onLine.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(registration.update).toHaveBeenCalledTimes(1)
  })

  it('offers the update when a new version is waiting', () => {
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    expect(screen.getByRole('button', { name: strings.update.apply })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: strings.update.later })).toBeInTheDocument()
  })

  it('applies the update only when asked, and reloads once the new version takes over', async () => {
    fakeRegistration()
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(pwaStub.updateServiceWorker).toHaveBeenCalledWith(true)
    expect(reload).not.toHaveBeenCalled()

    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  // Codex review: accepting in one tab must not reload another tab, which may be mid-edit.
  it('does not reload when another tab accepted the update; offers it again instead', async () => {
    fakeRegistration()
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))

    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
  })

  it('reloads straight away when the new version is already active', async () => {
    fakeRegistration(null)
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)

    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(reload).toHaveBeenCalledTimes(1)
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
  })

  it('hides on "Más tarde" without updating and returns focus to where it was', async () => {
    const before = document.createElement('button')
    before.textContent = 'Antes'
    document.body.append(before)
    before.focus()
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)

    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()
    expect(before).toHaveFocus()
    before.remove()
  })

  // Codex review: a later deployment must be offered even after an earlier one was dismissed.
  it('offers a newer version on return after the previous one was dismissed', async () => {
    const registration = fakeRegistration({ version: 1 })
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))

    // Same waiting version: stays dismissed.
    document.dispatchEvent(new Event('visibilitychange'))
    await act(() => Promise.resolve())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    registration.waiting = { version: 2 }
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    })
  })
})
