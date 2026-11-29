import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { strings } from '../shared/strings'
import { pwaStub } from '../test/pwaRegisterStub'
import { UpdatePrompt } from './UpdatePrompt'

/** A service worker whose `state` the test moves forward, firing `statechange` like the real one. */
class FakeWorker extends EventTarget {
  state: ServiceWorkerState
  constructor(state: ServiceWorkerState = 'installed') {
    super()
    this.state = state
  }
  moveTo(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

/** A registration that fires `updatefound` and whose workers the test swaps, as a deployment would. */
class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null
  update = vi.fn(() => Promise.resolve())
  waiting: object | null
  constructor(waiting: object | null) {
    super()
    this.waiting = waiting
  }
  /** A new version starts installing in the background. */
  startInstall(): FakeWorker {
    const worker = new FakeWorker('installing')
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
    return worker
  }
  /** That version finishes installing and waits. */
  finishInstall(worker: FakeWorker) {
    this.installing = null
    this.waiting = worker
    worker.moveTo('installed')
  }
}

function fakeRegistration(waiting: object | null = {}) {
  const registration = new FakeRegistration(waiting)
  pwaStub.registration = registration as unknown as ServiceWorkerRegistration
  return registration
}

/** `navigator.serviceWorker.controller`: null on a first visit, before the worker takes over. */
function setController(controller: object | null) {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller },
  })
}

describe('UpdatePrompt', () => {
  beforeEach(() => {
    pwaStub.reset()
    setController({})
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

  // Owner review: the first-visit tab is not controlled, so it never sees a controller change.
  it('reloads an uncontrolled tab once the accepted version is active', async () => {
    setController(null)
    const worker = new FakeWorker('installed')
    fakeRegistration(worker)
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)

    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(pwaStub.updateServiceWorker).toHaveBeenCalledWith(true)
    expect(reload).not.toHaveBeenCalled()

    act(() => {
      worker.moveTo('activated')
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  // Owner review: update() resolves before the new version has finished installing.
  it('offers a version that finishes installing in the background, unless dismissed', async () => {
    const registration = fakeRegistration(null)
    render(<UpdatePrompt />)

    const first = registration.startInstall()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    act(() => {
      registration.finishInstall(first)
    })
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)

    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))
    const second = registration.startInstall()
    act(() => {
      registration.finishInstall(second)
    })
    expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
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
    const registration = fakeRegistration(new FakeWorker())
    pwaStub.needRefresh = true
    render(<UpdatePrompt />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.later }))

    // Same waiting version: stays dismissed.
    document.dispatchEvent(new Event('visibilitychange'))
    await act(() => Promise.resolve())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    registration.waiting = new FakeWorker()
    document.dispatchEvent(new Event('visibilitychange'))
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    })
  })
})
