import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useFixedBarClearance } from './useFixedBarClearance'

let callbacks: ResizeObserverCallback[] = []
let barHeight = 0
let position = 'fixed'

beforeEach(() => {
  callbacks = []
  barHeight = 120
  position = 'fixed'
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback)
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ height: barHeight }) as DOMRect,
  )
  const original = window.getComputedStyle.bind(window)
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const style = original(element, pseudo)
    return new Proxy(style, {
      get: (target, prop) =>
        prop === 'position' ? position : (Reflect.get(target, prop) as unknown),
    })
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Probe() {
  const { attachBar, style } = useFixedBarClearance()
  return (
    <div data-testid="content" style={style}>
      <div ref={attachBar}>bar</div>
    </div>
  )
}

function resize() {
  act(() => {
    for (const callback of callbacks) callback([], {} as ResizeObserver)
  })
}

describe('useFixedBarClearance', () => {
  it('reserves the measured height of the fixed bar plus a gap', () => {
    render(<Probe />)

    expect(screen.getByTestId('content')).toHaveStyle({ paddingBottom: '136px' })
  })

  it('follows the bar when it grows, for example when an alert appears', () => {
    render(<Probe />)
    barHeight = 260

    resize()

    expect(screen.getByTestId('content')).toHaveStyle({ paddingBottom: '276px' })
  })

  it('reserves nothing when the bar is static (desktop)', () => {
    position = 'static'
    render(<Probe />)

    expect(screen.getByTestId('content').style.paddingBottom).toBe('')
  })
})
