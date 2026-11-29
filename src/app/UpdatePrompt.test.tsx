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
  /** The version in use before this one; null on the very first installation. */
  active: object | null
  constructor(waiting: object | null, active: object | null = new FakeWorker('activated')) {
    super()
    this.waiting = waiting
    this.active = active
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

function fakeRegistration(
  waiting: object | null = {},
  active: object | null = new FakeWorker('activated'),
) {
  const registration = new FakeRegistration(waiting, active)
  pwaStub.registration = registration as unknown as ServiceWorkerRegistration
  return registration
}

/** `navigator.serviceWorker`: `controller` is null on a first visit, before the worker takes over. */
function setController(controller: object | null) {
  const container = Object.assign(new EventTarget(), { controller })
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
  return container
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
    const container = setController({})
    const accepted = new FakeWorker()
    fakeRegistration(accepted)
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    expect(pwaStub.updateServiceWorker).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(pwaStub.updateServiceWorker).toHaveBeenCalledWith(true)
    expect(reload).not.toHaveBeenCalled()

    container.controller = accepted
    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  // TP-18: workbox-window ignores a version that was already installing when the page registered
  // (common right after signing in again), so the plugin never reports the takeover.
  it('reloads once when the accepted version takes control, even if the plugin does not say so', async () => {
    const container = setController({})
    const accepted = new FakeWorker()
    fakeRegistration(accepted)
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))
    expect(reload).not.toHaveBeenCalled()

    container.controller = accepted
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).toHaveBeenCalledTimes(1)
    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('after accepting, does not reload when a different version takes control', async () => {
    const container = setController({})
    const accepted = new FakeWorker()
    fakeRegistration(accepted)
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    await userEvent.click(screen.getByRole('button', { name: strings.update.apply }))

    // Another tab accepted a newer version; this tab's accepted one never took over.
    container.controller = new FakeWorker('activated')
    container.dispatchEvent(new Event('controllerchange'))
    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).not.toHaveBeenCalled()

    // The accepted version takes over; the browser and the plugin both report it: one reload.
    container.controller = accepted
    container.dispatchEvent(new Event('controllerchange'))
    act(() => {
      pwaStub.takeControl()
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload on a takeover it did not accept', () => {
    const container = setController({})
    fakeRegistration()
    pwaStub.needRefresh = true
    const reload = vi.fn()
    render(<UpdatePrompt reload={reload} />)
    container.dispatchEvent(new Event('controllerchange'))
    expect(reload).not.toHaveBeenCalled()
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

  // TP-18: behind Cloudflare Access an expired session makes the check fail while the app still
  // opens from the cache; the person needs a way back to the sign-in page.
  // Second review of PR #22: on the very first installation nothing is "new" yet.
  it('offers nothing on the first installation, while no version was active before', async () => {
    setController(null)
    const registration = fakeRegistration(new FakeWorker(), null)
    render(<UpdatePrompt />)
    await act(() => Promise.resolve())
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    const worker = registration.startInstall()
    act(() => {
      registration.finishInstall(worker)
    })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('offers a waiting version to a tab with no controller yet when one was active before', async () => {
    setController(null)
    fakeRegistration(new FakeWorker())
    render(<UpdatePrompt />)
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(strings.update.message)
    })
  })

  describe('when the update check fails', () => {
    it('checks once when the app opens, only when online', () => {
      const registration = fakeRegistration(null)
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const { unmount } = render(<UpdatePrompt />)
      expect(registration.update).not.toHaveBeenCalled()
      unmount()

      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      render(<UpdatePrompt />)
      expect(registration.update).toHaveBeenCalledTimes(1)
    })

    it('online, offers to sign in again with a link that leaves the app', async () => {
      const registration = fakeRegistration(null)
      registration.update.mockRejectedValue(new TypeError('redirected'))
      render(<UpdatePrompt />)

      const status = screen.getByRole('status')
      await waitFor(() => {
        expect(status).toHaveTextContent(strings.update.checkFailed)
      })
      expect(screen.getByRole('link', { name: strings.update.signIn })).toHaveAttribute(
        'href',
        '/sign-in',
      )
    })

    it('hides the notice once a later check works', async () => {
      const registration = fakeRegistration(null)
      registration.update.mockRejectedValueOnce(new TypeError('redirected'))
      render(<UpdatePrompt />)
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(strings.update.checkFailed)
      })

      document.dispatchEvent(new Event('visibilitychange'))
      await waitFor(() => {
        expect(screen.getByRole('status')).toBeEmptyDOMElement()
      })
    })

    it('hides the notice while the device is offline, as the link cannot work then', async () => {
      const registration = fakeRegistration(null)
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      registration.update.mockRejectedValue(new TypeError('redirected'))
      render(<UpdatePrompt />)
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(strings.update.checkFailed)
      })

      onLine.mockReturnValue(false)
      act(() => {
        window.dispatchEvent(new Event('offline'))
      })
      expect(screen.getByRole('status')).toBeEmptyDOMElement()

      onLine.mockReturnValue(true)
      act(() => {
        window.dispatchEvent(new Event('online'))
      })
      expect(screen.getByRole('status')).toHaveTextContent(strings.update.checkFailed)
    })

    it('moves focus to the page heading if the link had it when the notice hides', async () => {
      const page = document.createElement('main')
      page.innerHTML = '<h1 tabindex="-1">Mis viajes</h1>'
      document.body.append(page)
      const registration = fakeRegistration(null)
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      registration.update.mockRejectedValue(new TypeError('redirected'))
      render(<UpdatePrompt />)
      const link = await screen.findByRole('link', { name: strings.update.signIn })
      link.focus()

      onLine.mockReturnValue(false)
      act(() => {
        window.dispatchEvent(new Event('offline'))
      })
      expect(screen.getByRole('heading', { name: 'Mis viajes' })).toHaveFocus()
      page.remove()
    })

    it('says nothing when the check fails because the device went offline', async () => {
      const registration = fakeRegistration(null)
      const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      registration.update.mockImplementation(() => {
        onLine.mockReturnValue(false)
        return Promise.reject(new TypeError('offline'))
      })
      render(<UpdatePrompt />)
      await act(() => Promise.resolve())
      expect(screen.getByRole('status')).toBeEmptyDOMElement()
    })
  })
})
